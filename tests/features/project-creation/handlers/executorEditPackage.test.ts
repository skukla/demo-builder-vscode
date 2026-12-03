/**
 * An Edit that changes the package on an Edge Delivery storefront (PL-75): the
 * package's choices recorded, its settings through Configure's own staging, the
 * settings files written, then the dashboard's own Reset onto it, asked about
 * before anything ran. The rebuild reinstalled every component instead.
 */

jest.mock('@/features/dashboard/services/projectSettingsChange', () => ({
    stageSettingsChange: jest.fn().mockResolvedValue({}),
}));
jest.mock('@/features/eds/services/reset/edsResetUI', () => ({
    resetEdsProjectWithUI: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock('@/features/project-creation/helpers/envFileRegeneration', () => ({
    regenerateProjectEnvFiles: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/features/project-creation/services/aiBundle/aiBundleService', () => ({
    generateAIContextFiles: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/features/components/services/componentRegistryAccess', () => ({
    componentRegistryFrom: jest.fn(() => ({ loadRegistry: jest.fn().mockResolvedValue({ envVars: {} }) })),
}));
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: { getAuthenticationService: jest.fn(), getCommandExecutor: jest.fn() },
}));

import { stageSettingsChange } from '@/features/dashboard/services/projectSettingsChange';
import { resetEdsProjectWithUI } from '@/features/eds/services/reset/edsResetUI';
import {
    applyPackageChange,
    planPackageChange,
} from '@/features/project-creation/handlers/executorEditPackage';
import { regenerateProjectEnvFiles } from '@/features/project-creation/helpers/envFileRegeneration';
import { generateAIContextFiles } from '@/features/project-creation/services/aiBundle/aiBundleService';
import type { ReportStage } from '@/core/vscode/withOperationProgress';
import type { Project } from '@/types/base';
import type { ProjectCreationConfig } from '@/types/webviewRequests';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { makeAddedDemo } from '../../../helpers/demoPackageFixtures';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { plainFailure } from '@/core/utils/plainText';

function setup(overrides: Partial<Project> = {}) {
    const project = createMockProject({
        selectedStack: 'eds-accs',
        selectedPackage: 'citisignal',
        demo: makeAddedDemo(),
        componentConfigs: { 'adobe-commerce-accs': { ACCS_STORE_VIEW_CODE: 'default', OLD_DEFAULT: 'x' } },
        ...overrides,
    });
    const stateManager = createMockStateManager({
        saveProject: jest.fn().mockResolvedValue(undefined),
        saveProjectConfigOnly: jest.fn().mockResolvedValue(undefined),
    });
    return { project, stateManager, context: createMockHandlerContext({ stateManager }), progress: jest.fn() };
}

const toBodea: ProjectCreationConfig = {
    projectName: 'tailspin',
    selectedStack: 'eds-accs',
    selectedPackage: 'bodea',
    selectedAddons: ['live-search'],
    selectedBlockLibraries: ['bodea-blocks'],
    customBlockLibraries: [],
    componentConfigs: { 'adobe-commerce-accs': { ACCS_STORE_VIEW_CODE: 'default' } },
};

beforeEach(() => jest.clearAllMocks());

describe('planPackageChange — asked before anything runs', () => {
    it('asks nothing when the package did not change', async () => {
        const ask = jest.fn();

        expect(await planPackageChange(setup().project, ['datapack'], ask)).toStrictEqual({ resets: false });
        expect(ask).not.toHaveBeenCalled();
    });

    it('asks about the reset, and reads a no as cancelled', async () => {
        const { project } = setup();

        expect(await planPackageChange(project, ['selectedPackage'], jest.fn().mockResolvedValue(true))).toStrictEqual(
            { resets: true },
        );
        await expect(
            planPackageChange(project, ['demo'], jest.fn().mockResolvedValue(false)),
        ).rejects.toThrow('cancelled by user');
    });
});

