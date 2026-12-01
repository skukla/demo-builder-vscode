/**
 * erpAddHandler — `addErp`, "Add another ERP" on the ERP integration's card (AB-16).
 *
 * The deploy is the runner's (its own suites); the list PUT and the fill are their services'.
 * Here they are mocked and the assertions are on what each is HANDED: the new ERP's entry
 * (its id, the catalog entry it is made from, the name recorded where its deploy reads it),
 * the link to the integration, the list sync and the fill of that one ERP. The catalog is the
 * real bundled one, so the demo-erp entry's `listedAs` is what the handler reads.
 */

import type { AppBuilderComponentState, Project } from '@/types/base';

const mockResolveAppManagementAuth = jest.fn();
jest.mock('@/features/project-creation/services/appBuilderComponentRunnerDeps', () => ({
    buildDefaultRunnerDeps: jest.fn(() => ({})),
    buildRunnerDepsContext: jest.fn(async () => ({})),
    resolveAppManagementAuth: (...a: unknown[]) => mockResolveAppManagementAuth(...a),
}));

const mockAdd = jest.fn();
const mockRemove = jest.fn();
jest.mock('@/features/app-builder/services/appBuilderAddRun', () => ({
    addAppBuilderComponent: (...a: unknown[]) => mockAdd(...a),
}));
jest.mock('@/features/app-builder/services/appBuilderRedeployRun', () => ({
    deployAppBuilderComponent: jest.fn(),
}));
jest.mock('@/features/app-builder/services/appBuilderRemoveRun', () => ({
    removeAppBuilderComponent: (...a: unknown[]) => mockRemove(...a),
}));

const mockSync = jest.fn();
jest.mock('@/features/project-creation/services/erpListSync', () => ({
    syncErpList: (...a: unknown[]) => mockSync(...a),
}));

// The reader of an added ERP's own credential (AB-16a): what it is built from is asserted,
// and the reader it answers is a sentinel whose hand-off to the list sync is asserted.
const mockReader = jest.fn();
const readCredential = jest.fn();
jest.mock('@/features/app-builder/services/erpCredential', () => ({
    erpCredentialReader: (...a: unknown[]) => mockReader(...a),
}));

// The ownership pass (AB-70) is its own suite's (erpOwnershipReconcile.test.ts); here, what it
// is handed and when, and what the add answers from what it says.
const mockApply = jest.fn();
jest.mock('@/features/project-creation/services/erpOwnershipReconcile', () => ({
    applyErpOwnership: (...a: unknown[]) => mockApply(...a),
    assignProductsNote: jest.requireActual('@/features/project-creation/services/erpOwnershipReconcile').assignProductsNote,
}));

/** The pass's answer for a fill that stood, with `over` on the new ERP's fill. */
function applied(over: Record<string, unknown> = {}, notes: string[] = []) {
    return {
        status: 'applied',
        erps: [{ erp: 'demo-erp-2', listId: 'brand-b', name: 'Brand B ERP', owns: { mode: 'attribute', attribute: 'erp_owner=brand-b' }, ownsNow: 10, discontinued: 0, restored: 0 }],
        fills: [{ erp: 'demo-erp-2', name: 'Brand B ERP', status: 'filled', result: { partners: 2, products: 10, skipped: 0 }, erpId: 'demo-erp-2', ...over }],
        unowned: 0,
        notes,
    };
}

// Which products the new ERP owns (AB-64): the options read when the caller gave no rule, and
// the save of each ERP's rule, asserted on what it is HANDED and on its order against the fill.
const mockReadOptions = jest.fn();
const mockSaveOwnership = jest.fn();
jest.mock('@/features/project-creation/services/erpOwnershipSync', () => ({
    readErpOwnershipOptionsForProject: (...a: unknown[]) => mockReadOptions(...a),
    saveErpOwnership: (...a: unknown[]) => mockSaveOwnership(...a),
}));

// The look step (AB-51), its own suite's (erpAddTheme.test.ts): here, what it is handed and
// when, and what the add answers with what it says.
const mockTheme = jest.fn();
jest.mock('@/features/dashboard/handlers/erpAddTheme', () => ({
    giveAddedErpItsOwnTheme: (...a: unknown[]) => mockTheme(...a),
}));

jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        getAuthenticationService: jest.fn(() => ({
            getTokenManager: () => ({ inspectToken: jest.fn(async () => ({ valid: false })) }),
            getCachedOrganization: jest.fn(),
            testDeveloperPermissions: jest.fn().mockResolvedValue({ hasPermissions: true }),
        })),
        getCommandExecutor: jest.fn(() => ({ execute: jest.fn() })),
    },
}));

const mockEnsureAdobeIOAuth = jest.fn();
jest.mock('@/core/auth/adobeAuthGuard', () => ({
    ensureAdobeIOAuth: (...a: unknown[]) => mockEnsureAdobeIOAuth(...a),
}));
jest.mock('@/features/authentication/services/detectProjectOrgMismatch', () => ({
    detectProjectOrgMismatch: jest.fn(async () => ({ reachable: true })),
}));
jest.mock('@/features/dashboard/handlers/statusHandlers', () => ({
    handleRequestStatus: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock('@/features/dashboard/commands/showDashboard', () => ({
    ProjectDashboardWebviewCommand: {
        refreshStatus: jest.fn(),
    },
}));
jest.mock('@/features/dashboard/services/projectPanelPushes', () => ({
    sendAppBuilderComponentStatusUpdate: jest.fn(),
    sendAppBuilderComponentsSnapshot: jest.fn(),
}));

import { setupMocks } from './dashboardHandlers.testUtils';
import { handleAddErp } from '@/features/dashboard/handlers/erpAddHandler';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import type { ErpOwnershipOptions, ErpOwnsRule } from '@/types/erpOwnership';
import { ErrorCode } from '@/types/errorCodes';
import { createMockProject } from '../../../helpers/projectFake';

const CACHED_ORG = { id: 'org-1', code: 'ABC@AdobeOrg', name: 'Fake Org' };
const EXECUTOR = { execute: jest.fn() };

const AUTH = { accessToken: 'fake-test-pw-not-a-secret', imsOrgId: 'ABC@AdobeOrg' };

function erpProject(extra: Record<string, AppBuilderComponentState> = {}): Partial<Project> {
    return {
        name: 'bodea',
        appBuilderComponents: {
            'erp-integration': {
                kind: 'integration',
                status: 'deployed',
                catalogId: undefined,
                name: 'Acme ERP Integration',
                systems: ['demo-erp'],
                source: { owner: 'skukla', repo: 'commerce-erp-integration' },
                deployedUrls: { 'runtime/erp/erps': 'https://ns.adobeioruntime.net/api/v1/web/erp/erps' },
            },
            'demo-erp': {
                kind: 'system',
                status: 'deployed',
                name: 'Acme ERP',
                usedBy: 'erp-integration',
                source: { owner: 'skukla', repo: 'demo-erp' },
            },
            ...extra,
        },
    };
}

function setup(project: Partial<Project> = erpProject()) {
    const mocks = setupMocks(project);
    const { ServiceLocator } = require('@/core/di/serviceLocator');
    ServiceLocator.getAuthenticationService().testDeveloperPermissions = jest.fn().mockResolvedValue({ hasPermissions: true });
    ServiceLocator.getAuthenticationService().getCachedOrganization = jest.fn(() => CACHED_ORG);
    ServiceLocator.getCommandExecutor.mockReturnValue(EXECUTOR);
    return mocks;
}

/** The entry the runner was handed, and the project it was handed with. */
const added = () => mockAdd.mock.calls[0] as [Project, AppBuilderComponentCatalogEntry];

beforeEach(() => {
    jest.clearAllMocks();
    mockResolveAppManagementAuth.mockResolvedValue(AUTH);
    mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: true });
    mockAdd.mockImplementation(async (project: Project, entry: AppBuilderComponentCatalogEntry) => {
        project.appBuilderComponents = {
            ...project.appBuilderComponents,
            [entry.id]: { kind: 'system', status: 'deployed', catalogId: 'demo-erp', name: 'Brand B ERP', source: { owner: 'skukla', repo: 'demo-erp' } },
        };
        return { success: true };
    });
    mockReader.mockReturnValue(readCredential);
    mockSync.mockResolvedValue({ status: 'registered', ids: ['erp', 'demo-erp-2'], warnings: [] });
    mockApply.mockResolvedValue(applied());
    mockReadOptions.mockResolvedValue(OPTIONS);
    mockSaveOwnership.mockResolvedValue(undefined);
    mockTheme.mockResolvedValue({});
});

/** The store as the options read answers it: two websites, the first ERP still owning everything. */
const OPTIONS: ErpOwnershipOptions = {
    websites: [{ code: 'base', name: 'Main Website' }, { code: 'tailspin', name: 'Tailspin' }],
    products: [],
    erps: [{ erp: 'acme', name: 'Acme ERP', owns: { mode: 'all' } }],
    takenListIds: ['acme'],
};

/** A rule given outright, so the notes are only the fill's and the list's (AB-64 has its own cases). */
const OWN_ATTRIBUTE: ErpOwnsRule = { mode: 'attribute', attribute: 'erp_owner=brand-b' };

/** The order the list, the ownership save and the fill ran in. */
function ranInOrder(): string[] {
    const calls = [
        ...mockSync.mock.invocationCallOrder.map((n) => [n, 'list'] as const),
        ...mockSaveOwnership.mock.invocationCallOrder.map((n) => [n, 'owns'] as const),
        ...mockApply.mock.invocationCallOrder.map((n) => [n, 'fill'] as const),
    ];
    return calls.sort((a, b) => a[0] - b[0]).map(([, name]) => name);
}

// AB-75: without confirm the add previews what every ERP will own and runs nothing.
describe('handleAddErp without confirm', () => {
    it('answers the preview from the store and the rules, deploying and saving nothing', async () => {
        mockReadOptions.mockResolvedValue({
            ...OPTIONS,
            products: [
                { sku: 'J-1', websiteCodes: ['tailspin'], attributes: {} },
                { sku: 'B-1', websiteCodes: ['base'], attributes: { erp_owner: 'brand-b' } },
            ],
        });
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { id: 'erp-integration', name: 'Brand B' });

        expect(mockReadOptions).toHaveBeenCalledWith(
            expect.objectContaining({ name: expect.any(String) }),
            'erp-integration',
            AUTH,
            expect.anything(),
            mockContext.context.secrets,
        );
        expect(result).toStrictEqual({
            success: true,
            data: {
                confirmed: false,
                name: 'Brand B ERP',
                listId: 'brand-b',
                owns: { mode: 'attribute', attribute: 'erp_owner=brand-b' },
                preview: {
                    erps: [
                        { erp: 'acme', name: 'Acme ERP', count: 1, describe: 'every product no other ERP claims', examples: ['J-1'], isNew: false, narrowed: false },
                        { erp: 'brand-b', name: 'Brand B ERP', count: 1, describe: 'products whose erp_owner is brand-b', examples: ['B-1'], isNew: true, narrowed: false },
                    ],
                    nobody: { count: 0, examples: [] },
                    overlap: { count: 0, examples: [] },
                },
            },
        });
        expect(mockAdd).not.toHaveBeenCalled();
        expect(mockSync).not.toHaveBeenCalled();
        expect(mockSaveOwnership).not.toHaveBeenCalled();
    });

    it('says what to do next when the new ERP would own nothing', async () => {
        mockReadOptions.mockResolvedValue(OPTIONS);
        const { mockContext } = setup();
        const result = await handleAddErp(mockContext, { id: 'erp-integration', name: 'Brand B ERP' });
        expect(result).toMatchObject({ success: true, data: { next: 'Brand B ERP will own no products yet. After adding, use Assign Products on its card.' } });
    });
});

