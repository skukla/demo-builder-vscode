/**
 * Storefront Setup Phases - Mid-pipeline Recovery Tests
 *
 * Tests for DA.live token expiry recovery during content pipeline:
 * - DaLiveAuthError triggers ensureDaLiveAuth pause-and-prompt
 * - Successful re-auth resumes pipeline (second attempt succeeds)
 * - Failed re-auth (cancelled) throws descriptive error
 * - Failed re-auth (error) throws descriptive error
 * - Max attempts (2) exceeded -> throws on 3rd DaLiveAuthError
 * - Non-auth errors propagate normally
 * - Progress messages sent for auth-recovery and resume
 * - Signal aborted -> throws "Operation cancelled" before pipeline
 *
 * Step 5b: Wrap content pipeline with DaLiveAuthError catch for mid-pipeline recovery.
 */

import './storefrontSetupPhases.sharedMocks';
import type { HandlerContext } from '@/types/handlers';

jest.setTimeout(5000);

// =============================================================================
// Mocks - defined before imports
// =============================================================================

// `createSetupServices` now takes its GitHub clients from `getGitHubServices`
// (ADR-015 / D-2 — the cache holds the token-validation result). That builder
// calls `getLogger()`, which throws unless the logger is initialised. Same mock
// the other suites of getGitHubServices consumers use.

jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    ensureDaLiveAuth: jest.fn(),
    configureDaLivePermissions: jest.fn().mockResolvedValue({ success: true }),
    getDaLiveAuthService: jest.fn().mockReturnValue({
        getAccessToken: jest.fn().mockResolvedValue('mock-token'),
        getUserEmail: jest.fn().mockResolvedValue('test@example.com'),
    }),
}));

jest.mock('@/features/eds/services/github/githubRepoLifecycle', () => ({
    GitHubRepoLifecycle: jest.fn().mockImplementation(() => ({
        createFromTemplate: jest.fn(),
        waitForContent: jest.fn(),
    })),
}));

// NOT mocked, and it does not need to be: the collaborator is constructed on this
// path and never touched, so the mock silenced nothing. Measured 2026-08-31 by
// stripping it and re-running this suite.

jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: { QUICK: 5000 },
}));

// Mock fetch for code sync verification
global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });

// =============================================================================
// Import DaLiveAuthError and module under test (after mocks)
// =============================================================================

import { DaLiveAuthError } from '@/features/eds/services/types';
import { plain } from '@/core/utils/plainText';
import {
    createSetupContext,
    executeStorefrontSetupPhases,
    createEdsConfig,
} from './storefrontSetupPhases.testUtils';
import type { SetupServices } from '@/features/eds/handlers/storefrontSetup/storefrontSetupTypes';
import { ensureDaLiveAuth, configureDaLivePermissions } from '@/features/eds/handlers/edsHelpers';
import { executeEdsPipeline } from '@/features/eds/services/edsPipeline';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { createMockCommandExecutor } from '../../../../helpers/commandExecutorFake';
import { createMockPipelineResult } from '../../../../helpers/pipelineResultFake';

// Get mock references
const mockEnsureDaLiveAuth = ensureDaLiveAuth as jest.MockedFunction<typeof ensureDaLiveAuth>;
const mockExecuteEdsPipeline = executeEdsPipeline as jest.MockedFunction<typeof executeEdsPipeline>;
const mockConfigurePerms = configureDaLivePermissions as jest.MockedFunction<
    typeof configureDaLivePermissions
>;

// =============================================================================
// Helpers
// =============================================================================

// =============================================================================
// Tests
// =============================================================================

/**
 * ADR-015 (2026-08-28): this boundary resolves the shell executor from the
 * registry, which the shared node setup empties after EVERY test — so the fake
 * is seeded per-test rather than mocked at the module level.
 */
beforeEach(() => {
    ServiceLocator.setCommandExecutor(createMockCommandExecutor());
});

/**
 * The GitHub App service, handed in through the phases' `servicesOverride`.
 *
 * There used to be a `jest.mock` of the CLASS here. It was load-bearing: the real
 * `isAppInstalled` reaches the network, and `resolveAppInstallation` runs it on this
 * path. Typed to `SetupGitHubAppService`, the two-call view the phases actually use.
 */
const SERVICES: Partial<SetupServices> = {
    githubAppService: {
        getInstallUrl: () => 'https://github.com/apps/aem-code-sync/installations/select_target',
        isAppInstalled: jest.fn().mockResolvedValue({ isInstalled: true }),
    },
};

