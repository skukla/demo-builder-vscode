/**
 * Delete Adobe Project Handler Tests
 *
 * Tests for handleDeleteAdobeProject (delete-adobe-project message):
 * - payload validation (no modal, no teardown on bad input)
 * - org gate via resolveOrgContext (structured ORG_MISMATCH, no modal)
 * - native confirmation modal (dismissed → cancelled, no teardown)
 * - project-delete-started signal (sent after confirm, before teardown;
 *   never on cancel / ownership reject / org mismatch / invalid payload)
 * - happy path (teardown deps/target, progress, toast, refresh, conditional clear)
 * - partial failure (warning names failed items, no refresh)
 * - best-effort refresh/clear (failures never flip the result)
 * - createTeardownDeps adapter (BASELINE_API serviceInfo, token guard, mapping)
 */

import * as vscode from 'vscode';
import type { TokenManager } from '@/features/authentication/services/tokenManager';
import { NO_ANSWER_IN_TIME } from '@/core/utils/plainText';
import { validateProjectId } from '@/core/validation/validators/AdobeResourceValidator';
import {
    handleDeleteAdobeProject,
    createTeardownDeps,
    type DeleteAdobeProjectPayload,
} from '@/features/authentication/handlers/deleteAdobeProjectHandler';
import { teardownConsoleProject } from '@/features/authentication/services/consoleProjectTeardown';
import type { ConsoleProjectTeardownResult } from '@/features/authentication/services/consoleProjectTeardown';
import { ErrorCode } from '@/types/errorCodes';
import {
    makeJwt,
    TEST_OTHER_USER_ID as OTHER_USER_ID,
    TEST_USER_ID as USER_ID,
} from '../imsTestTokens';
import { createMockContext } from './projectHandlers.testUtils';
import { createMockAuthenticationService, entityServicesOf } from '../../../helpers/authenticationServiceFake';

jest.mock('@/core/di/serviceLocator');
jest.mock('@/core/validation/validators/AdobeResourceValidator');
jest.mock('@/types/typeGuards', () => ({
    toError: jest.fn((error: any) => (error instanceof Error ? error : new Error(String(error)))),
    parseJSON: jest.fn((str: string) => JSON.parse(str)),
}));
jest.mock('@/core/utils/timeoutConfig', () => ({ TIMEOUTS: { NORMAL: 30000 } }));
jest.mock('@/core/utils/promiseUtils', () => ({ withTimeout: jest.fn((promise) => promise) }));
jest.mock('@/features/authentication/services/consoleProjectTeardown', () => ({
    ...jest.requireActual('@/features/authentication/services/consoleProjectTeardown'),
    teardownConsoleProject: jest.fn(),
}));

const PAYLOAD = { projectId: 'proj-1', projectTitle: 'My Project', orgId: 'org-123' };

/** The current user's IMS user id (token user_id === who_created for own projects). */
const USER_TOKEN = makeJwt({ user_id: USER_ID });

/** The target project as returned by getProject — created by the current user. */
const OWNED_PROJECT = {
    id: 'proj-1',
    name: 'My Project',
    title: 'My Project',
    who_created: USER_ID,
};

const DELETED_RESULT: ConsoleProjectTeardownResult = {
    success: true,
    projectDeleted: true,
    items: [
        { kind: 'registration', id: 'reg-1', outcome: 'deleted' },
        { kind: 'registration', id: 'reg-2', outcome: 'deleted' },
        { kind: 'registration', id: 'reg-3', outcome: 'skipped' },
        { kind: 'provider', id: 'prov-1', outcome: 'deleted' },
        { kind: 'project', id: 'proj-1', outcome: 'deleted' },
    ],
};

const FAILED_RESULT: ConsoleProjectTeardownResult = {
    success: false,
    projectDeleted: false,
    items: [
        { kind: 'registration', id: 'reg-1', outcome: 'deleted' },
        {
            kind: 'provider',
            id: 'prov-1',
            label: 'My Provider',
            outcome: 'failed',
            error: 'connect ETIMEDOUT',
            said: NO_ANSWER_IN_TIME,
        },
    ],
};

