/**
 * lifecycleHandlers Tests
 *
 * Tests for the lifecycle feature handler map.
 * Verifies all required message types are present.
 *
 * Part of Step 3: Handler Registry Simplification
 */

import {
    lifecycleHandlers,
    handleOpenExternal,
} from '@/features/project-creation/handlers/wizardLifecycleHandlers';
import { hasHandler, getRegisteredTypes } from '@/core/handlers/dispatchHandler';
import type { HandlerContext } from '@/types/handlers';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
describe('lifecycleHandlers', () => {
    describe('handler registration', () => {
        it('should be defined as an object', () => {
            // Given: lifecycleHandlers object
            // When: Checking type
            // Then: Should be a non-null object
            expect(lifecycleHandlers).toBeDefined();
            expect(typeof lifecycleHandlers).toBe('object');
            expect(lifecycleHandlers).not.toBeNull();
        });

        it('should include core lifecycle handlers', () => {
            // Given: lifecycleHandlers object
            // When: Checking for core message types
            // Then: Core handlers present
            expect(hasHandler(lifecycleHandlers, 'ready')).toBe(true);
            expect(hasHandler(lifecycleHandlers, 'cancel')).toBe(true);
        });

        it('should include cancellation handlers', () => {
            // Given: lifecycleHandlers object
            // When: Checking for cancellation message types
            // Then: Cancellation handlers present
            expect(hasHandler(lifecycleHandlers, 'cancel-project-creation')).toBe(true);
        });

        it('should include project action handlers', () => {
            // Given: lifecycleHandlers object
            // When: Checking for project action message types
            // Then: Project action handlers present
            expect(hasHandler(lifecycleHandlers, 'openProject')).toBe(true);
        });

        it('should include utility handlers', () => {
            // Given: lifecycleHandlers object
            // When: Checking for utility message types
            // Then: Utility handlers present
            expect(hasHandler(lifecycleHandlers, 'log')).toBe(true);
            expect(hasHandler(lifecycleHandlers, 'openExternal')).toBe(true);
        });

        it('should have exactly the pinned number of handlers', () => {
            // Given: lifecycleHandlers object
            // When: Getting registered types
            const types = getRegisteredTypes(lifecycleHandlers) as Array<
                keyof typeof lifecycleHandlers
            >;

            // Then: Exactly 7 handlers
            // (show-logs removed — the Logs toggle moved to the sidebar utility)
            // 10 → 6: four superseded handlers removed 2026-08-05 (nothing sent them).
            // 6 → 7: backToProject, Edit's last button (2026-10-17).
            // 7 → 8: finishSetup, the end screen's Finish Setup (PL-101, 2026-11-17).
            expect(types).toHaveLength(8);
        });

        it('should have handlers as functions', () => {
            // Given: lifecycleHandlers object
            // When: Checking handler types
            // Then: All handlers should be functions
            const types = getRegisteredTypes(lifecycleHandlers) as Array<
                keyof typeof lifecycleHandlers
            >;
            for (const type of types) {
                expect(typeof lifecycleHandlers[type]).toBe('function');
            }
        });
    });
});

describe('handleOpenExternal - Security', () => {
    // Create mock context factory
    const createMockContext = (): HandlerContext => ({
        logger: createMockLogger(),
        debugLogger: createMockLogger(),
        context: createMockExtensionContext(),
        panel: undefined,
        stateManager: createMockStateManager(),
        communicationManager: undefined,
        sendMessage: jest.fn(),
        sharedState: { isAuthenticating: false },
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('URL validation (SECURITY)', () => {
        it('should reject URLs with javascript: protocol', async () => {
            // Given: XSS attempt via javascript: URL
            const context = createMockContext();
            const maliciousPayload = { url: 'javascript:alert(document.cookie)' };

            // When: Handler is called with malicious URL
            const result = await handleOpenExternal(context, maliciousPayload);

            // Then: Should reject with error
            expect(result.success).toBe(false);
            expect(result.error).toContain('Invalid');
        });

        it('should reject URLs pointing to localhost (SSRF prevention)', async () => {
            // Given: SSRF attempt via localhost URL
            const context = createMockContext();
            const ssrfPayload = { url: 'https://localhost:8080/admin' };

            // When: Handler is called with localhost URL
            const result = await handleOpenExternal(context, ssrfPayload);

            // Then: Should reject with error
            expect(result.success).toBe(false);
            expect(result.error).toContain('Invalid');
        });

        it('should reject URLs pointing to private IP ranges (SSRF prevention)', async () => {
            // Given: SSRF attempt via private IP
            const context = createMockContext();
            const ssrfPayload = { url: 'https://192.168.1.1/admin' };

            // When: Handler is called with private IP URL
            const result = await handleOpenExternal(context, ssrfPayload);

            // Then: Should reject with error
            expect(result.success).toBe(false);
            expect(result.error).toContain('Invalid');
        });

        it('should reject URLs with http: protocol (insecure)', async () => {
            // Given: Insecure HTTP URL
            const context = createMockContext();
            const insecurePayload = { url: 'http://example.com' };

            // When: Handler is called with HTTP URL
            const result = await handleOpenExternal(context, insecurePayload);

            // Then: Should reject (only HTTPS allowed by default)
            expect(result.success).toBe(false);
            expect(result.error).toContain('Invalid');
        });

        it('should reject cloud metadata endpoint URLs (AWS/GCP/Azure SSRF)', async () => {
            // Given: Cloud metadata SSRF attempt
            const context = createMockContext();
            const metadataPayload = { url: 'https://169.254.169.254/latest/meta-data/' };

            // When: Handler is called with metadata URL
            const result = await handleOpenExternal(context, metadataPayload);

            // Then: Should reject with error
            expect(result.success).toBe(false);
            expect(result.error).toContain('Invalid');
        });
    });

    describe('input validation', () => {
        it('should reject missing URL', async () => {
            // Given: No URL provided
            const context = createMockContext();

            // When: Handler is called without URL
            const result = await handleOpenExternal(context, undefined);

            // Then: Should return error
            expect(result.success).toBe(false);
            expect(result.error).toContain('required');
        });

        it('should reject empty URL', async () => {
            // Given: Empty URL
            const context = createMockContext();
            const emptyPayload = { url: '' };

            // When: Handler is called with empty URL
            const result = await handleOpenExternal(context, emptyPayload);

            // Then: Should return error
            expect(result.success).toBe(false);
        });
    });
});
