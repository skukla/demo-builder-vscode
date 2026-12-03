/**
 * The requests behind the setup guide (AB-26x): mark a step, run the checks.
 *
 * The checklist itself arrives on the card model from the saved state
 * (`setupChecklist.ts`); these only change that state, and the extension's snapshot push
 * redraws the flyout. A hook rather than calls in the component: in the webviews the hooks
 * are the service layer (ADR-017).
 *
 * @module features/dashboard/ui/components/integrations/useSetupChecklist
 */

import { useCallback, useState } from 'react';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { webviewLogger } from '@/core/ui/utils/webviewLogger';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { SetupChecklistItem } from '@/types/appBuilderComponents';

type StepState = 'done' | 'dismissed' | 'open';

const log = webviewLogger('SetupGuide');

interface Answer {
    success?: boolean;
    error?: PlainText;
    data?: { items?: SetupChecklistItem[] };
}

/** A step a check run could not check, and why in an SC's words. */
export interface CheckFailure {
    stepId: string;
    reason: PlainText;
}

/**
 * Why a check request that threw could not answer. The client's own throw (its time limit,
 * a lost channel) says nothing an SC can act on, so this is the same short line whatever the
 * transport detail was: what is wrong and what to do. The extension may well have finished and
 * saved the check after the guide stopped waiting (2026-10-01), and pressing again reads that.
 * The detail goes to the webview logger; the extension's own log records what the check did.
 */
export const NO_ANSWER = plain('No answer in time. Press Check all steps to try again.');

/** Where a check run is: the step being checked, and how far along. */
export interface CheckProgress {
    stepId: string;
    /** 1-based: the step being checked now. */
    position: number;
    total: number;
}

export interface SetupChecklistActions {
    /** Mark one step done or dismissed, or open it again. */
    setStep: (stepId: string, state: StepState) => void;
    /**
     * Check the steps one at a time, in order, so each lands as it is checked. A step that
     * cannot be checked is recorded in `failures` and the run goes on to the next. Answers
     * the checklist as the last answered check saved it.
     */
    checkAll: (stepIds: string[]) => Promise<SetupChecklistItem[] | undefined>;
    /** The step being checked during a run, if one is running. */
    progress?: CheckProgress;
    /**
     * The run's steps not answered yet, the one being checked included: the list shows them
     * empty, so a run starts from nothing and fills in one step at a time (owner, 2026-11-03).
     */
    waiting?: ReadonlySet<string>;
    /** The steps the last run could not check. */
    failures: CheckFailure[];
    /**
     * Sign in to Commerce ahead of a check (the guide calls it as it opens), so the slow
     * credential read is done before the SC presses Check all steps.
     */
    prepare: () => void;
    /** That sign-in is still under way: a run waiting on it is connecting, not checking. */
    connecting: boolean;
    /** A request is in flight; the buttons wait. */
    busy: boolean;
    /** Why the last request failed, if it did. */
    error?: PlainText;
    /** The step that request was about. */
    errorStepId?: string;
}

/**
 * Where the guide's requests go: the three message names, and what every request carries
 * beside its step. An integration's steps go to its handlers with its id
 * ({@link integrationSetupTarget}); steps that are not an integration's name their own.
 */
export interface SetupRequestTarget {
    messages: {
        /** Mark one step done or dismissed, or open it again: `{ ...payload, stepId, state }`. */
        setStep: string;
        /** Check one step: `{ ...payload, stepId }`, answering the saved checklist. */
        check: string;
        /** Sign in ahead of the checks: `payload` alone. */
        prepare: string;
    };
    /** Carried by every request, the step's fields added to it. */
    payload: Readonly<Record<string, unknown>>;
}

/**
 * An integration's setup requests: its handlers, with its id.
 *
 * @param componentId - the integration whose checklist this is
 * @returns the target its guide sends to
 */
export function integrationSetupTarget(componentId: string): SetupRequestTarget {
    return {
        messages: { setStep: 'setSetupStep', check: 'checkSetupSteps', prepare: 'prepareSetupChecks' },
        payload: { id: componentId },
    };
}

/**
 * @param target - where the requests go; held stable across renders by the caller (a hook
 *   dependency)
 * @returns the actions, whether one is running, and how far a check run is
 */
export function useSetupChecklist(target: SetupRequestTarget): SetupChecklistActions {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<PlainText>();
    const [errorStepId, setErrorStepId] = useState<string>();

    const run = useCallback(async (type: string, payload: Record<string, unknown>) => {
        setBusy(true);
        setError(undefined);
        try {
            // Typed on the envelope: a refusal RETURNS { success: false } rather than throwing.
            const answer = await webviewClient.request<Answer>(type, payload);
            if (answer?.success === false) setError(answer.error ?? plain('The request failed.'));
        } catch (thrown) {
            // The client's own throw is a transport detail; the SC gets a sentence.
            log.warn(`${type} did not answer`, thrown);
            setError(plain('No answer in time. Try again.'));
        } finally {
            setBusy(false);
        }
    }, []);

    const setStep = useCallback(
        (stepId: string, state: StepState) => {
            setErrorStepId(stepId);
            void run(target.messages.setStep, { ...target.payload, stepId, state });
        },
        [target, run],
    );
    const [progress, setProgress] = useState<CheckProgress>();
    const [failures, setFailures] = useState<CheckFailure[]>([]);
    const [waiting, setWaiting] = useState<ReadonlySet<string>>();
    const checkAll = useCallback(
        async (stepIds: string[]): Promise<SetupChecklistItem[] | undefined> => {
            setBusy(true);
            setError(undefined);
            setFailures([]);
            const failed: CheckFailure[] = [];
            let items: SetupChecklistItem[] | undefined;
            const left = new Set(stepIds);
            setWaiting(new Set(left));
            for (const [index, stepId] of stepIds.entries()) {
                setProgress({ stepId, position: index + 1, total: stepIds.length });
                const answer = await checkOne(target, stepId);
                if ('reason' in answer) failed.push({ stepId, reason: answer.reason });
                else items = answer.items ?? items;
                left.delete(stepId);
                setWaiting(new Set(left));
            }
            setFailures(failed);
            setWaiting(undefined);
            setProgress(undefined);
            setBusy(false);
            return items;
        },
        [target],
    );

    const [connecting, setConnecting] = useState(false);
    const prepare = useCallback(() => {
        setConnecting(true);
        // Its failure is not the SC's to read here: a check that cannot sign in says so.
        webviewClient
            .request(target.messages.prepare, { ...target.payload })
            .catch((thrown: unknown) => log.warn('sign-in ahead of the checks did not answer', thrown))
            .finally(() => setConnecting(false));
    }, [target]);

    return { setStep, checkAll, progress, waiting, failures, prepare, connecting, busy, error, errorStepId };
}

/**
 * One step's check: the checklist it saved, or why it could not be checked. A refusal
 * carries the handler's own sentence; a throw gets {@link NO_ANSWER}.
 */
async function checkOne(
    target: SetupRequestTarget,
    stepId: string,
): Promise<{ items?: SetupChecklistItem[] } | { reason: PlainText }> {
    try {
        const answer = await webviewClient.request<Answer>(target.messages.check, { ...target.payload, stepId });
        if (answer?.success === false) return { reason: answer.error ?? NO_ANSWER };
        return { items: answer?.data?.items };
    } catch (thrown) {
        log.warn(`check of ${stepId} did not answer`, thrown);
        return { reason: NO_ANSWER };
    }
}
