/**
 * The progress of each operation an SC started from a button on a screen, pushed to
 * that screen's progress modal and held so the modal can ask again (PL-59).
 *
 * WHERE IT GOES. To the screen that started the operation: the request's own
 * `sendMessage` is recorded when the run begins, and a screen that reopens mid-run
 * takes over when it asks for the latest state. Not "whichever project screen is
 * open" — the projects list starts operations too, and it is not a project screen.
 *
 * Shared by every screen's handler map (dashboard, integrations, projects list), which
 * is why it lives in core: one feature may not import another.
 *
 * WHY IT IS HELD. A push reaches only a panel that is open at that moment. An SC who
 * chose "Run in background", reopened the panel, or clicked the tile again mid-deploy
 * would otherwise see nothing until the next step happened to fire — which, for a
 * one-minute `aio app deploy`, reads as a frozen screen. The latest payload per id is
 * the answer to "where is it now?".
 *
 * A successful run is forgotten: the modal shows the result until closed and the tile holds
 * the result. A failure is kept until the next run of that integration starts, so a
 * modal reopened after "Run in background" still shows the reason.
 *
 * @module core/vscode/operationProgress
 */

import * as vscode from 'vscode';
import {
    closeBackgroundNotice,
    forwardToBackgroundNotice,
    openBackgroundNotice,
} from './operationBackgroundNotice';
import { retryableFrom } from '@/core/utils/fixWithAi';
import { COULDNT_TELL, plain } from '@/core/utils/plainText';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse, MessageHandler } from '@/types/handlers';
import { toError } from '@/types/typeGuards';
import type { OperationProgressPayload, OperationPrompt } from '@/types/webviewPayloads';
import type { BackgroundOperationRequest } from '@/types/webviewRequests';

/** How to reach the screen showing an operation's modal. */
type SendToScreen = HandlerContext['sendMessage'];

const latest = new Map<string, OperationProgressPayload>();
const screens = new Map<string, SendToScreen>();
/** When each running operation began: its first `running` push after the last end. */
const startedAt = new Map<string, number>();
/**
 * The question each operation waits on. A stage pushed while it waits carries it, so the screen
 * keeps showing it: the datapack job's status poller pushes every few seconds, and its first push
 * after the question took the question off the screen, leaving the install waiting on nobody
 * (walk F162, 2026-11-16).
 */
const openPrompts = new Map<string, OperationPrompt>();

/** The operation is waiting on this question until `releasePrompt`. */
export function holdPrompt(id: string, prompt: OperationPrompt): void {
    openPrompts.set(id, prompt);
}

/** The operation's question was answered or withdrawn: stage pushes no longer carry it. */
export function releasePrompt(id: string): void {
    openPrompts.delete(id);
}

/** A running stage with the open question on it, when one is open and the stage has none. */
function withOpenPrompt(payload: OperationProgressPayload): OperationProgressPayload {
    const prompt = openPrompts.get(payload.id);
    if (!prompt || payload.state !== 'running' || payload.prompt) return payload;
    return { ...payload, prompt };
}

/**
 * The payload with its run's timing: when it began on every push, and how long it
 * took on the last one. The modal's own clock times the STAGE and restarts with each,
 * so without this nothing could say how long a whole reset took (owner, 2026-10-16).
 */
function withTiming(payload: OperationProgressPayload): OperationProgressPayload {
    if (payload.state === 'running') {
        const began = startedAt.get(payload.id) ?? Date.now();
        startedAt.set(payload.id, began);
        return { ...payload, startedAt: began };
    }
    const began = startedAt.get(payload.id);
    startedAt.delete(payload.id);
    return began === undefined ? payload : { ...payload, startedAt: began, tookMs: Date.now() - began };
}

/**
 * Begin a modal-hosted run: from here on, this operation's progress goes to `send`.
 * `narrateOutcomeToModal` calls it for every modal request; a test that drives the
 * progress directly calls it too.
 */
export function startModalRun(id: string, send: SendToScreen): void {
    screens.set(id, send);
    // A new run: a start left by one that never sent its end must not time this one.
    startedAt.delete(id);
}

/**
 * The last thing pushed for an operation, so a question can take the modal over and
 * the stage underneath it be put back once the SC has answered.
 *
 * @param id - the operation
 * @returns its held progress, or undefined when nothing is held
 */
export function heldProgress(id: string): OperationProgressPayload | undefined {
    return latest.get(id);
}

/**
 * Record an operation's progress and push it to the screen showing its modal.
 *
 * @param payload - the operation's current state
 */
export async function pushOperationProgress(
    reported: OperationProgressPayload,
): Promise<void> {
    const payload = withOpenPrompt(withTiming(reported));
    if (payload.state === 'succeeded') {
        latest.delete(payload.id);
    } else {
        latest.set(payload.id, payload);
    }
    forwardToBackgroundNotice(payload);
    const send = screens.get(payload.id);
    // A screen closed mid-run cannot be reached; the held state answers it on reopen.
    // Never the operation's problem: a send that throws, synchronously or not, is
    // swallowed here rather than failing the work it reports on.
    try {
        await send?.('operationProgress', payload);
    } catch {
        // See above.
    }
}

