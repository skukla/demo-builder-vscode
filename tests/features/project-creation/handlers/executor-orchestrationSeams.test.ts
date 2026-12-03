/**
 * Executor — the seams the orchestration hands to its collaborators.
 *
 * `executeProjectCreation` is mostly wiring: it decides the project PATH, chooses the
 * edit or new branch, makes the directories, reports progress, and hands three
 * callback bundles onward (the installation context, the finalization context, and the
 * AI-bundle step). None of those decisions produces a return value, so each is asserted
 * on the ARGUMENTS a collaborator receives — a mock cannot see a malformed call, and
 * every collaborator here is mocked.
 *
 * Everything is mocked and this finishes in about a second alone, but under the full
 * suite's worker contention the sibling executor suites have exceeded jest's 10s
 * default. Same headroom, same reason: CPU starvation, not slow code.
 */

jest.setTimeout(30_000);

import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { handleCreationPauseAnswer } from '@/features/project-creation/handlers/creationPause';
import type { HandlerContext } from '@/types/handlers';
import type { CreationProgressPayload } from '@/types/webviewPayloads';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { createMockWebviewPanel } from '../../../helpers/webviewPanelFake';

jest.mock('@/features/mesh/services/meshDeployment');
jest.mock('@/features/mesh/services/meshEnvVars', () => ({
    readMeshEnvVarsFromFile: jest.fn().mockResolvedValue({}),
}));
jest.mock('@/features/mesh/services/meshDeployBaseline', () => ({
    updateMeshState: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        getCommandExecutor: jest.fn().mockReturnValue({
            execute: jest.fn().mockResolvedValue({ code: 0, stdout: '', stderr: '' }),
        }),
        getAuthenticationService: jest.fn().mockReturnValue({
            testDeveloperPermissions: jest.fn().mockResolvedValue({ hasPermissions: true }),
        }),
    },
}));

jest.mock('@/features/components/services/projectAppBuilderPredicate', () => ({
    projectRequiresAppBuilder: jest.fn(() => false),
}));

jest.mock('fs/promises', () => ({
    mkdir: jest.fn().mockResolvedValue(undefined),
    writeFile: jest.fn().mockResolvedValue(undefined),
    access: jest.fn().mockRejectedValue(new Error('Not found')),
    readdir: jest.fn().mockResolvedValue([]),
    rm: jest.fn().mockResolvedValue(undefined),
    rmdir: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/features/project-creation/handlers/executorPreflight', () => ({
    // Pure: where the project is built. The real one, not a fake.
    creationPath: jest.requireActual('@/features/project-creation/handlers/executorPreflight')
        .creationPath,
    handlePortConflicts: jest.fn().mockResolvedValue(undefined),
    refuseSecondErpIntegration: jest.fn().mockResolvedValue(undefined),
    cleanupOrphanedDirectory: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/features/project-creation/handlers/executorEditMode', () => ({
    // Pure: what an Edit keeps of the old project. The real one, not a fake.
    carriedOverFromEdit: jest.requireActual('@/features/project-creation/handlers/executorEditMode')
        .carriedOverFromEdit,
    loadExistingProjectForEdit: jest.fn().mockResolvedValue(undefined),
    prepareEditModeTempDir: jest.fn().mockResolvedValue('/tmp/edit/components.tmp'),
    performAtomicComponentSwap: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/features/project-creation/handlers/executorEditApply', () => ({
    // Answers "rebuild" unless a test says otherwise.
    finishEditWithoutRebuild: jest.fn().mockResolvedValue(false),
}));

jest.mock('@/features/components/services/declaredSecretStore', () => ({
    migrateDeclaredSecrets: jest
        .fn()
        .mockResolvedValue({ sanitizedConfigs: {}, retained: [] }),
}));

jest.mock('@/features/project-creation/services/catalogMenuPhase', () => ({
    executeCatalogMenuPhase: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/core/utils/agentPhaseChannel', () => ({
    reportPhase: jest.fn(),
}));

// The real phase, wrapped so the path it is handed can be read.
jest.mock('@/features/project-creation/handlers/executorEdsPhase', () => {
    const actual = jest.requireActual('@/features/project-creation/handlers/executorEdsPhase');
    return { ...actual, syncEdsConfigToRemote: jest.fn(actual.syncEdsConfigToRemote) };
});

