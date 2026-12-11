/**
 * Fix with AI on an import that ended with a problem (owner, 2026-11-07): the import window's
 * main action when Retry cannot help. It opens the SC's chosen AI in a new chat with a prompt
 * naming the pack, the project and each problem, the way the Updates window hands a storefront
 * clash to it (`features/updates/services/fixWithAi.ts`). The agent then reads the cause, fixes the
 * store or the pack, and imports again, through the tools the prompt names; every store write
 * asks the SC first.
 *
 * The prompt is built from the job the extension recorded, never from the window: what the agent
 * is told is what happened.
 *
 * Dry Run Found a Problem has the same button (step 03, S5): the request says `from: 'dry-run'`,
 * and the prompt is built from the dry run's recorded answer (`recordDryRun`), the datapack, its
 * version and the reason, the same reason `validate_datapack_import` answers an agent with.
 *
 * A failed creation install has it too, in its flyout once retries have not helped, or at once
 * when no retry can help (step-04 S8, J6-3, PL-106): the request says `from: 'install-failed'`,
 * and the prompt is built from the project's `datapackInstallFailure` record (`installFailure.ts`),
 * the datapack the project names, the reason and the retries.
 *
 * Clear Demo Data's window has it too, on a data type its check could not read (step 06, C2b;
 * P6-Q3): the request says `from: 'clear-check'`, and the prompt is built from what the newest check
 * recorded (`shownClears.ts`), each type with Commerce's words.
 *
 * @module features/data-installer/handlers/importFixHandlers
 */

import * as vscode from 'vscode';
import { type ShownUnread, latestShownClear } from '../services/demoDataWipe/shownClears';
import { installFailedOf } from '../services/installFailure';
import { FINISHING_STOP, type ImportJobRecord } from '../types';
import { dataTypeLabel } from '../ui/dataTypeLabel';
import { readJobRecord } from './jobRecordRead';
import { TransientStateManager } from '@/core/state/transientStateManager';
import { type PlainText, plain } from '@/core/utils/plainText';
import type { Project } from '@/types/base';
import type { DatapackId, DatapackInstallFailed } from '@/types/datapack';
import { defineHandlers, type HandlerContext, type HandlerResponse } from '@/types/handlers';
import type { FixDatapackImportWithAiRequest } from '@/types/webviewRequests';

/** Where the import stopped and why, when it did. */
function stoppedLine(record: ImportJobRecord): string | undefined {
    if (record.stoppedAt === FINISHING_STOP) return `It stopped after every data type was in, while finishing the install: ${record.reason ?? 'no reason given'}`;
    if (record.stoppedAt) return `It stopped at ${dataTypeLabel(record.stoppedAt)}: ${record.reason ?? 'no reason given'}`;
    if (record.reason) return `It stopped before any data type: ${record.reason}`;
    return undefined;
}

/** The import's problems as lines: where it stopped and why, then each data type's own. */
function problemLines(record: ImportJobRecord): string[] {
    const rows = Object.entries(record.rowNotes ?? {}).map(([kind, note]) => `${dataTypeLabel(kind)}: ${note}`);
    const stopped = stoppedLine(record);
    return stopped ? [stopped, ...rows] : rows;
}

/**
 * The prompt for the agent, or undefined when the record has no problem to fix.
 *
 * @param projectName - the open project, which every datapack tool acts on
 */
export function fixImportPrompt(
    record: ImportJobRecord,
    projectName: string | undefined,
): string | undefined {
    const problems = problemLines(record);
    if (problems.length === 0) return undefined;
    const pack = `${record.datapackName}@${record.version}`;
    return [
        `Installing the datapack ${pack} into the Commerce instance of the Demo Builder project ${projectName ?? 'that is open'} ended with a problem.`,
        ...problems.map((line) => `- ${line}`),
        '',
        FIX_INSTALL_STEPS,
    ].join('\n');
}

/** What the agent is asked to do about an install that went wrong: find, fix, install again. */
const FIX_INSTALL_STEPS =
    "Find the cause with get_datapack_import_status (its skipped rows carry Commerce's reasons) and " +
    'verify_datapack_install. Fix it where it lives: in Commerce with write_commerce_rest, or in ' +
    'the datapack (save_datapack_zip, correct the rows, add_datapack_from_file). Then install the datapack ' +
    'again with install_datapack: data types already in send nothing. Tell me what you ' +
    'found and what you changed.';

/**
 * The prompt for the project's failed install (step-04 S8): the datapack it names, why the install
 * failed and how many retries have not helped, when any were tried (PL-106: a failure no retry
 * can help offers Fix with AI at once).
 *
 * @param projectName - the open project, which every datapack tool acts on
 */
export function fixInstallFailedPrompt(
    pack: DatapackId,
    failed: DatapackInstallFailed,
    projectName: string | undefined,
): string {
    const tries = failed.retries === 1 ? '1 retry has' : `${failed.retries} retries have`;
    const after = failed.retries > 0 ? `, and ${tries} not helped` : '';
    return [
        `Installing the datapack ${pack.name}@${pack.version} into the Commerce instance of the Demo Builder project ${projectName ?? 'that is open'} failed${after}.`,
        `- ${failed.agentDetail ?? failed.shown}`,
        '',
        FIX_INSTALL_STEPS,
    ].join('\n');
}

