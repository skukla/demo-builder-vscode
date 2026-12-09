/**
 * A failed config.json sync must STOP project creation.
 *
 * WHY IT MATTERS. The storefront is already live by the time this runs. If
 * config.json never reaches GitHub, the site serves but every Commerce feature
 * on it is dead — a half-built demo that looks finished. So the failure has to
 * be loud and fatal rather than logged and stepped over.
 *
 * WHAT THIS FILE USED TO BE, because the replacement is the point. It was 206
 * lines that imported NOTHING. Every test declared an inline function
 * reproducing what the code was believed to do, ran it, and asserted on its own
 * reproduction — including a pair named "old behavior (BAD)" and "new behavior
 * (GOOD)" that compared two simulations to each other. It could not fail if
 * production changed, because production was never on the stack.
 *
 * That mattered here more than usual: the fatal throw it described lives at
 * `executorEdsPhase.ts:216`, and nothing else in the suite asserted it. The
 * behaviour was, in practice, untested — while a green 206-line file sat next to
 * it looking like coverage. The simulation had also drifted: it asserted the
 * SERVICE throws, and `syncConfigToRemote` does not. It returns a result with
 * `error` set, and the CALLER decides that is fatal.
 *
 * These tests drive the real `syncEdsConfigToRemote` and assert on what it does.
 */

const mockSyncConfigToRemote = jest.fn();
const mockExistsSync = jest.fn((_p: string) => true);
const mockReadFileSync = jest.fn((_p: string, _enc?: string) => '{}');

jest.mock('@/features/eds/services/configSyncService', () => ({
    syncConfigToRemote: (...args: unknown[]) => mockSyncConfigToRemote(...args),
}));

jest.mock('fs', () => ({
    existsSync: (p: string) => mockExistsSync(p),
    readFileSync: (p: string, enc: string) => mockReadFileSync(p, enc),
}));

jest.mock('@/features/eds/services/storefront/storefrontStalenessDetector', () => ({
    updateStorefrontState: jest.fn(),
}));

import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain } from '@/core/utils/plainText';
import { updateStorefrontState } from '@/features/eds/services/storefront/storefrontStalenessDetector';
import { syncEdsConfigToRemote } from '@/features/project-creation/handlers/executorEdsPhase';
import { stepFailureOfError } from '@/features/project-creation/services/stepFailure';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import type { HandlerContext } from '@/types/handlers';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

const EDS_PATH = '/projects/demo/components/eds-storefront';

/** The shape Phase 5 needs to get past its skip guards and actually sync. */
function readyConfig(): ProjectCreationConfig {
    return {
        edsConfig: {
            preflightComplete: true,
            repoUrl: 'https://github.com/acme/demo-storefront',
        },
    } as unknown as ProjectCreationConfig;
}

function runPhase5(context: HandlerContext, config = readyConfig()) {
    return syncEdsConfigToRemote(context, createMockProject(), config, true, EDS_PATH, jest.fn(), {});
}

beforeEach(() => {
    jest.clearAllMocks();
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue('{}');
});