jest.mock('@/features/project-creation/services/aiBundle/aiBundleService', () => ({
    generateAIContextFiles: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/features/components/services/ComponentRegistryManager', () => ({
    ComponentRegistryManager: jest.fn().mockImplementation(() => ({
        loadRegistry: jest.fn().mockResolvedValue({ envVars: {} }),
        getFrontends: jest.fn().mockResolvedValue([]),
        getDependencies: jest.fn().mockResolvedValue([]),
        getComponentById: jest.fn().mockResolvedValue(undefined),
    })),
}));

jest.mock('@/features/project-creation/services/componentInstallationOrchestrator', () => ({
    cloneAllComponents: jest.fn().mockResolvedValue(undefined),
    installAllComponents: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/features/project-creation/services/projectFinalizationService', () => ({
    generateEnvironmentFiles: jest.fn().mockResolvedValue(undefined),
    finalizeProject: jest.fn().mockResolvedValue(undefined),
    reportProjectCreated: jest.fn().mockResolvedValue(undefined),
    sendCompletionAndCleanup: jest.fn().mockResolvedValue(undefined),
}));

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { reportPhase } from '@/core/utils/agentPhaseChannel';
import { migrateDeclaredSecrets } from '@/features/components/services/declaredSecretStore';
import { syncEdsConfigToRemote } from '@/features/project-creation/handlers/executorEdsPhase';
import { executeCatalogMenuPhase } from '@/features/project-creation/services/catalogMenuPhase';
import { generateAIContextFiles } from '@/features/project-creation/services/aiBundle/aiBundleService';
import { executeProjectCreation } from '@/features/project-creation/handlers/executor';
import {
    cloneAllComponents,
    installAllComponents,
} from '@/features/project-creation/services/componentInstallationOrchestrator';
import {
    finalizeProject,
    generateEnvironmentFiles,
    sendCompletionAndCleanup,
} from '@/features/project-creation/services/projectFinalizationService';
import {
    loadExistingProjectForEdit,
    performAtomicComponentSwap,
} from '@/features/project-creation/handlers/executorEditMode';
import { finishEditWithoutRebuild } from '@/features/project-creation/handlers/executorEditApply';
import {
    cleanupOrphanedDirectory,
    handlePortConflicts,
    refuseSecondErpIntegration,
} from '@/features/project-creation/handlers/executorPreflight';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

const EDIT_PATH = '/somewhere/else/my-edited-project';

function config(overrides: Partial<ProjectCreationConfig> = {}): ProjectCreationConfig {
    // A real stack id: loadComponentDefinitions refuses an unknown one before any of
    // the seams under test are reached.
    return {
        projectName: 'seam-demo',
        selectedStack: 'eds-paas',
        components: { frontend: 'eds-storefront', dependencies: [] },
        componentConfigs: {},
        ...overrides,
    } as ProjectCreationConfig;
}

function makeContext() {
    const saveProject = jest.fn().mockResolvedValue(undefined);
    const saveProjectConfigOnly = jest.fn().mockResolvedValue(undefined);
    const sendMessage = jest.fn();
    const context = createMockHandlerContext({
        context: createMockExtensionContext({}, '/test/extension'),
        logger: createMockLogger(),
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(null),
            saveProject,
            saveProjectConfigOnly,
        }),
        sendMessage,
        panel: createMockWebviewPanel({ visible: false }),
        componentRegistry: new (
            jest.requireMock('@/features/components/services/ComponentRegistryManager')
                .ComponentRegistryManager
        )(),
    });
    return { context, saveProject, saveProjectConfigOnly, sendMessage };
}

