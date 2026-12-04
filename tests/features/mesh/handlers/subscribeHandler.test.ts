/**
 * Tests for ensure-mesh-api-subscribed handler
 *
 * Verifies the handler mirrors checkHandler ordering:
 * validateWorkspaceId -> ensureAuthenticated -> ensureMeshApiSubscribed,
 * building the MeshSubscribeTarget from the PAYLOAD (org from payload.orgId,
 * NOT getCurrentProject — the wizard has no current project).
 */

import { handleEnsureMeshApiSubscribed } from '@/features/mesh/handlers/subscribeHandler';
import { HandlerContext } from '@/types/handlers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import {
    validateOrgId,
    validateProjectId,
    validateWorkspaceId,
} from '@/core/validation/validators/AdobeResourceValidator';
import { ensureAuthenticated } from '@/features/mesh/handlers/shared';
import { ensureMeshApiSubscribed } from '@/features/app-builder/services/ensureMeshApiSubscribed';
import { ErrorCode } from '@/types/errorCodes';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';

jest.mock('@/core/di/serviceLocator');
jest.mock('@/core/validation/validators/AdobeResourceValidator', () => ({
    validateOrgId: jest.fn(),
    validateProjectId: jest.fn(),
    validateWorkspaceId: jest.fn(),
}));
jest.mock('@/features/mesh/handlers/shared', () => ({
    ensureAuthenticated: jest.fn(),
}));
jest.mock('@/features/app-builder/services/ensureMeshApiSubscribed', () => ({
    ensureMeshApiSubscribed: jest.fn(),
}));

const mockValidateOrgId = validateOrgId as jest.Mock;
const mockValidateProjectId = validateProjectId as jest.Mock;
const mockValidateWorkspaceId = validateWorkspaceId as jest.Mock;
const mockEnsureAuthenticated = ensureAuthenticated as jest.Mock;
const mockEnsureMeshApiSubscribed = ensureMeshApiSubscribed as jest.Mock;

