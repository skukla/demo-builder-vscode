/**
 * AI Surface Handlers
 *
 * Handler map for the standalone AI webview. Owns the AI-related message
 * routes plus the verify/regenerate handler implementations — the standalone
 * AI surface wires these up directly via `dispatchHandler`. The prompt CRUD
 * half lives in `aiPromptHandlers.ts` (extracted for the 500-line handler
 * cap) and is re-exported here so import sites are unchanged.
 *
 * @module features/dashboard/handlers/aiHandlers
 */

import * as path from 'path';
import * as vscode from 'vscode';
import {
    handleCopyAiPrompt,
    handleDeleteAiPrompt,
    handleListAiPrompts,
    handleSaveAiPrompt,
} from './aiPromptHandlers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { reportPhase } from '@/core/utils/agentPhaseChannel';
import { AI_FILES_OPERATION_ID } from '@/core/utils/operationIds';
import { plain } from '@/core/utils/plainText';
import { stageLine } from '@/core/utils/stageLine';
import { sanitizeErrorForLogging } from '@/core/validation/SensitiveDataRedactor';
import { pushOperationProgress } from '@/core/vscode/operationProgress';
import { verifyAiSetup, type AiVerificationResult } from '@/features/ai/aiSetupVerifier';
import { agentCliStatus } from '@/features/ai/engine/activeEngine';
import type { CommandProbe } from '@/features/ai/engine/agentCli';
import { clearMcpCache } from '@/features/ai/mcpInspector';
import { generateAIContextFiles } from '@/features/project-creation/services/aiBundle/aiBundleService';
import { applicableMcpPackages, installAiDefaultsMcpTools, readInstalledMcpPackages } from '@/features/project-creation/services/aiBundle/aiDefaultsInstaller';
import { projectNeedsAppBuilderTooling , gatedSkillReasons } from '@/features/project-creation/services/aiBundle/aiToolingGate';
import { SKILL_MCP_TOOL_DEPENDENCIES } from '@/types/ai';
import { ErrorCode } from '@/types/errorCodes';
import { defineHandlers, type HandlerContext, type HandlerResponse } from '@/types/handlers';
import type { CreationProgressPayload } from '@/types/webviewPayloads';

// Prompt CRUD moved to aiPromptHandlers.ts; these two are re-exported because
// call sites outside this module still reach them through here —
// `defaultPromptsSeeder` takes the key, `showPromptsPicker` takes the reader.
//
// The block listed eight names until 2026-08-26 and six of them were reached by
// nobody: the four handlers are imported ABOVE for the map (a re-export does not
// put a name in local scope, so that import is what the map actually uses), and
// `deleteAiPromptById` / `mergePromptsForRead` had no consumer at all. The
// comment claimed the block existed to keep import sites resolving, which had
// stopped being true.
export { GLOBAL_AI_PROMPTS_KEY, readMergedAiPrompts } from './aiPromptHandlers';

// ==========================================================
// Handlers
// ==========================================================

/**
 * The extension's command executor, as the agent CLI check asks it. Resolved
 * inside the call, so an executor that is not registered reads as "not installed"
 * rather than failing the verify. Shared with the on-open verify in
 * statusHandlers, so both paths feeding the AI badge ask the same thing (AI-4a).
 */
export const EXTENSION_COMMAND_PROBE: CommandProbe = {
    commandExists: (name) => ServiceLocator.getCommandExecutor().commandExists(name),
};

/**
 * Handle verify-ai-setup — run AI context file health checks.
 *
 * Reads projectPath from stateManager (not the webview payload) to prevent
 * a compromised webview from supplying an arbitrary filesystem path.
 */
export async function handleVerifyAiSetup(context: HandlerContext): Promise<HandlerResponse> {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND };
    }
    // extensionDistPath is always server-side (prevent webview-supplied path traversal)
    const extensionDistPath = path.join(context.context.extensionPath, 'dist');

    context.logger.info(`[AI Verify] Verifying AI setup: ${project.path}`);
    // Recorded hashes (ADR-013) let the inventory flag user-edited bundle files
    // (`editedFiles`). Absent on pre-ADR projects → no false "edited" flags.
    const result = await verifyAiSetup(project.path, extensionDistPath, project.aiFileHashes);
    logAiVerification(context, result);

    // Why a tool-driving skill is absent (opt-out vs missing install) — the
    // modal states the reason instead of silently omitting the skill.
    const gatedSkills = gatedSkillReasons(
        project,
        await readInstalledMcpPackages(project.path),
        SKILL_MCP_TOOL_DEPENDENCIES,
    );

    return {
        success: true,
        ...result,
        inventory: { ...result.inventory, gatedSkills },
        // Not a file check, so the verifier cannot answer it: the chat needs the
        // command-line tool, and the badge must not be green without it (AI-4a).
        agentCli: await agentCliStatus(EXTENSION_COMMAND_PROBE),
    };
}