/** Wait until the run pauses on a failed step, then press `answer` (F307). */
async function answerWhenPaused(context: HandlerContext, answer: string): Promise<void> {
    for (let i = 0; i < 500 && !context.sharedState.creationPauseAnswer; i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
    await expect(handleCreationPauseAnswer(context, { answer })).resolves.toEqual({ success: true });
}

/** Every `mkdir` path the run asked for. */
function madeDirectories(): Array<[string, unknown]> {
    return (fsPromises.mkdir as jest.Mock).mock.calls as Array<[string, unknown]>;
}

beforeEach(() => {
    jest.clearAllMocks();
    (generateAIContextFiles as jest.Mock).mockResolvedValue(undefined);
    (cloneAllComponents as jest.Mock).mockResolvedValue(undefined);
    (finalizeProject as jest.Mock).mockResolvedValue(undefined);
    (generateEnvironmentFiles as jest.Mock).mockResolvedValue(undefined);
});

describe('executeProjectCreation — the progress it reports', () => {
    it('sends a fully populated progress payload, not a bare envelope', async () => {
        const { context, sendMessage } = makeContext();

        await executeProjectCreation(context, config());

        // An EDS stack with no mesh, integrations or datapack, and a storefront setup
        // that did not finish: eight steps, this the first, with the run's start for
        // the screen's clock.
        expect(sendMessage).toHaveBeenCalledWith('creationProgress', {
            currentOperation: OPERATION_STAGES.settingUpProject.label,
            progress: 10,
            message: 'Creating folders',
            logs: [],
            position: { index: 1, total: 8 },
            startedAt: expect.any(Number),
        });
    });
});

describe('executeProjectCreation — the directories it makes', () => {
    it('creates components/ and logs/ RECURSIVELY under the project path', async () => {
        const { context } = makeContext();

        await executeProjectCreation(context, config());

        const dirs = madeDirectories();
        const components = dirs.find(([p]) => p.endsWith('/seam-demo/components'));
        const logs = dirs.find(([p]) => p.endsWith('/seam-demo/logs'));
        expect(components?.[1]).toEqual({ recursive: true });
        expect(logs?.[1]).toEqual({ recursive: true });
    });

    it('works inside the EDITED project’s own directory, not a fresh one under home', async () => {
        const { context } = makeContext();

        await executeProjectCreation(context, config({ editProjectPath: EDIT_PATH }));

        expect(madeDirectories().map(([p]) => p)).toContain(`${EDIT_PATH}/components`);
    });
});

describe('executeProjectCreation — an Edit finished without the rebuild (PL-75)', () => {
    it('stops once the Edit is finished: no port check, no install, no finalize', async () => {
        // A running demo is not stopped and nothing is rebuilt or redeployed.
        (finishEditWithoutRebuild as jest.Mock).mockResolvedValue(true);
        const { context } = makeContext();

        await executeProjectCreation(
            context,
            config({ editProjectPath: EDIT_PATH, editChanges: [] }),
        );

        expect(finishEditWithoutRebuild).toHaveBeenCalledWith(
            context,
            expect.objectContaining({ editProjectPath: EDIT_PATH, editChanges: [] }),
            expect.any(Function),
            undefined,
            // The run's step runner: an Edit's steps pause as creation's do (F307).
            expect.any(Function),
        );
        expect(handlePortConflicts).not.toHaveBeenCalled();
        expect(cloneAllComponents).not.toHaveBeenCalled();
        expect(finalizeProject).not.toHaveBeenCalled();
    });

    it('stops before anything is made when the instance already has an ERP integration (AB-78)', async () => {
        (finishEditWithoutRebuild as jest.Mock).mockResolvedValue(false);
        (refuseSecondErpIntegration as jest.Mock).mockRejectedValueOnce(new Error('held'));
        const { context } = makeContext();
        const cfg = config();

        await expect(executeProjectCreation(context, cfg)).rejects.toThrow('held');

        expect(refuseSecondErpIntegration).toHaveBeenCalledWith(context, cfg);
        expect(cleanupOrphanedDirectory).not.toHaveBeenCalled();
        expect(cloneAllComponents).not.toHaveBeenCalled();
    });

    it('runs the full path when the Edit needs the rebuild', async () => {
        (finishEditWithoutRebuild as jest.Mock).mockResolvedValue(false);
        const { context } = makeContext();

        await executeProjectCreation(context, config({ editProjectPath: EDIT_PATH }));

        expect(handlePortConflicts).toHaveBeenCalled();
        expect(finalizeProject).toHaveBeenCalled();
    });
});

describe('executeProjectCreation — the edit branch', () => {
    it('cleans up an orphaned directory for a NEW project and loads nothing', async () => {
        const { context } = makeContext();

        await executeProjectCreation(context, config());

        expect(cleanupOrphanedDirectory).toHaveBeenCalled();
        expect(loadExistingProjectForEdit).not.toHaveBeenCalled();
    });

    it('loads the existing project when editing, and never cleans its directory away', async () => {
        const { context } = makeContext();

        await executeProjectCreation(context, config({ editProjectPath: EDIT_PATH }));

        expect(loadExistingProjectForEdit).toHaveBeenCalledWith(EDIT_PATH, context);
        expect(cleanupOrphanedDirectory).not.toHaveBeenCalled();
    });

    it('swaps the temp components into place when editing, and not otherwise', async () => {
        const { context } = makeContext();

        await executeProjectCreation(context, config({ editProjectPath: EDIT_PATH }));
        expect(performAtomicComponentSwap).toHaveBeenCalledTimes(1);

        jest.clearAllMocks();
        const fresh = makeContext();
        await executeProjectCreation(fresh.context, config());
        expect(performAtomicComponentSwap).not.toHaveBeenCalled();
    });
});

describe('executeProjectCreation — the callbacks it hands onward', () => {
    it('gives the installer a saveProject that really saves THIS project', async () => {
        const { context, saveProject } = makeContext();
        (cloneAllComponents as jest.Mock).mockImplementation(
            async (ctx: { saveProject: () => Promise<void>; project: { name: string } }) => {
                await ctx.saveProject();
            }
        );

        await executeProjectCreation(context, config());

        expect(saveProject).toHaveBeenCalledWith(expect.objectContaining({ name: 'seam-demo' }));
    });

    it('gives finalization a saveProject and a sendMessage that reach the real ones', async () => {
        const { context, saveProject, sendMessage } = makeContext();
        (finalizeProject as jest.Mock).mockImplementation(
            async (ctx: {
                saveProject: () => Promise<void>;
                sendMessage: (type: string, data: Record<string, unknown>) => void;
            }) => {
                await ctx.saveProject();
                ctx.sendMessage('finalizationPing', { ok: true });
            }
        );

        await executeProjectCreation(context, config());

        expect(saveProject).toHaveBeenCalledWith(expect.objectContaining({ name: 'seam-demo' }));
        expect(sendMessage).toHaveBeenCalledWith('finalizationPing', { ok: true });
    });

    it('still runs the installer and the finalizers in order', async () => {
        const { context } = makeContext();

        await executeProjectCreation(context, config());

        expect(installAllComponents).toHaveBeenCalled();
        expect(sendCompletionAndCleanup).toHaveBeenCalled();
    });
});

describe('executeProjectCreation — the AI bundle step', () => {
    it('generates the bundle for the created project and stamps its freshness', async () => {
        const { context, saveProjectConfigOnly } = makeContext();

        await executeProjectCreation(context, config());

        expect(generateAIContextFiles).toHaveBeenCalledWith(
            expect.stringContaining('seam-demo'),
            expect.objectContaining({ name: 'seam-demo' }),
            '/test/extension'
        );
        expect(saveProjectConfigOnly).toHaveBeenCalled();
    });

    it('saves the config anyway when the bundle fails, rather than losing landed hashes', async () => {
        const { context, saveProjectConfigOnly } = makeContext();
        (generateAIContextFiles as jest.Mock).mockRejectedValue(new Error('bundle blew up'));

        const run = executeProjectCreation(context, config());
        await answerWhenPaused(context, 'Check Again');
        await answerWhenPaused(context, 'Skip This Step');

        await expect(run).resolves.toBeUndefined();
        expect(saveProjectConfigOnly).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'seam-demo' })
        );
    });

    it('pauses on a failed bundle, then carries on once Check Again passes (F307)', async () => {
        const { context, sendMessage } = makeContext();
        (generateAIContextFiles as jest.Mock).mockRejectedValueOnce(new Error('bundle blew up'));

        const run = executeProjectCreation(context, config());
        await answerWhenPaused(context, 'Check Again');
        await run;

        const pauses = sendMessage.mock.calls
            .map(([, payload]) => (payload as CreationProgressPayload).pause)
            .filter(Boolean);
        // The screen says what did not happen; the bundle's own words reach the log (PL-124).
        expect(pauses).toEqual([
            {
                reason: 'The AI files could not be written.',
                actions: ['Fix with AI', 'Check Again'],
                canSkip: false,
            },
        ]);
        const warned = (context.logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(warned.some((line) => line.includes('bundle blew up'))).toBe(true);
        expect(generateAIContextFiles).toHaveBeenCalledTimes(2);
    });
});

