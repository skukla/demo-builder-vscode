/**
 * Project Handlers - Fetch Tests
 *
 * Tests for project fetching operations:
 * - handleGetProjects: Fetch projects for current organization
 * - Loading states and progress indicators
 * - Error handling for fetch operations
 */

import { PlainError } from '@/core/utils/plainText';
import { ORG_OUT_OF_REACH, SIGN_IN_EXPIRED } from '@/features/authentication/services/authenticationErrors';
import { handleGetProjects } from '@/features/authentication/handlers/projectHandlers';
import { withTimeout } from '@/core/utils/promiseUtils';
import {
    makeJwt,
    TEST_OTHER_USER_ID as OTHER_USER_ID,
    TEST_USER_ID as USER_ID,
} from '../imsTestTokens';
import { createMockContext, mockProjects, mockOrganization } from './projectHandlers.testUtils';
import { entityServicesOf } from '../../../helpers/authenticationServiceFake';

// Mock dependencies
jest.mock('@/core/di/serviceLocator');
jest.mock('@/core/validation/validators/AdobeResourceValidator');
jest.mock('@/types/typeGuards', () => ({
    toError: jest.fn((error: any) => error instanceof Error ? error : new Error(String(error))),
    parseJSON: jest.fn((str: string) => JSON.parse(str))
}));
jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: {
        NORMAL: 30000 // Standard API calls (replaces PROJECT_LIST, WORKSPACE_LIST)
    }
}));
jest.mock('@/core/utils/promiseUtils', () => ({
    withTimeout: jest.fn((promise) => promise)
}));

/** The default harness has no token manager → every project stamps deletable:false. */
const stampedFalse = (projects: Array<Record<string, unknown>>) =>
    projects.map((p) => ({ ...p, deletable: false }));

