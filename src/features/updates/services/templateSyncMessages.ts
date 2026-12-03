/**
 * What a template sync says, and the files it never overwrites. Split from
 * `templateSyncService.ts` by job (2026-10-16, EDS-51).
 *
 * @module features/updates/services/templateSyncMessages
 */

import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { PLACEHOLDER_STUB_PATHS } from '@/features/eds/services/placeholderStubs';
import { RequiredFixUnfitError, TemplateSyncStepError } from '@/features/updates/services/templateSyncStepError';
import type { ClashEdit, TemplateSyncResult, TemplateSyncTarget } from '@/features/updates/services/templateSyncTypes';

/** One clashing file in plain words: "blocks/header/header.js, an edit that came with org-e/tailspin". */
export function describeEdit(edit: ClashEdit): PlainText {
    if (edit.whose === 'copied-demo' && edit.from) {
        return plainLine`${plainName(edit.file)}, an edit that came with ${plainName(edit.from)}`;
    }
    return plainLine`${plainName(edit.file)}, an edit made in this storefront`;
}

/** The clashing files in plain words, a semicolon between: each says whose edit it holds. */
export function describeEdits(edits: readonly ClashEdit[]): PlainText {
    return edits.map(describeEdit).reduce<PlainText | undefined>(
        (all, one) => (all === undefined ? one : plainLine`${all}; ${one}`),
        undefined,
    ) ?? plain('');
}

/**
 * The error text a conflicted merge carries, so every surface says the same thing: that it
 * stopped, the files and whose edit each holds, and that nothing changed. It says "the
 * update", not "the template update": the Adobe boilerplate's merge carries it too (it read
 * "template" under an Adobe boilerplate row until 2026-10-21). Until 2026-10-30 it read
 * "Merge conflicts in …; the update was not applied", and an agent read the run as done.
 */
export function describeTemplateConflicts(edits: readonly ClashEdit[]): PlainText {
    const noun = edits.length === 1 ? plain('file that was') : plain('files that were');
    return plainLine`The update stopped on ${edits.length} ${noun} edited (${describeEdits(edits)}). Nothing was changed: the storefront on GitHub is as it was.`;
}

/**
 * A storefront whose record lacks the repositories a template sync reads. Unmarked: it names the
 * record's fields, words for an agent (PL-124 rule 4).
 */
export const MISSING_TEMPLATE_METADATA = 'Missing required metadata: githubRepo, templateOwner, or templateRepo';

export const NO_RECORDED_VERSION = plain(
    'This storefront has no recorded template version to update from; reset it to its template once so updates have a starting point.',
);

/** A full or abbreviated commit SHA — the only shape a recorded version may take. */
export const COMMIT_SHA = /^[0-9a-f]{7,40}$/i;

/** For the SC; {@link notInTemplateHistory} names the version and the template for an agent. */
export const VERSION_NOT_IN_TEMPLATE = plain(
    "The storefront's recorded template version is not in the template's history. Reset it to its template once so updates have a new starting point.",
);

/** Unmarked: it names the version by its commit, a code nobody chose (PL-124 rules 2 and 3). */
export function notInTemplateHistory(base: string, target: TemplateSyncTarget): string {
    return `The storefront's recorded template version (${base.substring(0, 7)}) is not in `
        + `${target.templateOwner}/${target.templateRepo}'s history; reset it to its template `
        + 'once so updates have a new starting point.';
}

export function failure(strategy: 'merge' | 'reset', error: string, said?: PlainText): TemplateSyncResult {
    return { success: false, strategy, syncedCommit: '', error, ...(said ? { said } : {}) };
}

/** A failure whose words the SC and an agent both read. */
export function refusal(strategy: 'merge' | 'reset', said: PlainText): TemplateSyncResult {
    return failure(strategy, said, said);
}

/** What an update that stopped without a sentence of its own says. */
export const TEMPLATE_NOT_FINISHED = plain('The template update could not finish.');

/**
 * What an agent reads when a step throws. A failed step says which step, a required fix names
 * itself; anything else gets an honest generic. git's output is logged, never returned.
 */
export function describeStepFailure(error: unknown): string {
    if (error instanceof TemplateSyncStepError) return error.plain;
    if (error instanceof RequiredFixUnfitError) return error.message;
    return TEMPLATE_NOT_FINISHED;
}

/**
 * The label-sheet files. Label text lives in DA.live, and a file in the repository
 * hides the sheet at its path, so reset and creation remove the template's own and a
 * template update leaves the folder as the storefront has it (EDS-53: the B2B
 * template's placeholders/checkout.json hid CitiSignal's checkout sheet). One exception:
 * where the storefront's file is our own stub over labels the template ships, the update
 * puts the template's labels back (`labelStubRepair.ts`).
 */
export const LABEL_SHEET_FILES: readonly string[] = PLACEHOLDER_STUB_PATHS.map((sheet) => `${sheet}.json`);

/**
 * Files that should never be overwritten during template sync
 * These contain project-specific configuration
 */
export const DEFAULT_PRESERVE_FILES = [
    'fstab.yaml',       // Helix content source configuration
    'config.json',      // Commerce endpoint configuration
    ...LABEL_SHEET_FILES,
];

/** The commit message of a template update (the template's, or a colleague's, changes). */
export const TEMPLATE_COMMIT = 'chore: sync with template';

/** The commit message of the Adobe boilerplate update on a colleague's storefront (EDS-56). */
export const BOILERPLATE_COMMIT = 'chore: update the Adobe boilerplate to the tested version';