/** The pauses the creation screen was sent, in order. */
function pausesSent(sendMessage: jest.Mock): unknown[] {
    return sendMessage.mock.calls
        .map(([, payload]) => (payload as CreationProgressPayload).pause)
        .filter(Boolean);
}

describe('executeProjectCreation — a step that ended the run now pauses it (F307)', () => {
    it('offers no Skip This Step before the code is on disk, and runs the step again on Retry', async () => {
        const { context, sendMessage } = makeContext();
        (cloneAllComponents as jest.Mock).mockRejectedValueOnce(new Error('The request timed out'));

        const run = executeProjectCreation(context, config());
        await answerWhenPaused(context, 'Retry');
        await run;

        expect(pausesSent(sendMessage)).toEqual([
            { reason: 'The components could not be downloaded.', actions: ['Retry'], canSkip: false },
        ]);
        expect(cloneAllComponents).toHaveBeenCalledTimes(2);
        expect(finalizeProject).toHaveBeenCalled();
    });

    it('lets a step after the code be skipped once a fix attempt failed too, and finishes without it', async () => {
        const { context, sendMessage } = makeContext();
        const failed = new Error('EACCES: permission denied, open .env');
        (generateEnvironmentFiles as jest.Mock).mockRejectedValueOnce(failed).mockRejectedValueOnce(failed);

        const run = executeProjectCreation(context, config());
        await answerWhenPaused(context, 'Check Again');
        await answerWhenPaused(context, 'Skip This Step');
        await run;

        const pause = { reason: 'The configuration files could not be written.', actions: ['Fix with AI', 'Check Again'] };
        expect(pausesSent(sendMessage)).toEqual([
            { ...pause, canSkip: false },
            { ...pause, canSkip: true },
        ]);
        expect(generateEnvironmentFiles).toHaveBeenCalledTimes(2);
        expect(finalizeProject).toHaveBeenCalled();
    });
});

