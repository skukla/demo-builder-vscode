/**
 * Runner ↔ App Management install wiring (2026-08-27).
 *
 * After a SUCCESSFUL deploy of a `lifecycle: 'app-management'` entry, the
 * runner calls the injected installer, persists the outcome on the keyed
 * entry's `installation` record, and — critically — never fails the deploy on
 * an install failure (deployed-but-dormant, hands-back recorded). Deploy-only
 * entries never invoke it.
 */

import { addAppBuilderComponent } from '@/features/app-builder/services/appBuilderAddRun';
import { deployAppBuilderComponent } from '@/features/app-builder/services/appBuilderRedeployRun';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import {
    INTEGRATION_ENTRY,
    createDeps,
    createProject,
} from './appBuilderComponentRunner.testUtils';

const KIT_ENTRY: AppBuilderComponentCatalogEntry = {
    id: 'commerce-integration-starter-kit',
    name: 'Commerce Integration Starter Kit',
    description: 'The kit',
    kind: 'integration',
    layout: 'extension',
    lifecycle: 'app-management',
    source: { owner: 'adobe', repo: 'commerce-integration-starter-kit', branch: 'main' },
};

const KIT_URLS = {
    'app-management/installation':
        'https://ns.adobeioruntime.net/api/v1/web/app-management/installation',
};

function kitDeps(overrides: Partial<Record<string, unknown>> = {}) {
    const installAppManagement =
        (overrides.installAppManagement as jest.Mock | undefined) ??
        jest.fn().mockResolvedValue({ status: 'installed' });
    const deps = createDeps({
        deployApp: jest.fn().mockResolvedValue({
            success: true,
            data: { url: 'https://app/api', deployedUrls: KIT_URLS },
        }),
        ...overrides,
        installAppManagement,
    });
    return { deps, installAppManagement };
}

// The add path verifies the cloned repo's layout on disk; mock the detector to
// agree with the entry so the door admits it.
jest.mock('@/features/app-builder/services/appConfigPackages', () => ({
    listDeclaredPackageNames: jest.fn().mockResolvedValue([]),
    listDeclaredExtensionPoints: jest.fn().mockResolvedValue([]),
    listDeclaredTriggersAndRules: jest.fn().mockResolvedValue({ triggers: [], rules: [] }),
    detectAppLayout: jest.fn(async () => 'extension'),
}));

