/**
 * The prompt library's handlers: list, save, delete and copy the SC's saved AI prompts.
 *
 * One list, for every project and with none open (AI-85); `core/state/aiPromptStore.ts` keeps it.
 * The library, the prompts picker and the agent's `list_ai_prompts`, `save_ai_prompt` and
 * `delete_ai_prompt` all come through here. The open project decides one thing: whether the
 * storefront-only prompts show.
 *
 * @module features/dashboard/handlers/aiPromptHandlers
 */

import * as vscode from 'vscode';
import { readAiPrompts, writeAiPrompts } from '@/core/state/aiPromptStore';
import { plain } from '@/core/utils/plainText';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';
import { DRAFT_BLOCK_EXAMPLES_PROMPT } from '@/features/dashboard/services/draftBlockExamplesPrompt';
import type { AiPrompt, Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import { isEdsProject } from '@/types/typeGuards';

/** Seeded prompts that mean something only on an EDS storefront project (EDS-71 step 4c). */
const STOREFRONT_ONLY_PROMPT_IDS: ReadonlySet<string> = new Set([DRAFT_BLOCK_EXAMPLES_PROMPT.id]);

/** The prompts as every list shows them: the pinned first, then in the order they were saved. */
function shown(prompts: AiPrompt[], project: Project | undefined): AiPrompt[] {
    const here = isEdsProject(project) ? prompts : prompts.filter((p) => !STOREFRONT_ONLY_PROMPT_IDS.has(p.id));
    return [...here.filter((p) => p.pinned), ...here.filter((p) => !p.pinned)];
}

/**
 * The SC's prompts, for a list.
 *
 * @param context - the part of a handler context this reads
 * @param project - the open project, if there is one
 * @returns the prompts that can be used here, the pinned first
 */
export function listAiPrompts(context: Pick<HandlerContext, 'context'>, project: Project | undefined): AiPrompt[] {
    return shown(readAiPrompts(context.context.globalState), project);
}

/** Put the changed list back, and answer it as the list shows it. */
async function saved(context: HandlerContext, prompts: AiPrompt[]): Promise<AiPrompt[]> {
    await writeAiPrompts(context.context.globalState, prompts);
    return shown(prompts, await context.stateManager.getCurrentProject());
}

/** Guards against missing fields and empty values. `pinned` is optional. */
function isValidPromptPayload(prompt: unknown): prompt is AiPrompt {
    if (!prompt || typeof prompt !== 'object') return false;
    const p = prompt as Partial<AiPrompt>;
    return (
        typeof p.id === 'string' &&
        p.id.length > 0 &&
        typeof p.title === 'string' &&
        p.title.trim().length > 0 &&
        typeof p.prompt === 'string' &&
        p.prompt.trim().length > 0
    );
}

/**
 * Handle save-ai-prompt: create a prompt, or change the one with its id.
 *
 * A change that says nothing about the pin keeps it: the edit form has only a title and the words.
 */
export async function handleSaveAiPrompt(
    context: HandlerContext,
    payload?: { prompt?: AiPrompt },
): Promise<HandlerResponse> {
    if (!payload || !isValidPromptPayload(payload.prompt)) {
        return { success: false, error: plain('Invalid prompt payload'), code: ErrorCode.CONFIG_INVALID };
    }
    const incoming = payload.prompt;
    const prompts = readAiPrompts(context.context.globalState);
    const before = prompts.find((p) => p.id === incoming.id);
    const pinned = incoming.pinned ?? before?.pinned;
    const prompt: AiPrompt = { ...incoming, ...(pinned === undefined ? {} : { pinned }) };
    const next = [...prompts];
    if (before) next[prompts.indexOf(before)] = prompt;
    else next.push(prompt);

    return {
        success: true,
        aiPrompts: await saved(context, next),
        // The tier-2 battery run measured an agent shell-hunting for a prompt FILE after a
        // successful save: there is none, and nothing said so.
        verify:
            'Confirmed: the returned aiPrompts list includes the saved prompt. Prompts are kept by the ' +
            'extension, for every project, not in files. Check with list_ai_prompts, never the filesystem.',
    };
}

/** Handle delete-ai-prompt. */
export async function handleDeleteAiPrompt(
    context: HandlerContext,
    payload?: { promptId?: string },
): Promise<HandlerResponse> {
    const promptId = payload?.promptId;
    if (typeof promptId !== 'string' || promptId.length === 0) {
        return { success: false, error: plain('Choose the prompt to delete.'), agentDetail: 'Invalid promptId', code: ErrorCode.CONFIG_INVALID };
    }
    const prompts = readAiPrompts(context.context.globalState);
    return { success: true, aiPrompts: await saved(context, prompts.filter((p) => p.id !== promptId)) };
}

/** Handle list-ai-prompts. */
export async function handleListAiPrompts(context: HandlerContext): Promise<HandlerResponse> {
    return { success: true, aiPrompts: listAiPrompts(context, await context.stateManager.getCurrentProject()) };
}

/**
 * Handle copyAiPrompt — copy a prompt body to the system clipboard.
 *
 * Surface-agnostic (works whether the user is on extension or terminal). The
 * intended workflow is "load a session in the Claude Code sessions browser →
 * copy prompt → paste into the chat input" — a one-extra-click affordance for
 * continuing an existing session that the URI handler can't do natively.
 *
 * Logs the prompt NAME only — never the body — to keep prompt content out of
 * the debug log channel (prompts can contain sensitive context).
 */
export async function handleCopyAiPrompt(
    context: HandlerContext,
    payload?: { prompt?: string; name?: string },
): Promise<HandlerResponse> {
    const prompt = payload?.prompt;
    if (typeof prompt !== 'string' || prompt.length === 0) {
        return { success: false, error: plain('Invalid prompt payload'), code: ErrorCode.CONFIG_INVALID };
    }
    await vscode.env.clipboard.writeText(prompt);
    // A success: a ✅ line that goes by itself (owner, 2026-10-15).
    showSuccessInStatusBar('Prompt copied to clipboard');
    const name = payload?.name ?? '';
    context.logger.info(`[handleCopyAiPrompt] prompt copied to clipboard (name=${name})`);
    return { success: true };
}