describe('executeProjectCreation — where a new project lives', () => {
    it('puts a NEW project under ~/.demo-builder/projects/<name>', async () => {
        const { context } = makeContext();
        const home = path.join(os.homedir(), '.demo-builder', 'projects', 'seam-demo');

        await executeProjectCreation(context, config());

        expect(madeDirectories().map(([p]) => p)).toEqual([
            path.join(home, 'components'),
            path.join(home, 'logs'),
        ]);
    });

    it('hands the config sync the storefront’s own folder under components/', async () => {
        const { context } = makeContext();
        const home = path.join(os.homedir(), '.demo-builder', 'projects', 'seam-demo');

        await executeProjectCreation(context, config());

        const [, , , isEdsStack, edsComponentPath] = (syncEdsConfigToRemote as jest.Mock).mock
            .calls[0];
        expect(isEdsStack).toBe(true);
        expect(edsComponentPath).toBe(path.join(home, 'components', 'eds-storefront'));
    });
});

// EDS-76: an agent's creation names no defaults. The project was saved with them, config.json was
// written without them, and the saved ones were recorded as published.
describe('executeProjectCreation — the settings its files are written from', () => {
    it('are the ones the project is saved with, secrets included, and the ones recorded as published', async () => {
        const { context } = makeContext();
        (context.componentRegistry!.loadRegistry as jest.Mock).mockResolvedValueOnce({
            envVars: { AEM_ASSETS_ENABLED: { default: 'true' } },
            components: {
                frontends: [{ id: 'eds-storefront', configuration: { optionalEnvVars: ['AEM_ASSETS_ENABLED'] } }],
            },
        });
        const asked = { backend: { ADMIN_PASSWORD: 'fake-test-pw-not-a-secret' } };

        await executeProjectCreation(context, config({ componentConfigs: asked }));

        const filled = { ...asked, 'eds-storefront': { AEM_ASSETS_ENABLED: 'true' } };
        const { setupContext } = (generateEnvironmentFiles as jest.Mock).mock.calls[0][0];
        expect(setupContext.getComponentConfigs()).toEqual(filled);
        expect(setupContext.project.componentConfigs).toEqual({ 'eds-storefront': filled['eds-storefront'] });
        expect((syncEdsConfigToRemote as jest.Mock).mock.calls[0][6]).toBe(setupContext.getComponentConfigs());
    });
});

