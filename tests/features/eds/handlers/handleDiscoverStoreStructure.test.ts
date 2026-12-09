/**
 * handleDiscoverStoreStructure Handler Tests
 *
 * Tests for the store discovery handler's orchestration logic:
 * parameter validation, discovery service lookup, auth guard, and message sending.
 */

import * as vscode from 'vscode';
import { plain } from '@/core/utils/plainText';
import type { HandlerContext } from '@/types/handlers';

// Mock the discovery service
jest.mock('@/features/eds/services/commerceStoreDiscovery', () => ({
    discoverStoreStructure: jest.fn(),
}));

// Mock ensureAdobeIOAuth
jest.mock('@/core/auth/adobeAuthGuard', () => ({
    ensureAdobeIOAuth: jest.fn(),
}));

// Mock timeoutConfig (must include UI subkeys for transitive imports)
jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: {
        NORMAL: 30000,
        PREREQUISITE_CHECK: 10000,
        QUICK: 5000,
        CONFIG_WRITE: 10000,
        WEBVIEW_INIT_DELAY: 500,
        UI: { MIN_LOADING: 800 },
    },
}));

// Mock validateURL
jest.mock('@/core/validation/URLValidator', () => ({
    validateURL: jest.fn(),
}));

import { handleDiscoverStoreStructure } from '@/features/eds/handlers/edsHandlers';
import { discoverStoreStructure } from '@/features/eds/services/commerceStoreDiscovery';
import { ensureAdobeIOAuth } from '@/core/auth/adobeAuthGuard';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockAuthenticationService } from '../../../helpers/authenticationServiceFake';

const mockDiscoverStoreStructure = discoverStoreStructure as jest.MockedFunction<
    typeof discoverStoreStructure
>;
const mockEnsureAdobeIOAuth = ensureAdobeIOAuth as jest.MockedFunction<typeof ensureAdobeIOAuth>;
const mockGetConfiguration = vscode.workspace.getConfiguration as jest.MockedFunction<
    typeof vscode.workspace.getConfiguration
>;

// ==========================================================
// Test Helpers
// ==========================================================

const MOCK_DISCOVERY_SERVICE = {
    orgName: 'Test Org',
    serviceUrl: 'https://actions.adobeioruntime.net/api/v1/web/discovery',
};

function mockDiscoveryServices(
    services: { orgName: string; serviceUrl: string }[] = [MOCK_DISCOVERY_SERVICE]
): void {
    mockGetConfiguration.mockReturnValue({
        get: jest.fn().mockReturnValue(services),
    } as unknown as ReturnType<typeof vscode.workspace.getConfiguration>);
}

function mockNoDiscoveryServices(): void {
    mockGetConfiguration.mockReturnValue({
        get: jest.fn().mockReturnValue([]),
    } as unknown as ReturnType<typeof vscode.workspace.getConfiguration>);
}

function createMockContext(overrides?: Partial<HandlerContext>): HandlerContext {
    const mockExtensionContext = createMockExtensionContext();

    return createMockHandlerContext({
        context: mockExtensionContext,
        logger: createMockLogger(),
        sendMessage: jest.fn().mockResolvedValue(undefined),
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(null),
        }),
        authManager: createMockAuthenticationService({
            getTokenManager: jest.fn().mockReturnValue({
                inspectToken: jest
                    .fn()
                    .mockResolvedValue({ valid: true, expiresIn: 3600, token: 'mock-ims-token' }),
            }),
        }),
        ...overrides,
    });
}

const MOCK_STORE_DATA = {
    websites: [{ id: 1, code: 'base', name: 'Main Website' }],
    storeGroups: [{ id: 1, code: 'main', name: 'Main Store', website_id: 1, root_category_id: 2 }],
    storeViews: [
        {
            id: 1,
            code: 'default',
            name: 'Default',
            store_group_id: 1,
            website_id: 1,
            is_active: true,
        },
    ],
};

// ==========================================================
// Tests
// ==========================================================

