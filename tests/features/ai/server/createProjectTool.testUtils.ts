/**
 * Shared setup for the create_project suites.
 *
 * THIS FILE OWNS THE MOCKS AND EVERY IMPORT THEY REPLACE. Specs import those
 * from HERE and declare no jest.mock of their own — jest.mock hoists above the
 * imports of the module it appears in, NOT across modules, so an import left
 * behind in a spec loads the real module before these mocks register.
 *
 * Extracted when the suite split in two: path behaviour (createProjectTool.test.ts)
 * and argument validation + the registered schema
 * (createProjectTool-validation.test.ts).
 */

import { outcomeOf, type AgentOutcome } from '@/features/ai/server/agentOutcome';
import { registerCopyProjectTool } from '@/features/ai/server/copyProjectTool';
import { registerCreateProjectFromFileTool } from '@/features/ai/server/createProjectFromFileTool';
import { registerCreateProjectTool, runProjectCreation } from '@/features/ai/server/createProjectTool';
import { getAdobeTarget, runWithAdobeTarget } from '@/features/ai/server/adobeTargetStore';
import type { McpToolSchema } from '@/features/ai/server/mcpToolServer';
import { buildProjectConfig } from '@/features/project-creation/ui/wizard/wizardHelpers';
import { cleanupFailedCreation } from '@/features/project-creation/handlers/creationFailureCleanup';
import { executeProjectCreation } from '@/features/project-creation/handlers/executor';
import { stopCreation } from '@/features/project-creation/handlers/creationStop';
import { edsHandlers } from '@/features/eds/handlers/edsHandlers';
import { getGitHubServices, getDaLiveAuthService } from '@/features/eds/handlers/edsHelpers';
import { probeStoreViewProducts } from '@/features/eds/services/storeViewProducts';
import {
    getAutoSelectedOptionalDependencies,
    getAvailableStacksForPackage,
    getResolvedMeshRequirement,
    getSelectablePackages,
    getStorefrontForStack,
} from '@/features/components/services/demoPackageLoader';
import type { HandlerContext } from '@/types/handlers';
import type { StorefrontSetupCompletePayload } from '@/types/webviewPayloads';
import { poolUnits } from '../../../helpers/authenticationServiceFake';
import { createMockLogger } from '../../../helpers/loggerFake';

jest.mock('@/features/project-creation/handlers/executor', () => ({
    executeProjectCreation: jest.fn(async () => undefined),
}));
// The real cleanup deletes a folder under the real home directory. Creation is a
// fake here, so its cleanup must be too; suites assert what it is handed.
jest.mock('@/features/project-creation/handlers/creationFailureCleanup', () => ({
    cleanupFailedCreation: jest.fn(async () => undefined),
}));
jest.mock('@/features/project-creation/ui/wizard/wizardHelpers', () => ({
    buildProjectConfig: jest.fn(() => ({ projectName: 'assembled' })),
}));
jest.mock('@/features/components/services/demoPackageLoader', () => ({
    getSelectablePackages: jest.fn(async () => [
        { id: 'citisignal', storefronts: { 'headless-paas': {}, 'eds-paas': {} } },
    ]),
    getStorefrontForStack: jest.fn(async () => ({
        templateOwner: 'o',
        templateRepo: 'r',
        contentSource: { org: 'co', site: 'cs' },
        contentPatches: [{ path: '/index' }],
    })),
    getAvailableStacksForPackage: jest.fn(async () => ['headless-paas', 'eds-paas']),
    getAutoSelectedOptionalDependencies: jest.fn(async () => []),
    getResolvedMeshRequirement: jest.fn(() => false),
    isMeshRequired: (pkg: unknown, stackId: unknown) =>
        jest.requireActual('../../../helpers/demoPackageFixtures').isMeshRequiredThroughMock(pkg, stackId),
    // The backend ids `stacks.json` names for the two EDS stacks (read 2026-09-30).
    getStackById: jest.fn((id: string) => {
        if (id === 'eds-accs') return { id, backend: 'adobe-commerce-accs' };
        if (id === 'eds-paas') return { id, backend: 'adobe-commerce-paas' };
        return undefined;
    }),
}));
jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    // The signed-in account: the tool creates the repository under it by default.
    getGitHubServices: jest.fn(() => ({
        tokenService: {
            validateToken: jest.fn(async () => ({ valid: true, user: { login: 'steve' } })),
        },
    })),
    getDaLiveAuthService: jest.fn(() => ({ isAuthenticated: jest.fn(async () => true) })),
}));
jest.mock('@/features/eds/handlers/edsHandlers', () => ({
    edsHandlers: { 'storefront-setup-start': jest.fn() },
}));
// The store-view product check (EDS-46) is a live Catalog Service read. It answers
// `unknown` here unless a suite says otherwise — the answer that adds nothing.
jest.mock('@/features/eds/services/storeViewProducts', () => ({
    probeStoreViewProducts: jest.fn(async () => 'unknown'),
}));
jest.mock('@/features/ai/server/adobeTargetStore', () => ({
    getAdobeTarget: jest.fn(() => ({ orgId: 'org-stored' })),
    runWithAdobeTarget: jest.fn(async (fn: () => Promise<unknown>) => fn()),
}));