describe('handleEnsureMeshApiSubscribed', () => {
    let mockContext: HandlerContext;
    let mockAuthService: unknown;

    const validPayload = {
        orgId: 'org-1',
        projectId: 'proj-1',
        workspaceId: 'ws-1',
        backendId: 'accs',
        frontendId: 'eds',
    };

    const subscribedApis = [
        { code: 'GraphQLServiceSDK', name: 'API Mesh' },
        { code: 'AdobeIOManagementAPISDK', name: 'I/O Management API' },
    ];

    beforeEach(() => {
        jest.clearAllMocks();

        mockValidateOrgId.mockReturnValue(undefined);
        mockValidateProjectId.mockReturnValue(undefined);
        mockValidateWorkspaceId.mockReturnValue(undefined);
        mockEnsureAuthenticated.mockResolvedValue({ authenticated: true });
        mockEnsureMeshApiSubscribed.mockResolvedValue(subscribedApis);

        mockAuthService = { getCachedOrganization: jest.fn() };
        (ServiceLocator.getAuthenticationService as jest.Mock).mockReturnValue(mockAuthService);

        mockContext = createMockHandlerContext({
            logger: createMockLogger(),
            sendMessage: jest.fn().mockResolvedValue(undefined),
        });
    });

    it('should return MESH_CONFIG_INVALID when workspaceId is invalid', async () => {
        mockValidateWorkspaceId.mockImplementation(() => {
            throw new Error('bad id');
        });

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.MESH_CONFIG_INVALID);
        expect(mockEnsureMeshApiSubscribed).not.toHaveBeenCalled();
    });

    it('should return MESH_CONFIG_INVALID when orgId is invalid and NOT call the service', async () => {
        mockValidateOrgId.mockImplementation(() => {
            throw new Error('bad org');
        });

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.MESH_CONFIG_INVALID);
        expect(mockEnsureMeshApiSubscribed).not.toHaveBeenCalled();
    });

    it('should return MESH_CONFIG_INVALID when projectId is invalid and NOT call the service', async () => {
        mockValidateProjectId.mockImplementation(() => {
            throw new Error('bad project');
        });

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.MESH_CONFIG_INVALID);
        expect(mockEnsureMeshApiSubscribed).not.toHaveBeenCalled();
    });

    it('should return a shaped error and NOT call the service when not authenticated', async () => {
        mockEnsureAuthenticated.mockResolvedValue({
            authenticated: false,
            error: 'Adobe authentication required',
            code: ErrorCode.AUTH_REQUIRED,
        });

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Adobe authentication required');
        expect(result.code).toBe(ErrorCode.AUTH_REQUIRED);
        expect(mockEnsureMeshApiSubscribed).not.toHaveBeenCalled();
    });

    it("carries the guard's needsAuth marker through to the AGENT caller", async () => {
        // The headless branch of ensureAuthenticated answers with `needsAuth`, and
        // defaultShape only returns a failure whole when it carries more than
        // error/code. Dropping the marker leaves the agent with prose it cannot act on.
        mockEnsureAuthenticated.mockResolvedValue({
            authenticated: false,
            error: 'Adobe sign-in required to enable the API Mesh API.',
            code: ErrorCode.AUTH_REQUIRED,
            needsAuth: 'adobe',
        });

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result).toStrictEqual({
            success: false,
            error: 'Adobe sign-in required to enable the API Mesh API.',
            code: ErrorCode.AUTH_REQUIRED,
            needsAuth: 'adobe',
        });
        expect(mockEnsureMeshApiSubscribed).not.toHaveBeenCalled();
    });

    it('omits the needsAuth key entirely on the webview surface', async () => {
        // A webview gets the notification instead, and a marker it cannot use; the
        // key must be absent rather than present-and-undefined.
        mockEnsureAuthenticated.mockResolvedValue({
            authenticated: false,
            error: 'Adobe authentication required',
            code: ErrorCode.AUTH_REQUIRED,
        });

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(Object.keys(result).sort()).toStrictEqual(['code', 'error', 'success']);
    });

    it('should call the service once with a target built from the payload and return success', async () => {
        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result).toEqual({ success: true, data: { apis: subscribedApis } });
        expect(mockEnsureMeshApiSubscribed).toHaveBeenCalledTimes(1);
        expect(mockEnsureMeshApiSubscribed).toHaveBeenCalledWith(
            expect.objectContaining({
                project: {
                    adobe: { organization: 'org-1', projectId: 'proj-1', workspace: 'ws-1' },
                    componentSelections: { backend: 'accs', frontend: 'eds' },
                },
                authService: mockAuthService,
                logger: mockContext.logger,
            })
        );
    });

    it('should return a shaped error when the service throws', async () => {
        mockEnsureMeshApiSubscribed.mockRejectedValue(new Error('subscribe boom'));

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result.success).toBe(false);
        expect(result.error).toBe("Couldn't turn on API access.");
        expect(result.agentDetail).toBe('subscribe boom');
        expect(result.code).toBe(ErrorCode.UNKNOWN);
        expect(result.data).toBeUndefined();
    });

    it('says a verbose SDK error in plain words, and logs the whole error (PL-124 slice 2c)', async () => {
        const rawSdk =
            '[CoreConsoleAPISDK:ERROR_GET_SERVICES_FOR_ORG] 500 - Internal Server Error ' +
            '({"id":"abc","messages":[{"template":"ERR_MSG_RETRY_ON_INTERNAL_ERROR",' +
            '"message":"a very long nested json blob"}]})';
        mockEnsureMeshApiSubscribed.mockRejectedValue(new Error(rawSdk));

        const result = await handleEnsureMeshApiSubscribed(mockContext, validPayload);

        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.UNKNOWN);
        expect(result.error).toBe('Adobe had a temporary problem turning on API access. Try again.');
        // The status and the SDK's words stay out of the sentence and go to Debug Logs.
        const logged = (mockContext.logger.error as jest.Mock).mock.calls.flat();
        expect(logged).toContainEqual(expect.objectContaining({ message: rawSdk }));
    });

    it('should still call the service and succeed when backendId/frontendId are missing', async () => {
        const result = await handleEnsureMeshApiSubscribed(mockContext, {
            orgId: 'org-1',
            projectId: 'proj-1',
            workspaceId: 'ws-1',
        });

        expect(result).toEqual({ success: true, data: { apis: subscribedApis } });
        expect(mockEnsureMeshApiSubscribed).toHaveBeenCalledTimes(1);
        expect(mockEnsureMeshApiSubscribed).toHaveBeenCalledWith(
            expect.objectContaining({
                project: {
                    adobe: { organization: 'org-1', projectId: 'proj-1', workspace: 'ws-1' },
                    componentSelections: { backend: undefined, frontend: undefined },
                },
            })
        );
    });
});
