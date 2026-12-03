/**
 * mcpToolResult — the MCP tool result shape, in one place.
 *
 * Every tool returns the same envelope: a single text content block. That
 * two-line helper had been pasted into EIGHT tool files (in two trivial variants
 * — some declaring the return type, some inferring it), which is what a
 * duplication scan on 2026-07-31 surfaced. By 2026-08-17 it had grown BACK into
 * ten, one of them a byte-identical copy under this same name.
 *
 * ONE envelope, TWO ways to fill it, and the split is not decoration:
 *
 *   `asText`     — a value this call serializes. The overwhelming default.
 *   `asRawText`  — a string that is ALREADY the final text. Two real cases: a
 *                  confirm refusal or error written as prose, and the descriptor
 *                  registrar's `shape()` output, which is pre-stringified JSON.
 *
 * So an agent cannot assume every response parses as JSON — refusals are prose.
 * It CAN assume the envelope: `responseEnvelope.test.ts` checks the descriptor
 * rows at runtime and every registrar module at the source, in BOTH halves — this
 * directory and `src/mcp-server.ts`. That second half is named there explicitly,
 * because the first version of the guard scanned this directory only and the tools
 * in `src/mcp-server.ts` escaped.
 *
 * @module features/ai/server/mcpToolResult
 */

import { plain, type PlainText } from '@/core/utils/plainText';

/** An MCP tool response: one text content block, and whether the call FAILED. */
export interface McpTextResult {
    content: Array<{ type: 'text'; text: string }>;
    /**
     * Set when the tool ran and failed — a "tool execution error" in MCP's terms.
     *
     * The protocol has two error mechanisms and they are not interchangeable. A
     * JSON-RPC error means the REQUEST was wrong (unknown tool, malformed call) and
     * is opaque to a model. `isError` on a normal result means the CALL ran and
     * failed, and the spec asks clients to hand those to the model: "Tool Execution
     * Errors contain actionable feedback that language models can use to self-correct
     * and retry with adjusted parameters ... Clients SHOULD provide tool execution
     * errors to language models to enable self-correction."
     *
     * Until 2026-09-11 this field did not exist here and was set nowhere in `src/`,
     * so every failed tool call returned as a SUCCESSFUL result whose text happened
     * to contain `success: false`. A client could not tell the two apart, which is
     * exactly the distinction it is asked to act on — and the agent lost its best
     * recovery path.
     *
     * @see https://modelcontextprotocol.io/specification/2025-11-25/server/tools
     */
    isError?: true;
}

/**
 * A failed answer's sentence for the SC, beside the envelope. The envelope is the agent's, and its
 * text can be a library's or a server's own words; the window's warning says only this (PL-124).
 */
const saidBeside = new WeakMap<object, PlainText>();

function withSaid(result: McpTextResult, said: PlainText | undefined): McpTextResult {
    if (said && result.isError) saidBeside.set(result, said);
    return result;
}

/** The sentence a failed answer carries for the SC, when its tool gave one. */
export function saidBehind(result: unknown): PlainText | undefined {
    return typeof result === 'object' && result !== null ? saidBeside.get(result) : undefined;
}

/** What a tool says it did. One of these `false` beside an `error` is a failure: `{ deleted: false, error }`. */
const DID_FIELDS = ['created', 'deleted', 'migrated', 'published', 'renamed', 'reset', 'written'] as const;

/**
 * Did this answer represent a FAILED call?
 *
 * ONLY the top level counts, and that is the whole subtlety: its `success`, or one of
 * {@link DID_FIELDS} beside an `error` (AI-88: "Resetting the project, done" showed after a reset
 * that failed). The `error` is needed, because a paused creation and a page that is simply not
 * published say `false` too, and neither failed. `stopped: true` is someone's stop, not a failure.
 * Cancellation
 * is deliberately modelled as `{ success: true, data: { success: false, error:
 * 'cancelled' } }` — the handler ran and answered correctly, and the thing it reports
 * is that the user backed out. A check that recursed would mark every cancelled
 * operation as a tool failure and teach agents to retry something the user just
 * declined.
 */
function isFailedAnswer(value: unknown): boolean {
    if (typeof value !== 'object' || value === null) return false;
    const answer = value as Record<string, unknown>;
    if (answer.success === false) return true;
    if (answer.stopped === true) return false;
    return typeof answer.error === 'string' && DID_FIELDS.some((field) => answer[field] === false);
}

/**
 * Wrap a JSON-serializable value as an MCP text result.
 *
 * A value that says it failed ({@link isFailedAnswer}) is marked as a tool execution error: the
 * answer already carries the fact, and translating it into the protocol's envelope is a
 * restatement rather than a new judgement.
 *
 * @param value - anything JSON-serializable; the tool's answer
 * @param said - for a failed answer, the sentence the SC reads in the window
 * @returns the MCP envelope carrying it
 */
export function asText(value: unknown, said?: PlainText): McpTextResult {
    const result: McpTextResult = {
        content: [{ type: 'text' as const, text: JSON.stringify(value) }],
    };
    return isFailedAnswer(value) ? withSaid({ ...result, isError: true }, said) : result;
}

/** Why a project was not created when the agent's call was the problem, for the SC; the agent reads what to change. */
const CALL_NEEDS_CHANGE = plain("The agent's request needs a change first.");

/**
 * A project creation refused before it started: with an `error` it reads as failed in the window,
 * never as done (AI-89). A sign-in hand-back passes through as one.
 *
 * @param answer - what the agent reads
 * @param said - why, for the SC
 * @returns the MCP envelope carrying it
 */
export function notCreated(answer: object, said: PlainText = CALL_NEEDS_CHANGE): McpTextResult {
    return asText({ created: false, ...answer }, said);
}

/**
 * Wrap text that is already final — do NOT serialize it again.
 *
 * Use for prose (a confirm refusal, an error sentence the agent reads rather
 * than parses) and for JSON a caller has already stringified. Passing an object
 * here would answer `[object Object]`, which is why the parameter is `string`.
 *
 * @param text - the exact text the agent receives
 * @param options - whether the call failed, and the sentence the SC then reads in the window
 * @returns the MCP envelope carrying it
 */
export function asRawText(text: string, options?: { isError?: true; said?: PlainText }): McpTextResult {
    const result: McpTextResult = { content: [{ type: 'text' as const, text }] };
    // Explicit rather than inferred: this takes a STRING, so there is no `success`
    // field to read. The caller knows whether the call failed and has to say so.
    return options?.isError ? withSaid({ ...result, isError: true }, options.said) : result;
}

/**
 * A prose answer whose refusals and failures start "Error: " — the convention the
 * Commerce tools share — marked `isError` when it is one, so a caller cannot read
 * a refusal as a result. AI-10, 2026-10-01: an expired sign-in answered as plain
 * text and a load script counted the write as done.
 *
 * @param text - the refusal, error line, or the answer itself
 * @returns the MCP text result, with isError when the text starts "Error: "
 */
export function asRawTextMarkingErrors(text: string): McpTextResult {
    return text.startsWith('Error: ') ? asRawText(text, { isError: true }) : asRawText(text);
}
