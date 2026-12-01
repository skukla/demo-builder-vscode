/**
 * Export, "Send a file": the save dialog from the webview, a contained path from
 * an agent, one bundle of the ticked parts written to disk; setup alone stays
 * the plain settings file. The GitHub services and the settings export are the
 * boundaries; the bundle is really written to a temp project.
 */

import AdmZip from 'adm-zip';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { COMPONENT_IDS } from '@/core/constants';
import { handleExportDemoBundle, NO_STOREFRONT_TO_BUNDLE, NOTHING_TICKED } from '@/features/dashboard/handlers/exportDemoBundleHandler';
import { SHARED_IN_FILES_KEY } from '@/features/data-installer/services/sharedInFiles';
import { getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { exportProjectSettings, exportProjectSettingsToFile } from '@/features/projects-dashboard/services/settingsTransferService';
import type { Project } from '@/types/base';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockWebviewPanel } from '../../../helpers/webviewPanelFake';

jest.mock('@/features/eds/handlers/edsHelpers', () => ({ getGitHubServices: jest.fn() }));
jest.mock('@/features/projects-dashboard/services/settingsTransferService', () => ({
    exportProjectSettings: jest.fn(),
    exportProjectSettingsToFile: jest.fn(),
}));

const mockGitHub = getGitHubServices as jest.Mock;
const mockSave = vscode.window.showSaveDialog as jest.Mock;
const mockSettingsDialog = exportProjectSettings as jest.Mock;
const mockSettingsFile = exportProjectSettingsToFile as jest.Mock;

function archive(): Buffer {
    const zip = new AdmZip();
    zip.addFile('skukla-kukla-bodea-abc/', Buffer.alloc(0));
    zip.addFile('skukla-kukla-bodea-abc/head.html', Buffer.from('<meta>'));
    return zip.toBuffer();
}

const repoOperations = { getRepository: jest.fn() };
const repoArchive = { downloadRepoArchive: jest.fn() };