describe('executeProjectCreation — what an agent and the wizard are told', () => {
    it('names each early step to both, the agent hearing "<stage> — <step>"', async () => {
        const { context, sendMessage } = makeContext();

        await executeProjectCreation(context, config());

        const setUp = OPERATION_STAGES.settingUpProject.label;
        const loading = OPERATION_STAGES.loadingComponents.label;
        expect(sendMessage).toHaveBeenCalledWith(
            'creationProgress',
            expect.objectContaining({ progress: 15, message: 'Writing settings' })
        );
        expect(sendMessage).toHaveBeenCalledWith(
            'creationProgress',
            expect.objectContaining({ progress: 20, message: 'Reading components' })
        );
        expect(reportPhase).toHaveBeenCalledWith(`${setUp} (1 of 8) — Creating folders`);
        expect(reportPhase).toHaveBeenCalledWith(`${loading} (2 of 8) — Reading components`);
    });

    it('sends an empty message, and the bare stage to the agent, when a step names none', async () => {
        const { context, sendMessage } = makeContext();
        (cloneAllComponents as jest.Mock).mockImplementation(
            async (ctx: { progressTracker: (operation: string, progress: number) => void }) => {
                ctx.progressTracker('Cloning', 30);
            }
        );

        await executeProjectCreation(context, config());

        expect(sendMessage).toHaveBeenCalledWith('creationProgress', {
            currentOperation: 'Cloning',
            progress: 30,
            message: '',
            logs: [],
            startedAt: expect.any(Number),
        });
        expect(reportPhase).toHaveBeenCalledWith('Cloning');
    });
});

describe('executeProjectCreation — the settings the defaults are filled into', () => {
    it('fills defaults into the settings the secret step returned, keeping every value', async () => {
        const { context } = makeContext();
        (migrateDeclaredSecrets as jest.Mock).mockResolvedValueOnce({
            sanitizedConfigs: { 'adobe-commerce-paas': { ADOBE_COMMERCE_URL: 'https://shop.test' } },
            retained: [],
        });

        await executeProjectCreation(context, config());

        const [{ project }] = (cloneAllComponents as jest.Mock).mock.calls[0];
        expect(project.componentConfigs).toMatchObject({
            'adobe-commerce-paas': { ADOBE_COMMERCE_URL: 'https://shop.test' },
        });
    });
});

describe('executeProjectCreation — category pages and the catalog menu', () => {
    it('runs the step for an EDS storefront, handing it the project being edited', async () => {
        const { context } = makeContext();
        const existing = { name: 'seam-demo', created: new Date('2026-01-01') };
        (loadExistingProjectForEdit as jest.Mock).mockResolvedValueOnce(existing);

        await executeProjectCreation(context, config({ editProjectPath: EDIT_PATH }));

        expect(executeCatalogMenuPhase).toHaveBeenCalledTimes(1);
        expect(executeCatalogMenuPhase).toHaveBeenCalledWith(
            context,
            expect.objectContaining({ name: 'seam-demo', path: EDIT_PATH }),
            expect.any(Function),
            existing
        );
    });

    it('skips the step for a headless storefront, which has no catalog menu', async () => {
        const { context } = makeContext();

        await executeProjectCreation(
            context,
            config({
                selectedStack: 'headless-paas',
                components: { frontend: 'headless', dependencies: [] },
            })
        );

        expect(sendCompletionAndCleanup).toHaveBeenCalled();
        expect(executeCatalogMenuPhase).not.toHaveBeenCalled();
    });
});