describe('executeStorefrontSetupPhases - Mid-pipeline Recovery', () => {
    let mockContext: HandlerContext;

    beforeEach(() => {
        jest.clearAllMocks();
        mockContext = createSetupContext();
    });

    // =========================================================================
    // DaLiveAuthError triggers recovery
    // =========================================================================

    it('should trigger ensureDaLiveAuth when DaLiveAuthError is thrown', async () => {
        // Given: Pipeline throws DaLiveAuthError on first attempt, succeeds on second
        mockExecuteEdsPipeline
            .mockRejectedValueOnce(new DaLiveAuthError(plain('DA.live token expired')))
            .mockResolvedValueOnce(
                createMockPipelineResult({ contentFilesCopied: 0, libraryPaths: [] })
            );

        // And: Re-auth succeeds
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: ensureDaLiveAuth should have been called
        // The run's own context: the same one, its progress pushes numbered as steps
        // on the way out (`withSetupSteps`).
        expect(mockEnsureDaLiveAuth).toHaveBeenCalledWith(
            expect.objectContaining({
                context: mockContext.context,
                logger: mockContext.logger,
                stateManager: mockContext.stateManager,
            }),
            '[Storefront Setup]'
        );
        expect(result.success).toBe(true);
    });

    // =========================================================================
    // Successful re-auth resumes pipeline
    // =========================================================================

    it('should resume pipeline after successful re-auth', async () => {
        // Given: First pipeline call fails with auth error
        mockExecuteEdsPipeline
            .mockRejectedValueOnce(new DaLiveAuthError(plain('Token expired')))
            .mockResolvedValueOnce(
                createMockPipelineResult({ contentFilesCopied: 0, libraryPaths: ['nav'] })
            );

        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Pipeline should have been called twice
        expect(mockExecuteEdsPipeline).toHaveBeenCalledTimes(2);
        expect(result.success).toBe(true);
    });

    // =========================================================================
    // Failed re-auth (cancelled)
    // =========================================================================

    it('should throw descriptive error when re-auth is cancelled', async () => {
        // Given: Pipeline fails with auth error
        mockExecuteEdsPipeline.mockRejectedValue(new DaLiveAuthError(plain('Token expired')));
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: false, cancelled: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should return error (caught by outer try-catch)
        expect(result.success).toBe(false);
        expect(result.error).toContain('cancelled');
    });

    // =========================================================================
    // Failed re-auth (error)
    // =========================================================================

    it('should throw descriptive error when re-auth fails', async () => {
        // Given: Pipeline fails, re-auth fails
        mockExecuteEdsPipeline.mockRejectedValue(new DaLiveAuthError(plain('Token expired')));
        mockEnsureDaLiveAuth.mockResolvedValue({
            authenticated: false,
            error: plain('Token validation failed'),
        });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should return error
        expect(result.success).toBe(false);
        expect(result.error).toBe('Token validation failed');
    });

    // =========================================================================
    // Max attempts exceeded
    // =========================================================================

    it('should throw after max re-auth attempts (2) are exceeded', async () => {
        // Given: Pipeline always fails with auth error
        mockExecuteEdsPipeline.mockRejectedValue(new DaLiveAuthError(plain('Token expired')));
        // Re-auth always succeeds but token keeps expiring
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should have attempted pipeline 3 times (initial + 2 retries)
        expect(mockExecuteEdsPipeline).toHaveBeenCalledTimes(3);
        // And: ensureDaLiveAuth called twice (the max)
        expect(mockEnsureDaLiveAuth).toHaveBeenCalledTimes(2);
        // And: Final result should be an error
        expect(result.success).toBe(false);
    });

    // =========================================================================
    // Non-auth errors propagate normally
    // =========================================================================

    it('should propagate non-auth errors without recovery attempt', async () => {
        // Given: Pipeline throws a non-auth error
        mockExecuteEdsPipeline.mockRejectedValue(new Error('Network timeout'));

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should NOT call ensureDaLiveAuth
        expect(mockEnsureDaLiveAuth).not.toHaveBeenCalled();

        // And: Error should propagate
        expect(result.success).toBe(false);
        expect(result.error).toBe("The storefront's content couldn't be set up.");
        expect(result.agentDetail).toBe('Network timeout');
    });

    // =========================================================================
    // Progress messages
    // =========================================================================

    it('should send auth-recovery progress message during recovery', async () => {
        // Given: Pipeline throws auth error
        mockExecuteEdsPipeline
            .mockRejectedValueOnce(new DaLiveAuthError(plain('Token expired')))
            .mockResolvedValueOnce(
                createMockPipelineResult({ contentFilesCopied: 0, libraryPaths: [] })
            );
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should send auth-recovery progress
        expect(mockContext.sendMessage).toHaveBeenCalledWith(
            'storefront-setup-progress',
            expect.objectContaining({
                phase: 'auth-recovery',
                progress: -1,
            })
        );

        // And: Should send resume progress after re-auth
        expect(mockContext.sendMessage).toHaveBeenCalledWith(
            'storefront-setup-progress',
            expect.objectContaining({
                phase: 'content',
                message: expect.stringContaining('Resuming'),
            })
        );
    });

    // =========================================================================
    // Signal aborted before pipeline
    // =========================================================================

    it('should throw Operation cancelled when signal is already aborted', async () => {
        // Given: Signal is already aborted
        const abortController = new AbortController();
        abortController.abort();

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            abortController.signal
        );

        // Then: Should return error about cancellation
        expect(result.success).toBe(false);
        expect(result.error).toContain('cancelled');

        // And: Pipeline should not have been called
        expect(mockExecuteEdsPipeline).not.toHaveBeenCalled();
    });
});