function edsProject(dir: string, overrides: Partial<Project> = {}): Project {
    return createMockProject({
        name: 'kukla-bodea',
        path: dir,
        selectedPackage: 'bodea',
        selectedStack: 'eds-accs',
        componentConfigs: { 'adobe-commerce-accs': { ACCS_WEBSITE_CODE: 'bodea', ADOBE_COMMERCE_ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' } },
        componentInstances: {
            [COMPONENT_IDS.EDS_STOREFRONT]: {
                id: COMPONENT_IDS.EDS_STOREFRONT,
                name: 'EDS Storefront',
                type: 'frontend',
                status: 'ready',
                metadata: { githubRepo: 'steve/kukla-bodea', daLiveOrg: 'skukla' },
            },
        },
        ...overrides,
    });
}

function contextFor(project: Project | null, withPanel: boolean) {
    const context = createMockHandlerContext(withPanel ? { panel: createMockWebviewPanel() } : {});
    (context.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(project);
    return context;
}

let dir: string;
beforeEach(() => {
    jest.clearAllMocks();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-export-'));
    mockGitHub.mockReturnValue({ repoOperations, repoArchive });
    repoOperations.getRepository.mockResolvedValue({ fullName: 'steve/kukla-bodea', defaultBranch: 'main', isPrivate: false });
    repoArchive.downloadRepoArchive.mockResolvedValue(archive());
    mockSettingsDialog.mockResolvedValue({ success: true, data: { path: '/picked/kukla-bodea.project.demo-builder.json' } });
    mockSettingsFile.mockResolvedValue({ path: '/p/kukla-bodea.project.demo-builder.json', verify: 'x' });
    global.fetch = jest.fn(async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
});

describe('handleExportDemoBundle', () => {
    it('refuses without a project, with nothing ticked, and refuses the storefront part for a headless project', async () => {
        expect(await handleExportDemoBundle(contextFor(null, true), undefined)).toMatchObject({ success: false, error: 'No project found' });
        expect(await handleExportDemoBundle(contextFor(edsProject(dir), true), { setup: false, storefront: false })).toMatchObject({ success: false, error: NOTHING_TICKED });
        const headless = createMockProject({ selectedStack: 'headless-paas', path: dir });
        expect(await handleExportDemoBundle(contextFor(headless, true), { storefront: true })).toMatchObject({ success: false, error: NO_STOREFRONT_TO_BUNDLE });
    });

    it('with setup alone hands over to the settings export: the save dialog from the webview, a credential-free file for an agent', async () => {
        mockSettingsDialog.mockResolvedValueOnce({ success: true, data: { success: true, filePath: '/Users/steve/kukla-bodea.json' } });
        const fromDialog = await handleExportDemoBundle(contextFor(edsProject(dir), true), { setup: true, storefront: false });
        // Walk F236: the window says where it went, so the settings export's own pop-up stays quiet,
        // and its answer reads as the bundle's, which the window's result is drawn from.
        expect(mockSettingsDialog).toHaveBeenCalledWith(expect.anything(), expect.anything(), { announce: false });
        expect(fromDialog).toEqual({ success: true, data: { path: '/Users/steve/kukla-bodea.json', fileCount: 1, parts: ['setup'] } });

        mockSettingsDialog.mockResolvedValueOnce({ success: true, data: { success: false, error: 'cancelled' } });
        const dismissed = await handleExportDemoBundle(contextFor(edsProject(dir), true), { setup: true, storefront: false });
        expect(dismissed).toEqual({ success: true, data: { cancelled: true } });

        const agent = contextFor(edsProject(dir), false);
        const headless = await handleExportDemoBundle(agent, { setup: true, storefront: false, path: 'out.json' });
        expect(mockSettingsFile).toHaveBeenCalledWith(expect.anything(), { path: 'out.json', globalState: agent.context.globalState });
        expect(headless).toEqual({ success: true, data: { path: '/p/kukla-bodea.project.demo-builder.json', fileCount: 1, parts: ['setup'] } });
    });

    it('asks where with the save dialog from the webview, and answers cancelled when dismissed', async () => {
        mockSave.mockResolvedValue(undefined);
        const result = await handleExportDemoBundle(contextFor(edsProject(dir), true), undefined);
        expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ filters: { 'Demo bundle': ['zip'] } }));
        expect(result).toEqual({ success: true, data: { cancelled: true } });
        expect(repoArchive.downloadRepoArchive).not.toHaveBeenCalled();
    });

    it('writes the bundle where the dialog said: setup without credentials, storefront from the default branch with the description inside', async () => {
        const target = path.join(dir, 'anywhere.zip');
        mockSave.mockResolvedValue({ fsPath: target });
        repoOperations.getRepository.mockResolvedValue({ fullName: 'steve/kukla-bodea', defaultBranch: 'develop', isPrivate: false });

        const result = await handleExportDemoBundle(contextFor(edsProject(dir), true), undefined);

        expect(repoArchive.downloadRepoArchive).toHaveBeenCalledWith('steve', 'kukla-bodea', 'develop');
        expect(result).toMatchObject({ success: true, data: { path: target, fileCount: 3, parts: ['setup', 'storefront'] } });
        const written = new AdmZip(fs.readFileSync(target));
        const setup = JSON.parse(written.readAsText('kukla-bodea-demo-bundle/setup.demo-builder.json'));
        expect(setup).not.toHaveProperty('includesSecrets');
        expect(JSON.stringify(setup)).not.toContain('fake-test-pw-not-a-secret');
        const description = JSON.parse(written.readAsText('kukla-bodea-demo-bundle/storefront/demo.demo-builder.json'));
        expect(description).toMatchObject({ kind: 'demo', name: 'Bodea', contentSource: { org: 'skukla', site: 'kukla-bodea' } });
    });

    // Step 07: the bundle's setup part carries a library pack by reference, as the plain file does.
    it('remembers a library pack went out in the bundle, and not when the setup part was left out', async () => {
        const pack = { name: 'acme-1a2b3c', version: '20261029-183005', store: 'library' as const };
        const withSetup = contextFor(edsProject(dir, { datapack: pack }), false);
        await handleExportDemoBundle(withSetup, undefined);
        expect(withSetup.context.globalState.update).toHaveBeenCalledWith(SHARED_IN_FILES_KEY, {
            'acme-1a2b3c@20261029-183005': { at: expect.any(String) },
        });

        const storefrontOnly = contextFor(edsProject(dir, { datapack: pack }), false);
        await handleExportDemoBundle(storefrontOnly, { setup: false });
        expect(storefrontOnly.context.globalState.update).not.toHaveBeenCalled();
    });

    it('with no panel writes <project>-demo-bundle.zip inside the project directory, and keeps a given path inside it', async () => {
        const result = await handleExportDemoBundle(contextFor(edsProject(dir), false), { setup: false });
        expect(result).toMatchObject({ success: true, data: { path: path.join(fs.realpathSync(dir), 'kukla-bodea-demo-bundle.zip'), parts: ['storefront'] } });
        expect(mockSave).not.toHaveBeenCalled();

        const outside = await handleExportDemoBundle(contextFor(edsProject(dir), false), { path: '../escape.zip' });
        expect(outside).toMatchObject({ success: false, error: 'The demo bundle cannot be saved there.' });
        expect(fs.existsSync(path.join(dir, '..', 'escape.zip'))).toBe(false);
    });

    it("says the bundle was not saved, GitHub's words for an agent", async () => {
        repoArchive.downloadRepoArchive.mockRejectedValue(new Error('Failed to download archive: HTTP 404'));
        // Our sentence on the screen, GitHub's words for an agent (PL-124 slice 5).
        expect(await handleExportDemoBundle(contextFor(edsProject(dir), false), undefined)).toEqual({
            success: false,
            error: 'The demo bundle was not saved.',
            agentDetail: 'Failed to download archive: HTTP 404',
        });
    });
});
