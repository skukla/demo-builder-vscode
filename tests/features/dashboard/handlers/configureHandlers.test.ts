/**
 * configureHandlers Tests
 *
 * Tests for the Configure screen handler map.
 * Verifies handler registration and individual handler behavior.
 *
 * AI handlers (verify-ai-setup, inspect-mcp, regenerate-ai-files,
 * openInClaude) moved to aiHandlers.ts; their tests live
 * in aiHandlers.test.ts.
 */

// Mock timeoutConfig before imports (transitive dependency)
jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: {
        NORMAL: 30000,
        PREREQUISITE_CHECK: 10000,
        QUICK: 5000,
        UI: { MIN_LOADING: 800 },
        WEBVIEW_INIT_DELAY: 500,
    },
}));

// Mock store discovery service
jest.mock('@/features/eds/services/commerceStoreDiscovery', () => ({
    discoverStoreStructure: jest.fn(),
    extractTenantId: jest.fn(),
}));


import './dashboardValidatorMocks';
import * as vscode from 'vscode';
import {
    configureHandlers,
    handleCancelConfigure,
    handleOpenExternal,
    handleOpenEdsSettings,
    handleOpenBlockLibrarySettings,
} from '@/features/dashboard/handlers/configureHandlers';
import { hasHandler, getRegisteredTypes } from '@/core/handlers/dispatchHandler';
import { validateURL } from '@/core/validation/URLValidator';
import type { HandlerContext } from '@/types/handlers';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockWebviewPanel } from '../../../helpers/webviewPanelFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import {
    createStatefulGlobalState,
    createMockExtensionContext,
} from '../../../helpers/extensionContextFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';

// ==========================================================
// Test Helpers
// ==========================================================

function createMockContext(overrides?: Partial<HandlerContext>): HandlerContext {
    return createMockHandlerContext({
        context: createMockExtensionContext({
            extensionPath: '/mock/extension/path',
            secrets: createMockSecretStorage().secrets,
            globalState: createStatefulGlobalState().globalState,
            subscriptions: [],
        }),
        logger: createMockLogger(),
        debugLogger: createMockLogger(),
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue({
                name: 'Test Project',
                path: '/projects/test',
                stack: 'paas',
            }),
        }),
        sendMessage: jest.fn().mockResolvedValue(undefined),
        panel: createMockWebviewPanel({
            dispose: jest.fn(),
        }),
        ...overrides,
    });
}

// ==========================================================
// Tests
// ==========================================================