/**
 * Surface the verification result on the established log channels. Observability
 * only — never throws, never alters the result. The per-MCP failure branch logs
 * the captured proxy stderr tail (`entry.error`), which is the decisive detail
 * when an MCP server fails to spawn.
 */
export function logAiVerification(context: HandlerContext, result: AiVerificationResult): void {
    const checksSummary = result.checks.map((c) => `${c.name}=${c.status}`).join(', ');
    context.debugLogger.debug(`[AI Verify] checks: ${checksSummary}`);

    // verifyAiSetup always populates inventory; guard anyway so this
    // observability-only helper can never throw and mask the real result.
    const inventory = result.inventory;
    if (!inventory) return;
    if (inventory.skillsError) {
        context.logger.warn(`[AI Verify] skills: inspection error: ${inventory.skillsError}`);
    } else {
        context.logger.info(`[AI Verify] skills: ${inventory.skills.length} found`);
    }

    for (const entry of inventory.mcps) {
        if (entry.status === 'ok') {
            context.debugLogger.debug(
                `[AI Verify] mcp ${entry.id}: ok (${entry.tools?.length ?? 0} tools)`,
            );
        } else {
            // Redact per line: `warn` bypasses the redactor, and a user-added
            // third-party server may echo a credential-bearing env to stderr on a
            // crash. Sanitize line-by-line (not the whole tail) because
            // sanitizeErrorForLogging keeps only the first line — mapping it over
            // each line preserves the multi-line socket/connect diagnostic.
            const safeError = (entry.error ?? '')
                .split('\n')
                .map((line) => sanitizeErrorForLogging(line))
                .join('\n');
            context.logger.warn(`[AI Verify] mcp ${entry.id}: ${entry.status}\n${safeError}`);
        }
    }
    if (inventory.mcpsError) {
        context.logger.warn(`[AI Verify] mcp inspection error: ${inventory.mcpsError}`);
    }

    const sessionSuffix = inventory.sessionMcpsError
        ? ` (error: ${inventory.sessionMcpsError})`
        : '';
    context.debugLogger.debug(
        `[AI Verify] session MCPs: ${inventory.sessionMcps.length}${sessionSuffix}`,
    );
}


/**
 * Handle openInClaude — dispatch Claude Code with optional prompt pre-fill.
 *
 * Thin pass-through to the `demoBuilder.openInClaude` command. In the
 * always-root home model that command launches the single home Chat at the
 * projects root (never a project subdir) — nothing anchors the workspace. This
 * handler simply forwards the (optional) prompt.
 */
export async function handleOpenInClaude(
    _context: HandlerContext,
    payload?: { prompt?: string },
): Promise<HandlerResponse> {
    const prompt = payload?.prompt;
    if (prompt) {
        await vscode.commands.executeCommand('demoBuilder.openInClaude', { prompt });
    } else {
        await vscode.commands.executeCommand('demoBuilder.openInClaude');
    }
    return { success: true };
}

/**
 * Handle regenerate-ai-files — re-generate AI context files for the project.
 *
 * For EDS projects this also runs the storefront install pipeline before
 * rewriting context files. That step (a) ensures the storefront's package.json
 * declares every ai-defaults MCP package as a devDep and (b) runs `npm install`
 * so they actually exist on disk under the storefront's node_modules. Without
 * it, projects created before a given MCP was added to ai-defaults.json end up
 * with a `.mcp.json` that references files that aren't there — the case that
 * surfaced as "playwright · MCP error -32000: Connection closed" in the
 * dashboard's AI Capabilities modal.
 *
 * Order is load-bearing: install runs first so the path `mcpConfigWriter`
 * later resolves to (under the storefront) is guaranteed to exist by the time
 * any verify re-spawns. Headless projects skip the install step entirely —
 * they have no storefront and the MCP entries that need it aren't wired.
 *
 * Clears the MCP inspector cache on success so the next verify re-spawns and
 * the modal flips from a stale failure to fresh inventory.
 */