export {
    registerCopyProjectTool,
    registerCreateProjectFromFileTool,
    registerCreateProjectTool,
    runProjectCreation,
    getAutoSelectedOptionalDependencies,
    getAdobeTarget,
    runWithAdobeTarget,
    buildProjectConfig,
    executeProjectCreation,
    stopCreation,
    cleanupFailedCreation,
    edsHandlers,
    getGitHubServices,
    getDaLiveAuthService,
    probeStoreViewProducts,
    getAvailableStacksForPackage,
    getResolvedMeshRequirement,
    getSelectablePackages,
    getStorefrontForStack,
};
export type { McpToolSchema };

export const storefrontSetup = edsHandlers['storefront-setup-start'] as jest.Mock;

/** Default storefront-setup mock: emits a progress + complete event, succeeds. */
export function defaultStorefrontSetup(): void {
    storefrontSetup.mockImplementation(
        async (ctx: { sendMessage: (t: string, d?: unknown) => Promise<void> }) => {
            await ctx.sendMessage('storefront-setup-progress', {
                phase: 'repo',
                message: 'Creating repo',
                progress: 10,
            });
            await ctx.sendMessage('storefront-setup-complete', {
                message: 'Done',
                githubRepo: 'https://github.com/o/r',
                daLiveSite: 'https://da.live/co/cs',
                repoOwner: 'o',
                repoName: 'r',
            } satisfies StorefrontSetupCompletePayload);
            return { success: true };
        }
    );
}

type ToolHandler = (args?: any) => Promise<{ content: Array<{ text: string }> }>;

export interface FakeServer {
    registerTool(name: string, def: McpToolSchema, handler: ToolHandler): void;
    /** The schema block `registerTool` was handed — what `tools/list` shows an agent. */
    definitionOf(): McpToolSchema;

    call(args?: unknown): Promise<any>;
    /** The same call, as the window reports it (`agentOutcome`). */
    outcome(args?: unknown): Promise<AgentOutcome>;
}

export function fakeServer(tool = 'create_project'): FakeServer {
    const tools = new Map<string, ToolHandler>();
    const defs = new Map<string, McpToolSchema>();
    return {
        registerTool(name: string, def: McpToolSchema, handler: ToolHandler) {
            tools.set(name, handler);
            defs.set(name, def);
        },
        definitionOf: () => defs.get(tool)!,
        async call(args?: unknown) {
            return JSON.parse((await tools.get(tool)!(args)).content[0].text);
        },
        async outcome(args?: unknown) {
            return outcomeOf(await tools.get(tool)!(args));
        },
    };
}

export const authManager = poolUnits({
    isAuthenticated: jest.fn(async () => true),
    getCurrentOrganization: jest.fn(async () => ({ id: 'org-1', name: 'Org' })),
    getCurrentProject: jest.fn(async () => ({ id: 'proj-1', name: 'Proj' })),
    // Typed to include `undefined` because that is a REAL runtime answer — the
    // production guard branches on `if (!workspace)`. Narrowing the mock to the
    // happy shape would make the unset case untypeable, which is how a test suite
    // ends up unable to express the condition the code exists to handle.
    getCurrentWorkspace: jest.fn(
        async (): Promise<{ id: string; name: string } | undefined> => ({
            id: 'ws-1',
            name: 'Stage',
        })
    ),
});

/** The logger every headless context carries (`headlessHandlerContext.ts`). */
export const toolLogger = createMockLogger();

/** The projects already on disk, as the state manager lists them. Empty unless a suite adds one. */
export const projectsOnDisk: Array<{ name: string; path: string; lastModified: Date }> = [];

export const ctxFactory = (): HandlerContext =>
    ({
        authManager,
        context: {},
        logger: toolLogger,
        sendMessage: jest.fn(async () => undefined),
        stateManager: { getAllProjects: jest.fn(async () => projectsOnDisk) },
        sharedState: { isAuthenticating: false },
    }) as unknown as HandlerContext;

/** A complete MCP-session Adobe target — org, project AND workspace all chosen. */
export const SESSION_TARGET = {
    orgId: 'org-session',
    orgCode: 'SESSION@AdobeOrg',
    orgName: 'Session Org',
    projectId: 'proj-session',
    projectName: 'Session Project',
    workspaceId: 'ws-session',
    workspaceName: 'Session Workspace',
};

export const HEADLESS = {
    projectName: 'my-proj',
    package: 'citisignal',
    stack: 'headless-paas',
    confirm: true,
};

export const EDS = {
    projectName: 'eds-proj',
    package: 'citisignal',
    stack: 'eds-paas',
    repoName: 'my-repo',
    daLiveOrg: 'org',
    daLiveSite: 'site',
    confirm: true,
};

/** Register the tool against a fresh fake server and hand back the server. */
export function toolServer(): FakeServer {
    const server = fakeServer();
    registerCreateProjectTool(server, ctxFactory);
    return server;
}

/** The `ProjectConfigSource` `buildProjectConfig` was handed on its first call. */

export function capturedWizardState(): any {
    return (buildProjectConfig as jest.Mock).mock.calls[0][0];
}