describe('S2S deploy-env wiring', () => {
    it('add: an app-management entry deploys WITH the resolved IMS env (args pinned)', async () => {
        const s2sEnv = { AIO_COMMERCE_AUTH_IMS_CLIENT_ID: 'client-id-abc' };
        const resolveAppManagementEnv = jest.fn().mockResolvedValue(s2sEnv);
        const { deps } = kitDeps({ resolveAppManagementEnv });
        const project = createProject();

        await addAppBuilderComponent(project, KIT_ENTRY, deps);

        expect(resolveAppManagementEnv).toHaveBeenCalledWith(project, KIT_ENTRY.id);
        expect(deps.deployApp).toHaveBeenCalledWith(
            expect.any(String),
            expect.any(String),
            expect.anything(),
            expect.anything(),
            expect.objectContaining({ extraEnv: s2sEnv })
        );
    });

    it('add: a resolve FAILURE fails the deploy — a kit without credentials deploys broken', async () => {
        const { deps, installAppManagement } = kitDeps({
            resolveAppManagementEnv: jest.fn().mockRejectedValue(new Error('no S2S credential')),
        });
        const project = createProject();

        const result = await addAppBuilderComponent(project, KIT_ENTRY, deps);

        expect(result.success).toBe(false);
        expect(result.error).toBe("Couldn't read the app's Adobe credentials.");
        expect(result.agentDetail).toBe('no S2S credential');
        expect(deps.deployApp).not.toHaveBeenCalled();
        expect(installAppManagement).not.toHaveBeenCalled();
    });

    it('add: a deploy-only entry never consults the resolver and passes no extra env', async () => {
        // The suite's layout detector answers 'extension' (the kit's shape);
        // this standalone entry needs the matching answer to pass the door.
        const { detectAppLayout } = jest.requireMock(
            '@/features/app-builder/services/appConfigPackages'
        );
        (detectAppLayout as jest.Mock).mockResolvedValueOnce('standalone');
        const resolveAppManagementEnv = jest.fn();
        const { deps } = kitDeps({ resolveAppManagementEnv });
        const project = createProject();

        await addAppBuilderComponent(project, INTEGRATION_ENTRY, deps);

        expect(resolveAppManagementEnv).not.toHaveBeenCalled();
        expect(deps.deployApp).toHaveBeenCalledWith(
            expect.any(String),
            expect.any(String),
            expect.anything(),
            expect.anything(),
            expect.objectContaining({ extraEnv: undefined })
        );
    });

    it('redeploy: an app-management entry re-runs the union subscribe (entitlement)', async () => {
        const { deps } = kitDeps({ catalog: [KIT_ENTRY] });
        const project = createProject({
            appBuilderComponents: {
                [KIT_ENTRY.id]: {
                    kind: 'integration',
                    status: 'deployed',
                    source: KIT_ENTRY.source,
                },
            },
            componentInstances: {
                [KIT_ENTRY.id]: {
                    id: KIT_ENTRY.id,
                    name: KIT_ENTRY.name,
                    status: 'ready',
                    path: '/proj/components/kit',
                },
            },
        });

        await deployAppBuilderComponent(project, KIT_ENTRY.id, deps);

        // The third argument is the step reporter the subscribe narrates through; the
        // fourth names the component, so the subscribe targets its own workspace.
        expect(deps.subscribeRequiredApis).toHaveBeenCalledWith(
            [KIT_ENTRY],
            project,
            expect.any(Function),
            { forComponent: KIT_ENTRY.id },
        );
    });

    it('redeploy: a deploy-only entry still skips the subscribe (adds own it)', async () => {
        const { deps } = kitDeps({ catalog: [INTEGRATION_ENTRY] });
        const project = createProject({
            appBuilderComponents: {
                [INTEGRATION_ENTRY.id]: {
                    kind: 'integration',
                    status: 'deployed',
                    source: INTEGRATION_ENTRY.source,
                },
            },
            componentInstances: {
                [INTEGRATION_ENTRY.id]: {
                    id: INTEGRATION_ENTRY.id,
                    name: INTEGRATION_ENTRY.name,
                    status: 'ready',
                    path: '/proj/components/erp',
                },
            },
        });

        await deployAppBuilderComponent(project, INTEGRATION_ENTRY.id, deps);

        expect(deps.subscribeRequiredApis).not.toHaveBeenCalled();
    });
});

