/**
 * A datapack job's window host (step 03, S4, S6 and S7): ONE `DialogContainer`, and in it the one window
 * the job's phase is on (`datapackJob.ts`), each a shared layout. It picks windows and nothing more:
 * the requests and the events they send are `useDatapackJob`'s, the bodies are each window's.
 *
 *   check, summary, dry wait → `JobSummaryWindow`   records → `RecordsWindow`
 *   dry result → `DryRunWindow`   Remove Everything's question → `addedWindow`   save question → `SaveFirstWindow` (core) over `SaveChangesBody`
 *   run, an end with a problem → `DatapackRunWindow`
 *   a clean end, a start that never ran, no instance → `JobResultWindow`
 *   Restore's check and question → `RestorePhase`; its save question → `RestoreSaveFirst`
 *   Update's check and summary → `UpdateSummary`; its records → `UpdateRecords`
 *
 * Serves a first install of a pack the project does not hold; a switch over the datapack it holds
 * ("Switch to Bodea?", then "Save Your Changes First?" when it has changes; decisions J2-3, J8-1),
 * which for another version of the held datapack keeps Install's words ("Install Bodea,
 * eds-compatible?", Install, "Installing ..."; walked by nobody yet, the plan's Q11); an uninstall
 * ("Uninstall My Luma?" over what its record lists, a red Uninstall, the same save question, and
 * its run as steps; J5-1, J5-2); a restore of the datapack the demo uses ("Restore My Luma" while
 * it checks, "Restore My Luma?" over unsaved edits, "My Luma Is Up to Date" when there is nothing to
 * do, else its run; S8, J4-2 to J4-4); and a job already running when it opened (Undo, an agent's),
 * titled by what that job is for (`jobWords`); and an update of the datapack the demo uses (step-07
 * U1, J9-2: "Update Luma" while it checks, the ticked table of what it writes, "Updating Luma", "Luma
 * Updated", or "Luma Is Up to Date"). Closing a job still running hands it to a progress notification, as every
 * progress window does: nothing is cancelled, since there is nothing to cancel with.
 *
 * The phases' windows are their own files: `SummaryPhase`, `RunPhase`, `ResultPhase` (with the
 * end buttons), `RestorePhase`, and `jobOpened` for what the window was opened for.
 *
 * @module features/data-installer/ui/components/job/DatapackJobWindow
 */

import { DialogContainer } from '@adobe/react-spectrum';
import React, { useState } from 'react';
import {
    INSTALL,
    jobWords,
    RESTORE,
    saveFirstLabel,
    UNINSTALL,
    withoutSavingLabel,
} from '../../../datapackWords';
import {
    KEEP_THESE,
    REMOVE_EVERYTHING,
    REMOVE_EVERYTHING_QUESTION,
    holderLine,
    holdersLead,
} from '../../../holderWords';
import { packLine } from '../../../packVersions';
import { useDatapackJob, type DatapackJob } from '../../hooks/useDatapackJob';
import { useRunColumns } from '../../hooks/useRunColumns';
import { useVersionTypes } from '../../hooks/useVersionTypes';
import type { ResultContent } from '../importResult';
import type { ClearRecordsShown } from '../typeSummary/TypeRail';
import { DryRunWindow } from './DryRunWindow';
import { type Opened, runningPurpose } from './jobOpened';
import { JobResultWindow } from './JobResultWindow';
import { RecordsWindow } from './RecordsWindow';
import { RestorePhase, RestoreSaveFirst } from './RestorePhase';
import { ResultPhase } from './ResultPhase';
import { type RunShape, RunPhase } from './RunPhase';
import { SaveChangesBody } from './SaveChangesBody';
import { SummaryPhase, summaryFrame } from './SummaryPhase';
import { type UpdatePicks, UpdateRecords, UpdateSummary, useUpdatePicks } from './UpdateSummary';
import { OperationQuestion } from '@/core/ui/components/feedback/OperationQuestion';
import { SaveFirstWindow } from '@/core/ui/components/feedback/SaveFirstWindow';
import { StepsWindow } from '@/core/ui/components/ui/StepsDialog';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { DATAPACK_OPERATION_ID } from '@/core/utils/operationIds';
import { plain } from '@/core/utils/plainText';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';
import type { OperationPrompt } from '@/types/webviewPayloads';
import type { BackgroundOperationRequest } from '@/types/webviewRequests';