describe('applyPackageChange', () => {
    it('records the choices, stages only the settings that changed, writes the files, then resets', async () => {
        const { project, context, progress, stateManager } = setup();
        const order: string[] = [];
        (regenerateProjectEnvFiles as jest.Mock).mockImplementationOnce(async () => order.push('env'));
        (resetEdsProjectWithUI as jest.Mock).mockImplementationOnce(async () => (order.push('reset'), { success: true }));

        await applyPackageChange(context, project, toBodea, { resets: true }, progress);

        expect(project.selectedPackage).toBe('bodea');
        // The added demo would win over the package: a shipped package clears it.
        expect(project.demo).toBeUndefined();
        expect(project.selectedAddons).toStrictEqual(['live-search']);
        expect(project.selectedBlockLibraries).toStrictEqual(['bodea-blocks']);
        // Only what differs: the old package's default goes, the kept value is not re-sent.
        expect(stageSettingsChange).toHaveBeenCalledWith(
            project,
            { 'adobe-commerce-accs': { OLD_DEFAULT: '' } },
            expect.objectContaining({ secrets: context.context.secrets }),
        );
        expect(stateManager.saveProject).toHaveBeenCalledWith(project);
        expect(resetEdsProjectWithUI).toHaveBeenCalledWith(
            expect.objectContaining({
                project,
                withinEdit: { report: expect.any(Function) },
            }),
        );
        // The block library and the CDN check are the reset's to decide, not the Edit's (PL-104 fix 1).
        const handed = (resetEdsProjectWithUI as jest.Mock).mock.calls[0][0];
        expect('includeBlockLibrary' in handed || 'verifyCdn' in handed).toBe(false);
        expect(order).toStrictEqual(['env', 'reset']);
        expect(generateAIContextFiles).toHaveBeenCalledWith(project.path, project, context.context.extensionPath);
    });

    // Reset's own steps, counted Reset's way, on the creation screen (PL-75): the
    // count used to be dropped on the way through.
    it("passes each of Reset's steps on with its position and the line under it", async () => {
        const { project, context, progress } = setup();
        (resetEdsProjectWithUI as jest.Mock).mockImplementationOnce(
            async (options: { withinEdit: { report: ReportStage } }) => {
                options.withinEdit.report('Copying the content', '40 of 103 files', { index: 4, total: 11 });
                options.withinEdit.report('Checking requirements');
                return { success: true };
            },
        );

        await applyPackageChange(context, project, toBodea, { resets: true }, progress);

        expect(progress).toHaveBeenCalledWith('Copying the content', 80, '40 of 103 files', { index: 4, total: 11 });
        expect(progress).toHaveBeenCalledWith('Checking requirements', 80, undefined, undefined);
    });

    it('says the package is saved and how to finish when the reset fails', async () => {
        const { project, context, progress } = setup();
        (resetEdsProjectWithUI as jest.Mock).mockResolvedValueOnce({ success: false, error: 'GitHub App missing' });

        const thrown = await applyPackageChange(context, project, toBodea, { resets: true }, progress).catch(
            (e: unknown) => e,
        );

        // The SC reads the sentence; the reset's reason stays in the raw message for the log (PL-124).
        expect(plainFailure(thrown)).toBe(
            'The storefront reset failed. The new package is saved; use Reset to try again.',
        );
        expect((thrown as Error).message).toBe(
            'The storefront reset failed. The new package is saved; use Reset to try again. GitHub App missing',
        );
    });

    // EDS-95: the reset that is tried next has nothing to say about them.
    it('names the site admins a failed reset lost', async () => {
        const { project, context, progress } = setup();
        (resetEdsProjectWithUI as jest.Mock).mockResolvedValueOnce({ success: false, error: 'It stopped.', lostAdmins: 'Re-add a***@example.com.' });

        const thrown = await applyPackageChange(context, project, toBodea, { resets: true }, progress).catch(
            (e: unknown) => e,
        );

        expect(plainFailure(thrown)).toMatch(/use Reset to try again\. .*a\*\*\*@example\.com/);
    });

    it('keeps the raw words behind a failed reset, which Retry is decided on', async () => {
        const { project, context, progress } = setup();
        (resetEdsProjectWithUI as jest.Mock).mockResolvedValueOnce({
            success: false,
            error: 'The reset stopped at "Copying the content".',
            agentDetail: 'fetch failed',
        });

        await expect(applyPackageChange(context, project, toBodea, { resets: true }, progress)).rejects.toThrow(
            'use Reset to try again. The reset stopped at "Copying the content". fetch failed',
        );
    });

    it('reads a reset the SC cancelled as cancelled, not failed', async () => {
        const { project, context, progress } = setup();
        (resetEdsProjectWithUI as jest.Mock).mockResolvedValueOnce({ success: false, cancelled: true });

        await expect(applyPackageChange(context, project, toBodea, { resets: true }, progress)).rejects.toThrow(
            'cancelled by user',
        );
    });

    it('does nothing without a package change', async () => {
        const { project, context, progress } = setup();

        await applyPackageChange(context, project, toBodea, { resets: false }, progress);

        expect(project.selectedPackage).toBe('citisignal');
        expect(resetEdsProjectWithUI).not.toHaveBeenCalled();
    });

    // Owner 2026-11-14 (item 3): what the reset finished around reaches the Edit. Content kept on
    // purpose is a note, as the batch reset words it (owner walk Q6); what it failed to do is a warning.
    it("hands back content kept as a note, and what the reset failed to do as a warning", async () => {
        const { project, context, progress } = setup();
        (resetEdsProjectWithUI as jest.Mock).mockResolvedValueOnce({
            success: true,
            contentKept: "Content kept: the demo's pages can't be reached.",
            codeNotPublished: 'The code was not published.',
        });

        await expect(applyPackageChange(context, project, toBodea, { resets: true }, progress)).resolves.toStrictEqual({
            warnings: ['The code was not published.'],
            notes: ["Content kept: the demo's pages can't be reached."],
        });
    });

    it('CONTROL: hands back nothing without a package change or a caveat', async () => {
        const { project, context, progress } = setup();

        const nothing = { warnings: [], notes: [] };
        await expect(applyPackageChange(context, project, toBodea, { resets: false }, progress)).resolves.toStrictEqual(nothing);
        await expect(applyPackageChange(context, project, toBodea, { resets: true }, progress)).resolves.toStrictEqual(nothing);
    });
});
