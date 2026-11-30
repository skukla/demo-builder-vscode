/**
 * PL-124 slice 2e's proof for the projects list and the dashboard's commands and services: their own
 * sentences reach the SC word for word through the plain-words door, whatever raw text they carry,
 * and never become "Demo Builder couldn't tell what went wrong."
 *
 * Driven here: the project folder delete's throw (the file system walled at `fs/promises`), Configure's
 * Uninstall First refusal, and the rename's refusals that answer before any I/O. The shared sentence
 * constants (`PROJECT_NOT_FOUND`, the batch's sign-in refusal, a delete's skipped sign-in) are only
 * shown to come back out of `plainFailure` unchanged when thrown as a PlainError with raw words
 * behind them; no door is driven for them here. The doors that answer with a thrown sentence are
 * driven in their own suites: the batch row (`projectsBatch.test.ts`), Configure's save
 * (`configure-save-flow.test.ts`) and its republish (`configureRepublishRun.test.ts`).
 */

const mockRm = jest.fn();
jest.mock('fs/promises', () => ({ rm: (...args: unknown[]) => mockRm(...args) }));
jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn().mockResolvedValue(undefined) }));

import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../helpers/projectFake';
import { COULDNT_TELL, PlainError, plain, plainFailure, rawBehind } from '@/core/utils/plainText';
import { answerConnectionChange, type ConnectionAnswerDeps } from '@/features/dashboard/commands/configureConnectionAnswer';
import { PROJECT_NOT_FOUND } from '@/features/projects-dashboard/handlers/projectFromPath';
import { SIGN_IN_TO_CHECK } from '@/features/projects-dashboard/handlers/projectsBatchHandlers';
import { AUTH_FAILED, AUTH_REQUIRED } from '@/features/projects-dashboard/services/deleteSignInRefusals';
import { deleteProjectFiles } from '@/features/projects-dashboard/services/projectFilesDeletion';
import { renameProjectCore } from '@/features/projects-dashboard/services/projectRenameService';
import type { Project } from '@/types/base';

/** Raw text the door would otherwise not keep: the file system's words. */
const RAW = 'EACCES: permission denied, rmdir /projects/demo';

async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
    try {
        await run();
    } catch (error) {
        return error;
    }
    throw new Error('expected a throw');
}

const ACCS = 'adobe-commerce-accs';
const endpoint = (tenant: string) => `https://na1-sandbox.api.commerce.adobe.com/${tenant}/graphql`;

describe('a marked projects-list sentence survives the plain-words door word for word (PL-124 2e)', () => {
    it("the folder delete throws its sentence, with the file system's words as the raw message", async () => {
        mockRm.mockRejectedValue(Object.assign(new Error(RAW), { code: 'EACCES' }));

        const thrown = await thrownBy(() =>
            deleteProjectFiles(createMockHandlerContext(), createMockProject({ path: '/projects/demo' })),
        );

        expect(thrown).toBeInstanceOf(PlainError);
        expect(plainFailure(thrown)).toBe('Failed to delete project.');
        expect(rawBehind(thrown as PlainError)).toBe(`Failed to delete project: ${RAW}`);
    });

    it('the folder delete that ran out of tries says how many it made', async () => {
        mockRm.mockRejectedValue(Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }));

        const thrown = await thrownBy(() =>
            deleteProjectFiles(createMockHandlerContext(), createMockProject({ path: '/projects/demo' })),
        );

        expect(plainFailure(thrown)).toBe('Failed to delete project after 5 attempts.');
        expect(rawBehind(thrown as PlainError)).toContain('EBUSY: resource busy');
    });

    it("Configure's Uninstall First refusal names the datapack and the removal's reason, word for word", async () => {
        const project: Project = createMockProject({
            datapack: { name: 'luma', version: 'main', store: 'library' },
            componentSelections: { backend: ACCS },
            componentConfigs: { [ACCS]: { ACCS_GRAPHQL_ENDPOINT: endpoint('TenantA0123456789ABCD') } },
        });
        const deps: ConnectionAnswerDeps = {
            recordedInstance: async () => undefined,
            displayName: async () => 'Luma',
            uninstall: async () => ({ kept: plain('Commerce could not be reached.') }),
        };
        const move = { [ACCS]: { ACCS_GRAPHQL_ENDPOINT: endpoint('TenantB0123456789ABCD') } };

        const thrown = await thrownBy(() => answerConnectionChange(project, move, 'uninstall', deps));

        expect(plainFailure(thrown)).toBe(
            'Luma was not uninstalled, so the Commerce connection was not changed: Commerce could not be reached.',
        );
        expect(plainFailure(thrown)).not.toBe(COULDNT_TELL);
    });

    it.each([
        ['an empty name', '   ', {}, 'Project name cannot be empty'],
        ['a name with no letters or numbers', '!!!', {}, '"!!!" has no letters or numbers to build a folder name from'],
        ['a running demo', 'New Name', { status: 'running' as const }, 'Cannot rename project while demo is running. Stop the demo first.'],
    ])('the rename refuses %s in its own words', async (_case, name, fields, said) => {
        const result = await renameProjectCore(createMockHandlerContext(), createMockProject(fields), name);

        expect(result).toEqual({ success: false, error: said });
    });

    it.each([
        ['a project that is not on this computer', PROJECT_NOT_FOUND],
        ["the batch's expired sign-in", SIGN_IN_TO_CHECK],
        ["a delete's declined sign-in", AUTH_REQUIRED],
        ["a delete's sign-in that did not work", AUTH_FAILED],
    ])('%s, thrown as a PlainError with raw text behind it, comes out of plainFailure unchanged', (_case, said) => {
        expect(plainFailure(new PlainError(said, RAW))).toBe(said);
    });

    it('CONTROL: the same raw words as a plain Error are not kept', () => {
        expect(plainFailure(new Error(RAW))).toBe(COULDNT_TELL);
    });
});
