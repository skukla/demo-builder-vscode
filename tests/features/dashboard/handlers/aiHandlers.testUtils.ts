/**
 * aiHandlers test utilities
 *
 * Shared jest.mock setup, module re-exports, and context fixtures for the
 * aiHandlers suite, which is split into per-area files:
 *   - aiHandlers-setup.test.ts    (registration, verify, inspect, regenerate)
 *   - aiHandlers-launch.test.ts   (handleOpenInClaude, handleSaveAiPrompt)
 *   - aiHandlers-prompts.test.ts  (delete/list/pin-aware/scope flow)
 *   - aiHandlers-misc.test.ts     (copy, sessions, module-level prompt helpers)
 *
 * The jest.mock calls live here (hoisted above the re-exports) so every sibling
 * shares one mocked environment; the handlers + mocked collaborators are
 * re-exported so tests import them through this module after the mocks register.
 */

// Mock timeoutConfig before imports (transitive dependency)
jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: {
        NORMAL: 30000,
        PREREQUISITE_CHECK: 10000,
        QUICK: 5000,
        UI: { MIN_LOADING: 800 },
        WEBVIEW_INIT_DELAY: 500,
        AUTH: { BROWSER: 60000 },
        WEBVIEW_TRANSITION: 3000,
    },
}));

// Mock BaseWebviewCommand to avoid pulling the whole webview infrastructure
jest.mock('@/core/base/baseCommand', () => ({
    BaseCommand: class {},
}));

jest.mock('@/core/base/baseWebviewCommand', () => ({
    BaseWebviewCommand: {
        startWebviewTransition: jest.fn().mockResolvedValue(undefined),
    },
}));

// Mock validateURL (transitive dependency)
jest.mock('@/core/validation/SensitiveDataRedactor', () => ({
    // Real redactor — logAiVerification sanitizes the MCP stderr tail through it.
    sanitizeErrorForLogging: jest.requireActual('@/core/validation/SensitiveDataRedactor').sanitizeErrorForLogging,
    sanitizeLinesForLogging: jest.requireActual('@/core/validation/SensitiveDataRedactor').sanitizeLinesForLogging,
}));

jest.mock('@/core/validation/URLValidator', () => ({
    validateURL: jest.fn(),
}));

// Mock AI feature barrel
// Two mocks where there was one: the barrel these names came through was retired
// under ADR-022, and they live in two different modules.
jest.mock('@/features/ai/aiSetupVerifier', () => ({
    verifyAiSetup: jest.fn(),
}));
jest.mock('@/features/ai/mcpInspector', () => ({
    inspectAllServers: jest.fn().mockResolvedValue([]),
    clearMcpCache: jest.fn(),
}));

// Mock AI context file generator
jest.mock('@/features/project-creation/services/aiBundle/aiBundleService', () => ({
    generateAIContextFiles: jest.fn(),
}));

jest.mock('@/features/project-creation/services/aiBundle/aiDefaultsInstaller', () => ({
    // Default: success — tests can override per-case via mockResolvedValueOnce.
    installAiDefaultsMcpTools: jest.fn().mockResolvedValue({ success: true }),
    readInstalledMcpPackages: jest.fn().mockResolvedValue([]),
    // Real resolver: pure function over the bundled ai-defaults.json, so the
    // "Downloading AI tool packages" prompt names the ACTUAL packages the
    // fixtures qualify for (e.g. @playwright/mcp for the storefront fixture).
    applicableMcpPackages: jest.requireActual(
        '@/features/project-creation/services/aiBundle/aiDefaultsInstaller'
    ).applicableMcpPackages,
}));

// aiToolingGate is NOT mocked. It was only ever in the barrel factory because
// mocking the barrel replaced every symbol at once, and these tests wanted the
// REAL predicate — a pure function over the project record, so the fixtures keep
// their production meaning. Mocking per-module makes the stand-in unnecessary,
// and a partial factory here would have silently deleted the module's other
// exports (aiDefaultsEntryApplies, gatedSkillReasons).

// Mock vscode
// Own vscode mock: the tests read vscode through jest.requireMock('vscode'); with no factory that
//   returns an automock copy, not the module the code under test calls, so no calls are seen.
jest.mock('vscode', () => ({
    env: {
        openExternal: jest.fn().mockResolvedValue(undefined),
        clipboard: {
            writeText: jest.fn().mockResolvedValue(undefined),
        },
    },
    Uri: {
        parse: jest.fn((url: string) => ({ toString: () => url })),
        file: jest.fn((p: string) => ({ fsPath: p, scheme: 'file' })),
    },
    commands: {
        executeCommand: jest.fn().mockResolvedValue(undefined),
    },
    extensions: {
        getExtension: jest.fn(),
    },
    window: {
        showInformationMessage: jest.fn().mockResolvedValue(undefined),
        setStatusBarMessage: jest.fn(),
    },
    workspace: {
        workspaceFolders: undefined as { uri: { fsPath: string } }[] | undefined,
        getConfiguration: jest.fn(() => ({
            get: jest.fn((_key: string, fallback: unknown) => fallback),
        })),
    },
}));

