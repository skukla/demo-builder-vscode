/**
 * Shared setup for the edsResetUI suites — THE AGREED PART ONLY.
 *
 * This family does NOT agree about how to fake all of its dependencies, and
 * picking a winner would change what some suites exercise while every one of
 * them stayed green. So only the mocks that EVERY spec already declared
 * IDENTICALLY were moved here. Each spec keeps its own disputed mocks inline,
 * and therefore ends up with exactly the set it started with.
 *
 * Moved here (all specs agreed): @/core/auth/adobeAuthGuard, @/core/di, @/core/logging, @/core/utils/timeoutConfig, @/features/authentication/services/ensureProjectOrgContext, @/features/eds/handlers/edsHelpers, @/features/eds/services/daLive/daLiveAuthService, @/features/eds/services/github/githubAppService, @/types/typeGuards, vscode
 * Left inline (specs disagree):  @/features/data-installer/services/projectDatapackInstall, @/features/eds/services/reset/edsResetService
 *
 * Extracted 2026-08-30 (lane C2). Resolving the disputed ones is a separate
 * decision, deliberately not taken here.
 *
 * Since 2026-12-06 it also holds the App-check harness, shared only by
 * edsResetUI-appCheck and edsResetPreflight-appCheck (see that section below).
 */

import { resetEdsProjectWithUI, type EdsResetWithUIOptions } from '@/features/eds/services/reset/edsResetUI';
import type { GitHubAppService } from '@/features/eds/services/github/githubAppService';
import type { Project, ProjectStatus } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import { createMeshDepsFake } from '../../../../helpers/meshDepsFake';
import { createMockStateManager } from '../../../../helpers/stateManagerFake';
import { createMockLogger } from '../../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import { createMockSecretStorage } from '../../../../helpers/secretStorageFake';
import { createMockExtensionContext } from '../../../../helpers/extensionContextFake';
import { createMockProject } from '../../../../helpers/projectFake';

// Read through an arrow, not captured: a module that imports edsHelpers while this file is still
// loading would otherwise meet the `const` below before it is initialised. (Reset reached it that
// way through Clear's ERP link until reset stopped offering Clear, 2026-11-12.)
jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    ensureDaLiveAuth: (...args: unknown[]) => mockEnsureDaLiveAuth(...args),
    getDaLiveAuthService: jest.fn().mockReturnValue({
        getAccessToken: jest.fn().mockResolvedValue('mock-dalive-token'),
    }),
    getGitHubServices: jest.fn().mockReturnValue({ tokenService: {} }),
    tryCreateDaLiveTokenProvider: jest.fn(() => undefined),
    showDaLiveAuthQuickPick: jest.fn(),
    resolveByomOverlayConfig: jest.fn(
        (fromConfigUrl: string | undefined, org: string, site: string) =>
            fromConfigUrl ? `${fromConfigUrl}?org=${org}&site=${site}&key=test-secret` : undefined
    ),
}));
jest.mock('@/core/auth/adobeAuthGuard', () => ({
    ensureAdobeIOAuth: (...args: unknown[]) => mockEnsureAdobeIOAuth(...args),
}));
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: {
        getAuthenticationService: jest.fn(() => mockAuthService),
    },
}));
jest.mock('@/features/authentication/services/ensureProjectOrgContext', () => ({
    ensureProjectOrgContext: (...args: unknown[]) => mockEnsureProjectOrgContext(...args),
}));
jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: {
        NORMAL: 30000,
        QUICK: 5000,
        UI: { MIN_LOADING: 500, NOTIFICATION: 2000 },
    },
}));
jest.mock('@/types/typeGuards', () => ({
    getMeshComponentInstance: jest.fn((project: any) => {
        if (!project?.componentInstances) return undefined;
        return Object.values(project.componentInstances).find((c: any) => c.subType === 'mesh');
    }),
    hasEntries: jest.fn((obj: any) => obj && Object.keys(obj).length > 0),
}));
jest.mock('@/features/eds/services/daLive/daLiveAuthService', () => ({
    DaLiveAuthService: jest.fn().mockImplementation(() => ({
        isAuthenticated: jest.fn().mockResolvedValue(true),
        getAccessToken: jest.fn().mockResolvedValue('mock-dalive-token'),
    })),
}));
// Mock ensureDaLiveAuth
const mockEnsureDaLiveAuth = jest.fn();
// Mock ensureAdobeIOAuth
const mockEnsureAdobeIOAuth = jest.fn();
// Mock ServiceLocator for checkAdobeAuth
const mockAuthService = {
    isAuthenticated: jest.fn(),
    loginAndRestoreProjectContext: jest.fn(),
};
// Mock ensureProjectOrgContext — the inline action-time org gate used by
// checkOrgContext (it owns the "Switch IMS Org" prompt + forced login internally).
const mockEnsureProjectOrgContext = jest.fn();

