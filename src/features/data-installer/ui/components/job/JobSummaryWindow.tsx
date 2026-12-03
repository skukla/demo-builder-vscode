/**
 * An install's summary window (step 03, S4; the prototype's `SummaryWindow`): the check's wait,
 * then the type table, what installing puts in Commerce, with Review Records, Dry Run and Install
 * (decisions Phase 5, J2-1). A Dry Run waits in the same window. It waits in the small wait window until
 * the check has answered (`ready`), so it opens at the table's height and never grows (rules 12, 14).
 * No checkbox, no picker: the whole datapack goes to the project's own store.
 *
 * A switch asks over the same table (S6, decisions J2-3, J8-1): "Switch to Bodea?" with the warning
 * icon and a blue Switch, no opening line; an uninstall asks "Uninstall My Luma?" over what its
 * record lists, a red Uninstall, and Review Records with Removed and Kept (S7, J5-1; walk F151). The host hands in the frame's
 * buttons and problem line.
 *
 * Clear Demo Data asks over the same table (step 06, C2b; `j1-windows.tsx`): its lead names the
 * websites, its notices sit under the table, and it holds room for the problem line its Retry may
 * bring, so the window never grows.
 *
 * @module features/data-installer/ui/components/job/JobSummaryWindow
 */

import React from 'react';
import { TypeTable } from '../typeSummary/TypeTable';
import type { TypeRow } from './installRows';
import { LeadText } from '@/core/ui/components/ui/LeadText';
import type { ActionButton, ModalStatus, ModalWait } from '@/core/ui/components/ui/Modal';
import { StepsWindow } from '@/core/ui/components/ui/StepsDialog';
import type { PlainText } from '@/core/utils/plainText';

export interface JobSummaryWindowProps {
    title: string;
    /** A switch's warning icon. */
    status?: ModalStatus;
    rows: readonly TypeRow[];
    /** What could not be read, as the problem line under the table says it. */
    problem?: PlainText;
    /** The check has answered: the table is known. */
    ready: boolean;
    waiting: ModalWait | false;
    /** Review Records: what installing puts in, or what an uninstall takes and keeps. */
    onReview?: () => void;
    /** Back, before Review Records: Clear Commerce Instance's summary goes back to its websites (C4). */
    onBack?: () => void;
    /** Dry Run and Install; or the question's one action. */
    actionButtons: ActionButton[];
    onClose: () => void;
    /** The opening sentence above the table: Clear's names its websites. */
    lead?: string;
    /** Notices under the table: Clear's warning and its datapack. */
    children?: React.ReactNode;
    /**
     * Hold room for the problem line though none shows yet: Clear's Retry and Open Commerce Admin
     * may bring one, and the window never grows (rule 14).
     */
    holdProblemRoom?: boolean;
}

/** Room for one problem line, drawn hidden: a no-break space keeps the line's height. */
const PROBLEM_ROOM = '\u00a0';

export function JobSummaryWindow({
    title,
    status,
    rows,
    problem,
    ready,
    waiting,
    onReview,
    onBack,
    actionButtons,
    onClose,
    lead,
    children,
    holdProblemRoom = false,
}: JobSummaryWindowProps): React.ReactElement {
    const body = (line: string | undefined): React.ReactElement => (
        <div className="clear-demo-body">
            {lead ? <LeadText>{lead}</LeadText> : null}
            {rows.length > 0 ? <TypeTable rows={rows} /> : null}
            {children}
            {line ? <p className="dialog-problem text-notice">{line}</p> : null}
        </div>
    );
    return (
        <StepsWindow
            title={title}
            {...(status ? { status } : {})}
            ready={ready}
            waiting={waiting}
            closeLabel="Cancel"
            startButtons={[
                ...(onBack ? [{ label: 'Back', variant: 'secondary' as const, onPress: onBack }] : []),
                ...(onReview ? [{ label: 'Review Records', variant: 'secondary' as const, onPress: onReview }] : []),
            ]}
            actionButtons={actionButtons}
            onClose={onClose}
            {...(holdProblemRoom && !problem ? { reserve: body(PROBLEM_ROOM) } : {})}
        >
            {body(problem)}
        </StepsWindow>
    );
}