// Re-export the module-under-test + mocked collaborators so siblings import
// them through this module (after the mocks above are registered).
export {
    aiHandlers,
    handleVerifyAiSetup,
    handleRegenerateAiFiles,
    handleOpenInClaude,
} from '@/features/dashboard/handlers/aiHandlers';
// Prompt CRUD comes from the module that DEFINES it. It used to come through
// `aiHandlers`, which re-exported eight names — and this file was the only
// consumer of six of them, so production code carried a re-export block kept
// alive solely by its own test helper.
// Only the four the handler-map identity test needs: the aiPromptHandlers suites
// now import their subjects from the defining module directly, which is also what
// pairs them to it in the mutation configs.
export {
    handleSaveAiPrompt,
    handleDeleteAiPrompt,
    handleListAiPrompts,
    handleCopyAiPrompt,
} from '@/features/dashboard/handlers/aiPromptHandlers';
export { hasHandler, getRegisteredTypes } from '@/core/handlers/dispatchHandler';
export { verifyAiSetup } from '@/features/ai/aiSetupVerifier';
export { clearMcpCache, inspectAllServers } from '@/features/ai/mcpInspector';
export { generateAIContextFiles } from '@/features/project-creation/services/aiBundle/aiBundleService';
export { installAiDefaultsMcpTools } from '@/features/project-creation/services/aiBundle/aiDefaultsInstaller';
export type { HandlerContext } from '@/types/handlers';

import type { HandlerContext } from '@/types/handlers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import {
    createMockExtensionContext,
    createStatefulGlobalState,
} from '../../../helpers/extensionContextFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockWebviewPanel } from '../../../helpers/webviewPanelFake';
import type { AiPrompt, Project } from '@/types/base';

// ==========================================================
// Test Helpers
// ==========================================================

export function createAiHandlerContext(overrides?: Partial<HandlerContext>): HandlerContext {
    // The stateful globalState honours the (key, defaultValue) overload the real
    // VS Code Memento has, so a handler that relies on the default gets it.
    const { globalState } = createStatefulGlobalState();
    return createMockHandlerContext({
        context: createMockExtensionContext(
            { globalState, secrets: createMockSecretStorage().secrets },
            '/mock/extension/path'
        ),
        debugLogger: createMockLogger(),
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue({
                name: 'Test Project',
                path: '/projects/test',
                stack: 'paas',
            }),
        }),
        panel: createMockWebviewPanel(),
        ...overrides,
    });
}

/**
 * Build a context for handleSave/Delete/List with stateful globalState +
 * stateful saveProject. The returned `project` ref mutates in place so the
 * handler can observe its own prior writes within a single test (mirrors the
 * real StateManager behavior).
 */
export function makeScopedContext(
    opts: {
        projectPrompts?: AiPrompt[];
        globalPrompts?: AiPrompt[];
    } = {}
) {
    /**
     * A real `Project`, not a three-field literal.
     *
     * Until 2026-09-01 this was `{ name, path, aiPrompts: unknown[] }` cast to
     * `HandlerContext['stateManager']` through the state-manager fake. The cast
     * was doing real work: `Project.aiPrompts` is `AiPrompt[]`, and the whole
     * fixture was `unknown[]`, so every prompt this suite fed a handler was a
     * shape the compiler had been told not to look at. Dropping the cast is what
     * surfaced it.
     */
    const project = createMockProject({
        name: 'p',
        path: '/projects/p',
        aiPrompts: [...(opts.projectPrompts ?? [])],
    });
    const saveProject = jest.fn(async (next: Project) => {
        project.aiPrompts = next.aiPrompts ?? [];
    });
    // The global-pin-store tests read what the handler wrote, so the memento
    // REMEMBERS; `_store` is the map behind it, exposed for those assertions.
    const { globalState, store } = createStatefulGlobalState({
        'demoBuilder.ai.globalPrompts': [...(opts.globalPrompts ?? [])],
    });
    const memento = Object.assign(globalState, { _store: store });
    const context = createAiHandlerContext({
        context: createMockExtensionContext(
            { globalState: memento, secrets: createMockSecretStorage().secrets },
            '/mock/extension/path'
        ),
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn(async () => project),
            saveProject,
        }),
    });
    return { context, project, saveProject, memento };
}

/**
 * ADR-015 (2026-08-28): `handleRegenerateAiFiles` fetches the shell executor at
 * the handler boundary, which is where fetching is allowed. Rather than mock the
 * registry module away, seed the REAL ServiceLocator with a fake — the suites
 * then drive the actual lookup path the handler uses. The shared node setup
 * resets the registry after EVERY test, so this must run per-test.
 */
export function seedCommandExecutor(): void {
    ServiceLocator.setCommandExecutor(createMockCommandExecutor({
        execute: jest.fn(async () => ({ code: 0, stdout: '', stderr: '' })),
    }));
}
