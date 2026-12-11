/**
 * Storefront Setup Phases - Configuration Service Registration Tests
 *
 * Tests Configuration Service site registration, focusing on:
 * - 403 propagation retry (admin role propagation after GitHub App install)
 * - 401 re-authentication recovery
 * - 409 conflict handling (update path)
 * - Folder mapping is NOT called from setup flow (deprecated by Adobe;
 *   see aem.live/developer/byom — CitiSignal handles /products/{sku}
 *   via client-side routing)
 */

import './storefrontSetupPhases.sharedMocks';
import type { HandlerContext } from '@/types/handlers';

jest.setTimeout(5000);

// =============================================================================
// Mocks - defined before imports
// =============================================================================

const mockRegisterSite = jest.fn();
const mockUpdateSiteConfig = jest.fn();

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
    surfaceOverlayRegistrationFailure: jest.fn(),
    // Pure, vscode-free helpers — take the REAL ones. A stub would let these
    // tests pass against caveat text that has drifted from what users see, and
    // the caveat text IS the behaviour under test here.
    addPdpCaveat: jest.requireActual('@/features/eds/handlers/edsHelpers').addPdpCaveat,
    // Phase 2 calls this when the smart-404 install is skipped, which it is here
    // (real installer, mocked GitHub). Omitting it threw inside phase 2 and the
    // run never reached phase 3 — the suite failed with "registerSite: 0 calls"
    // and no error, which is the least helpful shape a failure can take.
    describeSmart404Skip: jest.requireActual('@/features/eds/handlers/edsHelpers')
        .describeSmart404Skip,
    BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE: jest.requireActual(
        '@/features/eds/handlers/edsHelpers'
    ).BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE,
    // Omitting these made the suite LIE. `registerConfigurationService` calls
    // `byomRegistrationFailureMessage`; with it absent the call threw, execution
    // fell through to the catch block, and the assertions still passed because
    // `surfaceOverlayRegistrationFailure` fires on that path too — so the
    // registration-failure tests reported green while never entering the branch
    // they name. Real, not stubbed: message SELECTION is the behaviour here.
    byomRegistrationFailureMessage: jest.requireActual(
        '@/features/eds/handlers/edsHelpers'
    ).byomRegistrationFailureMessage,
    BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE: jest.requireActual(
        '@/features/eds/handlers/edsHelpers'
    ).BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE,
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
    TIMEOUTS: { QUICK: 5000, CONFIG_SERVICE_RETRY_DELAY: 0, SITE_WRITE_RETRY_DELAY: 0 },
}));

// Mock fetch for code sync verification
global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });

// =============================================================================
// Import module under test (after mocks)
// =============================================================================

import {
    createSetupContext,
    executeStorefrontSetupPhases,
    createEdsConfig,
} from './storefrontSetupPhases.testUtils';
import * as vscode from 'vscode';
import type { SetupServices } from '@/features/eds/handlers/storefrontSetup/storefrontSetupTypes';
import {
    ensureDaLiveAuth,
    surfaceOverlayRegistrationFailure,
} from '@/features/eds/handlers/edsHelpers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { createMockCommandExecutor } from '../../../../helpers/commandExecutorFake';

const mockEnsureDaLiveAuth = ensureDaLiveAuth as jest.MockedFunction<typeof ensureDaLiveAuth>;
const mockSurfaceOverlayFailure = surfaceOverlayRegistrationFailure as jest.MockedFunction<
    typeof surfaceOverlayRegistrationFailure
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
    // Same story for the Config Service: the registrar genuinely drives these two,
    // so this mock was load-bearing too. Typed to the registrar's own interface.
    configurationService: { registerSite: mockRegisterSite, updateSiteConfig: mockUpdateSiteConfig },
    githubAppService: {
        getInstallUrl: () => 'https://github.com/apps/aem-code-sync/installations/select_target',
        isAppInstalled: jest.fn().mockResolvedValue({ isInstalled: true }),
    },
};

