/**
 * OperationProgressModal — what a long operation is doing, while it does it (PL-59).
 *
 * THE progress modal for any operation an SC starts with a button on a screen (rule R1
 * of `.rptc/complete/operation-progress/extension-wide.md`); a screen hosts this rather
 * than building its own. Titled "-ing verb + object". It shows the stage, the step
 * under it and how long the stage usually takes (the Storefront setup step's
 * `LoadingDisplay`, row for row), in one fixed height. While the operation runs it
 * ALWAYS offers "Run in background" (R8), which hands it to a VS Code progress
 * notification that keeps narrating it. A success closes it by itself, unless it carries a
 * warning (the SC must act), a note (the SC need only know; shown as a plain success) or a
 * next step, which wait to be read. A failure
 * stays: the reason, the Debug Logs where the full detail went, and Retry while a retry can help or
 * Fix with AI once it cannot (`progressFailureButtons`, PL-106).
 *
 * Its window keeps the height it opens at for every state but a clean success, which is a small
 * window of its own (`ProgressDialog`; owner, 2026-11-11, 2026-11-17 walk F222, and 2026-11-20). A question is its
 * title (`progressFrame`); an end names the thing in the title and draws the outcome in the body,
 * under a large mark (`ResultBody`).
 *
 * It also carries a QUESTION the work is paused on — an expired sign-in, a missing
 * prerequisite, a merge needing a decision — because a notification asking that
 * beside a modal waiting on it asks twice (owner, 2026-09-20). While it waits, the
 * dismiss affordance says Cancel: backgrounding a question would leave the work with
 * nothing left to answer it.
 *
 * Its host must register `getOperationProgress`, `backgroundOperation`,
 * `answerOperationPrompt`, `openDebugLogs` and `fixOperationWithAi` in the screen's handler
 * map; they are shared from `core/vscode/operationProgress`, `core/vscode/operationPrompt` and
 * `core/vscode/operationFixWithAi`.
 *
 * @module core/ui/components/feedback/OperationProgressModal
 */

import React, { useCallback, useRef } from 'react';
import {
    keepsRows,
    OperationProgressBody,
    progressEnding,
    progressFrame,
    type ProgressFrame,
    type RunOutcome,
} from '@/core/ui/components/feedback/OperationProgressBody';
import { failureButtons, shownFailure } from '@/core/ui/components/feedback/progressFailureButtons';
import { useFailureRetries, type ShownFailure } from '@/core/ui/components/feedback/retryOrFix';
import type { ModalStatus } from '@/core/ui/components/ui/Modal';
import { ProgressDialog, type ProgressAction } from '@/core/ui/components/ui/ProgressDialog';
import { useOperationProgress } from '@/core/ui/hooks/useOperationProgress';
import { promptAnswerLabels, promptCloseLabel } from '@/core/ui/utils/promptButtons';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { type PlainText } from '@/core/utils/plainText';
import type { OperationOffer, OperationProgressPayload, OperationPrompt } from '@/types/webviewPayloads';
import type { BackgroundOperationRequest } from '@/types/webviewRequests';

/** The operation a progress modal shows: which one, and what it is called. */
export interface ProgressModalOperation {
    /** What the operation's progress is keyed by. */
    id: string;
    /** "-ing verb + object": the modal's title, and the notification's on handover. */
    title: string;
    /**
     * What it acts on, the result's title once it ends ("Storefront", "My Luma"); the kind when it
     * acts on no one thing. The outcome under the result's mark is the result's title with this
     * taken out (`resultOutcome`; owner, 2026-11-17, walk F222).
     */
    thing: string;
    /**
     * What it acts on, as its own line under a short title rather than inside a long
     * one that wraps (release test, 2026-10-28). The notification joins the two.
     */
    subject?: string;
    /** The failure view's title: "Couldn't redeploy ERP integration". */
    failureTitle: PlainText;
    /** The success view's title: "ERP integration redeployed". */
    successTitle: PlainText;
    /** Which run this is; a new run starts the modal clean. */
    run: number;
    /** Reopened mid-run: ask where it is now, since earlier pushes were missed. */
    resume: boolean;
}

/** What to do next once the operation succeeds, offered on its success view. */
export interface ProgressModalNextStep {
    /**
     * One sentence under the success title, when the button alone does not say enough:
     * "Test ERP owns no products yet." None when the button says it all.
     */
    message?: string;
    /** The button that does it: "Open demo setup". */
    action: string;
    /** Runs after the modal closes. */
    onPress: () => void;
}

export interface OperationProgressModalProps {
    /** The operation being run, or `null` when the modal is closed. */
    operation: ProgressModalOperation | null;
    /** Run the same operation again. */
    onRetry: () => void;
    /** Close the modal; a running operation carries on. */
    onClose: () => void;
    /**
     * A next step to offer when the operation succeeds. With one, the success view says
     * what is left and waits for the SC instead of closing by itself.
     */
    next?: ProgressModalNextStep;
    /**
     * Turns a next step the RUN offered (`OperationProgressPayload.offer`, AB-74) into a
     * button. `next` wins when both are there: it is the screen's own.
     */
    offerStep?: (offer: OperationOffer) => ProgressModalNextStep | undefined;
}