describe('configureHandlers', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('handler registration', () => {
        it('should be defined as an object', () => {
            expect(configureHandlers).toBeDefined();
            expect(typeof configureHandlers).toBe('object');
        });

        it('should include all expected message types', () => {
            expect(hasHandler(configureHandlers, 'cancel')).toBe(true);
            expect(hasHandler(configureHandlers, 'openExternal')).toBe(true);
            expect(hasHandler(configureHandlers, 'open-eds-settings')).toBe(true);
            expect(hasHandler(configureHandlers, 'discover-store-structure')).toBe(true);
            expect(hasHandler(configureHandlers, 'check-store-view-products')).toBe(true);
            expect(hasHandler(configureHandlers, 'open-block-library-settings')).toBe(true);
        });

        it('should NOT include get-components-data (the wizard owns that message)', () => {
            // Removed 2026-08-21: nothing on the Configure webview ever sent it
            // (the screen seeds componentsData from the init payload), and this
            // map's copy returned a DIFFERENT shape (raw components.json, no
            // {success,data} wrapper) than the wizard handler the shared hook
            // actually talks to.
            expect(hasHandler(configureHandlers, 'get-components-data')).toBe(false);
        });

        it('should have exactly the pinned number of handlers', () => {
            const types = getRegisteredTypes(configureHandlers) as Array<
                keyof typeof configureHandlers
            >;
            // 6 → 5: create-workspace-credential removed 2026-08-05 (nothing sent it).
            // 5 → 6: check-credential-service — Configure renders the same ACCS OAuth
            // fields as the wizard, so it must answer the same probe or the two
            // surfaces disagree about whether those fields need filling in.
            // 6 → 5: get-components-data removed 2026-08-21 (see the test above).
            // 5 → 6: open-block-library-settings added 2026-10-12 (EDS-39) — the
            // Block Libraries tab shows the wizard's block library picker, whose
            // "Configure custom libraries in Settings" link needs an answer here.
            // 6 → 7: check-store-view-products added 2026-10-15 (EDS-46) — Configure
            // renders the same store pickers as the wizard, and they warn when the
            // chosen store view shows guests no products.
            // 7 → 11: getOperationProgress, answerOperationPrompt, backgroundOperation and
            // openDebugLogs added 2026-10-15 — the storefront Republish is told in this
            // screen's progress modal, which sends all four.
            // 11 → 10: check-credential-service removed 2026-10-28 with the shared
            // credential it reported on (DI-6).
            // 10 → 11: fixOperationWithAi, the progress window's Fix with AI (PL-106, 2026-12-10).
            expect(types).toHaveLength(11);
        });

        it('should NOT include AI handlers (they live in aiHandlers.ts)', () => {
            expect(hasHandler(configureHandlers, 'verify-ai-setup')).toBe(false);
            expect(hasHandler(configureHandlers, 'inspect-mcp')).toBe(false);
            expect(hasHandler(configureHandlers, 'regenerate-ai-files')).toBe(false);
            expect(hasHandler(configureHandlers, 'openInClaude')).toBe(false);
        });

        it('should have all handlers as functions', () => {
            const types = getRegisteredTypes(configureHandlers) as Array<
                keyof typeof configureHandlers
            >;
            for (const type of types) {
                expect(typeof configureHandlers[type]).toBe('function');
            }
        });
    });

    describe('handleCancelConfigure', () => {
        it('should dispose the panel', async () => {
            const context = createMockContext();
            const result = await handleCancelConfigure(context);

            expect(context.panel?.dispose).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });

        it('succeeds when there is no panel to dispose', async () => {
            // Cancel is reachable from a context with no panel attached (the
            // handler map is dispatched headlessly by the MCP surface, which
            // never opens one). Optional access is what keeps that a no-op
            // rather than a TypeError.
            const context = createMockContext({ panel: undefined });

            await expect(handleCancelConfigure(context)).resolves.toEqual({ success: true });
        });
    });

    describe('handleOpenExternal', () => {
        it('should open URL in system browser', async () => {
            const context = createMockContext();
            const result = await handleOpenExternal(context, { url: 'https://example.com' });

            expect(vscode.env.openExternal).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });

        it('validates against exactly the two web schemes before opening', async () => {
            // The scheme allow-list is the whole guard: an empty list, or one
            // that dropped http, would let a `file:`/`vscode:` URL through to
            // openExternal. Assert the ARGUMENT, not that the call happened.
            const context = createMockContext();
            await handleOpenExternal(context, { url: 'http://example.com' });

            expect(validateURL).toHaveBeenCalledWith('http://example.com', ['https', 'http']);
        });

        it('should handle missing URL gracefully', async () => {
            const context = createMockContext();
            const result = await handleOpenExternal(context, {});

            expect(vscode.env.openExternal).not.toHaveBeenCalled();
            expect(result.success).toBe(true);
        });

        it('should handle a missing payload entirely', async () => {
            // `payload` is optional on the handler signature, so a sender that
            // omits it must get the same no-op, not a TypeError.
            const context = createMockContext();

            await expect(handleOpenExternal(context)).resolves.toEqual({ success: true });
            expect(vscode.env.openExternal).not.toHaveBeenCalled();
        });
    });

    describe('handleOpenEdsSettings', () => {
        it('should open VS Code settings', async () => {
            const context = createMockContext();
            const result = await handleOpenEdsSettings(context);

            expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
                'workbench.action.openSettings',
                'demoBuilder.daLive'
            );
            expect(result.success).toBe(true);
        });
    });

    describe('handleOpenBlockLibrarySettings', () => {
        it('opens VS Code settings at the custom block libraries setting', async () => {
            const context = createMockContext();
            const result = await handleOpenBlockLibrarySettings(context);

            expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
                'workbench.action.openSettings',
                'demoBuilder.blockLibraries.custom'
            );
            expect(result.success).toBe(true);
        });
    });
});
