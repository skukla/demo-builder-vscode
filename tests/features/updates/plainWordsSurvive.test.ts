/**
 * PL-124 slice 2d's proof for the updates code: its own sentences reach the SC word for word through
 * the plain-words door, whatever raw text they carry, and never become "Demo Builder couldn't tell
 * what went wrong."
 *
 * Driven here: the converted class (`TemplateSyncStepError`), the template sync's step and clash
 * sentences, the reset refusal for an imported storefront, and the two block-library refusals that
 * throw before any I/O. The fork sync, Adobe
 * MCP and component sentences are driven in their own suites (`forkSyncService-plumbing`,
 * `adobeMcpUpdateCore`, `componentUpdater-*`), and the run's list doors in `updateApplyService-apply`,
 * `updateApplyFinish` and `integrationUpdates`.
 */

import { createMockCommandExecutor } from '../../helpers/commandExecutorFake';
import { createMockLogger } from '../../helpers/loggerFake';
import { createMockProject } from '../../helpers/projectFake';
import { createMockSecretStorage } from '../../helpers/secretStorageFake';
import { createMockStateManager } from '../../helpers/stateManagerFake';
import { COULDNT_TELL, PlainError, plain, plainFailure, rawBehind } from '@/core/utils/plainText';
import {
    applyBlockLibraryUninstall,
    type BlockLibraryUninstallDeps,
} from '@/features/updates/services/blockLibraryUninstall';
import { installBlockLibraryFiles } from '@/features/updates/services/updateCore';
import { describeStepFailure, describeTemplateConflicts } from '@/features/updates/services/templateSyncMessages';
import { RequiredFixUnfitError, TemplateSyncStepError } from '@/features/updates/services/templateSyncStepError';
import { IMPORTED_RESET_REFUSED, templateResetRefusal } from '@/features/updates/services/thinLayerUpdate';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';

/** Raw text the door would otherwise not keep: git's words. */
const RAW = 'remote: error: GH006: Protected branch update failed for refs/heads/main.';

async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
    try {
        await run();
    } catch (error) {
        return error;
    }
    throw new Error('expected a throw');
}

/** A project whose storefront has no GitHub repository recorded. */
const NO_REPO: Project = createMockProject({
    componentInstances: { 'eds-storefront': { id: 'eds-storefront', name: 'Storefront', status: 'ready', metadata: {} } },
});

describe('a marked updates sentence survives the plain-words door word for word (PL-124 2d)', () => {
    it("TemplateSyncStepError carries its sentence, and git's words as its raw message", () => {
        const said = plain('Could not push the update to GitHub.');
        const thrown = new TemplateSyncStepError(said, RAW);

        expect(thrown).toBeInstanceOf(PlainError);
        expect(plainFailure(thrown)).toBe(said);
        expect(thrown.message).toBe(RAW);
        expect(rawBehind(thrown)).toBe(RAW);
        expect(thrown.gitOutput).toBe(RAW);
        expect(thrown.name).toBe('TemplateSyncStepError');
    });

    it("the template sync answers a failed step with the step's sentence, not git's words", () => {
        const said = plain("Could not read the template's files.");

        expect(describeStepFailure(new TemplateSyncStepError(said, RAW))).toBe(said);
        expect(describeStepFailure(new Error(RAW))).toBe('The template update could not finish.');
    });

    it('a clash stop names each file and whose edit it holds, word for word', () => {
        const said = describeTemplateConflicts([
            { file: 'blocks/header/header.js', whose: 'copied-demo', from: 'org-e/tailspin' },
            { file: 'head.html', whose: 'storefront' },
        ]);

        expect(plainFailure(new PlainError(said, RAW))).toBe(
            'The update stopped on 2 files that were edited (blocks/header/header.js, an edit that came with '
                + 'org-e/tailspin; head.html, an edit made in this storefront). Nothing was changed: the '
                + 'storefront on GitHub is as it was.',
        );
    });

    it('a clash stop with no files listed still answers, rather than throwing', () => {
        expect(() => describeTemplateConflicts([])).not.toThrow();
        expect(describeTemplateConflicts([])).toContain('Nothing was changed: the storefront on GitHub is as it was.');
    });

    it('the reset refusal for an imported storefront', () => {
        const imported = createMockProject({ importedFrom: { bundleName: 'Acme', commit: 'c'.repeat(40) } });

        expect(templateResetRefusal(imported)).toBe(IMPORTED_RESET_REFUSED);
    });

    it('a block library removal refuses a storefront with no GitHub repository', async () => {
        const library: InstalledBlockLibrary = {
            name: 'Lib A',
            source: { owner: 'acme', repo: 'blocks', branch: 'main' },
            commitSha: 'a'.repeat(40),
            blockIds: [],
            installedAt: '2026-11-30T00:00:00.000Z',
        };
        const deps: BlockLibraryUninstallDeps = {
            fileOps: {
                listRepoFiles: jest.fn(),
                getFileContent: jest.fn(),
                commitTreeToBranch: jest.fn(),
                repoArchive: { downloadRepoContents: jest.fn() },
            },
            stateManager: { saveProject: jest.fn() },
            logger: createMockLogger(),
        };

        const thrown = await thrownBy(() => applyBlockLibraryUninstall({ project: NO_REPO, library }, deps));

        expect(plainFailure(thrown)).toBe('Cannot remove block library: storefront has no GitHub repo');
    });

    it('a block library re-install refuses a storefront with no GitHub repository', async () => {
        const library = { name: 'Lib A', source: { owner: 'acme', repo: 'blocks', branch: 'main' } };
        const ctx: UpdateContext = {
            secrets: createMockSecretStorage().secrets,
            extensionPath: '/ext',
            stateManager: createMockStateManager(),
            commandManager: createMockCommandExecutor(),
            logger: createMockLogger(),
        };

        const thrown = await thrownBy(() => installBlockLibraryFiles({ project: NO_REPO, library }, ctx));

        expect(plainFailure(thrown)).toBe('Cannot re-install block library: storefront has no GitHub repo');
    });

    it('CONTROL: the same raw text thrown as a plain Error is not kept', () => {
        expect(plainFailure(new Error(RAW))).toBe(COULDNT_TELL);
    });

    it('the required-fix stop says it without the fix\'s id, and names the fix for an agent', () => {
        const thrown = new RequiredFixUnfitError('commerce-pdp-fix');

        expect(plainFailure(thrown)).toBe(
            'A required Demo Builder fix no longer fits the updated code, so the update was not applied. '
                + 'Reset the project to rebuild it at the tested version.',
        );
        expect(describeStepFailure(thrown)).toBe(
            'A required Demo Builder fix (commerce-pdp-fix) no longer fits the updated code, so the update '
                + 'was not applied. Reset the project to rebuild it at the tested version.',
        );
    });
});
