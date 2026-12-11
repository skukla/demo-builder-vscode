/**
 * Fix with AI on a failure (PL-106): open the SC's AI on what failed.
 *
 * A failure offers it in place of Retry once a retry cannot help (`failedButtonLabel`,
 * `retryOrFix`): the progress window, the wizard's pickers and steps, the API lists and the data
 * installer. Every handler map behind those screens registers this message; the rule check
 * `retry-only-when-it-can-help.test.ts` holds the ones beside `openDebugLogs` to it.
 *
 * The engine is not chosen here: the Chat command (`demoBuilder.openInClaude`) reads the SC's
 * setting and opens Copilot or Claude Code, as creation's pause does.
 *
 * @module core/vscode/operationFixWithAi
 */

import * as vscode from 'vscode';
import { operationFixPrompt } from '@/core/utils/fixWithAi';
import { COULDNT_TELL, plain } from '@/core/utils/plainText';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerResponse, MessageHandler } from '@/types/handlers';
import type { FixOperationWithAiRequest } from '@/types/webviewRequests';

/** Longest title the window gives: a title, never prose. */
const MAX_TITLE = 200;
/** Longest reason taken into the prompt; a longer one is cut, never refused (the window ignores a refusal). */
const MAX_REASON = 2000;

/** A title the window gave: present, and no longer than a title. */
function titleOf(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() && value.length <= MAX_TITLE ? value : undefined;
}

/** The reason the window gave, cut to fit the prompt; with none, that Demo Builder could not tell. */
function reasonOf(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) return COULDNT_TELL;
    return value.length <= MAX_REASON ? value : `${value.slice(0, MAX_REASON)}…`;
}

/**
 * Handle `fixOperationWithAi`: open the SC's AI on a failed run, in a new chat.
 *
 * @param context - the screen's context, for the log line
 * @param payload - the window's failure title, and its reason when it has one
 * @returns whether the chat was asked to open
 */
export const handleFixOperationWithAi: MessageHandler<Partial<FixOperationWithAiRequest>> = async (
    context,
    payload,
): Promise<HandlerResponse> => {
    const failureTitle = titleOf(payload?.failureTitle);
    if (!failureTitle) {
        return {
            success: false,
            error: plain('A failure title is required.'),
            code: ErrorCode.INVALID_OPERATION,
        };
    }
    // The reason only feeds the prompt: it is never an answer's error nor drawn on a screen.
    const prompt = operationFixPrompt(failureTitle, reasonOf(payload?.reason));
    await vscode.commands.executeCommand('demoBuilder.openInClaude', { prompt, fresh: true });
    context.logger.info(`[Operation] Opened Fix with AI on "${failureTitle}"`);
    return { success: true };
};