/** The failed install's prompt, when the project's datapack has one. */
function installFailedPrompt(project: Project | undefined): string | undefined {
    const failed = installFailedOf(project);
    return failed && project?.datapack ? fixInstallFailedPrompt(project.datapack, failed, project.name) : undefined;
}

/** Where the last dry run's answer is recorded. One per extension host; a later dry run replaces it. */
export const DRY_RUN_KEY = 'dataInstaller.import.dryRun';

/** A dry run's answer, as the extension recorded it. */
export interface DryRunRecord {
    datapackName: string;
    version: string;
    valid: boolean;
    reason?: string;
}

/** Records a dry run's answer, or clears it (null) when the check could not run. */
export async function recordDryRun(
    context: HandlerContext,
    answer: DryRunRecord | null,
): Promise<void> {
    await new TransientStateManager(context.context).set(DRY_RUN_KEY, answer);
}

/**
 * The prompt for a dry run that found a problem, or undefined when it found none. It never asks
 * for an install: the SC decides that once the dry run passes.
 *
 * @param projectName - the open project, which every datapack tool acts on
 */
export function fixDryRunPrompt(
    record: DryRunRecord,
    projectName: string | undefined,
): string | undefined {
    if (record.valid || !record.reason) return undefined;
    const pack = `${record.datapackName}@${record.version}`;
    return [
        `A Dry Run of installing the datapack ${pack} into the Commerce instance of the Demo Builder project ${projectName ?? 'that is open'} found a problem.`,
        `- ${record.reason}`,
        '',
        'Fix the datapack: save_datapack_zip, correct the rows, add_datapack_from_file. Then run ' +
            'validate_datapack_import again. Tell me what you found, what you changed, and what ' +
            'the Dry Run says now. Do not install the datapack until I ask you to.',
    ].join('\n');
}

/**
 * The prompt for Clear Demo Data's check (step 06, C2b; P6-Q3): the data types it could not read,
 * each with Commerce's words, or undefined when it read them all. It never asks for the clearing.
 *
 * @param projectName - the open project, which the check and the clearing act on
 */
export function fixClearCheckPrompt(
    unread: Readonly<Record<string, ShownUnread>>,
    projectName: string | undefined,
): string | undefined {
    const types = Object.entries(unread);
    if (types.length === 0) return undefined;
    return [
        `Checking what Clear Demo Data would remove from the Commerce instance of the Demo Builder project ${projectName ?? 'that is open'} could not read every data type.`,
        ...types.map(([type, { detail }]) => `- ${dataTypeLabel(type)}: ${detail}`),
        '',
        'Find the cause: read the same data from Commerce with run_commerce_rest. Fix it where it ' +
            'lives, in Commerce with write_commerce_rest when the store is the cause. Then check again ' +
            'with check_demo_data. Tell me what you found, what you changed, and what the check says ' +
            'now. Do not clear the demo data until I ask you to.',
    ].join('\n');
}

/** The prompt the request asks for: the failed install's, the dry run's, Clear's check's, or the last install's. */
async function promptFor(
    context: HandlerContext,
    from: unknown,
): Promise<{ prompt?: string; pack?: string; refusal: PlainText }> {
    const state = new TransientStateManager(context.context);
    const project = await context.stateManager.getCurrentProject();
    if (from === 'install-failed') {
        return {
            prompt: installFailedPrompt(project),
            pack: `${project?.datapack?.name}@${project?.datapack?.version}`,
            refusal: plain('This datapack has no failed install to fix.'),
        };
    }
    if (from === 'clear-check') {
        const unread = latestShownClear()?.unread ?? {};
        return {
            prompt: fixClearCheckPrompt(unread, project?.name),
            pack: 'the demo data check',
            refusal: plain('The last check of the demo data read every data type.'),
        };
    }
    if (from === 'dry-run') {
        const dry = await state.get<DryRunRecord | null>(DRY_RUN_KEY, null);
        return {
            prompt: dry ? fixDryRunPrompt(dry, project?.name) : undefined,
            pack: `${dry?.datapackName}@${dry?.version}`,
            refusal: plain('The last Dry Run found no problem to fix.'),
        };
    }
    const record = await readJobRecord(state);
    return {
        prompt: record ? fixImportPrompt(record, project?.name) : undefined,
        pack: `${record?.datapackName}@${record?.version}`,
        refusal: plain('The last install has no problem to fix.'),
    };
}

export const importFixWithAiHandlers = defineHandlers({
    // Only `from` is read from the request: everything the prompt says comes from a record.
    'fix-datapack-import-with-ai': async (
        context: HandlerContext,
        // Sent as `FixDatapackImportWithAiRequest`; read as unknown, since it crosses from the webview.
        payload?: { [K in keyof FixDatapackImportWithAiRequest]?: unknown },
    ): Promise<HandlerResponse> => {
        const { prompt, pack, refusal } = await promptFor(context, payload?.from);
        if (!prompt) return { success: false, error: refusal };
        await vscode.commands.executeCommand('demoBuilder.openInClaude', { prompt, fresh: true });
        context.logger.info(`[Data Installer] Opened Fix with AI on ${pack}`);
        return { success: true };
    },
});
