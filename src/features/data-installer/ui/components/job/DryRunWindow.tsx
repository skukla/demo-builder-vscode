/**
 * A Dry Run's answer, its own small window (step 03, S4; decisions Phase 4, J2-4; rules 12, 14):
 * the datapack as the title, and under the mark "Dry Run Passed" with Back and Install, "Dry Run
 * Failed" with Back and Retry, or "Dry Run Found a Problem" with Back and Fix with AI (S5), the
 * install's ending buttons (walk F222). Fix with AI asks the
 * extension for the dry run it recorded, so the prompt never carries the window's text. Its one
 * sentence is the result's: the pass says nothing was written, a problem is the service's own reason.
 *
 * @module features/data-installer/ui/components/job/DryRunWindow
 */

import React from 'react';
import { INSTALL } from '../../../datapackWords';
import { datapackResultWords } from '../datapackResultWords';
import type { ResultContent } from '../importResult';
import { retryOrFix } from '@/core/ui/components/feedback/retryOrFix';
import type { ActionButton } from '@/core/ui/components/ui/Modal';
import { ResultWindow } from '@/core/ui/components/ui/ResultDialog';
import { FIX_WITH_AI, FIX_WITH_AI_HINT } from '@/core/utils/fixWithAi';
import type { PlainText } from '@/core/utils/plainText';

export interface DryRunWindowProps {
    result: ResultContent;
    onBack: () => void;
    onInstall: () => void;
    onRetry: () => void;
    /** Fix with AI on a problem: opens the SC's AI on the recorded dry run. */
    onFix: () => void;
    onClose: () => void;
    /** Fix with AI had nothing to fix: the extension's refusal, on the problem line (step-07 P5). */
    problem?: PlainText;
}

type MainActions = Pick<DryRunWindowProps, 'onInstall' | 'onRetry' | 'onFix'>;

/**
 * The answer's main button, last: Install on a pass, Fix with AI on a problem, and on a failure Retry
 * while a retry can help, then Fix with AI on the failure's words, since a failed dry run recorded
 * nothing for the problem's Fix with AI to read (`action`, from `failedButtonLabel`; PL-106).
 */
function mainButton(result: ResultContent, { onInstall, onRetry, onFix }: MainActions): ActionButton[] {
    if (result.variant === 'success')
        return [{ label: INSTALL, variant: 'accent', onPress: onInstall }];
    if (result.variant === 'error') {
        const failure = { failureTitle: result.title, reason: result.message, retries: 0, retryable: result.action !== 'fix' };
        return [{ ...retryOrFix(failure, onRetry), variant: 'accent' }];
    }
    return [{ label: FIX_WITH_AI, variant: 'accent', onPress: onFix, hint: FIX_WITH_AI_HINT }];
}

export function DryRunWindow({
    result,
    onBack,
    onInstall,
    onRetry,
    onFix,
    onClose,
    problem,
}: DryRunWindowProps): React.ReactElement {
    return (
        <ResultWindow
            {...datapackResultWords(result)}
            actionButtons={[
                { label: 'Back', variant: 'secondary', onPress: onBack },
                ...mainButton(result, { onInstall, onRetry, onFix }),
            ]}
            onClose={onClose}
        >
            {problem ? <p className="dialog-problem text-notice">{problem}</p> : null}
        </ResultWindow>
    );
}