describe('install-after-deploy wiring', () => {
    it('add: an app-management entry installs after deploy, args pinned', async () => {
        const { deps, installAppManagement } = kitDeps();
        const project = createProject();

        const result = await addAppBuilderComponent(project, KIT_ENTRY, deps);

        expect(result.success).toBe(true);
        expect(installAppManagement).toHaveBeenCalledWith(project, KIT_ENTRY.id, expect.any(Function), {
            appVersion: undefined,
            since: expect.any(String),
        });
        expect(project.appBuilderComponents?.[KIT_ENTRY.id]?.installation).toMatchObject({
            status: 'installed',
        });
    });

    it('add: the manifest version read from the clone goes to the install pass and onto the record', async () => {
        const { deps, installAppManagement } = kitDeps();
        installAppManagement.mockResolvedValue({
            status: 'installed',
            version: '0.2.0',
            detail: 'Installed in Commerce at version 0.2.0.',
        });
        const readAppVersion = jest.fn().mockResolvedValue('0.2.0');
        const project = createProject();
        const before = Date.now();

        await addAppBuilderComponent(project, KIT_ENTRY, { ...deps, readAppVersion });

        const [, , , options] = installAppManagement.mock.calls[0];
        expect(options.appVersion).toBe('0.2.0');
        expect(Date.parse(options.since)).toBeGreaterThanOrEqual(before - 1);
        expect(project.appBuilderComponents?.[KIT_ENTRY.id]?.installation).toMatchObject({
            status: 'installed',
            version: '0.2.0',
            detail: 'Installed in Commerce at version 0.2.0.',
        });
    });

    it('add: an install FAILURE keeps the deploy green and records the hands-back', async () => {
        const { deps } = kitDeps({
            installAppManagement: jest.fn().mockResolvedValue({
                status: 'failed',
                detail: 'The install call failed. Finish in Commerce Admin.',
                reason: 'Set association failed (HTTP 500)',
            }),
        });
        const project = createProject();

        const result = await addAppBuilderComponent(project, KIT_ENTRY, deps);

        expect(result.success).toBe(true);
        // The record keeps our sentence, so the run's answer is where an agent reads why.
        expect(result.agentDetail).toBe('Set association failed (HTTP 500)');
        expect(project.appBuilderComponents?.[KIT_ENTRY.id]?.status).toBe('deployed');
        expect(project.appBuilderComponents?.[KIT_ENTRY.id]?.installation).toMatchObject({
            status: 'failed',
            detail: expect.stringContaining('Commerce Admin'),
        });
    });

    it('add: a deploy-only entry never touches the installer', async () => {
        // Match the detector to this standalone entry, or the add is refused at
        // the layout door and "not called" would pass without the deploy ever
        // running (a silent false pass this suite shipped with).
        const { detectAppLayout } = jest.requireMock(
            '@/features/app-builder/services/appConfigPackages'
        );
        (detectAppLayout as jest.Mock).mockResolvedValueOnce('standalone');
        const { deps, installAppManagement } = kitDeps();
        const project = createProject();

        const result = await addAppBuilderComponent(project, INTEGRATION_ENTRY, deps);

        expect(result.success).toBe(true);
        expect(installAppManagement).not.toHaveBeenCalled();
    });

    it('redeploy: a persisted kit instance re-installs (capabilities via entryFromState)', async () => {
        // The id is NOT in the catalog — the runner reconstructs the entry from
        // state, which must recover lifecycle 'app-management' through source
        // recognition or this call never happens.
        const { deps, installAppManagement } = kitDeps({ catalog: [] });
        const project = createProject({
            appBuilderComponents: {
                'order-sync': {
                    kind: 'integration',
                    status: 'deployed',
                    name: 'Order Sync',
                    source: { owner: 'adobe', repo: 'commerce-integration-starter-kit' },
                },
            },
            componentInstances: {
                'order-sync': {
                    id: 'order-sync',
                    name: 'Order Sync',
                    status: 'ready',
                    path: '/proj/components/order-sync',
                },
            },
        });

        const result = await deployAppBuilderComponent(project, 'order-sync', deps);

        expect(result.success).toBe(true);
        expect(installAppManagement).toHaveBeenCalled();
    });

    it('redeploy: a plain custom app (no seed source) never touches the installer', async () => {
        const { deps, installAppManagement } = kitDeps({ catalog: [] });
        const project = createProject({
            appBuilderComponents: {
                'my-app': {
                    kind: 'integration',
                    status: 'deployed',
                    source: { owner: 'acme', repo: 'erp-bridge' },
                },
            },
            componentInstances: {
                'my-app': {
                    id: 'my-app',
                    name: 'My App',
                    status: 'ready',
                    path: '/proj/components/my-app',
                },
            },
        });

        await deployAppBuilderComponent(project, 'my-app', deps);

        expect(installAppManagement).not.toHaveBeenCalled();
    });
});