const mockTeardown = teardownConsoleProject as jest.Mock;
const mockShowWarning = vscode.window.showWarningMessage as jest.Mock;
const mockShowInfo = vscode.window.showInformationMessage as jest.Mock;
const mockWithProgress = vscode.window.withProgress as jest.Mock;

/** Extend the shared harness context with the auth methods this handler uses. */
function createDeleteContext() {
    const context = createMockContext();
    context.authManager.getOrganizations.mockResolvedValue([
        { id: 'org-123', code: 'C', name: 'Test Org' },
    ]);
    // The target project is present and owned by the current user by default,
    // so the ownership gate passes unless a test overrides it.
    context.authManager.getProject.mockResolvedValue(OWNED_PROJECT);
    context.authManager.getCacheManager().getCachedProject = jest.fn().mockReturnValue(undefined);
    entityServicesOf(context.authManager).selector.clearConsoleContext = jest.fn().mockResolvedValue(undefined);
    entityServicesOf(context.authManager).workspaceReads.getWorkspaces = jest.fn().mockResolvedValue([]);
    entityServicesOf(context.authManager).credentials.getWorkspaceS2SCredential = jest.fn();
    entityServicesOf(context.authManager).credentials.createWorkspaceS2SCredentialFor = jest.fn();
    entityServicesOf(context.authManager).projectOps.deleteConsoleProject = jest.fn();
    entityServicesOf(context.authManager).orgServices.subscribeOAuthServerToServerIntegrationToServices = jest.fn();
    context.authManager.getTokenManager = jest.fn().mockReturnValue({
        inspectToken: jest
            .fn()
            .mockResolvedValue({ valid: true, expiresIn: 60, token: USER_TOKEN }),
    });
    return context;
}