export async function handleRegenerateAiFiles(context: HandlerContext): Promise<HandlerResponse> {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND };
    }

    context.logger.info('[AI Verify] Regenerating AI files');

    // Reuse the wizard's `creationProgress` channel so the AI Capabilities modal
    // can render per-step LoadingDisplay instead of a static spinner. Steps:
    //   1. Downloading AI tool packages        (App Builder-adjacent projects — the long pole)
    //   2. Writing AGENTS.md                   ┐
    //   3. Writing MCP configuration           │ emitted from generateAIContextFiles
    //   4. Writing skills                      ┘ via the onProgress tracker below
    //   5. Finalizing                          (clearMcpCache)
    const needsAiTooling = projectNeedsAppBuilderTooling(project);
    const totalSteps = needsAiTooling ? 5 : 4;
    let stepNumber = 0;
    const emit = (currentOperation: string, message?: string): void => {
        stepNumber++;
        const progress = Math.round((stepNumber / totalSteps) * 100);
        const payload: CreationProgressPayload = {
            currentOperation,
            progress,
            message: message ?? '',
            logs: [],
        };
        void context.sendMessage('creationProgress', payload);
        // ...and to an AGENT, which has no panel to send to: without this a
        // regenerate said its name and then nothing for a minute (PL-59 R3).
        reportPhase(stageLine(currentOperation, { index: stepNumber, total: totalSteps }));
        // The same step on the shared channel, so closing the AI Capabilities
        // modal can hand the run to a notification that keeps narrating
        // (PL-59 R8). The modal's own per-step view is unchanged.
        void pushOperationProgress({
            id: AI_FILES_OPERATION_ID,
            state: 'running',
            stage: currentOperation,
            step: message,
            position: { index: stepNumber, total: totalSteps },
        });
    };

    if (needsAiTooling) {
        // Name the ACTUAL packages so the long step says what it downloads
        // (requirement 5 of the tiered-refresh feature).
        const packages = applicableMcpPackages(project);
        // No duration claim — the first install is minutes, later runs are
        // seconds, and npm's own streamed lines are the honest signal.
        emit('Downloading AI tool packages', `Fetching ${packages.join(', ')}`);
        // MCP tools install into the per-project isolated dir (keyed to
        // project.path), decoupled from the storefront manifest.
        const installResult = await installAiDefaultsMcpTools(
            project.path,
            project,
            ServiceLocator.getCommandExecutor(),
            (line) => emit('Downloading AI tool packages', line),
            // Warnings to the visible channel, the full output to the debug one.
            // npm exits 0 on a warning, so before this an EBADENGINE reached
            // neither — see the installer.
            {
                debug: (m: string) => context.debugLogger.debug(m),
                warn: (m: string) => context.logger.warn(m),
            },
        );
        if (!installResult.success) {
            // The screen gets the sentence; the installer's own words go to the log (PL-124).
            context.logger.warn(`[AI Verify] AI tool install failed: ${installResult.error ?? 'unknown error'}`);
            return { success: false, error: plain("Couldn't install the AI tool packages.") };
        }
    }

    // Use server-side project.path — do not accept a webview-supplied path override.
    // Pass an onProgress tracker so the three writer steps surface in the same
    // creationProgress channel.
    let generated;
    try {
        generated = await generateAIContextFiles(
            project.path,
            project,
            context.context.extensionPath,
            (currentOperation: string, _progress: number, message?: string) =>
                emit(currentOperation, message),
        );
    } catch (err) {
        // Best-effort: hashes for files that DID land were assigned to
        // `project` before the throw — persist them, or every later refresh
        // misreads those files as user-edited (Phase-4 review finding).
        try {
            await context.stateManager.saveProjectConfigOnly(project);
        } catch (saveErr) {
            context.logger.warn(
                `[AI Verify] Could not persist landed hashes after a failed regenerate: ` +
                    (saveErr instanceof Error ? saveErr.message : String(saveErr)),
            );
        }
        throw err;
    }

    const skills = generated?.skills ?? [];
    context.logger.info(
        `[AI Verify] Regenerated ${skills.length} skill files: ${skills.join(', ')}`,
    );

    // ADR-013: a skipped file is an event, not silence — user-edited bundle
    // files were kept, and both the response and the log say which.
    const skippedFiles = generated?.report?.skipped ?? [];
    const removedFiles = generated?.report?.removed ?? [];
    if (skippedFiles.length > 0) {
        context.logger.info(
            `[AI Verify] Kept ${skippedFiles.length} user-edited file(s) (skipped): ` +
                skippedFiles.join(', '),
        );
    }

    // Persist the freshness stamp. generateAIContextFiles set
    // project.aiContextVersion = AI_CONTEXT_VERSION on the passed object; without
    // this save the manifest keeps the old stamp, so the activation sweep
    // re-refreshes the bundle on every start and the freshness log reports
    // perpetual staleness (both the dashboard button and the on-open heal use
    // this path). saveProjectConfigOnly writes the manifest without touching
    // currentProject or firing change events.
    await context.stateManager.saveProjectConfigOnly(project);

    emit('Finalizing', 'Refreshing AI capability inventory');
    // The .mcp.json may now point at newly-installed binaries (or the same
    // binaries via storefront-anchored absolute paths). Drop the inspector
    // cache so the next verify re-spawns from a clean slate.
    clearMcpCache();

    // Ends the run on the shared channel: a modal closes, a backgrounded run ends in
    // its result's words, "AI Files Regenerated" (PL-59 R6; `operationBackgroundNotice`).
    await pushOperationProgress({ id: AI_FILES_OPERATION_ID, state: 'succeeded' });
    return { success: true, skippedFiles, removedFiles };
}

// ==========================================================
// Handler Map
// ==========================================================

export const aiHandlers = defineHandlers({
    'verify-ai-setup': handleVerifyAiSetup,
    'regenerate-ai-files': handleRegenerateAiFiles,
    openInClaude: handleOpenInClaude,
    'save-ai-prompt': handleSaveAiPrompt,
    'delete-ai-prompt': handleDeleteAiPrompt,
    'list-ai-prompts': handleListAiPrompts,
    copyAiPrompt: handleCopyAiPrompt,
});
