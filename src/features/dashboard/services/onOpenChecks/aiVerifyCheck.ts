/**
 * ai-verify on-open check (P2: which MCP/skill failed and why).
 *
 * Moves the on-open AI setup verification off the hook's own `useEffect` and onto
 * the orchestrator, so AI health is one coordinated check rather than a separate
 * chain (and the servers spawn ONCE on open, not twice). It maps the verification
 * to a typed outcome that names the SPECIFIC failure — the failing server id and
 * reason — in both `message` and `data`, replacing the generic yellow badge whose
 * diagnostic only reached the logs.
 *
 * `data` always carries `{ checks, inventory }` so the webview keeps driving the
 * AI-Ready badge + the "View AI Capabilities" skills/MCP modal exactly as before;
 * the `status`/`message` add the coordinated, surfaced diagnostic on top.
 *
 * `verify` is injected (the real wiring is `verifyAiSetup(path, distPath)`), so
 * the check stays decoupled and unit-testable. Not `reRunnable` — the verify
 * spawns MCP servers, so it runs once per session (the on-demand re-verify after
 * Regenerate keeps using the `verify-ai-setup` request path).
 *
 * @module features/dashboard/services/onOpenChecks/aiVerifyCheck
 */

import type { CheckResult, OnOpenCheck, OnOpenCheckContext } from './types';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { AiCheckResult, AiVerificationResult } from '@/features/ai/aiSetupVerifier';
import type { AiInventory } from '@/types/ai';
import { CHECK_IDS } from '@/types/messages';

/** Payload the webview routes from a `checkResult{ai-verify}` (drives badge + modal). */
export interface AiVerifyCheckData {
    checks: AiCheckResult[];
    inventory: AiInventory;
    /** Whether Claude Code (the command-line tool) is installed (AI-4a). */
    agentCli?: { installed: boolean; name: string };
}

/**
 * Injected verify — the real wiring is
 * `verifyAiSetup(projectPath, extensionDistPath, recordedHashes)`.
 * `recordedHashes` is the project's ADR-013 `aiFileHashes` map; the check passes
 * it so the ON-OPEN inventory carries `editedFiles` ("kept your version" flags)
 * — without it, the flags would only appear after an explicit re-verify.
 */
export interface AiVerifyCheckDeps {
    verify: (
        projectPath: string,
        recordedHashes?: Record<string, string>,
    ) => Promise<AiVerificationResult>;
}

const FILE_CHECK_FAILED = plain('AI context files are missing or invalid — Regenerate AI files');
/** The agent's name comes with the answer — it is the engine the SC chose. */
const cliMissing = (name: string): PlainText =>
    plainLine`${plainName(name)} (the command-line tool) is not installed — the chat cannot start`;

/**
 * The first inventory inspector that failed, in our words. Its own words are in the log already:
 * the wired `verify` runs `logAiVerification` (`statusHandlers.ts`).
 */
function firstInventoryFailure(inventory: AiInventory): PlainText | undefined {
    if (inventory.mcpsError) return plain("The project's AI tools could not be read.");
    const badMcp = inventory.mcps?.find(m => m.status !== 'ok');
    if (badMcp) return plainLine`The AI tool ${plainName(badMcp.id)} did not answer.`;
    if (inventory.skillsError) return plain("The project's AI skills could not be read.");
    if (inventory.sessionMcpsError) return plain("The AI's own tools could not be read.");
    return undefined;
}

/** Build the ai-verify check. Pass `verifyAiSetup` bound to the extension dist path. */
export function createAiVerifyCheck(deps: AiVerifyCheckDeps): OnOpenCheck {
    return {
        id: CHECK_IDS.AI_VERIFY,
        mode: 'background',
        async run(ctx: OnOpenCheckContext): Promise<CheckResult<AiVerifyCheckData>> {
            const { project } = ctx;

            const result = await deps.verify(project.path, project.aiFileHashes);
            // Always carry the full result so the badge + modal render unchanged.
            const data: AiVerifyCheckData = {
                checks: result.checks,
                inventory: result.inventory,
                ...(result.agentCli ? { agentCli: result.agentCli } : {}),
            };

            // A failed file-presence check is a hard "broken" — files missing/invalid.
            if (result.checks.some(c => c.status !== 'ok')) {
                return { status: 'error', message: FILE_CHECK_FAILED, data };
            }

            if (result.agentCli?.installed === false) {
                return { status: 'warning', message: cliMissing(result.agentCli.name), data };
            }

            // Files OK but an inventory inspector failed — surface WHICH (P2).
            const failure = firstInventoryFailure(result.inventory);
            if (failure) return { status: 'warning', message: failure, data };

            return { status: 'ok', data };
        },
    };
}
