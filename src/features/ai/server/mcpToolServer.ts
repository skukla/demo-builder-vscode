/**
 * The registration surface every Demo Builder MCP tool registers against.
 *
 * WHY THIS EXISTS. Until 2026-08-31 every registrar took `server: McpToolServer` — 30 sites.
 * That is not a cosmetic gap: `tests/features/ai/server/` stubs the server and
 * THROWS THE SCHEMA AWAY (on 2026-08-31, 20 of 22 suites wrote
 * `registerTool(name, _def: unknown, handler)`), so registration is checked by
 * nothing at all. The `mcp-tool-authoring` skill records the cost in its own
 * words — "tsc cannot cover the gap either, because `server` is typed `any`" —
 * directly above the two defects that shipped through it:
 *
 *   a raw JSON Schema passed where a zod shape was required, which threw inside
 *   the registrar and killed registration for EVERY tool: the server bound its
 *   socket and never answered a handshake, for six commits;
 *
 *   a raw zod shape where strictness mattered, silently `.strip()`ped by the SDK,
 *   so `configure_project`'s unknown-key rejection could never fire and a typo'd
 *   argument was quietly discarded.
 *
 * Both are shapes a type can refuse. Neither is a shape a stub that discards its
 * second argument can see.
 *
 * THE HANDLER'S RETURN IS `any`, AND ONLY THAT. Every test in
 * `tests/features/ai/server/` stubs this surface with a handler returning its own
 * narrow content shape; `Promise<unknown>` would make all 18 stubs fail to satisfy
 * the interface for a reason that has nothing to do with what it is here to catch.
 * The defects this type refuses live in `inputSchema` and `description`, which are
 * checked exactly. Widening the return buys 18 files of no churn and costs nothing
 * this type was built to protect — verified by re-planting both defects after the
 * change.
 *
 * IT IS DELIBERATELY NARROWER THAN THE SDK'S `McpServer`. Tools only ever call
 * `registerTool`, and the narrow surface is what makes the in-extension wrapper
 * (`inExtensionMcpServer.ts`) and the real SDK server interchangeable at every
 * call site.
 */

import type { z } from 'zod';

/** A sign-in a tool may require before it can do its work. */
export type AuthProvider = 'adobe' | 'github' | 'dalive' | 'commerce';

/** The schema block a tool declares: what it is, what it takes, how it behaves. */
export interface McpToolSchema {
    /** One-line description — it rides in context every session, so keep it terse. */
    description: string;
    /** Human-facing title shown by clients that render one. */
    title?: string;
    /**
     * Zod input SHAPE (a record of fields) or a zod object.
     *
     * Never a raw JSON Schema: the SDK throws on one, and that throw aborts
     * registration for every tool that would have followed.
     */
    inputSchema?: Record<string, z.ZodTypeAny> | z.ZodObject<z.ZodRawShape>;
    /**
     * MCP's own annotation block. `readOnlyHint` is what the dry run gates on and
     * what reaches the client in `tools/list`, so it is not decoration.
     */
    annotations?: {
        readOnlyHint?: boolean;
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        openWorldHint?: boolean;
    };
    /**
     * Which credentials this tool needs, or `false` for none.
     *
     * A tool that needs credentials must pre-flight and return a structured
     * `needsAuth` handoff rather than erroring — interactive browser sign-in
     * cannot be refreshed silently, and an error tells the agent nothing about
     * what to do next.
     *
     * REQUIRED, and required on purpose — the same reasoning `readOnly` gives on
     * the descriptor type: "a field you can forget is a hole that opens quietly.
     * The compiler asks every row; that is stronger than any test."
     *
     * It arrived optional on 2026-08-31, tracked by a shrink-only ledger while all
     * 114 tools were reviewed one at a time. The ledger reached zero unreviewed on
     * 2026-09-01 and was deleted; every verdict it held now lives here, where the
     * compiler checks it. That is the arc the feature-barrel ledger took, and the
     * type-erasing-cast ceiling is on the same path.
     *
     * AN ARRAY, BECAUSE THREE TOOLS NEED TWO. `check_github_app`, `create_project`
     * and `republish` each need GitHub AND DA.live. A single value
     * would have forced a choice between two true answers, and the one dropped is
     * exactly the sign-in an agent would then fail to offer.
     */
    needsAuth: AuthProvider[] | false;
}

/**
 * What a tool registrar needs from the server, and nothing more.
 *
 * `args` is intentionally loose: the SDK validates against the declared
 * `inputSchema` before the handler runs, so a handler receives whatever that
 * schema admitted. Narrowing it here would be a second, weaker copy of the
 * schema's own contract.
 */
export interface McpToolServer {
    registerTool(
        name: string,
        schema: McpToolSchema,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        handler: (args?: any, extra?: unknown) => Promise<any>
    ): void;
}

/**
 * Does this tool's own definition say it only reads?
 *
 * THE classifier. Four things gate on it — the dry run, the chat's opening
 * line, the phase sinks (all three in `inExtensionMcpServer.ts`), and the stop on
 * a write after the open project moved (`projectChangeNotice.ts`, AI-76). The
 * first three used to gate on `isReadOnlyToolName`, a regex over the tool's name.
 *
 * A name cannot express "called `check_` and writes anyway". `check_github_app`
 * is exactly that (it triggers a Helix code sync on a 404) and the guard that
 * holds it closed had to be found by a hand audit of all 43 read-shaped tools,
 * because nothing could state it.
 *
 * FAILS CLOSED: no declaration means "assume it writes". A tool that forgets is
 * over-blocked, which is recoverable; the other direction is a real mutation
 * where none was promised. `inExtensionMcpServer-toolAnnotations.test.ts`
 * asserts every registered tool declares, so the fallback never runs in
 * production.
 *
 * @param schema - the schema the tool registered with
 * @returns true only when it declares `readOnlyHint: true`
 */
export function declaredReadOnly(schema: unknown): boolean {
    const annotations = (schema as { annotations?: { readOnlyHint?: unknown } } | undefined)
        ?.annotations;
    return annotations?.readOnlyHint === true;
}

/**
 * The tools with a `confirm` of their own that also do something without it: an integration other
 * than the ERP, and a demo added from a link.
 */
const ACTS_WITHOUT_CONFIRM = new Set(['add_integration', 'add_shared_demo']);

/**
 * Does this tool do nothing until it is called with `confirm: true`? Every tool that declares a
 * `confirm` of its own does (it refuses, or says what it would do), but for the two above.
 *
 * @param name - the tool
 * @param schema - the schema the tool registered with
 */
export function waitsForConfirm(name: string, schema: unknown): boolean {
    const input = (schema as { inputSchema?: object } | undefined)?.inputSchema;
    const fields = input && 'shape' in input ? input.shape : input;
    return Boolean(fields && typeof fields === 'object' && 'confirm' in fields) && !ACTS_WITHOUT_CONFIRM.has(name);
}