export interface DatapackJobWindowProps {
    id: DatapackId;
    displayName: string;
    /** The data types the version holds, when the opener read them; else read here. */
    types?: string[];
    source?: DatapackStoreName;
    /** An install starts at its check; a job already running at its run. */
    startsAt: 'check' | 'run';
    /**
     * A switch over the datapack the project holds (S6): the SC's own datapacks' names; `Install`
     * when it is another version of the same datapack, which keeps Install's words.
     */
    switching?: { ownNames: string[]; verb?: 'Install' };
    /** An uninstall of the datapack the window opened on (S7): the SC's own datapacks' names. */
    uninstalling?: { ownNames: string[] };
    /** Restore on the datapack the demo uses (S8): its check, then its question or its run. */
    restoring?: true;
    /** Update of the datapack the demo uses (step-07 U1): its check, then what it writes, or its result. */
    updating?: true;
    onClose: () => void;
}

const NO_INSTANCE: ResultContent = {
    variant: 'warning',
    title: plain('No Commerce Instance'),
    message: plain('Connect Commerce on the project dashboard first.'),
};
const NO_RECORDS: Record<string, string[]> = {};
const NO_NAMES: string[] = [];
/** The question has no fields. */
const NOTHING_TYPED = (): void => undefined;

/** What the window was opened for. */
function openedAs(props: DatapackJobWindowProps): Opened {
    const { startsAt, switching, uninstalling, restoring, updating, displayName, id } = props;
    if (startsAt === 'run') return { kind: 'watch', verb: INSTALL, name: displayName };
    if (restoring) return { kind: 'restore', verb: RESTORE, name: displayName };
    if (updating) return { kind: 'update', verb: INSTALL, name: displayName };
    if (uninstalling) return { kind: 'uninstall', verb: UNINSTALL, name: displayName };
    if (switching?.verb) return { kind: 'switch', verb: INSTALL, name: packLine(displayName, id.version) };
    if (switching) return { kind: 'switch', verb: 'Switch', name: displayName };
    return { kind: 'install', verb: INSTALL, name: displayName };
}

/**
 * "Remove Everything?" (DI-40): what of the SC's keeps part of the datapack in the store, each by name, in the
 * body every question a run asks has. Keep These stands apart, as the save question's losing choice does.
 */
function addedWindow(job: DatapackJob, opened: Opened, close: () => void): React.ReactElement {
    const { changes, answerAdded, heldTitle } = job.switching;
    const name = opened.kind === 'uninstall' ? opened.name : (heldTitle ?? opened.name);
    const prompt: OperationPrompt = {
        message: holdersLead(name, changes.holders.length),
        items: changes.holders.map(holderLine),
        actions: [],
    };
    return (
        <StepsWindow
            title={REMOVE_EVERYTHING_QUESTION}
            status="warning"
            hideClose
            startButtons={[
                { label: KEEP_THESE, variant: 'secondary', onPress: () => answerAdded('keep') },
            ]}
            actionButtons={[
                { label: 'Cancel', variant: 'secondary', onPress: close },
                {
                    label: REMOVE_EVERYTHING,
                    variant: 'negative',
                    onPress: () => answerAdded('remove'),
                },
            ]}
            onClose={close}
        >
            <OperationQuestion prompt={prompt} onTyped={NOTHING_TYPED} />
        </StepsWindow>
    );
}

/** "Save Your Changes First?": the shared frame in the job's verb, over the changes by type. */
function saveFirstWindow(job: DatapackJob, opened: Opened, close: () => void): React.ReactElement {
    const { changes, answer } = job.switching;
    return (
        <SaveFirstWindow
            withoutSavingLabel={withoutSavingLabel(opened.verb)}
            saveLabel={saveFirstLabel(opened.verb, false)}
            saveDisabled={changes.saveAs.problem !== undefined}
            onAnswer={answer}
            onClose={close}
        >
            <SaveChangesBody
                rows={changes.rows}
                readFailed={changes.readFailed}
                saveAs={changes.saveAs}
            />
        </SaveFirstWindow>
    );
}

/**
 * What Review Records shows beside the names: an uninstall's Kept tab, as Clear's spot check has
 * (walk F151), the products' names beside their SKUs (walk F147), and the categories as a tree.
 */
function recordsExtras(job: DatapackJob, opened: Opened): Omit<ClearRecordsShown, 'unread' | 'firstTab'> {
    const names = {
        ...(job.recordsProductNames ? { productNames: job.recordsProductNames } : {}),
        ...(job.recordsTrees ? { trees: job.recordsTrees } : {}),
    };
    if (opened.kind !== 'uninstall') return names;
    return { kept: job.recordsKept ?? {}, ...names };
}