/**
 * The dismiss label. A question cannot be put in the background — nothing would be
 * left to answer it — so dismissing it IS the answer, and it says Cancel. An
 * operation that has ENDED, either way, has nothing left to narrate.
 */
function closeLabelFor(ended: boolean, prompt: OperationPrompt | undefined): string {
    if (prompt) return promptCloseLabel(prompt);
    return ended ? 'Close' : 'Run in Background';
}

/**
 * The answers. The guard gives the one that continues the work first, and it is drawn last, as
 * the dialog rules have every main button. A "Cancel" among them is left out: the dismiss button
 * already says Cancel and answers the same way, as nothing chosen (two Cancels side by side,
 * 2026-10-23).
 */
function answerButtons(prompt: OperationPrompt, answer: (chosen: string) => void): ProgressAction[] {
    const main = prompt.destructive ? 'negative' : 'accent';
    const buttons = promptAnswerLabels(prompt).map((label, index): ProgressAction => ({
        label,
        variant: index === 0 ? main : 'secondary',
        onPress: () => answer(label),
    }));
    return buttons.reverse();
}

/** A success's next step, as its one button: the modal closes, then the step starts. */
function nextStepButtons(next: ProgressModalNextStep | undefined, onClose: () => void): ProgressAction[] {
    if (!next) return [];
    return [{ label: next.action, variant: 'accent', onPress: () => { onClose(); next.onPress(); } }];
}

/** The success view's next step: the screen's own, else the one the run offered (AB-74). */
function nextStepOf(
    progress: OperationProgressPayload | null | undefined,
    next: ProgressModalNextStep | undefined,
    offerStep: OperationProgressModalProps['offerStep'],
): ProgressModalNextStep | undefined {
    if (next) return next;
    return progress?.offer && offerStep ? offerStep(progress.offer) : undefined;
}

/** A success with no rows to keep and no list of what it changed: its result is small. */
function endedClean(progress: OperationProgressPayload | null | undefined, succeeded: boolean): boolean {
    return succeeded && !keepsRows(progress) && (progress?.changes ?? []).length === 0;
}

/** No question and no outcome yet: the work is under way. */
function isRunning(prompt: OperationProgressPayload['prompt'], failed: boolean, succeeded: boolean): boolean {
    return !prompt && !failed && !succeeded;
}

/** An end's buttons: the failure's (or the step it offered instead), then a success's next step. */
function endButtons(
    failure: ShownFailure | undefined,
    retry: () => void,
    failedOffer: ProgressModalNextStep | undefined,
    offering: ProgressModalNextStep | undefined,
    onClose: () => void,
): ProgressAction[] {
    const instead = failedOffer ? (): ProgressAction[] => nextStepButtons(failedOffer, onClose) : undefined;
    return [...failureButtons(failure, retry, instead), ...nextStepButtons(offering, onClose)];
}

/** A success can name itself ("No Changes to Save", walk F89) where the operation's title would not fit. */
function successTitleOf(progress: OperationProgressPayload | null | undefined, succeeded: boolean, fallback: PlainText): PlainText {
    return (succeeded && progress?.title) || fallback;
}

/** The title's icon: a question's. An end's status is the body's mark, under the thing (walk F222). */
function titleStatus(frame: ProgressFrame): { status?: ModalStatus } {
    return frame.outcome === undefined && frame.status ? { status: frame.status } : {};
}

/** How it ended, for the body: the mark and the outcome. None while it runs or asks. */
function endingOf(frame: ProgressFrame): { ending?: RunOutcome } {
    if (frame.outcome === undefined) return {};
    return { ending: frame.status ? { outcome: frame.outcome, status: frame.status } : { outcome: frame.outcome } };
}

/**
 * The subject's own line over the body: while it asks. While it runs the body draws it, around which
 * it levels the spinner; once it ends the title names the thing.
 */
function subjectLine(subject: string | undefined, running: boolean, frame: ProgressFrame): string | undefined {
    return running || frame.outcome !== undefined ? undefined : subject;
}

