/**
 * PL-124 slice 2d's proof: project creation's own sentences reach the SC word for word through the
 * plain-words door, and never become "Demo Builder couldn't tell what went wrong." The refusals
 * driven here need no I/O: the stopped creation, the Edit's destination and package questions, and the
 * paused-creation answer with nothing waiting.
 *
 * Which sites throw a PlainError at all is guarded site by site elsewhere: a site that goes back to a
 * plain `Error` adds an unmarked row that `tests/sop/own-sentences.test.ts` refuses. The sentences that
 * dropped raw text (the AI files, the Adobe API list, the storefront reset, config.json, a component's
 * download and install, the existing mesh's deploy) are proven in their own suites, each asserting the
 * sentence and the raw words kept behind it.
 */

import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../helpers/projectFake';
import { COULDNT_TELL, PlainError, plainFailure } from '@/core/utils/plainText';
import { handleCreationPauseAnswer } from '@/features/project-creation/handlers/creationPause';
import { EDIT_CANCELLED, creationCancelledError } from '@/features/project-creation/handlers/creationStop';
import { planDestinationChange } from '@/features/project-creation/handlers/executorEditDestination';
import { planPackageChange } from '@/features/project-creation/handlers/executorEditPackage';
import { ErrorCode } from '@/types/errorCodes';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

/** What a refusal threw, or undefined when it did not throw. */
async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
    try {
        await run();
        return undefined;
    } catch (error) {
        return error;
    }
}

const declined = async (): Promise<boolean> => false;

describe('a marked project-creation sentence survives the plain-words door word for word (PL-124 2d)', () => {
    it('a stopped creation says so, and every door still reads it as cancelled', () => {
        const thrown = creationCancelledError();

        expect(thrown).toBeInstanceOf(PlainError);
        expect(plainFailure(thrown)).toBe('Project creation cancelled by user');
        expect(thrown.code).toBe(ErrorCode.CANCELLED);
        expect(thrown.message).toContain('cancelled by user');
    });

    it('an Edit moved to a destination with no workspace refuses in its own words', async () => {
        const config: ProjectCreationConfig = { projectName: 'demo', adobe: { projectId: 'p1' } };

        const thrown = await thrownBy(() =>
            planDestinationChange(createMockProject(), config, ['adobeProject'], [], declined),
        );

        expect(plainFailure(thrown)).toBe(
            'A destination needs both an Adobe project and a workspace. Nothing was changed.',
        );
    });

    it('an Edit whose destination question is declined says nothing was changed', async () => {
        const config: ProjectCreationConfig = { projectName: 'demo', adobe: { projectId: 'p1', workspace: 'w1' } };

        const thrown = await thrownBy(() =>
            planDestinationChange(createMockProject(), config, ['adobeWorkspace'], [], declined),
        );

        expect(plainFailure(thrown)).toBe(EDIT_CANCELLED);
        expect(EDIT_CANCELLED).toBe('Saving changes was cancelled by user. Nothing was changed.');
    });

    it('an Edit whose storefront reset question is declined says nothing was changed', async () => {
        const thrown = await thrownBy(() => planPackageChange(createMockProject(), ['selectedPackage'], declined));

        expect(plainFailure(thrown)).toBe(EDIT_CANCELLED);
        // The doors read a cancellation from these words (createHandler's "cancelled by user").
        expect((thrown as Error).message).toContain('cancelled by user');
    });

    it('a paused-creation answer with nothing waiting is refused in plain words', async () => {
        const context = createMockHandlerContext();

        const result = await handleCreationPauseAnswer(context, { answer: 'Retry' });

        expect(result).toEqual({ success: false, error: 'No creation is waiting for an answer.' });
    });

    it('CONTROL: the same words thrown as a plain Error are not kept', () => {
        expect(plainFailure(new Error(EDIT_CANCELLED))).toBe(COULDNT_TELL);
        expect(plainFailure(new Error('Project creation cancelled by user'))).toBe(COULDNT_TELL);
    });
});