/** The windows that leave the summary and come back: Review Records, a Dry Run's answer, the save question. */
function asideWindow(job: DatapackJob, opened: Opened, close: () => void): React.ReactElement | null {
    const { phase } = job.state;
    if (phase === 'records' && opened.kind === 'update') return <UpdateRecords job={job} name={opened.name} onClose={close} />;
    if (phase === 'save-first' && opened.kind === 'restore') return <RestoreSaveFirst job={job} onClose={close} />;
    if (phase === 'records') {
        const records = job.recordsReading ? NO_RECORDS : job.records;
        const { title } = summaryFrame(job, opened, false);
        return <RecordsWindow title={title} rows={job.rows} records={records} reading={job.recordsReading} onBack={job.back} onClose={close} {...recordsExtras(job, opened)} />;
    }
    if (phase === 'dry-result' && job.result) {
        return (
            <DryRunWindow
                result={job.result}
                onBack={job.back}
                onInstall={job.install}
                onRetry={job.dryRun}
                onFix={job.fixDryRun}
                onClose={close}
                {...(job.fixProblem ? { problem: job.fixProblem } : {})}
            />
        );
    }
    if (phase === 'added') return addedWindow(job, opened, close);
    if (phase === 'save-first') return saveFirstWindow(job, opened, close);
    return null;
}

/**
 * Whether the job's run window has been on screen: its end then stays in it, at its size (owner,
 * 2026-11-17, walk F222). Held as state, set while rendering the run phase (React's "adjust state
 * on a prop change" pattern), so a Retry or a Check that runs again keeps it.
 */
function useHasRun(phase: string): boolean {
    const [ran, setRan] = useState(phase === 'run');
    if (phase === 'run' && !ran) setRan(true);
    return ran || phase === 'run';
}

/** The one window the job's phase is on. */
function windowFor(job: DatapackJob, run: RunShape, opened: Opened, close: () => void, picks: UpdatePicks, ran: boolean): React.ReactElement {
    const { phase } = job.state;
    const aside = asideWindow(job, opened, close);
    if (aside) return aside;
    if (phase === 'no-instance') return <JobResultWindow result={{ ...NO_INSTANCE, thing: opened.name }} onClose={close} />;
    const ended = (phase === 'done' || phase === 'ended') && Boolean(job.result);
    // An end no run came before (what a check found) is a window of its own.
    if (ended && job.result && !ran) return <ResultPhase job={job} result={job.result} onClose={close} />;
    if (phase === 'run' || phase === 'ended' || ended) return <RunPhase job={job} run={run} opened={opened} onClose={close} />;
    if (opened.kind === 'restore')
        return <RestorePhase job={job} name={opened.name} onClose={close} />;
    if (opened.kind === 'update') return <UpdateSummary job={job} name={opened.name} picks={picks} onClose={close} />;
    return <SummaryPhase job={job} opened={opened} onClose={close} />;
}

export function DatapackJobWindow(props: DatapackJobWindowProps): React.ReactElement {
    const { id, displayName, types: given, source, switching, uninstalling, onClose } = props;
    const { types, reading } = useVersionTypes(id, source, given);
    const columns = useRunColumns(types.length);
    const opened = openedAs(props);
    const ownNames = switching?.ownNames ?? uninstalling?.ownNames ?? NO_NAMES;
    const job = useDatapackJob({
        id,
        displayName: opened.name,
        source,
        types,
        readingTypes: reading,
        kind: opened.kind,
        ownNames,
    });

    // Closing a job still running, or still starting (a save first included), hands it over.
    const close = (): void => {
        if (job.state.phase === 'run' && (job.running || job.starting)) {
            const words = jobWords(runningPurpose(job, opened), opened.name);
            // Running, then the result's own words: "Bodea Installed", "Couldn't Install Bodea" (rule 21).
            const request: BackgroundOperationRequest = {
                id: DATAPACK_OPERATION_ID,
                title: words.running,
                doneTitle: words.done,
                failedTitle: words.failed,
            };
            webviewClient.postMessage('backgroundOperation', request);
        }
        onClose();
    };

    const picks = useUpdatePicks(job.rows);
    const hasRun = useHasRun(job.state.phase);
    // An update runs only the types ticked, written over the version installed (step-07 U1).
    const updating = opened.kind === 'update';
    const ran = updating ? job.rows.filter((row) => picks.ticked.has(row.type)).map((row) => row.type) : types;
    const run: RunShape = { name: displayName, version: id.version, types: ran, columns };
    return <DialogContainer onDismiss={close}>{windowFor(job, run, opened, close, picks, hasRun)}</DialogContainer>;
}
