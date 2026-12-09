/**
 * mergeFailure — a template merge that failed, for both readers (owner, 2026-11-19; PL-124): the SC
 * reads a known reason in plain words or only that it did not apply, an agent reads git's reason.
 */

import { plain } from '@/core/utils/plainText';
import { applyTemplateChangeSince, mergeFailure, type GitStep } from '@/features/updates/services/templateMergeBase';

describe('mergeFailure', () => {
    it("says a missing blob as what went wrong, not git's mechanism", () => {
        const reason = 'repository lacks the necessary blob to perform 3-way merge';

        expect(mergeFailure({ kind: 'failed', reason })).toMatchObject({
            error: `The template update could not be applied: ${reason}.`,
            said: "Couldn't merge the changes: the versions of the files the changes were made from aren't available.",
        });
    });

    it("keeps git's reason from the SC, for an agent and the log", () => {
        const warn = jest.fn();

        expect(mergeFailure({ kind: 'failed', reason: 'patch failed' }, { warn })).toMatchObject({
            error: 'The template update could not be applied: patch failed.',
            said: 'The template update could not be applied.',
        });
        expect(String(warn.mock.calls[0][0])).toContain('patch failed');
    });

    it('says our own reason to both, with what to do about it', () => {
        const said = plain('the template deletes D.txt, which this storefront changed');

        expect(mergeFailure({ kind: 'failed', reason: said, said })).toMatchObject({
            error: 'The template update could not be applied: the template deletes D.txt, which this storefront changed.',
            said: 'The template update could not be applied: the template deletes D.txt, which this storefront changed.',
        });
    });

    it('says the version to update to could not be fetched, its commit for an agent', async () => {
        const target = 'b'.repeat(40);
        const git: GitStep = async (command) => ({
            code: command.includes(target) ? 1 : 0,
            stdout: '',
            stderr: '',
            duration: 0,
        });

        const outcome = await applyTemplateChangeSince(git, { base: 'a'.repeat(40), target, preserveFiles: [], patchFile: '/tmp/p' });

        if (outcome.kind !== 'failed') throw new Error(`expected a failure, got ${outcome.kind}`);
        expect(mergeFailure(outcome)).toMatchObject({
            error: 'The template update could not be applied: the template version bbbbbbb could not be fetched.',
            said: 'The template update could not be applied: the template version to update to could not be fetched.',
        });
    });
});
