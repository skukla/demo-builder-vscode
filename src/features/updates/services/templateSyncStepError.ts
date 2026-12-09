import { PlainError, plain, type PlainText } from '@/core/utils/plainText';

/**
 * A template update step that failed.
 *
 * Its sentence is written for the SC and names the step. git's own output stays
 * out of it and goes to the Debug Logs, because a line like
 * `remote: error: GH006: Protected branch update failed` says neither what the
 * update was doing nor what to do next (ADR-023). The sentence is plain words
 * (PL-124 slice 2d). The raw message is git's output, so `rawBehind` finds it;
 * `withCheckout` writes `gitOutput` to the log.
 */
export class TemplateSyncStepError extends PlainError {
    constructor(
        said: PlainText,
        /** git's stderr, for the Debug Logs only. */
        readonly gitOutput: string,
    ) {
        super(said, gitOutput);
        this.name = 'TemplateSyncStepError';
    }
}

/**
 * A required Demo Builder fix that no longer fits the updated code, so the update stopped. The SC's
 * sentence leaves out the fix's id, a code nobody chose; the message names it, for an agent and the
 * log. The patch engine's own text is logged where this is thrown (`reapplyPatchesInCheckout`).
 */
export class RequiredFixUnfitError extends PlainError {
    constructor(patchId: string) {
        super(
            plain('A required Demo Builder fix no longer fits the updated code, so the update was not applied. Reset the project to rebuild it at the tested version.'),
            `A required Demo Builder fix (${patchId}) no longer fits the updated code, `
                + 'so the update was not applied. Reset the project to rebuild it at the tested version.',
        );
        this.name = 'RequiredFixUnfitError';
    }
}