describe('handleAddErp', () => {
    it('deploys a new demo-erp system named as typed, links it, lists every ERP and fills the new one', async () => {
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

        const [project, entry] = added();
        expect(entry).toMatchObject({ id: 'demo-erp-2', catalogId: 'demo-erp', kind: 'system' });
        // Where the ERP's deploy reads its name (its nameFromEnvVar), so its workspace carries it.
        expect(project.componentConfigs?.['demo-erp-2']).toEqual({ ERP_DISPLAY_NAME: 'Brand B ERP' });
        expect(project.appBuilderComponents?.['erp-integration']?.systems).toEqual(['demo-erp', 'demo-erp-2']);
        expect(project.appBuilderComponents?.['demo-erp-2']?.usedBy).toBe('erp-integration');
        expect(mockReader).toHaveBeenCalledWith(EXECUTOR, project, CACHED_ORG);
        expect(mockSync).toHaveBeenCalledWith(project, 'erp-integration', AUTH, { readCredential });
        expect(mockApply).toHaveBeenCalledWith(project, 'erp-integration', expect.any(Object), 'add');
        expect(result).toEqual({
            success: true,
            data: {
                added: { id: 'demo-erp-2', name: 'Brand B ERP', kind: 'system' },
                integration: 'erp-integration',
                erpList: ['erp', 'demo-erp-2'],
                owns: { erp: 'brand-b', rule: { mode: 'attribute', attribute: 'erp_owner=brand-b' }, describe: 'products whose erp_owner is brand-b' },
                existingOwns: [],
                ownership: { erps: [{ erp: 'demo-erp-2', name: 'Brand B ERP', owns: 10, discontinued: 0, restored: 0 }], unowned: 0 },
            },
        });
    });

    describe('which products the new ERP owns (AB-64)', () => {
        it('a website rule narrows the ERP on everything to the websites left over, read from the store here (AB-72), after the list and before the fill', async () => {
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, {
                confirm: true,
                id: 'erp-integration',
                name: 'Brand B ERP',
                owns: { mode: 'websites', websites: ['tailspin'] },
            });

            // The new ERP's list id is derived from its name (AB-51), never guessed by the dialog; the
            // narrowing is the handler's, from the store, so a click before the dialog's read cannot drop it.
            expect(mockReadOptions).toHaveBeenCalledWith(expect.any(Object), 'erp-integration', AUTH, expect.any(Object), mockContext.context.secrets);
            expect(mockSaveOwnership).toHaveBeenCalledWith(expect.any(Object), [
                { erp: 'brand-b', owns: { mode: 'websites', websites: ['tailspin'] } },
                { erp: 'acme', owns: { mode: 'websites', websites: ['base'] } },
            ]);
            expect(ranInOrder()).toEqual(['list', 'owns', 'fill']);
            expect(result).toMatchObject({
                success: true,
                data: {
                    owns: { erp: 'brand-b', rule: { mode: 'websites', websites: ['tailspin'] }, describe: 'products sold on tailspin' },
                    existingOwns: [{ erp: 'acme', describe: 'products sold on base' }],
                },
            });
        });

        it('an attribute rule leaves the ERP on everything alone: it is the catch-all for what the attribute does not claim (AB-72)', async () => {
            const { mockContext } = setup();

            await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(mockReadOptions).not.toHaveBeenCalled();
            expect(mockSaveOwnership).toHaveBeenCalledWith(expect.any(Object), [{ erp: 'brand-b', owns: OWN_ATTRIBUTE }]);
        });

        it('with no rule given (the agent surface), applies the default: the attribute, and no other rule changes', async () => {
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

            expect(mockReadOptions).not.toHaveBeenCalled();
            expect(mockSaveOwnership).toHaveBeenCalledWith(expect.any(Object), [
                { erp: 'brand-b', owns: { mode: 'attribute', attribute: 'erp_owner=brand-b' } },
            ]);
            expect(result).toMatchObject({ success: true, data: { owns: { describe: 'products whose erp_owner is brand-b' }, existingOwns: [] } });
        });

        it('an existing ERP with a rule of its own is left alone, and no warning says its products change', async () => {
            mockReadOptions.mockResolvedValue({ ...OPTIONS, erps: [{ erp: 'acme', name: 'Acme ERP', owns: { mode: 'websites', websites: ['base'] } }] });
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: { mode: 'websites', websites: ['tailspin'] } });

            expect(mockSaveOwnership).toHaveBeenCalledWith(expect.any(Object), [
                { erp: 'brand-b', owns: { mode: 'websites', websites: ['tailspin'] } },
            ]);
            expect(result).toMatchObject({ success: true, data: { existingOwns: [] } });
            expect((result.data as { warning?: string }).warning).toBeUndefined();
        });

        it("says what the pass says the SC still has to do, as the answer's warning", async () => {
            mockApply.mockResolvedValue(applied({}, ['Brand B ERP owns no products yet: use Assign Products on its card to give it some.']));
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

            expect(result).toMatchObject({
                success: true,
                data: { warning: 'Brand B ERP owns no products yet: use Assign Products on its card to give it some.' },
            });
        });

        it('a rule that cannot be saved is refused before anything runs', async () => {
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: { mode: 'websites', websites: [] } });

            expect(result).toMatchObject({ success: false, code: ErrorCode.CONFIG_INVALID, error: 'Select at least one website.' });
            expect(mockAdd).not.toHaveBeenCalled();
        });

        it('a save the integration refused fails the add before the fill, and says how to finish it', async () => {
            mockSaveOwnership.mockRejectedValue(new Error("brand-b's ownership was not saved: ERP erps answered 500: boom"));
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: { mode: 'all' } });

            // The integration's words reach the log, not the screen (PL-124 slice 5).
            const said = "Brand B ERP is deployed and listed, but which products each ERP owns was not saved. The integration didn't take them.";
            expect(result).toMatchObject({ success: false, error: `${said} Add it again with the same name to finish.`, agentDetail: "brand-b's ownership was not saved: ERP erps answered 500: boom" });
            expect(String((mockContext.logger.warn as jest.Mock).mock.calls)).toContain('ERP erps answered 500: boom');
            expect(mockApply).not.toHaveBeenCalled();
        });

        it('a store the narrowing could not be read from (a website rule) fails the add the same way', async () => {
            mockReadOptions.mockResolvedValue({ refusal: 'No Commerce credential on this project.', shown: 'This project has no Commerce store address.' });
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: { mode: 'websites', websites: ['tailspin'] } });

            expect(result).toMatchObject({ success: false, error: expect.stringContaining('This project has no Commerce store address.') });
            expect(mockApply).not.toHaveBeenCalled();
        });
    });

    it('refuses a name the project already has, before anything runs', async () => {
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'acme erp' });

        expect(result).toMatchObject({ success: false, code: ErrorCode.CONFIG_INVALID });
        expect(mockAdd).not.toHaveBeenCalled();
    });

    it('gives a name without "ERP" the word, so the ERP is named what it is', async () => {
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B' });

        const [project] = added();
        expect(project.componentConfigs?.['demo-erp-2']).toEqual({ ERP_DISPLAY_NAME: 'Brand B ERP' });
        expect(result).toMatchObject({ success: true, data: { added: { name: 'Brand B ERP' } } });
    });

    it('refuses a name that is taken once it ends in "ERP"', async () => {
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'acme' });

        expect(result).toMatchObject({ success: false, code: ErrorCode.CONFIG_INVALID });
        expect(mockAdd).not.toHaveBeenCalled();
    });

    // 2026-10-09: an agent's create_project made another project current under an open
    // Integrations screen, and the add was told the integration "does not serve several ERPs".
    it('refuses an integration that is not in the current project, naming that project', async () => {
        const { mockContext } = setup({ name: 'zz-scratch', appBuilderComponents: {} });

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Accuform ERP' });

        expect(result).toStrictEqual({
            success: false,
            error: '"erp-integration" is not in the current project (zz-scratch). Open the project that has it.',
            code: ErrorCode.PROJECT_NOT_FOUND,
        });
        expect(mockAdd).not.toHaveBeenCalled();
    });

    it('refuses an integration that serves one system only', async () => {
        const { mockContext } = setup(erpProject({ 'starter-kit': { kind: 'integration', status: 'deployed', source: { owner: 'skukla', repo: 'x' } } }));

        const result = await handleAddErp(mockContext, { confirm: true, id: 'starter-kit', name: 'Brand B ERP' });

        expect(result).toMatchObject({ success: false, code: ErrorCode.INVALID_OPERATION });
    });

    it('fails the add when the integration could not be told, and says how to finish it', async () => {
        mockSync.mockResolvedValue({ status: 'failed', detail: 'Adobe Sign-In Required.' });
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

        expect(result).toEqual({
            success: false,
            error:
                'Brand B ERP is deployed, but the integration was not told about it: Adobe Sign-In Required. ' +
                'Add it again with the same name to finish.',
        });
        expect(mockApply).not.toHaveBeenCalled();
    });

    it('adding again with that name finishes it: no second deploy, the list and the fill run', async () => {
        const unfinished = erpProject({
            'demo-erp-2': { kind: 'system', status: 'deployed', catalogId: 'demo-erp', name: 'Brand B ERP', usedBy: 'erp-integration', source: { owner: 'skukla', repo: 'demo-erp' } },
        });
        unfinished.appBuilderComponents!['erp-integration'].systems = ['demo-erp', 'demo-erp-2'];
        const { mockContext } = setup(unfinished);

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

        expect(mockAdd).not.toHaveBeenCalled();
        // The repair for an ERP added before AB-16a: the list goes again, WITH its credential.
        expect(mockSync).toHaveBeenCalledWith(expect.any(Object), 'erp-integration', AUTH, { readCredential });
        expect(mockApply).toHaveBeenCalledWith(expect.any(Object), 'erp-integration', expect.any(Object), 'add');
        expect(result).toMatchObject({ success: true, data: { added: { id: 'demo-erp-2' } } });
    });

    it('adding again finishes one that stopped between its deploy and its link: no second deploy, linked, listed, filled', async () => {
        // The record an add left on Bodea (2026-09-28) when it stopped after the deploy.
        const { mockContext } = setup(erpProject({
            'demo-erp-2': { kind: 'system', status: 'deployed', catalogId: 'demo-erp', name: 'Brand B ERP', source: { owner: 'skukla', repo: 'demo-erp' } },
        }));

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

        expect(mockAdd).not.toHaveBeenCalled();
        const [project] = mockSync.mock.calls[0] as [Project];
        expect(project.appBuilderComponents?.['erp-integration']?.systems).toEqual(['demo-erp', 'demo-erp-2']);
        expect(mockApply).toHaveBeenCalledWith(expect.any(Object), 'erp-integration', expect.any(Object), 'add');
        expect(result).toMatchObject({ success: true, data: { added: { id: 'demo-erp-2' } } });
    });

    it('a fill that did not finish still adds the ERP, and says so', async () => {
        mockApply.mockResolvedValue({ status: 'failed', detail: "Commerce didn't accept the sign-in. Sign in to Adobe again.", reason: 'Commerce answered 401 for products' });
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

        expect(result).toMatchObject({
            success: true,
            data: { warning: "Demo data did not load: Commerce didn't accept the sign-in. Sign in to Adobe again. Use Fill ERPs from Commerce on the integration's card." },
        });
    });

    it("a fill whose prices were not published still adds the ERP, and says so (AB-26z)", async () => {
        const warning = 'Demo data loaded; prices were not published: ERP prices answered 500: boom. Fill ERPs from Commerce again to retry.';
        mockApply.mockResolvedValue(applied({ warning }));
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

        expect(result).toMatchObject({ success: true, data: { added: { id: 'demo-erp-2' }, warning } });
        expect(result.data).not.toHaveProperty('note');
    });

    // Prices still being published after the fill: said as a plain note, never a warning.
    it("a fill whose prices are still being published adds the ERP as a plain success, with the note", async () => {
        const note = 'Demo data loaded. Prices are still being published and will finish by themselves in a few minutes.';
        mockApply.mockResolvedValue(applied({ note }));
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE, progress: 'modal' });

        expect(result).toMatchObject({ success: true, data: { added: { id: 'demo-erp-2' }, note } });
        expect(result.data).not.toHaveProperty('warning');
        expect(mockContext.sendMessage).toHaveBeenCalledWith('operationProgress', {
            id: 'erp-integration',
            state: 'succeeded',
            note,
            startedAt: expect.any(Number),
            tookMs: expect.any(Number),
        });
    });

    // AB-74: a new ERP that owns nothing by erp_owner is offered "Assign products" on the
    // progress window's success view; one that owns products, or owns by another rule, is not.
    it('offers Assign Products on the success view when the new ERP owns nothing yet', async () => {
        const nothing = applied();
        nothing.erps[0].ownsNow = 0;
        mockApply.mockResolvedValue(nothing);
        const { mockContext } = setup();

        await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE, progress: 'modal' });

        expect(mockContext.sendMessage).toHaveBeenCalledWith('operationProgress', {
            id: 'erp-integration',
            state: 'succeeded',
            offer: {
                action: 'assign-erp-products',
                id: 'erp-integration',
                erp: 'demo-erp-2',
                name: 'Brand B ERP',
                message: 'Next: Brand B ERP owns no products yet. Assign Products to it.',
            },
            startedAt: expect.any(Number),
            tookMs: expect.any(Number),
        });
    });

    // Tailspin, 2026-10-18: "owns no products yet" twice, under a warning icon. The offer says it.
    it('does not repeat the offer as a warning, so the add reads as a plain success', async () => {
        const nothing = applied({}, ['Brand B ERP owns no products yet: use Assign Products on its card to give it some.', 'Something else to know.']);
        nothing.erps[0].ownsNow = 0;
        mockApply.mockResolvedValue(nothing);
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

        // Only the offer's own note goes (with no offer it stays: the warning test above).
        expect((result.data as { warning?: string }).warning).toBe('Something else to know.');
    });

    it('offers nothing when the new ERP owns products, or owns by websites', async () => {
        mockApply.mockResolvedValue(applied());
        const { mockContext } = setup();
        await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE, progress: 'modal' });
        const byWebsite = applied();
        byWebsite.erps[0] = { ...byWebsite.erps[0], ownsNow: 0, owns: { mode: 'websites', attribute: '' } };
        mockApply.mockResolvedValue(byWebsite);
        await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE, progress: 'modal' });

        const ends = (mockContext.sendMessage as jest.Mock).mock.calls.filter(([, push]) => push?.state === 'succeeded');
        expect(ends).toHaveLength(2);
        for (const [, push] of ends) expect(push).not.toHaveProperty('offer');
    });

    it("answers the website mappings the new ERP's fill filled and kept (AB-26y)", async () => {
        const mapping = { filled: [{ erp: 'demo-erp-2', website: 'eu', salesOrg: '2000' }], kept: [] };
        mockApply.mockResolvedValue(applied({ mapping }));
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

        expect(result).toMatchObject({ success: true, data: { added: { id: 'demo-erp-2' }, mapping } });
    });

    it('ends the progress window on that warning when the add was started from a screen', async () => {
        const warning = 'Demo data loaded; prices were not published: ERP prices answered 500: boom. Fill ERPs from Commerce again to retry.';
        mockApply.mockResolvedValue(applied({ warning }));
        const { mockContext } = setup();

        await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE, progress: 'modal' });

        expect(mockContext.sendMessage).toHaveBeenCalledWith('operationProgress', {
            id: 'erp-integration',
            state: 'succeeded',
            warning,
            startedAt: expect.any(Number),
            tookMs: expect.any(Number),
        });
    });

    it("a credential the list could not carry still adds the ERP, and says so beside the fill's note", async () => {
        const warning = "Brand B ERP's credential could not be read; the integration cannot reach it: boom.";
        mockSync.mockResolvedValue({ status: 'registered', ids: ['erp', 'demo-erp-2'], warnings: [warning] });
        mockApply.mockResolvedValue({ status: 'failed', detail: "Commerce didn't accept the sign-in. Sign in to Adobe again.", reason: 'Commerce answered 401 for products' });
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

        expect(result).toMatchObject({
            success: true,
            data: { warning: `${warning} Demo data did not load: Commerce didn't accept the sign-in. Sign in to Adobe again. Use Fill ERPs from Commerce on the integration's card.` },
        });
    });

    describe('a look no other ERP has (AB-51)', () => {
        it('hands the step the new ERP once it is linked, before the list is sent', async () => {
            const { mockContext } = setup();

            await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(mockTheme).toHaveBeenCalledTimes(1);
            const [context, project, integrationId, erpId] = mockTheme.mock.calls[0] as [unknown, Project, string, string];
            expect(context).toBe(mockContext);
            expect([integrationId, erpId]).toEqual(['erp-integration', 'demo-erp-2']);
            expect(project.appBuilderComponents?.['erp-integration']?.systems).toEqual(['demo-erp', 'demo-erp-2']);
            expect(mockTheme.mock.invocationCallOrder[0]).toBeLessThan(mockSync.mock.invocationCallOrder[0]);
        });

        it('answers the theme the new ERP was given', async () => {
            mockTheme.mockResolvedValue({ theme: 'harbour' });
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(result).toMatchObject({ success: true, data: { theme: 'harbour' } });
            expect((result.data as { warning?: string }).warning).toBeUndefined();
        });

        it('a look it could not check or change still adds the ERP, and says so on the window', async () => {
            const warning = "Brand B ERP's look was not checked against the other ERPs: boom. Set it with set_erp_appearance or on its Settings screen.";
            mockTheme.mockResolvedValue({ warning });
            const { mockContext } = setup();

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE, progress: 'modal' });

            expect(result).toMatchObject({ success: true, data: { warning } });
            expect((result.data as { theme?: string }).theme).toBeUndefined();
            expect(mockContext.sendMessage).toHaveBeenCalledWith('operationProgress', {
                id: 'erp-integration',
                state: 'succeeded',
                warning,
                startedAt: expect.any(Number),
                tookMs: expect.any(Number),
            });
        });

        it('leaves the look of an ERP an earlier add deployed alone', async () => {
            const unfinished = erpProject({
                'demo-erp-2': { kind: 'system', status: 'deployed', catalogId: 'demo-erp', name: 'Brand B ERP', usedBy: 'erp-integration', source: { owner: 'skukla', repo: 'demo-erp' } },
            });
            unfinished.appBuilderComponents!['erp-integration'].systems = ['demo-erp', 'demo-erp-2'];
            const { mockContext } = setup(unfinished);

            await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(mockTheme).not.toHaveBeenCalled();
        });
    });

    it('runs nothing when the guards refuse', async () => {
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false, error: 'Sign In to Adobe first.' });
        const { mockContext } = setup();

        const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP' });

        expect(result.success).toBe(false);
        expect(mockAdd).not.toHaveBeenCalled();
    });

    // One Adobe project holds one ERP of a given name (owner, 2026-10-08). The agent's
    // `add_erp` dispatches into this same handler.
    describe('an ERP of this name another local project deployed into the same Adobe project', () => {
        /** Another local project whose pair's first ERP is `erpName`, in Adobe project `adobeProjectId`. */
        function otherPair(erpName: string, adobeProjectId = 'project123'): Project {
            return createMockProject({
                name: 'tailspin',
                path: '/projects/tailspin',
                adobe: { projectId: adobeProjectId, organization: 'org123' },
                appBuilderComponents: {
                    'erp-integration': { kind: 'integration', status: 'deployed', name: 'ERP Integration', systems: ['demo-erp'], source: { owner: 'skukla', repo: 'commerce-erp-integration' } },
                    'demo-erp': { kind: 'system', status: 'deployed', name: erpName, usedBy: 'erp-integration', source: { owner: 'skukla', repo: 'demo-erp' } },
                },
            });
        }

        function setupWith(other: Project) {
            const mocks = setup();
            const stateManager = mocks.mockContext.stateManager as unknown as { getAllProjects: jest.Mock; loadProjectFromPath: jest.Mock };
            stateManager.getAllProjects = jest.fn().mockResolvedValue([{ name: other.name, path: other.path, lastModified: new Date() }]);
            stateManager.loadProjectFromPath = jest.fn().mockResolvedValue(other);
            mockRemove.mockResolvedValue({ success: true });
            return mocks;
        }

        it("removes that project's pair, through its integration, before the new ERP deploys", async () => {
            const other = otherPair('Brand B ERP');
            const { mockContext } = setupWith(other);

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(result.success).toBe(true);
            expect(mockRemove).toHaveBeenCalledWith(other, 'erp-integration', expect.anything());
            expect(mockRemove.mock.invocationCallOrder[0]).toBeLessThan(mockAdd.mock.invocationCallOrder[0]);
        });

        it('stops before deploying, with the reason, when that removal did not finish', async () => {
            const { mockContext } = setupWith(otherPair('Brand B ERP'));
            mockRemove.mockResolvedValue({ success: false, error: 'Nothing was removed. Commerce still has it.' });

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(result.success).toBe(false);
            expect(result.error).toContain("tailspin's Brand B ERP is still deployed");
            expect(mockAdd).not.toHaveBeenCalled();
        });

        it('deploys beside an ERP of a different name', async () => {
            const { mockContext } = setupWith(otherPair('Tailspin ERP'));

            const result = await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(result.success).toBe(true);
            expect(mockRemove).not.toHaveBeenCalled();
        });

        it('leaves a same-named ERP in a different Adobe project alone', async () => {
            const { mockContext } = setupWith(otherPair('Brand B ERP', 'another-adobe-project'));

            await handleAddErp(mockContext, { confirm: true, id: 'erp-integration', name: 'Brand B ERP', owns: OWN_ATTRIBUTE });

            expect(mockRemove).not.toHaveBeenCalled();
            expect(mockAdd).toHaveBeenCalledTimes(1);
        });
    });
});