/**
 * The GitHub App service the specs hand to `resetEdsProjectWithUI` via its options,
 * replacing the module mock (ADR-016 wall). The App check reached the class through
 * `await import(...)`, so interception was the only way in until the entry point
 * offered a seam.
 *
 * Partial by design — `isAppInstalled` is all `resolveAppInstallation` calls — so it
 * is cast into the real type once, here, per ADR-016 rule 2.
 */
const fakeGitHubAppService = {
    isAppInstalled: jest.fn().mockResolvedValue({ isInstalled: true }),
} as unknown as GitHubAppService;

// =============================================================================
// The App-check harness: the window's reset driven with an App service whose
// answers each test sets, reporting into a captured progress sink. Shared by
// `edsResetUI-appCheck` (the run itself) and `edsResetPreflight-appCheck` (the
// pre-flight checks it asks), which drive the same door.
// =============================================================================

/** What the App resolver calls; each test sets its answer. */
const isAppInstalled = jest.fn();
/** What the Install App branch opens. */
const getInstallUrl = jest.fn(
    (owner: string, repo: string) => `https://github.com/apps/aem-code-sync/new?o=${owner}&r=${repo}`,
);
const appCheckService = { isAppInstalled, getInstallUrl } as unknown as GitHubAppService;
const appCheckMeshDeps = createMeshDepsFake({ authManager: mockAuthService });

/** An EDS project on `test-owner/test-repo` in org `org-123`, optionally with a mesh. */
function createAppCheckProject(hasMesh = false): Project {
    const project = createMockProject({
        name: 'test-project',
        path: '/test/project',
        status: 'running' as ProjectStatus,
        selectedPackage: 'citisignal',
        selectedStack: 'eds-paas',
        adobe: { organization: 'org-123', projectId: 'proj-456', workspace: 'ws-789' },
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                type: 'frontend',
                status: 'ready',
                metadata: { githubRepo: 'test-owner/test-repo', daLiveOrg: 'test-org' },
            },
        },
    });
    if (hasMesh) {
        project.componentInstances!['commerce-mesh'] = {
            id: 'commerce-mesh',
            name: 'API Mesh',
            subType: 'mesh',
            path: '/test/mesh',
            status: 'deployed',
        };
    }
    return project;
}

/** Records the project's status at every save, so the resetting→restored arc is visible. */
function createAppCheckContext(savedStatuses: string[] = []): HandlerContext {
    return createMockHandlerContext({
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn(),
            saveProject: jest.fn(async (p: Project) => {
                savedStatuses.push(p.status);
            }),
        }),
        logger: createMockLogger(),
        debugLogger: createMockLogger(),
        sendMessage: jest.fn(),
        context: createMockExtensionContext({ secrets: createMockSecretStorage().secrets }),
    });
}

/** The progress sink the SUT narrates into; captured so its messages can be read. */
const appCheckReport = jest.fn();

/** Run the window's reset with the App-check service, reporting into `appCheckReport`. */
function runAppCheck(
    project: Project,
    context = createAppCheckContext(),
    extra: Partial<EdsResetWithUIOptions> = {},
) {
    return resetEdsProjectWithUI({
        githubAppService: appCheckService,
        meshDeps: appCheckMeshDeps,
        project,
        context,
        withinEdit: { report: appCheckReport },
        ...extra,
    });
}

export * as vscode from 'vscode';
export { resetEdsProjectWithUI };

export {
    appCheckMeshDeps,
    appCheckReport,
    createAppCheckContext,
    createAppCheckProject,
    getInstallUrl,
    isAppInstalled,
    runAppCheck,
    fakeGitHubAppService,
    mockAuthService,
    mockEnsureAdobeIOAuth,
    mockEnsureDaLiveAuth,
    mockEnsureProjectOrgContext,
};
