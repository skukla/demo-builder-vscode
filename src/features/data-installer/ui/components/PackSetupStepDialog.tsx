/**
 * The pack's one Admin step (datapack-engine step 12), in a dialog drawn as the demo setup guide
 * draws a step (owner, 2026-10-30: the side panel's warning box and facts table were too noisy;
 * "it should look like the instructions the ERP integration's setup guide gives"). The same
 * pieces: the step's title over the house banner for where it stands (`SetupStepHeader`), then
 * Where as breadcrumbs, the value to copy and Why (`SetupStepFacts`). Its two buttons sit in the
 * Guide with actions (`GuideDialog`, owner 2026-11-11): the step is drawn whole and its own two
 * buttons sit under it, Open Admin and Check; the window keeps the height it opened at.
 *
 * The banner says what the Check found, and shows the spinner while one runs (owner, 2026-10-31: the
 * banner is the only thing a Check changes, so it is where the waiting shows). Still open: Not set
 * up, with what the store uses now. Done:
 * the green check mark. Could not check: why, in the handler's words, or that no answer came back.
 * A done step offers no Check: there is nothing left to settle.
 *
 * Not the guide's own `SetupGuideModal`: that is a whole checklist (a step list down the left,
 * Apply and Undo, Check all steps), bound to an integration's card model. This is one step.
 *
 * @module features/data-installer/ui/components/PackSetupStepDialog
 */

import React from 'react';
import { GuideDialog } from '@/core/ui/components/ui/GuideDialog';
import type { ActionButton } from '@/core/ui/components/ui/Modal';
import { SetupStepFacts } from '@/core/ui/components/ui/SetupStepFacts';
import { STATUS_COPY, SetupStepHeader, type StepStatusView, savedStepStatus } from '@/core/ui/components/ui/SetupStepHeader';
import type { PlainText } from '@/core/utils/plainText';
import type { SetupChecklistItem } from '@/types/appBuilderComponents';

export interface PackSetupStepDialogProps {
    item: SetupChecklistItem;
    /** A Check is running. */
    checking: boolean;
    /** Why the last Check could not answer, in the SC's words; it decides the banner while shown. */
    failure?: PlainText;
    onCheck: () => void;
    /** The Admin is being opened: the browser takes a few seconds to start. */
    openingAdmin?: boolean;
    onOpenAdmin: () => void;
    onClose: () => void;
}

/**
 * Where the step stands: a Check that could not answer says so; otherwise the saved step decides.
 * Done says what the Check found ("… now shows the categories under ZZ Root DB12."), as the side
 * panel does, not the guide's "Already set up in the store.", which read oddly right after the SC
 * did it (owner, 2026-10-31).
 */
function statusOf(item: SetupChecklistItem, failure: PlainText | undefined): StepStatusView {
    if (failure) return { label: STATUS_COPY.unknown, tone: 'warning', line: failure };
    const saved = savedStepStatus(item);
    return item.state === 'done' && item.note ? { ...saved, line: item.note } : saved;
}

/** Open Admin and Check while the step is open; nothing but Close once it is done. */
function footer({ item, checking, onCheck, openingAdmin, onOpenAdmin }: PackSetupStepDialogProps): ActionButton[] {
    if (item.state === 'done') return [];
    return [
        { label: 'Open Admin', variant: 'secondary', onPress: onOpenAdmin, isPending: openingAdmin },
        // The banner shows the spinner while a Check runs, so the button only stops taking presses.
        { label: 'Check', variant: 'accent', onPress: onCheck, isDisabled: checking },
    ];
}

export function PackSetupStepDialog(props: PackSetupStepDialogProps): React.JSX.Element {
    const { item, checking, failure, onClose } = props;
    // While a Check runs, the last one's failure is not where the step stands any more.
    const status = statusOf(item, checking ? undefined : failure);
    return (
        // The step's own title is the dialog's: "One step in the Admin" over it was a second
        // heading saying the same (owner, 2026-10-31). "Done" (one line) after "Not set up" (two)
        // does not shrink the window: it keeps the height it opened at (owner, 2026-11-11).
        <GuideDialog
            isOpen
            title={item.title}
            onClose={onClose}
            steps={[{
                label: item.id,
                actions: footer(props),
                drawn: (
                    <div className="setup-guide-step" data-testid="pack-setup-step-dialog">
                        <SetupStepHeader item={item} status={status} busy={checking} hideTitle />
                        <SetupStepFacts item={item} />
                    </div>
                ),
            }]}
        />
    );
}