/**
 * A failure's `retryable`, when its raw words say (PL-106); nothing when they do not.
 *
 * @param raw - the run's own words or what it threw
 */
export function retryOf(raw: unknown): { retryable?: boolean } {
    const retryable = retryableFrom(raw);
    return retryable === undefined ? {} : { retryable };
}

/**
 * Wrap an operation handler so the modal that started it always gets an end.
 *
 * The progress inside `withComponentProgress` covers the operation itself. It cannot
 * cover what a handler refuses BEFORE reaching it — an unknown id, an integration
 * already added, one not deployed yet — and a modal told nothing would sit on
 * "Starting" forever. So a modal-hosted run is marked running here, before the
 * handler does anything (which also replaces a previous run's failure, so a Retry
 * never shows the old reason), and when the handler returns or throws without having
 * sent an end, its own answer is sent as one.
 *
 * @param handler - the operation handler
 * @param idOf - the integration id this request acts on, as the webview named it
 * @returns the same handler, with the modal's end guaranteed
 */
export function narrateOutcomeToModal<P extends { progress?: 'modal' }>(
    handler: MessageHandler<P>,
    idOf: (payload: P) => string | undefined,
): MessageHandler<P> {
    return async (context, payload) => {
        const id = payload?.progress === 'modal' ? idOf(payload) : undefined;
        if (!id) return handler(context, payload);

        startModalRun(id, context.sendMessage);
        await pushOperationProgress({ id, state: 'running' });
        try {
            const result = await handler(context, payload);
            if (latest.get(id)?.state === 'running') {
                await pushOperationProgress(
                    result.success
                        ? { id, state: 'succeeded' }
                        : { id, state: 'failed', error: result.error || COULDNT_TELL, ...retryOf(result.agentDetail) },
                );
            }
            return result;
        } catch (error) {
            // The thrown text is for the logs, not the SC (PL-124).
            context.logger.error(`[Operation] ${id} stopped`, toError(error));
            await pushOperationProgress({
                id,
                state: 'failed',
                error: COULDNT_TELL,
                ...retryOf(error),
            });
            throw error;
        }
    };
}

/**
 * Where an operation's steps go, from its request: `'modal'` when the SC started it
 * from a button on a screen, otherwise the notification.
 */
export function progressSurfaceOf(payload?: { progress?: 'modal' }): 'modal' | undefined {
    return payload?.progress;
}

/**
 * Handle `getOperationProgress` — the latest progress for one operation, or `null`
 * when nothing is running or failed for it. Only a REOPENED modal asks, so this is
 * also where the modal takes the operation back from its notification, and where a
 * reopened screen becomes the one its further progress goes to.
 */
export const handleGetOperationProgress: MessageHandler<{ id?: string }> = async (
    context,
    payload,
): Promise<HandlerResponse> => {
    const id = payload?.id;
    if (!id) return { success: true, data: null };
    closeBackgroundNotice(id);
    if (latest.get(id)?.state === 'running') screens.set(id, context.sendMessage);
    return { success: true, data: latest.get(id) ?? null };
};

/** Longest title a background notice takes — the modal's own title, never prose. */
const MAX_TITLE = 200;

/** A title the window gave: present, and the length of a title, never prose. */
function titleOf<T extends string>(value: T | undefined): T | undefined {
    return typeof value === 'string' && value.trim() && value.length <= MAX_TITLE ? value : undefined;
}

/**
 * Handle `backgroundOperation` — the SC chose "Run in background": carry the
 * operation on in a progress notification, ending in the window's own result titles
 * (see operationBackgroundNotice). Nothing opens for an operation that has already ended.
 */
export const handleBackgroundOperation: MessageHandler<Partial<BackgroundOperationRequest>> = async (
    _context,
    payload,
): Promise<HandlerResponse> => {
    const id = payload?.id;
    const title = titleOf(payload?.title);
    const doneTitle = titleOf(payload?.doneTitle);
    const failedTitle = titleOf(payload?.failedTitle);
    if (!id || !title || !doneTitle || !failedTitle) {
        return {
            success: false,
            error: plain("An operation id, its title and its result's titles are required."),
            code: ErrorCode.INVALID_OPERATION,
        };
    }
    const warnedTitle = titleOf(payload?.warnedTitle);
    const current = latest.get(id);
    if (current?.state === 'running') {
        const titles = { doneTitle, failedTitle, ...(warnedTitle ? { warnedTitle } : {}) };
        openBackgroundNotice(title, titles, current, () => latest.get(id)?.state === 'running');
    }
    return { success: true };
};

/**
 * Handle `openDebugLogs` — show the Debug Logs channel, where an operation's full
 * detail goes. The progress modal's failure state offers it (PL-59), so every screen
 * that hosts the modal answers it; it lives with the modal's other messages.
 */
export const handleOpenDebugLogs: MessageHandler = async () => {
    await vscode.commands.executeCommand('demoBuilder.showDebugLogs');
    return { success: true };
};