describe('projectHandlers - Fetch', () => {
    let mockContext: ReturnType<typeof createMockContext>;

    beforeEach(() => {
        jest.clearAllMocks();
        mockContext = createMockContext();
    });

    describe('handleGetProjects', () => {
        it('should fetch projects successfully', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(true);
            expect(result.data).toEqual(stampedFalse(mockProjects));
            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'get-projects', stampedFalse(mockProjects),
            );
        });

        it('stamps deletable=true on projects the token user created', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue([
                { id: 'mine', name: 'Mine', title: 'Mine', who_created: USER_ID },
                { id: 'theirs', name: 'Theirs', title: 'Theirs', who_created: OTHER_USER_ID },
                { id: 'unknown', name: 'Unknown', title: 'Unknown' },
            ]);
            mockContext.authManager.getTokenManager = jest.fn().mockReturnValue({
                inspectToken: jest.fn().mockResolvedValue({
                    valid: true,
                    expiresIn: 60,
                    token: makeJwt({ user_id: USER_ID }),
                }),
            });

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(true);
            const stamped = result.data as Array<{ id: string; deletable?: boolean }>;
            expect(stamped.map((p) => [p.id, p.deletable])).toEqual([
                ['mine', true],
                ['theirs', false],
                ['unknown', false],
            ]);
            expect(mockContext.sendMessage).toHaveBeenCalledWith('get-projects', stamped);
        });

        it('stamps deletable=false on ALL projects when the token is invalid', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue([
                { id: 'mine', name: 'Mine', title: 'Mine', who_created: USER_ID },
            ]);
            mockContext.authManager.getTokenManager = jest.fn().mockReturnValue({
                inspectToken: jest.fn().mockResolvedValue({ valid: false, expiresIn: 0 }),
            });

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(true);
            expect((result.data as Array<{ deletable?: boolean }>)[0].deletable).toBe(false);
        });

        it('should show loading status before fetching', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            await handleGetProjects(mockContext);

            expect(mockContext.sendMessage).toHaveBeenCalledWith('project-loading-status', {
                isLoading: true,
                message: 'Loading your Adobe projects',
                subMessage: 'Fetching from organization: Test Org'
            });
        });

        it('should handle empty project list', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue([]);

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(true);
            expect(result.data).toStrictEqual([]);
        });

        // PL-106: whether a retry can help is read off the raw words and sent beside the plain ones.
        it.each([
            ['a timeout', new Error('Request timed out.'), true],
            ['a refusal', new Error('403: organization 123 denied'), false],
        ])('says whether a retry can help %s', async (_what, raised, retryable) => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockRejectedValue(raised);

            const result = await handleGetProjects(mockContext);

            expect(result).toMatchObject({ success: false, retryable });
            expect(mockContext.sendMessage).toHaveBeenCalledWith('get-projects', expect.objectContaining({ retryable }));
        });

        it('should handle timeout error', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockRejectedValue(
                new Error('Request timed out. Please check your connection and try again.')
            );

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(false);
            // Typed error system converts timeout to user-friendly message
            expect(result.error).toBeDefined();
            expect(mockContext.sendMessage).toHaveBeenCalledWith('get-projects', {
                error: expect.any(String),
                code: 'TIMEOUT', // Typed error includes error code
                retryable: true,
            });
        });

        it('should handle generic error', async () => {
            const error = new Error('Network error');
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockRejectedValue(error);

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(false);
            expect(result.error).toBe('Failed to load projects. Please try again.');
            // UNKNOWN, not TIMEOUT: only a timeout classifies as one (the mutant that
            // calls every failure a timeout survived until this line).
            expect(mockContext.sendMessage).toHaveBeenCalledWith('get-projects', {
                error: 'Failed to load projects. Please try again.',
                code: 'UNKNOWN',
                // A dropped connection: a retry can help (PL-106).
                retryable: true,
            });
            expect(mockContext.logger.error).toHaveBeenCalledWith(
                'Failed to get projects:',
                error
            );
        });

        it('stamps deletable=false on ALL projects when no token manager is available', async () => {
            // The harness authManager exposes no getTokenManager — fail closed.
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue([
                { id: 'mine', name: 'Mine', title: 'Mine', who_created: USER_ID },
            ]);

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(true);
            expect((result.data as Array<{ deletable?: boolean }>)[0].deletable).toBe(false);
        });

        it('should handle payload with orgId', async () => {
            mockContext.authManager.getOrganizations.mockResolvedValue([
                { id: 'org-123', code: 'C', name: 'Test Org' },
            ]);
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            const result = await handleGetProjects(mockContext, { orgId: 'org-123' });

            expect(result.success).toBe(true);
            expect(mockContext.authManager.getProjects).toHaveBeenCalled();
        });

        it('threads the payload orgId through to getProjects', async () => {
            // The named bug: handler used to IGNORE _payload.orgId. It must now
            // pass it to getProjects so the fetch targets that org.
            mockContext.authManager.getOrganizations.mockResolvedValue([
                { id: 'org-123', code: 'C', name: 'Test Org' },
            ]);
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            await handleGetProjects(mockContext, { orgId: 'org-123' });

            expect(mockContext.authManager.getProjects).toHaveBeenCalledWith({ orgId: 'org-123' });
        });

        it('sends a structured ORG_MISMATCH message (no terminal string) when org needs re-login', async () => {
            // Target org absent from the selectable list -> needs_relogin.
            mockContext.authManager.getOrganizations.mockResolvedValue([
                { id: 'other-org', code: 'O', name: 'Other' },
            ]);
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);

            const result = await handleGetProjects(mockContext, { orgId: 'org-missing' });

            expect(result.success).toBe(false);
            expect(result.code).toBe('ORG_MISMATCH');
            // getProjects must NOT be called when targeting can't be established.
            expect(mockContext.authManager.getProjects).not.toHaveBeenCalled();
            // The structured message must carry the code + targetOrg, never the terminal instruction.
            const errorCall = mockContext.sendMessage.mock.calls.find(
                (c: unknown[]) => c[0] === 'get-projects' && (c[1] as { error?: string })?.error,
            );
            expect(errorCall).toBeDefined();
            const payload = errorCall![1] as { error: string; code: string; targetOrg?: { id: string } };
            expect(payload.code).toBe('ORG_MISMATCH');
            expect(payload.targetOrg).toEqual({ id: 'org-missing' });
            expect(payload.error).not.toContain('aio console org select');
            expect(payload.error.toLowerCase()).not.toContain('terminal');
        });

        it('sends no loading status when there is no current organization', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(undefined);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            const result = await handleGetProjects(mockContext);

            // Still a successful fetch — the status is skipped, not the work.
            expect(result).toEqual({ success: true, data: stampedFalse(mockProjects) });
            expect(mockContext.sendMessage).not.toHaveBeenCalledWith(
                'project-loading-status',
                expect.anything(),
            );
        });

        it('bounds the fetch with the NORMAL timeout and a connection message', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            await handleGetProjects(mockContext);

            expect(withTimeout).toHaveBeenCalledWith(expect.any(Promise), {
                timeoutMs: 30000,
                // A NOUN PHRASE, not a sentence. TimeoutError composes
                // "<operation> took too long...", so a sentence here produced
                // "Request timed out. Please check your connection and try again. took
                // too long. Please try again." -- shown to an SC until 2026-09-11.
                timeoutMessage: 'Loading your Adobe projects',
            });
        });

        describe('quiet reads (background hydration) take the SDK-only fetch', () => {
            it('with an orgId: getProjectsSdkOnly is targeted and getProjects never runs', async () => {
                mockContext.authManager.getOrganizations.mockResolvedValue([mockOrganization]);
                entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
                entityServicesOf(mockContext.authManager).projectReads.getProjectsSdkOnly.mockResolvedValue(mockProjects);

                const result = await handleGetProjects(mockContext, { orgId: 'org-123', quiet: true });

                expect(result.success).toBe(true);
                expect(entityServicesOf(mockContext.authManager).projectReads.getProjectsSdkOnly).toHaveBeenCalledWith({ orgId: 'org-123' });
                expect(mockContext.authManager.getProjects).not.toHaveBeenCalled();
            });

            it('without an orgId: getProjectsSdkOnly runs untargeted', async () => {
                entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
                entityServicesOf(mockContext.authManager).projectReads.getProjectsSdkOnly.mockResolvedValue([]);

                await handleGetProjects(mockContext, { quiet: true });

                expect(entityServicesOf(mockContext.authManager).projectReads.getProjectsSdkOnly).toHaveBeenCalledWith(undefined);
                expect(mockContext.authManager.getProjects).not.toHaveBeenCalled();
            });

            it('quiet must be literally true — a truthy string still takes the interactive fetch', async () => {
                entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
                mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

                await handleGetProjects(mockContext, { quiet: 'yes' as unknown as boolean });

                expect(mockContext.authManager.getProjects).toHaveBeenCalledWith();
                expect(entityServicesOf(mockContext.authManager).projectReads.getProjectsSdkOnly).not.toHaveBeenCalled();
            });
        });

        describe('which failure message reaches the user', () => {
            it.each([
                ['an expired sign-in', new PlainError(SIGN_IN_EXPIRED, `AUTH_EXPIRED: ${SIGN_IN_EXPIRED}`), SIGN_IN_EXPIRED],
                ['an organization out of reach', new PlainError(ORG_OUT_OF_REACH, 'Adobe refused (401)'), ORG_OUT_OF_REACH],
                // Raw words are never shown, not even ones that name an organization.
                ['raw words', new Error('403: organization 123 denied'), 'Failed to load projects. Please try again.'],
            ])('%s', async (_what, raised, shown) => {
                entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
                mockContext.authManager.getProjects.mockRejectedValue(raised);

                const result = await handleGetProjects(mockContext);

                // None of the three is one a retry gets past (PL-106).
                expect(result).toEqual({ success: false, error: shown, code: expect.any(String), retryable: false });
                expect(mockContext.sendMessage).toHaveBeenCalledWith('get-projects', {
                    error: shown,
                    code: expect.any(String),
                    retryable: false,
                });
            });
        });

        it('fetches normally when no orgId is in the payload (back-compat)', async () => {
            entityServicesOf(mockContext.authManager).resolver.getCurrentOrganization.mockResolvedValue(mockOrganization);
            mockContext.authManager.getProjects.mockResolvedValue(mockProjects);

            const result = await handleGetProjects(mockContext);

            expect(result.success).toBe(true);
            expect(mockContext.authManager.getProjects).toHaveBeenCalledWith();
            expect(mockContext.authManager.getOrganizations).not.toHaveBeenCalled();
        });
    });
});