describe('a failed config.json sync stops project creation', () => {
    it('THROWS when the sync reports failure — it does not log and continue', async () => {
        mockSyncConfigToRemote.mockResolvedValue({
            success: false,
            error: 'GitHub returned 403',
            githubPushed: false,
        });

        await expect(runPhase5(createMockHandlerContext())).rejects.toThrow(
            /Commerce configuration failed/
        );
    });

    it('says the storefront is LIVE but Commerce is broken — the half-built case', async () => {
        // The specific thing the user has to understand: the site exists and
        // looks fine. An error that only said "sync failed" would read as
        // nothing having happened.
        mockSyncConfigToRemote.mockResolvedValue({
            success: false,
            error: 'GitHub returned 403',
            githubPushed: false,
        });

        await expect(runPhase5(createMockHandlerContext())).rejects.toThrow(
            /storefront is live but Commerce features will not work/i
        );
    });

    it("preserves the service's own reason rather than replacing it", async () => {
        mockSyncConfigToRemote.mockResolvedValue({
            success: false,
            error: 'GitHub returned 403',
            githubPushed: false,
        });

        await expect(runPhase5(createMockHandlerContext())).rejects.toThrow(/GitHub returned 403/);
    });

    // The sync's `error` is a sentence for the SC, and Retry is decided on the raw words (PL-124).
    it('a push that timed out is still a failure Retry can help, its raw words kept for an agent', async () => {
        mockSyncConfigToRemote.mockResolvedValue({
            success: false,
            error: plain("The storefront's settings couldn't be saved to GitHub. Could not connect to GitHub."),
            agentDetail: 'request timeout after 30000ms',
            githubPushed: false,
        });

        const failure = stepFailureOfError(await runPhase5(createMockHandlerContext()).catch((e: unknown) => e), plain('The step failed'));

        expect(failure.retryable).toBe(true);
        expect(failure.agentDetail).toContain('request timeout after 30000ms');
        expect(failure.reason).not.toContain('30000');
    });

    // EDS-76: the record is the settings config.json was made from, not the project's as they are now.
    it('records the settings config.json was made from', async () => {
        mockSyncConfigToRemote.mockResolvedValue({ success: true, githubPushed: true, cdnPublished: true });
        const project = createMockProject({ componentConfigs: { backend: { SCOPE: 'changed since' } } });
        const published = { backend: { SCOPE: 'published' } };

        await syncEdsConfigToRemote(createMockHandlerContext(), project, readyConfig(), true, EDS_PATH, jest.fn(), published);

        expect(updateStorefrontState).toHaveBeenCalledWith(project, published);
    });

    it('does NOT throw when the sync succeeds', async () => {
        mockSyncConfigToRemote.mockResolvedValue({
            success: true,
            githubPushed: true,
            cdnPublished: true,
        });

        await expect(runPhase5(createMockHandlerContext())).resolves.toBeUndefined();
    });
});

// The same job Republish runs, under the same step, with what it is doing under it
// (progress vocabulary, owner 2026-10-16).
describe("the step creation shows for it", () => {
    it("is Republish's 'Publishing the settings', the service's own lines under it", async () => {
        mockSyncConfigToRemote.mockImplementation(async (params: { onProgress?: (m: string) => void }) => {
            params.onProgress?.('Waiting for the CDN');
            return { success: true, githubPushed: true, cdnPublished: true };
        });
        const progress = jest.fn();

        await syncEdsConfigToRemote(createMockHandlerContext(), createMockProject(), readyConfig(), true, EDS_PATH, progress, {});

        const step = OPERATION_STAGES.publishingSettings.label;
        expect(progress).toHaveBeenCalledWith(step, 92, 'Uploading settings');
        expect(progress).toHaveBeenCalledWith(step, 94, 'Waiting for the CDN');
    });
});

describe('config.json is validated BEFORE the sync is attempted', () => {
    it('throws when config.json is missing — Phase 4 did not produce it', async () => {
        mockExistsSync.mockReturnValue(false);

        await expect(runPhase5(createMockHandlerContext())).rejects.toThrow(
            /config\.json not found/
        );
        // The point of validating first: no pointless round trip to GitHub.
        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });

    it('throws when config.json is present but not parseable', async () => {
        mockReadFileSync.mockReturnValue('{ not json');

        await expect(runPhase5(createMockHandlerContext())).rejects.toThrow();
        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });
});