describe('handleDeleteAdobeProject', () => {
    let mockContext: ReturnType<typeof createDeleteContext>;

    beforeEach(() => {
        jest.clearAllMocks();
        mockContext = createDeleteContext();
        mockTeardown.mockResolvedValue(DELETED_RESULT);
        mockShowWarning.mockResolvedValue('Delete Project');
        mockWithProgress.mockImplementation(async (_options: any, task: any) =>
            task({ report: jest.fn() })
        );
    });

    describe('payload validation', () => {
        it.each([
            ['missing projectId', { ...PAYLOAD, projectId: '' }],
            ['missing orgId', { ...PAYLOAD, orgId: '' }],
        ])('returns a shaped error and shows no modal when %s', async (_label, payload) => {
            const result = await handleDeleteAdobeProject(mockContext, payload);

            expect(result).toEqual({
                success: false,
                error: 'Choose a project to delete.',
                agentDetail: 'projectId and orgId are required to delete an Adobe project.',
                code: ErrorCode.PROJECT_INVALID,
            });
            // Rejected BEFORE the org gate: no org lookup, no modal, no teardown.
            expect(mockContext.authManager.getOrganizations).not.toHaveBeenCalled();
            expect(mockShowWarning).not.toHaveBeenCalled();
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('returns a shaped error when the payload is missing entirely', async () => {
            const result = await handleDeleteAdobeProject(
                mockContext,
                undefined as unknown as DeleteAdobeProjectPayload,
            );

            expect(result.success).toBe(false);
            expect(mockShowWarning).not.toHaveBeenCalled();
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('returns a shaped error when an id validator rejects', async () => {
            // Once-scoped: clearAllMocks() does not remove leaked implementations.
            (validateProjectId as jest.Mock).mockImplementationOnce(() => {
                throw new Error('bad id');
            });

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.error).toBe('That Adobe project id is not valid.');
            expect(result.agentDetail).toBe('bad id');
            expect(result.code).toBe(ErrorCode.PROJECT_INVALID);
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('returns an error when authManager is missing', async () => {
            const ctx = { ...mockContext, authManager: undefined };

            const result = await handleDeleteAdobeProject(ctx, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.error).toBeTruthy();
            expect(mockTeardown).not.toHaveBeenCalled();
        });
    });

    describe('org gate', () => {
        it('returns a structured ORG_MISMATCH result and shows NO modal on mismatch', async () => {
            // Target org absent from the selectable list → needs_relogin.
            mockContext.authManager.getOrganizations.mockResolvedValue([
                { id: 'other-org', code: 'O', name: 'Other' },
            ]);

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.code).toBe(ErrorCode.ORG_MISMATCH);
            expect(mockShowWarning).not.toHaveBeenCalled();
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('sends the mismatch payload (code + targetOrg) on the delete channel', async () => {
            mockContext.authManager.getOrganizations.mockResolvedValue([
                { id: 'other-org', code: 'O', name: 'Other' },
            ]);

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            const call = mockContext.sendMessage.mock.calls.find(
                (c: unknown[]) => c[0] === 'delete-adobe-project'
            );
            expect(call).toBeDefined();
            const payload = call![1] as { error: string; code: string; targetOrg?: { id: string } };
            expect(payload.code).toBe('ORG_MISMATCH');
            expect(payload.targetOrg).toEqual({ id: 'org-123' });
        });
    });

    describe('ownership gate', () => {
        const NOT_OWNER_ERROR = 'You can only delete Adobe projects you created.';

        it('rejects with NOT_PROJECT_OWNER when the project was created by another user', async () => {
            mockContext.authManager.getProject.mockResolvedValue(
                { ...OWNED_PROJECT, who_created: OTHER_USER_ID },
            );

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.error).toBe(NOT_OWNER_ERROR);
            expect(result.code).toBe('NOT_PROJECT_OWNER');
            expect(mockShowWarning).not.toHaveBeenCalled();
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('rejects when who_created is missing on the fetched project (fail closed)', async () => {
            mockContext.authManager.getProject.mockResolvedValue(
                { id: 'proj-1', name: 'My Project', title: 'My Project' },
            );

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.code).toBe('NOT_PROJECT_OWNER');
            expect(mockShowWarning).not.toHaveBeenCalled();
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('rejects when Adobe has no such project in the org (fail closed)', async () => {
            mockContext.authManager.getProject.mockResolvedValue(undefined);

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.code).toBe('NOT_PROJECT_OWNER');
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('rejects when no valid access token is available', async () => {
            mockContext.authManager.getTokenManager.mockReturnValue({
                inspectToken: jest.fn().mockResolvedValue({ valid: false, expiresIn: 0 }),
                // `TokenManager` is a CLASS with private fields, so no object
                // literal can satisfy it and no builder is warranted for the three
                // sites that stub it (PL-34). `as unknown as` is the allowed form:
                // it NAMES what this is pretending to be, so every read below is
                // still checked against the real class.
            } as unknown as TokenManager);

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.code).toBe('NOT_PROJECT_OWNER');
            expect(mockShowWarning).not.toHaveBeenCalled();
            expect(mockTeardown).not.toHaveBeenCalled();
        });

        it('verifies ownership from Adobe, NOT the webview payload, one project not the list', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            // The ownership read targets the payload org and project and runs before the
            // modal. It reads the ONE project: the org's whole list (780 projects) held the
            // question back by over a second (2026-10-28).
            expect(mockContext.authManager.getProject).toHaveBeenCalledWith({ orgId: 'org-123', projectId: 'proj-1' });
            // The list is only read afterwards, to refresh the picker.
            expect(mockContext.authManager.getProjects.mock.invocationCallOrder[0]).toBeGreaterThan(
                mockShowWarning.mock.invocationCallOrder[0]
            );
            expect(mockContext.authManager.getProject.mock.invocationCallOrder[0]).toBeLessThan(
                mockShowWarning.mock.invocationCallOrder[0]
            );
        });

        it('matches who_created case-insensitively (owned → proceeds to the modal)', async () => {
            mockContext.authManager.getProject.mockResolvedValue(
                { ...OWNED_PROJECT, who_created: USER_ID.toLowerCase() },
            );

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockShowWarning).toHaveBeenCalled();
            expect(mockTeardown).toHaveBeenCalled();
        });

        it('proceeds to the modal when the current user created the project', async () => {
            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockShowWarning).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });
    });

    describe('confirmation modal', () => {
        it('shows a native modal naming the project with a Delete Project action', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockShowWarning).toHaveBeenCalledWith(
                'Delete "My Project"?',
                expect.objectContaining({
                    modal: true,
                    detail: expect.stringContaining('cannot be undone'),
                }),
                'Delete Project'
            );
        });

        it('always includes the immutable project id in the modal detail', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            const options = mockShowWarning.mock.calls[0][1] as { detail: string };
            expect(options.detail).toContain('Project ID: proj-1');
        });

        it('truncates an over-long webview-supplied title to 100 characters', async () => {
            const longTitle = 'x'.repeat(250);

            await handleDeleteAdobeProject(mockContext, { ...PAYLOAD, projectTitle: longTitle });

            const message = mockShowWarning.mock.calls[0][0] as string;
            expect(message).toBe(`Delete "${'x'.repeat(100)}"?`);
            expect(message).not.toContain('x'.repeat(101));
        });

        it('returns a cancelled result and does NOT run teardown when dismissed', async () => {
            mockShowWarning.mockResolvedValue(undefined);

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.cancelled).toBe(true);
            expect(mockTeardown).not.toHaveBeenCalled();
        });
    });

    describe('project-delete-started signal', () => {
        const NO_SIGNAL = ['project-delete-started', expect.anything()] as const;

        it('signals the webview with the projectId once the user confirms', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockContext.sendMessage).toHaveBeenCalledWith('project-delete-started', {
                projectId: 'proj-1',
            });
        });

        it('sends the signal AFTER the confirm modal and BEFORE the teardown', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            const index = mockContext.sendMessage.mock.calls.findIndex(
                (c: unknown[]) => c[0] === 'project-delete-started'
            );
            const signalOrder = mockContext.sendMessage.mock.invocationCallOrder[index];
            expect(signalOrder).toBeGreaterThan(mockShowWarning.mock.invocationCallOrder[0]);
            expect(signalOrder).toBeLessThan(mockTeardown.mock.invocationCallOrder[0]);
        });

        it('does NOT signal when the confirm modal is dismissed', async () => {
            mockShowWarning.mockResolvedValue(undefined);

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockContext.sendMessage).not.toHaveBeenCalledWith(...NO_SIGNAL);
        });

        it('does NOT signal when ownership is rejected', async () => {
            mockContext.authManager.getProject.mockResolvedValue(
                { ...OWNED_PROJECT, who_created: OTHER_USER_ID },
            );

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockContext.sendMessage).not.toHaveBeenCalledWith(...NO_SIGNAL);
        });

        it('does NOT signal on an org mismatch', async () => {
            mockContext.authManager.getOrganizations.mockResolvedValue([
                { id: 'other-org', code: 'O', name: 'Other' },
            ]);

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockContext.sendMessage).not.toHaveBeenCalledWith(...NO_SIGNAL);
        });

        it('does NOT signal on an invalid payload', async () => {
            await handleDeleteAdobeProject(mockContext, { ...PAYLOAD, projectId: '' });

            expect(mockContext.sendMessage).not.toHaveBeenCalledWith(...NO_SIGNAL);
        });
    });

    describe('happy path', () => {
        it('runs teardown with built deps and the exact target', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockTeardown).toHaveBeenCalledTimes(1);
            const [deps, target] = mockTeardown.mock.calls[0];
            expect(typeof deps.getWorkspaces).toBe('function');
            expect(typeof deps.subscribeManagementApi).toBe('function');
            expect(typeof deps.deleteConsoleProject).toBe('function');
            expect(typeof deps.getAccessToken).toBe('function');
            expect(typeof deps.createEventsClient).toBe('function');
            expect(target).toEqual({
                orgId: 'org-123',
                projectId: 'proj-1',
                projectTitle: 'My Project',
            });
        });

        it('returns the teardown result as data', async () => {
            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(true);
            expect(result.data).toBe(DELETED_RESULT);
        });

        it('wraps teardown in a non-cancellable progress notification', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockWithProgress).toHaveBeenCalledWith(
                expect.objectContaining({
                    location: vscode.ProgressLocation.Notification,
                    title: expect.stringContaining('Deleting the Adobe Project'),
                    cancellable: false,
                }),
                expect.any(Function)
            );
        });

        it('reports teardown progress as "message (N of M)"', async () => {
            const report = jest.fn();
            mockWithProgress.mockImplementation(async (_options: any, task: any) =>
                task({ report })
            );
            mockTeardown.mockImplementation(async (_deps, _target, onProgress) => {
                onProgress?.({ step: 1, totalSteps: 4, message: 'Finding workspaces' });
                return DELETED_RESULT;
            });

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(report).toHaveBeenCalledWith({ message: 'Finding workspaces (1 of 4)' });
        });

        /**
         * A success says so the way every success does: a ✅ line in the status bar for a
         * few seconds (owner, 2026-10-15). It was an information notification, which stayed
         * in the corner until closed (owner, 2026-10-28) and listed "0 event
         * registration(s) and 0 event provider(s)". The counts go to Debug Logs.
         */
        it('says it worked in the status bar, not a notification that waits', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockShowInfo).not.toHaveBeenCalled();
            expect((vscode.window.setStatusBarMessage as jest.Mock).mock.calls[0][0]).toBe(
                '✅ Deleted Adobe project "My Project"',
            );
        });

        it('refreshes the project list for the target org (mirrors create)', async () => {
            mockContext.authManager.getProjects.mockResolvedValue([
                OWNED_PROJECT,
                { id: 'proj-2', name: 'Other', title: 'Other', who_created: OTHER_USER_ID },
            ]);

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            // The ownership gate reads one project (getProject), so the list read is the
            // refresh alone, and it must carry the org.
            expect(mockContext.authManager.getProjects).toHaveBeenCalledTimes(1);
            expect(mockContext.authManager.getProjects).toHaveBeenCalledWith({ orgId: 'org-123' });
            // The refresh push goes through the same deletable stamping as get-projects.
            expect(mockContext.sendMessage).toHaveBeenCalledWith('get-projects', [
                { ...OWNED_PROJECT, deletable: true },
                {
                    id: 'proj-2',
                    name: 'Other',
                    title: 'Other',
                    who_created: OTHER_USER_ID,
                    deletable: false,
                },
            ]);
        });

        // The Console selection is cleared by the teardown itself now (PL-104 fix 8): the
        // handler-level clear tests moved to the `createTeardownDeps` block below, and the
        // only-after-a-delete and best-effort rules to consoleProjectTeardown.selection.test.ts.

        it('still succeeds when the refresh fetch fails (best-effort)', async () => {
            // First call feeds the ownership gate; the post-delete refresh fails.
            mockContext.authManager.getProjects
                .mockResolvedValueOnce([OWNED_PROJECT])
                .mockRejectedValue(new Error('fetch failed'));

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(true);
            expect(result.data).toBe(DELETED_RESULT);
        });
    });

    describe('partial failure', () => {
        beforeEach(() => {
            mockTeardown.mockResolvedValue(FAILED_RESULT);
        });

        it('returns success:false with the teardown result as data', async () => {
            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.data).toBe(FAILED_RESULT);
        });

        it('shows a warning naming the failed items and how to try again', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            // First call is the confirm modal; the outcome warning follows it.
            const warning = mockShowWarning.mock.calls[1][0] as string;
            expect(warning).toContain('Failed: event provider "My Provider" (No answer came in time). ');
            expect(warning).not.toContain('ETIMEDOUT'); // Adobe's own words go to the log
            expect(String((mockContext.logger.warn as jest.Mock).mock.calls)).toContain('provider prov-1: connect ETIMEDOUT');
            expect(warning).not.toContain('reg-1'); // deleted fine — not a failure
            expect(warning).toContain('run Delete again');
            expect(mockShowInfo).not.toHaveBeenCalled();
        });

        // PL-128: a delete that got no answer may still finish at Adobe, so the warning must not say it did not.
        it('does not claim the project is still there', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            const warning = mockShowWarning.mock.calls[1][0] as string;
            expect(warning).toBe(
                'Could not delete Adobe project "My Project". Failed: event provider "My Provider" (No answer came in time). ' +
                    'Already-removed items stay removed; run Delete again to retry.'
            );
            // Nor does the log (PL-131).
            expect(String((mockContext.logger.warn as jest.Mock).mock.calls)).not.toContain('was not deleted');
        });

        it('names a workspace by its name, and by its id only when it has none', async () => {
            mockTeardown.mockResolvedValue({
                success: false,
                projectDeleted: false,
                items: [
                    { kind: 'workspace', id: '4566206088344794932', workspaceName: 'Stage', outcome: 'failed' },
                    { kind: 'workspace', id: 'ws-2', outcome: 'failed' },
                    // The workspace a registration is in is not the registration's name.
                    { kind: 'registration', id: 'reg-1', workspaceName: 'Stage', outcome: 'failed' },
                ],
            } satisfies ConsoleProjectTeardownResult);

            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(mockShowWarning.mock.calls[1][0]).toContain(
                'Failed: workspace "Stage", workspace "ws-2", event registration "reg-1". '
            );
        });

        it('does not refresh the project list', async () => {
            await handleDeleteAdobeProject(mockContext, PAYLOAD);

            // No list read at all: the ownership gate reads one project, and there is no refresh.
            expect(mockContext.authManager.getProjects).not.toHaveBeenCalled();
            expect(mockContext.sendMessage).not.toHaveBeenCalledWith(
                'get-projects',
                expect.anything()
            );
        });
    });

    describe('unexpected errors', () => {
        it('logs the full error and returns a sanitized shaped failure', async () => {
            mockTeardown.mockRejectedValue(new Error('kaboom internals'));

            const result = await handleDeleteAdobeProject(mockContext, PAYLOAD);

            expect(result.success).toBe(false);
            expect(result.error).toBeTruthy();
            expect(result.error).not.toContain('kaboom');
            expect(result.code).toBe(ErrorCode.UNKNOWN);
            expect(mockContext.logger.error).toHaveBeenCalledWith(
                expect.any(String),
                expect.objectContaining({ message: 'kaboom internals' })
            );
        });
    });
});

