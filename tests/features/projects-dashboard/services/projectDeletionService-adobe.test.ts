/**
 * "Remove the API Mesh and Integrations" on a project delete (AB-87, owner 2026-12-07):
 * `runProjectDelete` handed the Adobe removal door. The owner's answers this suite holds:
 *
 * 1. A removal that stops keeps the project, and says what is still in Adobe.
 * 2. With nobody to ask, no Adobe sign-in refuses the Adobe part, and since that is known before
 *    anything runs, nothing is deleted. The removal runs AFTER the storefront.
 * 3. Kept, and said so, when another local project uses the same Adobe workspace.
 */

import {
    mockDeleteDaLiveSite,
    mockDeleteRepository,
    mockDeleteSiteConfig,
    mockRemoveSitePermissions,
    mockEnsureDaLiveAuth,
    mockGetToken,
    mockRemoveDataBeforeDelete,
    mockRm,
    runProjectDelete,
} from './projectDeletionService.testUtils';
import {
    SERVICES,
    context,
    edsProject,
    mockDeleteAdminApiKey,
    mockListAllPages,
    mockListPublishedPaths,
    mockUnpublishPages,
} from './projectDeletionService.fixtures';
import { plain, plainName } from '@/core/utils/plainText';
import type {
    AdobeRemovalDoor,
    AdobeRemovalResult,
} from '@/features/projects-dashboard/services/adobeDeploymentRemoval';
import { ADOBE_NOT_SIGNED_IN } from '@/features/projects-dashboard/services/deleteSignInRefusals';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/** The order things happened in, across the storefront, the Adobe removals and the files. */
let order: string[] = [];

/** A project with a storefront, an integration bringing an ERP, and the mesh, on workspace ws-1. */
function deployedProject(): Project {
    return edsProject({
        adobe: { organization: 'org-1', projectId: 'p-1', workspace: 'ws-1' },
        appBuilderComponents: {
            'commerce-mesh': {
                kind: 'mesh',
                status: 'deployed',
                source: { owner: 'acme', repo: 'mesh' },
            },
            'erp-sync': {
                kind: 'integration',
                status: 'deployed',
                name: 'ERP Sync',
                source: { owner: 'acme', repo: 'erp' },
            },
        },
    });
}

/** A fake door: signed in, guards pass, and each removal takes the record out, as the real one does. */
function door(
    over: Partial<{ signedIn: boolean; guardError: string; failOn: string }> = {}
): AdobeRemovalDoor & {
    isSignedIn: jest.Mock;
    remove: jest.Mock;
    guard: jest.Mock;
} {
    return {
        isSignedIn: jest.fn(async () => over.signedIn ?? true),
        guard: jest.fn(async () =>
            over.guardError ? { error: plainName(over.guardError) } : undefined
        ),
        remove: jest.fn(async (project: Project, id: string): Promise<AdobeRemovalResult> => {
            order.push(`remove:${id}`);
            if (id === over.failOn)
                return {
                    success: false,
                    error: plain('Its store setup was not fully undone.'),
                    agentDetail: 'raw words',
                };
            delete project.appBuilderComponents?.[id];
            return {
                success: true,
                ...(id === 'erp-sync'
                    ? { warnings: [plain('ERP Sync left one action running.')] }
                    : {}),
            };
        }),
    };
}

function deleteWith(
    ctx: HandlerContext,
    project: Project,
    adobe: AdobeRemovalDoor | undefined,
    nobodyToAsk = false,
    deleteGitHubRepo = true
) {
    return runProjectDelete(
        ctx,
        project,
        {
            cleanupOptions: {
                deleteGitHubRepo,
                deleteDaLiveSite: false,
                removeDatapackData: true,
                ...(nobodyToAsk ? { nobodyToAsk: true as const } : {}),
            },
            askName: { given: undefined },
            cleanupResults: [],
            services: SERVICES,
            ...(adobe ? { adobe } : {}),
        },
        jest.fn()
    );
}