/** The progress modal for one operation. */
export function OperationProgressModal({
    operation,
    onRetry,
    onClose,
    next,
    offerStep,
}: OperationProgressModalProps): React.ReactElement {
    const progress = useOperationProgress(
        operation?.id ?? null,
        operation?.run ?? 0,
        operation?.resume ?? false,
    );
    const failed = progress?.state === 'failed';
    const succeeded = progress?.state === 'succeeded';
    // A question the work is paused on — a sign-in that expired, a prerequisite that
    // is missing, a merge that needs a decision. It takes the modal over, because the
    // modal is where the SC is looking, and a notification beside it asks twice
    // (owner, 2026-09-20: republishing Bodea showed both at once).
    const prompt = failed || succeeded ? undefined : progress?.prompt;
    const running = isRunning(prompt, failed, succeeded);

    // What the SC has typed into the question's fields, if it has any. A ref, not
    // state: every keystroke would otherwise re-render the modal around the field
    // being typed into, and nothing here renders from it — the buttons just send it.
    const typed = useRef<Record<string, string>>({});
    const onTyped = useCallback((values: Record<string, string>): void => {
        typed.current = values;
    }, []);
    const { retries, retry } = useFailureRetries(operation?.id, succeeded, onRetry);

    /** Hand an answer back to the work waiting on it, with anything typed. */
    const answer = useCallback(
        (chosen?: string): void => {
            if (operation) {
                webviewClient.postMessage('answerOperationPrompt', {
                    id: operation.id,
                    answer: chosen,
                    values: typed.current,
                });
            }
        },
        [operation],
    );

    // Closing a RUNNING operation hands it to a progress notification, so the SC keeps
    // seeing where it is (owner, 2026-09-19: the modal just vanished). A failed one
    // has nothing left to narrate. A question is the third case: backgrounding it
    // would leave the work waiting on an answer with nothing left to answer it, so
    // dismissing IS the answer, and the guard reads it as cancelled.
    // Show the result, then get out of the way (owner, 2026-09-20). Only a success:
    // a failure has a reason to read and a Retry to press, so it waits to be closed.
    //
    // Not the timed toast this repo removed three of on the same day — that was a
    // message that dismissed itself before anyone had read it, and was the ONLY
    // confirmation there was. This modal has been on screen for the whole run, and
    // the checkmark is its last beat.
    // A next step waits for the SC: closing by itself would take the offer away unread.
    // So does a warning (AB-26z): a fill whose prices were not published ended on a
    // green tick, and the reason reached only the Debug Logs. So does a note, which is
    // a sentence to read, not a warning to act on: the tick stays green.
    const offering = succeeded ? nextStepOf(progress, next, offerStep) : undefined;
    const failedOffer = failed ? nextStepOf(progress, undefined, offerStep) : undefined;
    const warning = succeeded ? progress?.warning : undefined;
    const note = succeeded ? progress?.note : undefined;
    // So does a list of what the run changed (2026-10-22): it is the result, to be read.
    const close = useCallback((): void => {
        if (prompt) {
            answer(prompt.dismiss);
            // A dismiss answer (Skip for Now) is an answer: the run goes on here (owner walk, 2026-11-16).
            if (prompt.dismiss) return;
        } else if (operation && !failed && !succeeded) {
            const request: BackgroundOperationRequest = {
                id: operation.id,
                title: operation.subject ? `${operation.title}: ${operation.subject}` : operation.title,
                // The notification ends in the window's own result titles (rule 21).
                doneTitle: operation.successTitle,
                failedTitle: operation.failureTitle,
            };
            webviewClient.postMessage('backgroundOperation', request);
        }
        onClose();
    }, [operation, failed, succeeded, prompt, answer, onClose]);

    // Nothing mounted while closed, not an empty DialogContainer: a screen hosts
    // this beside its own dialogs, and a container with no child still occupies
    // the dialog slot (two dismiss targets on the dashboard, 2026-09-19).
    if (!operation) return <></>;
    const frame = progressFrame({
        title: operation.title,
        thing: operation.thing,
        successTitle: successTitleOf(progress, succeeded, operation.successTitle),
        failureTitle: operation.failureTitle,
        prompt,
        failed,
        succeeded,
        ending: progressEnding(progress),
    });

    // The thing as the title, the outcome under its mark in the body (walk F222). A clean success,
    // with no rows or changes left to read, is a small window of its own (owner, 2026-11-20); any
    // other end stays in the run's window.
    const above = subjectLine(operation.subject, running, frame);
    return (
        <ProgressDialog
            isOpen
            endedClean={endedClean(progress, succeeded)}
            title={frame.title}
            {...titleStatus(frame)}
            closeLabel={closeLabelFor(failed || succeeded, prompt)}
            onClose={close}
            actions={
                prompt
                    ? answerButtons(prompt, answer)
                    : endButtons(shownFailure(progress, operation.failureTitle, retries), retry, failedOffer, offering, onClose)
            }
            stream={
                <>
                    {above ? <div className="modal-progress-subject">{above}</div> : null}
                    {/* The window keeps the height it opened at for every state (owner,
                        2026-11-11; `ProgressDialog`): a shorter result sits in the same box, a
                        longer one scrolls. */}
                    <OperationProgressBody
                        prompt={prompt}
                        failed={failed}
                        succeeded={succeeded}
                        successMessage={
                            [warning, note, offering?.message].filter(Boolean).join(' ') || undefined
                        }
                        progress={progress}
                        onTyped={onTyped}
                        subject={operation.subject}
                        {...endingOf(frame)}
                    />
                </>
            }
        />
    );
}