describe('registerConfigurationService - error handling', () => {
    let context: HandlerContext;

    beforeEach(() => {
        jest.clearAllMocks();
        context = createSetupContext();
        mockRegisterSite.mockResolvedValue({ success: true });
    });

    it('triggers re-auth when registerSite returns 401', async () => {
        // First call: 401 (token expired), second call after re-auth: success
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 401, error: 'Unauthorized' })
            .mockResolvedValueOnce({ success: true });
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        await executeStorefrontSetupPhases(
            context,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockEnsureDaLiveAuth).toHaveBeenCalled();
        expect(mockRegisterSite).toHaveBeenCalledTimes(2);
    });

    // EDS-96: the retry after the sign-in succeeds, and knows nothing of them.
    it('names the admins lost before the sign-in ended', async () => {
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 409 })
            .mockResolvedValueOnce({ success: true });
        mockUpdateSiteConfig.mockResolvedValueOnce({
            success: false,
            statusCode: 401,
            grantsRestored: false,
            lostGrants: ['a***@example.com'],
        });
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        await executeStorefrontSetupPhases(
            context,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        const warned = (vscode.window.showWarningMessage as jest.Mock).mock.calls.map(([text]) => text);
        expect(warned).toEqual([expect.stringContaining('a***@example.com')]);
    });

    it('logs error when registerConfigurationService throws', async () => {
        mockRegisterSite.mockRejectedValue(new Error('Network timeout'));

        await executeStorefrontSetupPhases(
            context,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        const errorCalls = (context.logger.error as jest.Mock).mock.calls;
        const hasConfigServiceError = errorCalls.some((call: string[]) =>
            call[0].includes('Configuration Service')
        );
        expect(hasConfigServiceError).toBe(true);
    });
});

describe('registerConfigurationService - existing repo 403', () => {
    let context: HandlerContext;

    function createExistingRepoEdsConfig() {
        return {
            ...createEdsConfig(),
            repoMode: 'existing' as const,
            existingRepo: 'test-owner/test-repo',
        };
    }

    beforeEach(() => {
        jest.clearAllMocks();
        context = createSetupContext();
    });

    it('sends warning and does not retry for existing repo 403', async () => {
        mockRegisterSite.mockResolvedValue({
            success: false,
            statusCode: 403,
            error: 'Forbidden — no admin access',
        });

        await executeStorefrontSetupPhases(
            context,
            createExistingRepoEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        const sendCalls = (context.sendMessage as jest.Mock).mock.calls;
        const warningCall = sendCalls.find(
            ([type, payload]: [string, { phase?: string; message?: string }]) =>
                type === 'storefront-setup-progress' &&
                payload.phase === 'site-config' &&
                payload.message?.includes('DA.live preview')
        );
        expect(warningCall).toBeDefined();
        // Existing repo means the App was already installed — no propagation retry.
        expect(mockRegisterSite).toHaveBeenCalledTimes(1);
    });
});

describe('registerConfigurationService - new repo 403 multi-retry on propagation delay', () => {
    let context: HandlerContext;

    function createNewRepoEdsConfig() {
        return { ...createEdsConfig(), repoMode: 'new' as const };
    }

    beforeEach(() => {
        jest.clearAllMocks();
        context = createSetupContext();
    });

    it('retries with backoff and succeeds on first retry', async () => {
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 403, error: 'Forbidden' })
            .mockResolvedValueOnce({ success: true });

        await executeStorefrontSetupPhases(
            context,
            createNewRepoEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Initial call + 1 retry that succeeds
        expect(mockRegisterSite).toHaveBeenCalledTimes(2);
        const sendCalls = (context.sendMessage as jest.Mock).mock.calls;
        const hasWarning = sendCalls.some(
            ([type, payload]: [string, { message?: string }]) =>
                type === 'storefront-setup-progress' && payload.message?.includes('DA.live preview')
        );
        expect(hasWarning).toBe(false);
    });

    it('handles 409 on retry by updating site config', async () => {
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 403, error: 'Forbidden' })
            .mockResolvedValueOnce({ success: false, statusCode: 409, error: 'Conflict' });
        mockUpdateSiteConfig.mockResolvedValue({ success: true });

        await executeStorefrontSetupPhases(
            context,
            createNewRepoEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockRegisterSite).toHaveBeenCalledTimes(2);
        expect(mockUpdateSiteConfig).toHaveBeenCalledTimes(1);
    });

    it('retries 3 times before giving up on continued 403', async () => {
        mockRegisterSite.mockResolvedValue({
            success: false,
            statusCode: 403,
            error: 'Forbidden',
        });

        await executeStorefrontSetupPhases(
            context,
            createNewRepoEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Initial call + 3 retries (30s/45s/60s backoff) = 4 total
        expect(mockRegisterSite).toHaveBeenCalledTimes(4);
        const sendCalls = (context.sendMessage as jest.Mock).mock.calls;
        const warningCall = sendCalls.find(
            ([type, payload]: [string, { phase?: string; message?: string }]) =>
                type === 'storefront-setup-progress' &&
                payload.phase === 'site-config' &&
                payload.message?.includes('DA.live preview')
        );
        expect(warningCall).toBeDefined();
    });

    it('stops retrying when a non-403 error appears mid-retry', async () => {
        // 403 → retry 1 returns 500 (non-403, non-401, non-409) → stop retrying
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 403, error: 'Forbidden' })
            .mockResolvedValueOnce({ success: false, statusCode: 500, error: 'Server error' })
            .mockResolvedValueOnce({ success: true });

        await executeStorefrontSetupPhases(
            context,
            createNewRepoEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        // Initial + 1 propagation retry that returned 500 ends the 403 backoff. Then the
        // one plain retry before recording a step (PL-101 slice 4b), which succeeds here.
        expect(mockRegisterSite).toHaveBeenCalledTimes(3);
    });

    it('triggers re-auth when retry returns 401', async () => {
        // 403 → retry → 401 → recovery loop re-auths → 200
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 403, error: 'Forbidden' })
            .mockResolvedValueOnce({ success: false, statusCode: 401, error: 'Unauthorized' })
            .mockResolvedValueOnce({ success: true });
        mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });

        await executeStorefrontSetupPhases(
            context,
            createNewRepoEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockEnsureDaLiveAuth).toHaveBeenCalled();
        // 403 → retry sees 401 (throws) → recovery loop re-runs → success
        expect(mockRegisterSite).toHaveBeenCalledTimes(3);
    });
});