beforeEach(() => {
    jest.clearAllMocks();
    order = [];
    mockRm.mockImplementation(async () => void order.push('files'));
    mockGetToken.mockResolvedValue('gh-token');
    mockDeleteRepository.mockImplementation(async () => void order.push('repository'));
    mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });
    mockRemoveDataBeforeDelete.mockImplementation(async () => (order.push('data'), {}));
    mockListAllPages.mockResolvedValue([]);
    mockListPublishedPaths.mockResolvedValue([]);
    mockUnpublishPages.mockResolvedValue({
        success: true,
        count: 0,
        total: 0,
        liveFailed: 0,
        previewFailed: 0,
    });
    mockDeleteAdminApiKey.mockResolvedValue({ success: true });
});

describe('the Adobe step of a delete', () => {
    it('removes each integration, then the mesh, after the storefront and before the files', async () => {
        const fake = door();

        const ran = await deleteWith(context(), deployedProject(), fake);

        expect(order).toEqual([
            'data',
            'repository',
            'remove:erp-sync',
            'remove:commerce-mesh',
            'files',
        ]);
        expect(ran.stopped).toBeUndefined();
        expect(ran.adobe).toEqual({
            removed: ['ERP Sync', 'API Mesh'],
            left: [],
            warnings: ['ERP Sync left one action running.'],
        });
    });

    it('keeps the project and names what is still in Adobe when a removal stops (owner answer 1)', async () => {
        const ran = await deleteWith(
            context(),
            deployedProject(),
            door({ failOn: 'commerce-mesh' })
        );

        expect(order).not.toContain('files');
        expect(ran.stopped).toBe(
            'Removing the API Mesh and integrations stopped, so the project was kept. Its store setup was not fully undone. Still in Adobe: API Mesh.'
        );
        expect(ran.adobe).toMatchObject({
            removed: ['ERP Sync'],
            left: ['API Mesh'],
            agentDetail: 'raw words',
        });
    });

    it('with nobody to ask and no Adobe sign-in, deletes nothing at all (owner answer 2)', async () => {
        const fake = door({ signedIn: false });

        const ran = await deleteWith(context(), deployedProject(), fake, true);

        expect(order).toStrictEqual([]);
        expect(ran.stopped).toBe(ADOBE_NOT_SIGNED_IN);
        expect(fake.guard).not.toHaveBeenCalled();
        expect(ran.adobe).toEqual({ removed: [], left: ['ERP Sync', 'API Mesh'] });
    });

    it('signed in, a refusal it can check up front (another org) deletes nothing', async () => {
        const fake = door({ guardError: 'Project uses a different Adobe organization.' });

        const ran = await deleteWith(context(), deployedProject(), fake);

        expect(order).toStrictEqual([]);
        expect(ran.stopped).toBe(
            'Project uses a different Adobe organization. The API Mesh and integrations could not be removed, so nothing was deleted.'
        );
    });

    it('signed out with someone to ask, asks only after the storefront, and a declined sign-in keeps the project', async () => {
        const fake = door({ signedIn: false });
        fake.guard.mockImplementation(async () => {
            order.push('sign-in asked');
            return { error: plain('Adobe sign-in required.') };
        });

        const ran = await deleteWith(context(), deployedProject(), fake);

        expect(order).toEqual(['data', 'repository', 'sign-in asked']);
        expect(ran.stopped).toBe(
            'Adobe sign-in required. The API Mesh and integrations were not removed, so the project was kept. Still in Adobe: ERP Sync, API Mesh.'
        );
    });

    it('keeps them, and says so, when another local project uses the same workspace (owner answer 3)', async () => {
        const ctx = context();
        const other = edsProject({
            name: 'other',
            title: 'Other Demo',
            path: '/projects/other',
            adobe: { workspace: 'ws-1' },
        });
        (ctx.stateManager.getAllProjects as jest.Mock).mockResolvedValue([
            { name: 'demo-project', path: '/projects/demo', lastModified: new Date() },
            { name: 'other', path: '/projects/other', lastModified: new Date() },
        ]);
        (ctx.stateManager.loadProjectFromPath as jest.Mock).mockImplementation(
            async (path: string) => (path === '/projects/other' ? other : null)
        );
        const fake = door();

        const ran = await deleteWith(ctx, deployedProject(), fake);

        expect(fake.remove).not.toHaveBeenCalled();
        expect(fake.isSignedIn).not.toHaveBeenCalled();
        expect(order).toContain('files');
        expect(ran.adobe).toEqual({
            removed: [],
            left: ['ERP Sync', 'API Mesh'],
            kept: 'API Mesh and integrations kept: Other Demo also uses this Adobe workspace.',
        });
    });

    it('a project on the same workspace deleted later in the batch: removes what only this one has, leaves it what it records too', async () => {
        const ctx = context();
        const other = edsProject({
            name: 'other',
            title: 'Other Demo',
            path: '/projects/other',
            adobe: { workspace: 'ws-1' },
            appBuilderComponents: {
                'commerce-mesh': {
                    kind: 'mesh',
                    status: 'deployed',
                    source: { owner: 'acme', repo: 'mesh' },
                },
            },
        });
        (ctx.stateManager.getAllProjects as jest.Mock).mockResolvedValue([
            { name: 'other', path: '/projects/other', lastModified: new Date() },
        ]);
        (ctx.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(other);
        const fake = door();

        const ran = await runProjectDelete(
            ctx,
            deployedProject(),
            {
                cleanupOptions: {
                    deleteGitHubRepo: false,
                    deleteDaLiveSite: false,
                    removeDatapackData: false,
                },
                askName: { given: undefined },
                cleanupResults: [],
                services: SERVICES,
                adobe: fake,
                goingAfter: ['/projects/other'],
            },
            jest.fn()
        );

        expect(order).toEqual(['remove:erp-sync', 'files']);
        expect(ran.adobe).toEqual({
            removed: ['ERP Sync'],
            left: ['API Mesh'],
            warnings: ['ERP Sync left one action running.'],
            kept: 'API Mesh kept: Other Demo also uses its Adobe workspace.',
        });
    });

    it('another project on the workspace keeps only what is in it: an integration in a workspace of its own goes (AB-23)', async () => {
        const ctx = context();
        const project = deployedProject();
        project.appBuilderComponents!['erp-sync'].workspace = { id: 'ws-erp', name: 'ERPSync' };
        const other = edsProject({ name: 'other', title: 'Other Demo', path: '/projects/other', adobe: { workspace: 'ws-1' } });
        (ctx.stateManager.getAllProjects as jest.Mock).mockResolvedValue([
            { name: 'other', path: '/projects/other', lastModified: new Date() },
        ]);
        (ctx.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(other);
        const fake = door();

        const ran = await deleteWith(ctx, project, fake);

        expect(order).toEqual(['data', 'repository', 'remove:erp-sync', 'files']);
        expect(ran.adobe).toMatchObject({
            removed: ['ERP Sync'],
            left: ['API Mesh'],
            kept: 'API Mesh kept: Other Demo also uses its Adobe workspace.',
        });
    });

    it('a later project in the batch with the same id in another workspace has another deployment: this one removes its own', async () => {
        const ctx = context();
        const project = deployedProject();
        project.appBuilderComponents!['erp-sync'].workspace = { id: 'ws-erp-a', name: 'ERPSyncA' };
        const other = edsProject({
            name: 'other',
            title: 'Other Demo',
            path: '/projects/other',
            adobe: { workspace: 'ws-1' },
            appBuilderComponents: {
                'commerce-mesh': { kind: 'mesh', status: 'deployed', source: { owner: 'acme', repo: 'mesh' } },
                'erp-sync': {
                    kind: 'integration',
                    status: 'deployed',
                    source: { owner: 'acme', repo: 'erp' },
                    workspace: { id: 'ws-erp-b', name: 'ERPSyncB' },
                },
            },
        });
        (ctx.stateManager.getAllProjects as jest.Mock).mockResolvedValue([]);
        (ctx.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(other);
        const fake = door();

        const ran = await runProjectDelete(
            ctx,
            project,
            {
                cleanupOptions: { deleteGitHubRepo: false, deleteDaLiveSite: false, removeDatapackData: false },
                askName: { given: undefined },
                cleanupResults: [],
                services: SERVICES,
                adobe: fake,
                goingAfter: ['/projects/other'],
            },
            jest.fn()
        );

        expect(order).toEqual(['remove:erp-sync', 'files']);
        // The mesh stays for the later row, and is said as still in Adobe.
        expect(ran.adobe).toMatchObject({ removed: ['ERP Sync'], left: ['API Mesh'] });
    });

    it('removes nothing, and asks no sign-in, when a later project in the batch records all of them', async () => {
        const ctx = context();
        const other = edsProject({
            name: 'other',
            path: '/projects/other',
            adobe: { workspace: 'ws-1' },
            appBuilderComponents: deployedProject().appBuilderComponents,
        });
        (ctx.stateManager.getAllProjects as jest.Mock).mockResolvedValue([]);
        (ctx.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(other);
        const fake = door();

        const ran = await runProjectDelete(
            ctx,
            deployedProject(),
            {
                cleanupOptions: {
                    deleteGitHubRepo: false,
                    deleteDaLiveSite: false,
                    removeDatapackData: false,
                },
                askName: { given: undefined },
                cleanupResults: [],
                services: SERVICES,
                adobe: fake,
                goingAfter: ['/projects/other'],
            },
            jest.fn()
        );

        expect(fake.isSignedIn).not.toHaveBeenCalled();
        expect(order).toEqual(['files']);
        expect(ran.adobe).toMatchObject({ removed: [], left: ['ERP Sync', 'API Mesh'] });
    });

    it('with nobody to ask, a sign-in that lapses during the storefront keeps the project and says what to do', async () => {
        const fake = door();
        fake.isSignedIn.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

        const ran = await deleteWith(context(), deployedProject(), fake, true);

        expect(order).not.toContain('files');
        expect(ran.stopped).toBe(
            'Not signed in to Adobe, so the project was kept. Sign in to Adobe, then delete again. Still in Adobe: ERP Sync, API Mesh.'
        );
    });

    // Owner 2026-12-07: a storefront the delete leaves is republished, as Remove does.
    it('tells each removal the storefront is going when this delete took its repository', async () => {
        const fake = door();

        await deleteWith(context(), deployedProject(), fake);

        expect(fake.remove.mock.calls.map((call) => call[3])).toEqual([
            { storefrontGoing: true },
            { storefrontGoing: true },
        ]);
    });

    it('tells each removal the storefront stays when the SC kept the repository', async () => {
        const fake = door();

        await deleteWith(context(), deployedProject(), fake, false, false);

        expect(order).toEqual(['data', 'remove:erp-sync', 'remove:commerce-mesh', 'files']);
        expect(fake.remove.mock.calls.map((call) => call[3])).toEqual([
            { storefrontGoing: false },
            { storefrontGoing: false },
        ]);
    });

    it('tells each removal the storefront is going when this delete took its DA.live site, the repository kept', async () => {
        mockDeleteDaLiveSite.mockResolvedValue({ success: true });
        mockRemoveSitePermissions.mockResolvedValue({ success: true });
        mockDeleteSiteConfig.mockResolvedValue({ success: true });
        const fake = door();
        const project = deployedProject();

        await runProjectDelete(
            context(),
            project,
            {
                cleanupOptions: { deleteGitHubRepo: false, deleteDaLiveSite: true },
                askName: { given: undefined },
                cleanupResults: [],
                services: SERVICES,
                adobe: fake,
            },
            jest.fn()
        );

        expect(fake.remove.mock.calls.map((call) => call[3])).toEqual([
            { storefrontGoing: true },
            { storefrontGoing: true },
        ]);
    });

    it('a project with no Edge Delivery storefront: its frontend goes with the files, so nothing is republished', async () => {
        const fake = door();
        const headless = deployedProject();
        delete headless.componentInstances?.['eds-storefront'];

        await deleteWith(context(), headless, fake, false, false);

        expect(fake.remove.mock.calls.map((call) => call[3])).toEqual([
            { storefrontGoing: true },
            { storefrontGoing: true },
        ]);
    });

    it('tells each removal the storefront stays when the repository could not be deleted', async () => {
        mockDeleteRepository.mockRejectedValue(new Error('403'));
        const fake = door();

        await deleteWith(context(), deployedProject(), fake);

        expect(fake.remove.mock.calls.map((call) => call[3])).toEqual([
            { storefrontGoing: false },
            { storefrontGoing: false },
        ]);
    });

    it('touches nothing in Adobe when the box is unticked, or the project has nothing there', async () => {
        const unticked = await deleteWith(context(), deployedProject(), undefined);
        const fake = door();
        const nothing = await deleteWith(context(), edsProject(), fake);

        expect(unticked.adobe).toBeUndefined();
        expect(nothing.adobe).toBeUndefined();
        expect(fake.isSignedIn).not.toHaveBeenCalled();
        expect(fake.remove).not.toHaveBeenCalled();
    });
});