// EDS-120 / EDS-114 (GitHub issue #4, parts 1 and 3). beta.153 wrote an agent-made Bodea
// project's config.json from the raw request, so it named the template's store (base /
// default / default) while the project's settings named Bodea's. The product page service
// looks categories up with the served config.json's store headers; Demo Builder plans the
// category pages with the project's. So every planned page was one the service would never
// serve, and each failed its preview with a DA.live 404.
describe('the store config.json names is the store the project names', () => {
    function configJsonNaming(website: string, store: string, storeView: string): string {
        return JSON.stringify({
            public: {
                default: {
                    'commerce-endpoint': 'https://accs.example.test/graphql',
                    headers: {
                        all: { Store: storeView },
                        cs: {
                            'Magento-Customer-Group': '',
                            'Magento-Store-Code': store,
                            'Magento-Store-View-Code': storeView,
                            'Magento-Website-Code': website,
                        },
                    },
                },
            },
        });
    }

    function bodeaProject() {
        return createMockProject({
            componentSelections: { backend: 'adobe-commerce-accs' },
            componentConfigs: {
                'adobe-commerce-accs': {
                    ACCS_GRAPHQL_ENDPOINT: 'https://accs.example.test/graphql',
                    ACCS_WEBSITE_CODE: 'bodea',
                    ACCS_STORE_CODE: 'bodea_store',
                    ACCS_STORE_VIEW_CODE: 'bodea_us',
                },
            },
        });
    }

    it("stops before pushing a config.json that names another store: beta.153's agent create", async () => {
        mockReadFileSync.mockReturnValue(configJsonNaming('base', 'default', 'default'));

        const run = syncEdsConfigToRemote(createMockHandlerContext(), bodeaProject(), readyConfig(), true, EDS_PATH, jest.fn(), {});
        const failure = stepFailureOfError(await run.catch((e: unknown) => e), plain('The step failed'));

        expect(failure.reason).toMatch(/different store/);
        expect(failure.agentDetail).toContain('base / default / default');
        expect(failure.agentDetail).toContain('bodea / bodea_store / bodea_us');
        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });

    it('CONTROL: pushes a config.json that names the project\'s store', async () => {
        mockReadFileSync.mockReturnValue(configJsonNaming('bodea', 'bodea_store', 'bodea_us'));
        mockSyncConfigToRemote.mockResolvedValue({ success: true, githubPushed: true, cdnPublished: true });

        await syncEdsConfigToRemote(createMockHandlerContext(), bodeaProject(), readyConfig(), true, EDS_PATH, jest.fn(), {});

        expect(mockSyncConfigToRemote).toHaveBeenCalledTimes(1);
    });
});

describe('the skip conditions — when Phase 5 has no work', () => {
    it('skips a non-EDS stack entirely', async () => {
        const context = createMockHandlerContext();

        await syncEdsConfigToRemote(
            context,
            createMockProject(),
            readyConfig(),
            false,
            EDS_PATH,
            jest.fn(),
            {}
        );

        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });

    it('skips when EDS preflight never completed', async () => {
        const config = {
            edsConfig: { preflightComplete: false, repoUrl: 'https://github.com/acme/x' },
        } as unknown as ProjectCreationConfig;

        await runPhase5(createMockHandlerContext(), config);

        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });

    it('skips when there is no repo URL to sync to', async () => {
        const config = {
            edsConfig: { preflightComplete: true },
        } as unknown as ProjectCreationConfig;

        await runPhase5(createMockHandlerContext(), config);

        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });
});

// Owner, 2026-11-20: an agent's create onto Scratch 1028's repository pushed the new project's
// config.json, pointing Scratch 1028's live storefront away from its API mesh. A repository another
// project here uses keeps its config.json.
describe('a repository another project already uses', () => {
    function contextWithNeighbour(githubRepo: string): HandlerContext {
        const context = createMockHandlerContext();
        (context.stateManager.getAllProjects as jest.Mock).mockResolvedValue([{ path: '/p/other', name: 'other' }]);
        (context.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(
            createMockProject({
                name: 'Scratch 1028',
                path: '/p/other',
                componentInstances: {
                    'eds-storefront': { id: 'eds-storefront', name: 'EDS Storefront', status: 'deployed', metadata: { githubRepo } },
                },
            }),
        );
        return context;
    }

    it('keeps its config.json: nothing is pushed', async () => {
        await runPhase5(contextWithNeighbour('acme/demo-storefront'));

        expect(mockSyncConfigToRemote).not.toHaveBeenCalled();
    });

    it('CONTROL: a repository no other project uses gets this project\'s config.json', async () => {
        mockSyncConfigToRemote.mockResolvedValue({ success: true, githubPushed: true, cdnPublished: true });

        await runPhase5(contextWithNeighbour('acme/another-storefront'));

        expect(mockSyncConfigToRemote).toHaveBeenCalledTimes(1);
    });
});