describe('createTeardownDeps', () => {
    const inspectToken = jest.fn();

    const createAuthService = () =>
        createMockAuthenticationService(
            { getTokenManager: jest.fn().mockReturnValue({ inspectToken }) },
            {
                entities: {
                    credentials: {
                        getWorkspaceS2SCredential: jest
                            .fn()
                            .mockResolvedValue({ clientId: 'cid', idIntegration: 'iid' }),
                        createWorkspaceS2SCredentialFor: jest
                            .fn()
                            .mockResolvedValue({ clientId: 'cid2', idIntegration: 'iid2' }),
                    },
                    orgServices: {
                        subscribeOAuthServerToServerIntegrationToServices: jest
                            .fn()
                            .mockResolvedValue(undefined),
                    },
                    workspaceReads: {
                        getWorkspaces: jest.fn().mockResolvedValue([
                            { id: 'ws-1', name: 'Stage', title: 'Stage' },
                            { id: 'ws-2', name: 'Production', title: 'Production' },
                        ]),
                    },
                    projectOps: { deleteConsoleProject: jest.fn().mockResolvedValue(undefined) },
                },
            },
        );

    beforeEach(() => {
        jest.clearAllMocks();
        inspectToken.mockResolvedValue({ valid: true, expiresIn: 60, token: 'tok' });
    });

    it('subscribeManagementApi subscribes exactly the BASELINE_API serviceInfo array', async () => {
        const authService = createAuthService();
        const deps = createTeardownDeps(authService);

        await deps.subscribeManagementApi('org-1', 'integ-1');

        expect(entityServicesOf(authService).orgServices.subscribeOAuthServerToServerIntegrationToServices).toHaveBeenCalledWith(
            'org-1',
            'integ-1',
            [{ sdkCode: 'AdobeIOManagementAPISDK', licenseConfigs: null, roles: null }]
        );
    });

    it('getAccessToken returns the token when the inspection is valid', async () => {
        const deps = createTeardownDeps(createAuthService());

        await expect(deps.getAccessToken()).resolves.toBe('tok');
    });

    it('getAccessToken throws when the token is invalid', async () => {
        inspectToken.mockResolvedValue({ valid: false, expiresIn: -5, token: 'stale' });
        const deps = createTeardownDeps(createAuthService());

        await expect(deps.getAccessToken()).rejects.toThrow();
    });

    it('getAccessToken throws when the inspection carries no token', async () => {
        inspectToken.mockResolvedValue({ valid: true, expiresIn: 60 });
        const deps = createTeardownDeps(createAuthService());

        await expect(deps.getAccessToken()).rejects.toThrow();
    });

    it('getWorkspaces threads the target and maps to { id, name }', async () => {
        const authService = createAuthService();
        const deps = createTeardownDeps(authService);

        const workspaces = await deps.getWorkspaces({ orgId: 'org-1', projectId: 'proj-1' });

        expect(entityServicesOf(authService).workspaceReads.getWorkspaces).toHaveBeenCalledWith({
            orgId: 'org-1',
            projectId: 'proj-1',
        });
        expect(workspaces).toEqual([
            { id: 'ws-1', name: 'Stage' },
            { id: 'ws-2', name: 'Production' },
        ]);
    });

    it('forwards credential lookups, creation, and project delete to the service', async () => {
        const authService = createAuthService();
        const deps = createTeardownDeps(authService);

        await expect(deps.getWorkspaceS2SCredential('o', 'p', 'w')).resolves.toEqual({
            clientId: 'cid',
            idIntegration: 'iid',
        });
        await expect(deps.createWorkspaceS2SCredentialFor('o', 'p', 'w')).resolves.toEqual({
            clientId: 'cid2',
            idIntegration: 'iid2',
        });
        await deps.deleteConsoleProject('o', 'p');

        expect(entityServicesOf(authService).credentials.getWorkspaceS2SCredential).toHaveBeenCalledWith('o', 'p', 'w');
        expect(entityServicesOf(authService).credentials.createWorkspaceS2SCredentialFor).toHaveBeenCalledWith('o', 'p', 'w');
        expect(entityServicesOf(authService).projectOps.deleteConsoleProject).toHaveBeenCalledWith('o', 'p');
    });

    describe('clearConsoleSelectionIfCurrent', () => {
        it('clears the console selection when the cached project IS the deleted one', async () => {
            const authService = createAuthService();
            jest.mocked(authService.getCacheManager().getCachedProject).mockReturnValue({ id: 'proj-1', name: 'My Project' });
            entityServicesOf(authService).selector.clearConsoleContext = jest.fn().mockResolvedValue(undefined);

            await createTeardownDeps(authService).clearConsoleSelectionIfCurrent('proj-1');

            expect(entityServicesOf(authService).selector.clearConsoleContext).toHaveBeenCalledTimes(1);
        });

        it.each([
            ['the cached project differs', { id: 'proj-other', name: 'Other' }],
            ['nothing is cached', undefined],
        ])('does NOT clear the console selection when %s', async (_when, cached) => {
            const authService = createAuthService();
            jest.mocked(authService.getCacheManager().getCachedProject).mockReturnValue(cached);
            entityServicesOf(authService).selector.clearConsoleContext = jest.fn().mockResolvedValue(undefined);

            await createTeardownDeps(authService).clearConsoleSelectionIfCurrent('proj-1');

            expect(entityServicesOf(authService).selector.clearConsoleContext).not.toHaveBeenCalled();
        });
    });

    it('createEventsClient mints a client exposing the teardown surface', () => {
        const deps = createTeardownDeps(createAuthService());

        const client = deps.createEventsClient({ accessToken: 'tok', apiKey: 'cid' });

        expect(typeof client.listProviders).toBe('function');
        expect(typeof client.listRegistrations).toBe('function');
        expect(typeof client.deleteRegistration).toBe('function');
        expect(typeof client.deleteProvider).toBe('function');
    });
});
