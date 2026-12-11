/**
 * handleCheckAuth Test Suite
 *
 * Tests the quick authentication status check handler.
 * This handler uses cached data only (no API calls) for fast checks.
 *
 * Covers the happy path, error handling and edge cases.
 */

import { handleCheckAuth } from '@/features/authentication/handlers/authenticationHandlers';
import type { HandlerContext } from '@/types/handlers';
import type { AdobeOrg } from '@/features/authentication/services/types';
import { createAuthHandlerContext, mockOrg, mockProject } from './testUtils';
import { entityServicesOf } from '../../../helpers/authenticationServiceFake';

describe('authenticationHandlers - handleCheckAuth', () => {
    let mockContext: jest.Mocked<HandlerContext>;

    beforeEach(() => {
        mockContext = createAuthHandlerContext();
        jest.clearAllMocks();
    });

    describe('happy path', () => {
        it('should check auth and return not authenticated when user is not logged in', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(false);

            const result = await handleCheckAuth(mockContext);

            expect(result.success).toBe(true);
            expect(mockContext.authManager!.isAuthenticated).toHaveBeenCalledTimes(1);
            expect(mockContext.sendMessage).toHaveBeenCalledTimes(2); // Initial + final status

            // Verify final message
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: false,
                isAuthenticated: false,
                isChecking: false,
                organization: undefined,
                message: 'Not signed in',
                subMessage: 'Sign in with your Adobe account to continue',
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should check auth and return authenticated with the org when fully configured', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            const result = await handleCheckAuth(mockContext);

            expect(result.success).toBe(true);
            expect(mockContext.authManager!.getCacheManager().getCachedOrganization).toHaveBeenCalledTimes(1);
            // The payload carries the ORG only. `project` rode along unread for as
            // long as this message has existed — `useAuthStatus` writes `adobeAuth`
            // and `adobeOrg`, and its own AuthStatusData type never declared the
            // field. So the project is not read here either.
            expect(mockContext.authManager!.getCacheManager().getCachedProject).not.toHaveBeenCalled();

            // Verify final message
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: mockOrg,
                message: 'Authentication verified',
                subMessage: `Signed in as ${mockOrg.name}`,
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should check auth and return authenticated with org only (no project)', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            const result = await handleCheckAuth(mockContext);

            expect(result.success).toBe(true);
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: mockOrg,
                message: 'Authentication verified',
                subMessage: `Signed in as ${mockOrg.name}`,
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should NOT initialize SDK when authenticated (quick check only)', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            // handleCheckAuth uses cached data only - no SDK initialization
            expect(mockContext.authManager!.getSdkClient().ensureInitialized).not.toHaveBeenCalled();
        });

        it('should send initial checking status message with correct text', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(false);

            await handleCheckAuth(mockContext);

            expect(mockContext.sendMessage).toHaveBeenCalledWith('auth-status', {
                isChecking: true,
                message: 'Checking authentication status',
                subMessage: 'Validating authorization token',
            });
        });

        it('should log performance metrics (check duration)', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            expect(mockContext.logger.debug).toHaveBeenCalledWith(
                expect.stringMatching(/\[Auth\] Check complete in \d+ms: authenticated=true/)
            );
        });

        it('should log final status message', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            expect(mockContext.logger.debug).toHaveBeenCalledWith(
                expect.stringMatching(
                    /\[Auth\] Authentication verified - Signed in as Test Organization/
                )
            );
        });

        it('should use cached data when available (no CLI fetching)', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            // Uses cached data - no CLI fetching when cache hit
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization).not.toHaveBeenCalled();
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentProject).not.toHaveBeenCalled();
        });
    });

    describe('error handling', () => {
        it('should handle isAuthenticated() failure gracefully', async () => {
            const error = new Error('Auth check failed');
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockRejectedValue(error);

            const result = await handleCheckAuth(mockContext);

            expect(result.success).toBe(false);
            expect(mockContext.logger.error).toHaveBeenCalledWith(
                expect.stringMatching(/Failed to check auth after \d+ms:/),
                error
            );
        });

        it('should resolve org from the token and OMIT the project when cache is empty', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            );
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([]);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            const result = await handleCheckAuth(mockContext);

            // Org comes from the token (getOrganizations), not the stale CLI console org.
            expect(mockContext.authManager!.getOrganizations).toHaveBeenCalledTimes(1);
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization).not.toHaveBeenCalled();
            // The project is OMITTED on a cache miss: we never pair the freshly
            // resolved token org with getCurrentProject() (the stale CLI console
            // project), which could belong to a DIFFERENT org.
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentProject).not.toHaveBeenCalled();

            // Should succeed - token reaches no org yet, so selection is required.
            expect(result.success).toBe(true);
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({
                    authenticated: true,
                    organization: undefined,
                    message: 'Authentication verified',
                    subMessage: 'Organization selection required',
                })
            );
        });

        it('should pair the token org with NO project (never a stale one) on cache miss', async () => {
            const tokenOrg = { id: 'token-org', code: 'TOKENORG@AdobeOrg', name: 'Token Org' };
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            );
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([tokenOrg]);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            const result = await handleCheckAuth(mockContext);

            expect(result.success).toBe(true);
            // Token org cached for the fast path, and NO stale project is fetched/paired.
            expect(mockContext.authManager!.getCacheManager().setCachedOrganization).toHaveBeenCalledWith(tokenOrg);
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentProject).not.toHaveBeenCalled();
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({
                    authenticated: true,
                    organization: tokenOrg,
                })
            );
        });

        it('should handle getCachedProject() returning undefined gracefully', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            const result = await handleCheckAuth(mockContext);

            // Should succeed - just means no cached project
            expect(result.success).toBe(true);
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({
                    authenticated: true,
                    organization: mockOrg,
                })
            );
        });

        it('should send error status message when check fails', async () => {
            const error = new Error('Network error');
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockRejectedValue(error);

            await handleCheckAuth(mockContext);

            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: false,
                isAuthenticated: false,
                isChecking: false,
                error: 'network',
                code: 'NETWORK',
                message: 'Connection problem',
                subMessage:
                    "Can't reach Adobe services. Check your internet connection and try again.",
                // Read off the raw words: a dropped connection, so checking again can help (PL-106).
                retryable: true,
            });
        });
    });

    describe('org source on cache miss (token org is the truth)', () => {
        // The token/IMS org is `getOrganizations()[0]` — the org the current token
        // actually reaches. The CLI console org (`getCurrentOrganization()`) is
        // token-INDEPENDENT and goes stale after an org switch, so it must NOT be the
        // displayed/cached org on a cache miss.
        const tokenOrg: AdobeOrg = { id: 'token-org', code: 'TOKEN@AdobeOrg', name: 'Token Org' };
        const consoleOrg: AdobeOrg = {
            id: 'console-org',
            code: 'CONSOLE@AdobeOrg',
            name: 'Stale Console Org',
        };

        it('resolves the TOKEN org (getOrganizations()[0]), not the CLI console org, on a cache miss', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            );
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([tokenOrg]);
            (entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization as jest.Mock).mockResolvedValue(
                consoleOrg
            );
            (entityServicesOf(mockContext.authManager).resolver.getCurrentProject as jest.Mock).mockResolvedValue(undefined);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            // The token org wins — it is what gets displayed.
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ organization: tokenOrg })
            );
            // The stale CLI console org must NOT be consulted for the display org.
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization).not.toHaveBeenCalled();
        });

        it('caches the resolved token org on a cache miss', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            );
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([tokenOrg]);
            (entityServicesOf(mockContext.authManager).resolver.getCurrentProject as jest.Mock).mockResolvedValue(undefined);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            expect(mockContext.authManager!.getCacheManager().setCachedOrganization).toHaveBeenCalledWith(tokenOrg);
        });

        it('does NOT resolve from the token on a cache HIT (perf: no getOrganizations call)', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            // The <1s quick-auth-check must stay cache-first: warm cache => no token resolve.
            expect(mockContext.authManager!.getOrganizations).not.toHaveBeenCalled();
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ organization: mockOrg })
            );
        });
    });

    describe('edge cases', () => {
        it('should resolve org from the token and project from CLI when cache is empty (post-restart scenario)', async () => {
            // Critical UX: extension restart with a valid token. The displayed org must be
            // the TOKEN org (getOrganizations()[0]), not the CLI's persisted console org
            // (which can be stale after an org switch). The project is OMITTED here —
            // we never pair the token org with the stale CLI console project.
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            ); // Cache empty (restart)
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([mockOrg]); // Token reaches this org
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            const result = await handleCheckAuth(mockContext);

            expect(result.success).toBe(true);

            // Org from the token; project OMITTED. Stale console org must NOT be read.
            expect(mockContext.authManager!.getOrganizations).toHaveBeenCalledTimes(1);
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization).not.toHaveBeenCalled();
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentProject).not.toHaveBeenCalled();

            // Should show token org; project omitted (re-selected downstream).
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: mockOrg,
                message: 'Authentication verified',
                subMessage: `Signed in as ${mockOrg.name}`,
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });

            // Should log final auth status
            expect(mockContext.logger.debug).toHaveBeenCalledWith(
                expect.stringMatching(
                    /\[Auth\] Authentication verified - Signed in as Test Organization/
                )
            );
        });

        it('should handle authenticated but no cached org and no persisted org', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            );
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization as jest.Mock).mockResolvedValue(
                undefined
            );
            (entityServicesOf(mockContext.authManager).resolver.getCurrentProject as jest.Mock).mockResolvedValue(undefined);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: undefined,
                message: 'Authentication verified',
                subMessage: 'Organization selection required',
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should hide cached org if validation failed', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue({
                org: mockOrg.code,
                isValid: false,
            });

            await handleCheckAuth(mockContext);

            // Org should be cleared due to failed validation
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: undefined,
                message: 'Authentication verified',
                subMessage: 'Organization selection required',
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should show cached org if validation passed', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue({
                org: mockOrg.code,
                isValid: true,
            });

            await handleCheckAuth(mockContext);

            // Org should be shown because validation passed
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: mockOrg,
                message: 'Authentication verified',
                subMessage: `Signed in as ${mockOrg.name}`,
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should show cached org if no validation cache exists', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(mockProject);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            // Org should be shown (validation pending but no known failure)
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith('auth-status', {
                authenticated: true,
                isAuthenticated: true,
                isChecking: false,
                organization: mockOrg,
                message: 'Authentication verified',
                subMessage: `Signed in as ${mockOrg.name}`,
                requiresOrgSelection: false,
                orgLacksAccess: false,
                tokenExpiresIn: undefined,
                tokenExpiringSoon: false,
            });
        });

        it('should NOT fetch a project from the CLI on cache miss (avoids mispairing)', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(
                undefined
            );
            (mockContext.authManager!.getCacheManager().getCachedProject as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([]);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue(null);

            await handleCheckAuth(mockContext);

            // The stale CLI console project is never fetched on a cache miss — we
            // don't pair the token org with a possibly-foreign-org project.
            expect(entityServicesOf(mockContext.authManager).resolver.getCurrentProject).not.toHaveBeenCalled();
        });
    });
    describe('token expiry on a verified check', () => {
        beforeEach(() => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
        });

        it.each([
            [120, false],
            [5, false],
            [4, true],
        ])('%s minutes left reports tokenExpiringSoon=%s', async (expiresIn, expiringSoon) => {
            (mockContext.authManager!.getTokenManager as jest.Mock).mockReturnValue({
                inspectToken: jest.fn().mockResolvedValue({ valid: true, expiresIn }),
            });

            const result = await handleCheckAuth(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ tokenExpiresIn: expiresIn, tokenExpiringSoon: expiringSoon }),
            );
        });

        it('an inspection that throws reports no expiry, and the check still succeeds', async () => {
            (mockContext.authManager!.getTokenManager as jest.Mock).mockReturnValue({
                inspectToken: jest.fn().mockRejectedValue(new Error('CLI timeout')),
            });

            const result = await handleCheckAuth(mockContext);

            expect(result).toEqual({ success: true });
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ tokenExpiresIn: undefined, tokenExpiringSoon: false }),
            );
        });
    });

    describe('the validation cache only hides the org it names', () => {
        it('a failed validation for ANOTHER org leaves the cached org shown', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(mockOrg);
            (mockContext.authManager!.getCacheManager().getValidationCache as jest.Mock).mockReturnValue({
                org: 'SOMEOTHERORG',
                isValid: false,
            });

            await handleCheckAuth(mockContext);

            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ organization: mockOrg, subMessage: `Signed in as ${mockOrg.name}` }),
            );
        });
    });

    describe('a cache miss with no orgs on the token', () => {
        it('caches nothing and asks for org selection', async () => {
            (mockContext.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(true);
            (mockContext.authManager!.getCacheManager().getCachedOrganization as jest.Mock).mockReturnValue(undefined);
            (mockContext.authManager!.getOrganizations as jest.Mock).mockResolvedValue([]);

            await handleCheckAuth(mockContext);

            expect(mockContext.authManager!.getCacheManager().setCachedOrganization).not.toHaveBeenCalled();
            expect(mockContext.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ organization: undefined, subMessage: 'Organization selection required' }),
            );
        });
    });

    describe('without an auth service on the context', () => {
        it('reports not signed in, as a success, rather than a connection problem', async () => {
            const ctx = createAuthHandlerContext({ authManager: undefined });

            const result = await handleCheckAuth(ctx);

            expect(result).toEqual({ success: true });
            expect(ctx.sendMessage).toHaveBeenLastCalledWith(
                'auth-status',
                expect.objectContaining({ isChecking: false, message: 'Not signed in' }),
            );
        });
    });
});