describe('registerConfigurationService - BYOM overlay threading', () => {
    let context: HandlerContext;

    beforeEach(() => {
        jest.clearAllMocks();
        context = createSetupContext();
        mockRegisterSite.mockResolvedValue({ success: true });
    });

    it('passes byomOverlayUrl from edsConfig into registerSite params', async () => {
        const config = { ...createEdsConfig(), byomOverlayUrl: 'https://byom.example.com' };

        await executeStorefrontSetupPhases(
            context,
            config,
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockRegisterSite).toHaveBeenCalledWith(
            expect.objectContaining({ contentOverlayUrl: 'https://byom.example.com' })
        );
    });

    it('omits contentOverlayUrl when byomOverlayUrl is not in edsConfig', async () => {
        await executeStorefrontSetupPhases(
            context,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        const callArgs = mockRegisterSite.mock.calls[0][0];
        expect(callArgs.contentOverlayUrl).toBeUndefined();
    });
});

describe('registerConfigurationService - overlay registration failure is surfaced', () => {
    let context: HandlerContext;

    beforeEach(() => {
        jest.clearAllMocks();
        context = createSetupContext();
    });

    it('surfaces the overlay failure when overlay configured but registration fails', async () => {
        const config = { ...createEdsConfig(), byomOverlayUrl: 'https://byom.example.com' };
        // registerSite 409 → updateSiteConfig fails: the config (with the overlay) never lands
        mockRegisterSite.mockResolvedValue({ success: false, statusCode: 409, error: 'Conflict' });
        mockUpdateSiteConfig.mockResolvedValue({ success: false, error: 'API rejected' });

        await executeStorefrontSetupPhases(
            context,
            config,
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockSurfaceOverlayFailure).toHaveBeenCalled();
    });

    it.each([[403], [500]])(
        'a 409 then an update failing with %i selects the message for THAT status',
        async (updateStatus) => {
            // The rule this pins already caused one bug: reporting the handled 409
            // instead of the update's own status made a 500 print the
            // "not authorized" message.
            const config = { ...createEdsConfig(), byomOverlayUrl: 'https://byom.example.com' };
            mockRegisterSite.mockResolvedValue({ success: false, statusCode: 409, error: 'Conflict' });
            mockUpdateSiteConfig.mockResolvedValue({
                success: false,
                statusCode: updateStatus,
                error: 'API rejected',
            });

            await executeStorefrontSetupPhases(
            context,
            config,
            new AbortController().signal,
            undefined,
            SERVICES
        );

            // The status is what picks the message inside the surfacing call, and it
            // is the only thing that does: no setup link travels beside it any more.
            expect(mockSurfaceOverlayFailure).toHaveBeenCalledWith(
                expect.anything(),
                expect.anything(),
                updateStatus,
            );
        },
    );

    it('does NOT surface the overlay failure when registration succeeds', async () => {
        const config = { ...createEdsConfig(), byomOverlayUrl: 'https://byom.example.com' };
        mockRegisterSite.mockResolvedValue({ success: true });

        await executeStorefrontSetupPhases(
            context,
            config,
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockSurfaceOverlayFailure).not.toHaveBeenCalled();
    });

    it('does NOT surface the overlay failure when no overlay is configured', async () => {
        mockRegisterSite.mockResolvedValue({ success: false, statusCode: 409, error: 'Conflict' });
        mockUpdateSiteConfig.mockResolvedValue({ success: false, error: 'API rejected' });

        await executeStorefrontSetupPhases(
            context,
            createEdsConfig(),
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockSurfaceOverlayFailure).not.toHaveBeenCalled();
    });

    it('surfaces the overlay failure when 403 retries are exhausted (new repo)', async () => {
        const config = {
            ...createEdsConfig(),
            repoMode: 'new' as const,
            byomOverlayUrl: 'https://byom.example.com',
        };
        // Continuous 403 — admin role never propagates; all retries exhaust → false
        mockRegisterSite.mockResolvedValue({ success: false, statusCode: 403, error: 'Forbidden' });

        await executeStorefrontSetupPhases(
            context,
            config,
            new AbortController().signal,
            undefined,
            SERVICES
        );

        expect(mockSurfaceOverlayFailure).toHaveBeenCalled();
    });
});

/**
 * PL-101: a site config setup could not write rides out on the result, for creation to save as the
 * project's Repair the Site Configuration step. Every branch where the write did not land sets it;
 * a written config (with or without an overlay) does not.
 */
describe('registerConfigurationService - the site config it could not write', () => {
    let context: HandlerContext;

    beforeEach(() => {
        jest.clearAllMocks();
        context = createSetupContext();
    });

    const run = (config = createEdsConfig()) =>
        executeStorefrontSetupPhases(context, config, new AbortController().signal, undefined, SERVICES);

    it('says nothing when the site config was written, with no overlay configured', async () => {
        mockRegisterSite.mockResolvedValue({ success: true });

        const result = await run();

        expect(mockRegisterSite).toHaveBeenCalled();
        expect(result).not.toHaveProperty('siteConfigNotWritten');
    });

    it('says nothing when the site config was written with its overlay', async () => {
        mockRegisterSite.mockResolvedValue({ success: true });

        const result = await run({ ...createEdsConfig(), byomOverlayUrl: 'https://byom.example.com' });

        expect(result).not.toHaveProperty('siteConfigNotWritten');
    });

    it('records a refusal when the write got a 403', async () => {
        mockRegisterSite.mockResolvedValue({ success: false, statusCode: 403, error: 'Forbidden' });

        const result = await run({
            ...createEdsConfig(),
            repoMode: 'existing' as const,
            existingRepo: 'test-owner/test-repo',
        });

        expect(result.siteConfigNotWritten).toStrictEqual({ refused: true });
    });

    it('records the overlay the owner named: configured, and not registered', async () => {
        mockRegisterSite.mockResolvedValue({ success: false, statusCode: 409, error: 'Conflict' });
        mockUpdateSiteConfig.mockResolvedValue({ success: false, statusCode: 500, error: 'API rejected' });

        const result = await run({ ...createEdsConfig(), byomOverlayUrl: 'https://byom.example.com' });

        expect(result.siteConfigNotWritten).toStrictEqual({});
    });

    it('tries the write once more before recording it, so a passing failure leaves no step', async () => {
        mockRegisterSite
            .mockResolvedValueOnce({ success: false, statusCode: 500, error: 'Server error' })
            .mockResolvedValueOnce({ success: true });

        const result = await run();

        expect(mockRegisterSite).toHaveBeenCalledTimes(2);
        expect(result).not.toHaveProperty('siteConfigNotWritten');
    });

    it('does not try a refused (403) write again on an existing repository', async () => {
        mockRegisterSite.mockResolvedValue({ success: false, statusCode: 403, error: 'Forbidden' });

        await run({ ...createEdsConfig(), repoMode: 'existing' as const, existingRepo: 'test-owner/test-repo' });

        expect(mockRegisterSite).toHaveBeenCalledTimes(1);
    });

    it('records it when the write threw (not a DA.live sign-in)', async () => {
        mockRegisterSite.mockRejectedValue(new Error('Network timeout'));

        const result = await run();

        expect(result.siteConfigNotWritten).toStrictEqual({});
    });
});