describe('the ERP filled after the install (AB-26y)', () => {
    // The ERP integration: its install stands, so Demo Builder fills the ERP it serves
    // from Commerce (fillErpForProject), where the integration used to copy it itself.
    const ERP_ENTRY: AppBuilderComponentCatalogEntry = {
        ...KIT_ENTRY,
        id: 'erp-integration',
        name: 'ERP Integration',
        fillsSystem: true,
    };

    function erpDeps(overrides: Partial<Record<string, unknown>> = {}) {
        const fillSystem =
            (overrides.fillSystem as jest.Mock | undefined) ?? jest.fn().mockResolvedValue({ status: 'filled' });
        const { deps, installAppManagement } = kitDeps({ ...overrides, fillSystem });
        return { deps, installAppManagement, fillSystem };
    }

    it('add: an INSTALLED entry that fills its system fills it for this project (args pinned)', async () => {
        const { deps, fillSystem } = erpDeps();
        const project = createProject();

        const result = await addAppBuilderComponent(project, ERP_ENTRY, deps);

        expect(result.success).toBe(true);
        expect(fillSystem).toHaveBeenCalledWith(project, ERP_ENTRY, expect.any(Function));
    });

    it('add: an install that FAILED or was skipped fills nothing', async () => {
        for (const status of ['failed', 'skipped'] as const) {
            const { deps, fillSystem } = erpDeps({
                installAppManagement: jest.fn().mockResolvedValue({ status, detail: 'reason' }),
            });

            await addAppBuilderComponent(createProject(), ERP_ENTRY, deps);

            expect(fillSystem).not.toHaveBeenCalled();
        }
    });

    it('add: an entry that fills no system never touches it, installed or not', async () => {
        const { deps, fillSystem } = erpDeps();

        await addAppBuilderComponent(createProject(), KIT_ENTRY, deps);

        expect(fillSystem).not.toHaveBeenCalled();
    });

    it("add: the fill's steps show under the demo-data stage", async () => {
        const onProgress = jest.fn();
        const fillSystem = jest.fn(async (_project: unknown, _entry: unknown, onStep: (step: string) => void) => {
            onStep('Sent 25 of 182 products');
            return { status: 'filled' };
        });
        const { deps } = erpDeps({ onProgress, fillSystem });

        await addAppBuilderComponent(createProject(), ERP_ENTRY, deps);

        expect(onProgress).toHaveBeenCalledWith('Loading demo data', 'Sent 25 of 182 products');
    });

    it('add: a fill that stops keeps the deploy AND the install green, and says why', async () => {
        const onProgress = jest.fn();
        const { deps } = erpDeps({
            onProgress,
            fillSystem: jest.fn().mockResolvedValue({ status: 'failed', detail: 'Commerce answered 401 for products' }),
        });
        const project = createProject();

        const result = await addAppBuilderComponent(project, ERP_ENTRY, deps);

        expect(result.success).toBe(true);
        expect(project.appBuilderComponents?.[ERP_ENTRY.id]?.installation).toMatchObject({ status: 'installed' });
        expect(onProgress).toHaveBeenCalledWith('Loading demo data', 'Demo data did not load: Commerce answered 401 for products');
    });

    // Owner, 2026-10-22: adding the ERP integration prepares the store first, because the fill
    // relies on erp_owner being in the attribute sets and on the ERP's warehouse existing.
    it('add: an INSTALLED entry that fills its system prepares the store first, then fills (args pinned)', async () => {
        const prepareStore = jest.fn().mockResolvedValue({ status: 'prepared' });
        const { deps, fillSystem } = erpDeps({ prepareStore });
        const project = createProject();

        await addAppBuilderComponent(project, ERP_ENTRY, deps);

        expect(prepareStore).toHaveBeenCalledWith(project, ERP_ENTRY, expect.any(Function));
        expect(prepareStore.mock.invocationCallOrder[0]).toBeLessThan(fillSystem.mock.invocationCallOrder[0]);
    });

    it("add: the preparation's steps show under the preparing stage", async () => {
        const onProgress = jest.fn();
        const prepareStore = jest.fn(async (_project: unknown, _entry: unknown, onStep: (step: string) => void) => {
            onStep('ERP attributes: Applying');
            return { status: 'prepared' };
        });
        const { deps } = erpDeps({ onProgress, prepareStore });

        await addAppBuilderComponent(createProject(), ERP_ENTRY, deps);

        expect(onProgress).toHaveBeenCalledWith('Applying the demo setup', 'ERP attributes: Applying');
    });

    it('add: a preparation that stops keeps the add green, still fills, and says why', async () => {
        const onProgress = jest.fn();
        const prepareStore = jest.fn().mockResolvedValue({ status: 'failed', detail: 'Commerce answered 403' });
        const { deps, fillSystem } = erpDeps({ onProgress, prepareStore });

        const result = await addAppBuilderComponent(createProject(), ERP_ENTRY, deps);

        expect(result.success).toBe(true);
        expect(fillSystem).toHaveBeenCalled();
        expect(onProgress).toHaveBeenCalledWith(
            'Applying the demo setup',
            'The demo setup was not applied: Commerce answered 403. Use Apply all in the demo setup.',
        );
    });

    it('add: an install that FAILED or was skipped prepares nothing', async () => {
        for (const status of ['failed', 'skipped'] as const) {
            const prepareStore = jest.fn().mockResolvedValue({ status: 'prepared' });
            const { deps } = erpDeps({
                prepareStore,
                installAppManagement: jest.fn().mockResolvedValue({ status, detail: 'reason' }),
            });

            await addAppBuilderComponent(createProject(), ERP_ENTRY, deps);

            expect(prepareStore).not.toHaveBeenCalled();
        }
    });

    it('add: what Commerce refused during the preparation is said, and the fill still runs', async () => {
        const onProgress = jest.fn();
        const warning = 'Prices per website: Commerce refused catalog/price/scope.';
        const prepareStore = jest.fn().mockResolvedValue({ status: 'prepared', warning });
        const { deps, fillSystem } = erpDeps({ onProgress, prepareStore });

        await addAppBuilderComponent(createProject(), ERP_ENTRY, deps);

        expect(onProgress).toHaveBeenCalledWith('Applying the demo setup', warning);
        expect(fillSystem).toHaveBeenCalled();
    });
});