describe('handleDiscoverStoreStructure', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // Default: discovery services configured, auth succeeds
        mockDiscoveryServices();
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: true });
    });

    // ----------------------------------------------------------
    // Parameter validation
    // ----------------------------------------------------------

    it('should send error when payload is missing', async () => {
        const context = createMockContext();

        const result = await handleDiscoverStoreStructure(context, undefined);

        expect(result.success).toBe(false);
        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: 'Fill in the Commerce URL first.',
            })
        );
    });

    it('should send error when baseUrl is missing', async () => {
        const context = createMockContext();

        const result = await handleDiscoverStoreStructure(context, {
            backendType: 'paas',
            baseUrl: '',
        });

        expect(result.success).toBe(false);
        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
            })
        );
    });

    // ----------------------------------------------------------
    // PaaS path
    // ----------------------------------------------------------

    it('should pass PaaS credentials from the payload to discoverStoreStructure', async () => {
        // Credentials arrive in the discovery payload (no out-of-band cache)
        const context = createMockContext();
        mockDiscoverStoreStructure.mockResolvedValue({ success: true, data: MOCK_STORE_DATA });

        await handleDiscoverStoreStructure(context, {
            backendType: 'paas',
            baseUrl: 'https://magento.test',
            username: 'admin',
            password: 'fake-test-pw-not-a-secret',
        });

        expect(mockDiscoverStoreStructure).toHaveBeenCalledWith(
            expect.objectContaining({
                backendType: 'paas',
                baseUrl: 'https://magento.test',
                username: 'admin',
                password: 'fake-test-pw-not-a-secret',
            })
        );
        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: true,
                data: MOCK_STORE_DATA,
            })
        );
    });

    // ----------------------------------------------------------
    // ACCS path — discovery service
    // ----------------------------------------------------------

    it('should send error when no discovery services are configured for ACCS', async () => {
        mockNoDiscoveryServices();
        const context = createMockContext();

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: expect.stringContaining('No discovery service configured'),
            })
        );
    });

    it('should send error when authManager is not available for ACCS', async () => {
        const context = createMockContext({ authManager: undefined });

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: expect.stringContaining('Authentication not available'),
            })
        );
    });

    it('should send error when Adobe sign-in is cancelled for ACCS', async () => {
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false, cancelled: true });
        const context = createMockContext();

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: expect.stringContaining('cancelled'),
            })
        );
    });

    it('should send error when Adobe sign-in fails for ACCS', async () => {
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false });
        const context = createMockContext();

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: expect.stringContaining('sign-in failed'),
            })
        );
    });

    it('should send error when IMS token is unavailable after sign-in for ACCS', async () => {
        const context = createMockContext({
            authManager: {
                getTokenManager: jest.fn().mockReturnValue({
                    inspectToken: jest.fn().mockResolvedValue({ valid: false, expiresIn: 0 }),
                }),
            } as unknown as HandlerContext['authManager'],
        });

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: expect.stringContaining('IMS token'),
            })
        );
    });

    it('should delegate to discoverStoreStructure for ACCS path with discovery service', async () => {
        const context = createMockContext();
        mockDiscoverStoreStructure.mockResolvedValue({ success: true, data: MOCK_STORE_DATA });

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
            accsGraphqlEndpoint: 'https://accs.test/TestTenant123/graphql',
        });

        expect(mockDiscoverStoreStructure).toHaveBeenCalledWith(
            expect.objectContaining({
                backendType: 'accs',
                baseUrl: 'https://accs.test',
                imsToken: 'mock-ims-token',
                discoveryServiceUrl: MOCK_DISCOVERY_SERVICE.serviceUrl,
                accsGraphqlEndpoint: 'https://accs.test/TestTenant123/graphql',
            })
        );
        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: true,
                data: MOCK_STORE_DATA,
            })
        );
    });

    // ----------------------------------------------------------
    // Error handling
    // ----------------------------------------------------------

    it('should send discovery error result on service failure', async () => {
        const context = createMockContext();
        mockDiscoverStoreStructure.mockResolvedValue({
            success: false,
            error: plain('Connection timed out'),
        });

        await handleDiscoverStoreStructure(context, {
            backendType: 'paas',
            baseUrl: 'https://magento.test',
            username: 'admin',
            password: 'fake-test-pw-not-a-secret',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: 'Connection timed out',
            })
        );
    });

    it('should handle unexpected exceptions gracefully', async () => {
        const context = createMockContext();
        mockDiscoverStoreStructure.mockRejectedValue(new Error('Unexpected crash'));

        const result = await handleDiscoverStoreStructure(context, {
            backendType: 'paas',
            baseUrl: 'https://magento.test',
            username: 'admin',
            password: 'fake-test-pw-not-a-secret',
        });

        expect(context.sendMessage).toHaveBeenCalledWith(
            'store-discovery-result',
            expect.objectContaining({
                success: false,
                error: 'Store discovery failed. Please try again.',
            })
        );
        // Handler itself succeeds (discovery failed, not handler)
        expect(result.success).toBe(true);
    });

    // ----------------------------------------------------------
    // Logging
    // ----------------------------------------------------------

    it('should log success details', async () => {
        const context = createMockContext();
        mockDiscoverStoreStructure.mockResolvedValue({ success: true, data: MOCK_STORE_DATA });

        await handleDiscoverStoreStructure(context, {
            backendType: 'paas',
            baseUrl: 'https://magento.test',
            username: 'admin',
            password: 'fake-test-pw-not-a-secret',
        });

        expect(context.logger.info).toHaveBeenCalledWith(expect.stringContaining('1 websites'));
    });

    // ----------------------------------------------------------
    // Store Discovery token + service observability (ACCS path)
    // ----------------------------------------------------------

    it('logs IMS token validity (valid=false, no token value) before discovery', async () => {
        const context = createMockContext({
            authManager: {
                getTokenManager: jest.fn().mockReturnValue({
                    inspectToken: jest.fn().mockResolvedValue({ valid: false, expiresIn: 0 }),
                }),
            } as unknown as HandlerContext['authManager'],
        });

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.logger.info).toHaveBeenCalledWith(
            expect.stringContaining('[Store Discovery] IMS token: valid=false')
        );
        expect(context.logger.info).toHaveBeenCalledWith(expect.stringContaining('present=false'));
    });

    it('never logs the IMS token value in any log argument', async () => {
        const context = createMockContext(); // default token 'mock-ims-token'
        mockDiscoverStoreStructure.mockResolvedValue({ success: true, data: MOCK_STORE_DATA });

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        const allInfo = (context.logger.info as jest.Mock).mock.calls.flat().join('\n');
        expect(allInfo).not.toContain('mock-ims-token');
    });

    it('logs the resolved discovery service URL before delegating', async () => {
        const context = createMockContext(); // default token present + valid
        mockDiscoverStoreStructure.mockResolvedValue({ success: true, data: MOCK_STORE_DATA });

        await handleDiscoverStoreStructure(context, {
            backendType: 'accs',
            baseUrl: 'https://accs.test',
        });

        expect(context.logger.info).toHaveBeenCalledWith(
            expect.stringContaining(
                `[Store Discovery] discovery service: ${MOCK_DISCOVERY_SERVICE.serviceUrl}`
            )
        );
    });
});
