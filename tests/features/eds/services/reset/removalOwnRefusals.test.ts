/**
 * A removal that Demo Builder itself refuses before the job starts (fourth review F1): the org
 * guard's refusal travels through the real `removeSampleData` and its real deps
 * (`buildSampleDataDeps`), and Reset's row and Delete's stop say it word for word. Only the edges
 * are walled: the Data Installer's access, the org guard's verdict, the record check, and the save
 * step before the removal.
 */

jest.mock('@/features/data-installer/handlers/dataInstallerHandlers', () => {
    const resolveDataInstallerAccess = jest.fn();
    return {
        resolveDataInstallerAccess,
        resolveDatapackAccess: (context: unknown) => resolveDataInstallerAccess(context),
    };
});
jest.mock('@/features/authentication/services/projectOrgGuard', () => ({ orgGuard: jest.fn() }));
jest.mock('@/features/data-installer/services/buildDatapackEngine', () => ({
    ...jest.requireActual('@/features/data-installer/services/buildDatapackEngine'),
    installedByDemoBuilder: jest.fn(async () => true),
}));
jest.mock('@/features/data-installer/handlers/removalChanges', () => ({
    contextForProject: jest.fn((context: unknown) => context),
    settleChangesBeforeRemoval: jest.fn(async () => ({})),
}));

import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import { createMockLogger } from '../../../../helpers/loggerFake';
import { createMockProject } from '../../../../helpers/projectFake';
import { plain } from '@/core/utils/plainText';
import { orgGuard } from '@/features/authentication/services/projectOrgGuard';
import { resolveDataInstallerAccess } from '@/features/data-installer/handlers/dataInstallerHandlers';
import { removeProjectSampleDataOutcome } from '@/features/eds/services/reset/edsResetDatapack';
import { datapackStepLine } from '@/features/eds/services/reset/resetDatapackStep';
import { removeDataBeforeDelete } from '@/features/projects-dashboard/services/datapackDataRemoval';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

const mockedGuard = orgGuard as jest.MockedFunction<typeof orgGuard>;
const mockedAccess = resolveDataInstallerAccess as jest.MockedFunction<typeof resolveDataInstallerAccess>;
const MISMATCH = plain('Project uses a different Adobe organization. Use "Switch IMS Org" to continue.');
const ACCS = 'adobe-commerce-accs';

/** A project with a library pack, a website and store view, and a Commerce instance to act on. */
const project = (): Project =>
    createMockProject({
        name: 'acme',
        path: '/nonexistent/acme',
        datapack: { name: 'bodea', version: 'main', store: 'library' },
        componentSelections: { backend: ACCS },
        componentConfigs: {
            [ACCS]: {
                ACCS_WEBSITE_CODE: 'base',
                ACCS_STORE_VIEW_CODE: 'default',
                ACCS_GRAPHQL_ENDPOINT: 'https://na1-sandbox.api.commerce.adobe.com/TENANT123/graphql',
            },
        },
    });

/** Signed in, so the org guard is asked. */
const context = (logger = createMockLogger()): HandlerContext =>
    createMockHandlerContext({ logger, debugLogger: createMockLogger(), authManager: {} as HandlerContext['authManager'] });

beforeEach(() => {
    jest.clearAllMocks();
    mockedGuard.mockResolvedValue({ error: MISMATCH });
    // The library holds the pack's categories, so the job is about to start when the guard refuses.
    mockedAccess.mockResolvedValue({
        ok: true,
        client: {
            getDatapackDetail: jest.fn(async () => ({ dataTypes: ['categories'] })),
            batchGetDataItems: jest.fn(async () => ({ present: ['categories'] })),
        },
        baseUrl: 'https://installer.test/api',
        getToken: async () => 'tok',
    } as unknown as Awaited<ReturnType<typeof resolveDataInstallerAccess>>);
});

describe("Demo Builder's own refusal before the job starts, on Reset's row and Delete's stop", () => {
    it("Reset's row says the org guard's sentence word for word", async () => {
        const removal = await removeProjectSampleDataOutcome(project(), context(), jest.fn());

        expect(mockedGuard).toHaveBeenCalled();
        expect(datapackStepLine(removal)).toBe(`Its datapack was not uninstalled: ${MISMATCH}`);
    });

    it("Delete's stop says it word for word too", async () => {
        const said = await removeDataBeforeDelete(context(), project(), jest.fn());

        expect(said).toStrictEqual({ stopped: `Its datapack was not uninstalled, so the project was kept: ${MISMATCH}` });
    });
});