// =============================================================================
// Phase 2-3 Configuration Recovery Tests
// =============================================================================

describe('executeStorefrontSetupPhases - Phase 2-3 Configuration Recovery', () => {
    let mockContext: HandlerContext;

    beforeEach(() => {
        jest.clearAllMocks();
        mockContext = createSetupContext();
        // Default: pipeline succeeds
        mockExecuteEdsPipeline.mockResolvedValue(
            createMockPipelineResult({ contentFilesCopied: 0, libraryPaths: [] })
        );
    });

    it('should recover when configureDaLivePermissions throws DaLiveAuthError', async () => {
        // Given: configureDaLivePermissions throws DaLiveAuthError on first call
        mockConfigurePerms
            .mockRejectedValueOnce(new DaLiveAuthError(plain('DA.live token expired during operation')))
            .mockResolvedValueOnce({ success: true });

        // And: Re-auth succeeds
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should succeed after recovery
        expect(result.success).toBe(true);
        // The run's own context: the same one, its progress pushes numbered as steps
        // on the way out (`withSetupSteps`).
        expect(mockEnsureDaLiveAuth).toHaveBeenCalledWith(
            expect.objectContaining({
                context: mockContext.context,
                logger: mockContext.logger,
                stateManager: mockContext.stateManager,
            }),
            '[Storefront Setup]'
        );
        // configureDaLivePermissions called twice (fail + retry)
        expect(mockConfigurePerms).toHaveBeenCalledTimes(2);
    });

    it('should send auth-recovery progress during phase 2-3 recovery', async () => {
        // Given: Phase 3 throws DaLiveAuthError
        mockConfigurePerms
            .mockRejectedValueOnce(new DaLiveAuthError(plain('Token expired')))
            .mockResolvedValueOnce({ success: true });
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should send auth-recovery progress for phase 2-3
        expect(mockContext.sendMessage).toHaveBeenCalledWith(
            'storefront-setup-progress',
            expect.objectContaining({
                phase: 'auth-recovery',
                progress: -1,
            })
        );
        // And: Should send resume progress
        expect(mockContext.sendMessage).toHaveBeenCalledWith(
            'storefront-setup-progress',
            expect.objectContaining({
                phase: 'code-sync',
                message: expect.stringContaining('Resuming'),
            })
        );
    });

    it('should fail when phase 2-3 re-auth is cancelled', async () => {
        // Given: Phase 3 throws DaLiveAuthError
        mockConfigurePerms.mockRejectedValue(new DaLiveAuthError(plain('Token expired')));
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: false, cancelled: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: Should return error
        expect(result.success).toBe(false);
        expect(result.error).toContain('cancelled');
    });

    it('should fail after max re-auth attempts in phases 2-3', async () => {
        // Given: configureDaLivePermissions always throws DaLiveAuthError
        mockConfigurePerms.mockRejectedValue(new DaLiveAuthError(plain('Token expired')));
        // Re-auth always succeeds but token keeps expiring
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        // When
        const result = await executeStorefrontSetupPhases(
            mockContext,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Then: configureDaLivePermissions called 3 times (initial + 2 retries)
        expect(mockConfigurePerms).toHaveBeenCalledTimes(3);
        expect(mockEnsureDaLiveAuth).toHaveBeenCalledTimes(2);
        expect(result.success).toBe(false);
    });
});
