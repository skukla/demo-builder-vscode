/**
 * UpdateManager Test Suite - Update Checking
 *
 * Tests extension update checking functionality:
 * - Version detection and comparison
 * - Security validation
 *
 * A bad answer from GitHub (404, 403, 5xx, a network failure, a "Not Found" body), a tag that is
 * not a version and a release with no .vsix are pinned, with stronger assertions, in
 * updateManager-plumbing.test.ts (PL-42, 2026-12-11).
 */

// Mock global fetch
global.fetch = jest.fn();

import { UpdateManager, vscode } from './updateManager.testUtils';
import {
    createUpdateManagerContext,
    createMockLogger,
    createMockWorkspaceConfig,
    createMockRelease,
    mockFetchSuccess,
    mockSecurityValidationPass,
    mockSecurityValidationFail,
} from './updateManager.testUtils';

describe('UpdateManager - Update Checking', () => {
    let updateManager: UpdateManager;
    let mockContext: any;
    let mockLogger: any;

    beforeEach(() => {
        jest.clearAllMocks();

        mockContext = createUpdateManagerContext('1.0.0');
        mockLogger = createMockLogger();

        // Setup workspace config
        (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
            createMockWorkspaceConfig('stable')
        );

        updateManager = new UpdateManager(mockContext, mockLogger);
    });

    describe('extension update detection', () => {
        it('should detect available extension update', async () => {
            const mockRelease = createMockRelease({ version: '1.1.0' });
            mockFetchSuccess(mockRelease);
            mockSecurityValidationPass();

            const result = await updateManager.checkExtensionUpdate();

            expect(result.hasUpdate).toBe(true);
            expect(result.latest).toBe('1.1.0');
            expect(result.current).toBe('1.0.0');
            expect(result.releaseInfo).toBeDefined();
        });

        it('should detect no update when versions match', async () => {
            const mockRelease = createMockRelease({ version: '1.0.0' });
            mockFetchSuccess(mockRelease);
            mockSecurityValidationPass();

            const result = await updateManager.checkExtensionUpdate();

            expect(result.hasUpdate).toBe(false);
            expect(result.latest).toBe('1.0.0');
        });

        it('should validate download URL before returning', async () => {
            const mockRelease = {
                tag_name: 'v1.1.0',
                body: 'Release notes',
                published_at: '2024-01-01T00:00:00Z',
                prerelease: false,
                assets: [
                    {
                        name: 'extension.vsix',
                        browser_download_url: 'https://malicious-site.com/extension.vsix',
                    },
                ],
            };

            mockFetchSuccess(mockRelease);
            mockSecurityValidationFail();

            const result = await updateManager.checkExtensionUpdate();

            expect(result.hasUpdate).toBe(false);
        });
    });

    describe('version comparison', () => {
        it('should compare semantic versions correctly', async () => {
            mockContext.extension.packageJSON.version = '1.0.0';

            const mockRelease = createMockRelease({ version: '1.0.1' });
            mockFetchSuccess(mockRelease);
            mockSecurityValidationPass();

            const result = await updateManager.checkExtensionUpdate();

            expect(result.hasUpdate).toBe(true);
        });

        it('should handle beta version comparison', async () => {
            mockContext.extension.packageJSON.version = '1.0.0-beta.5';
            (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue(
                createMockWorkspaceConfig('beta'),
            );

            const mockRelease = createMockRelease({
                version: '1.0.0-beta.6',
                prerelease: true,
            });
            mockFetchSuccess([mockRelease]);
            mockSecurityValidationPass();

            const result = await updateManager.checkExtensionUpdate();

            expect(result.hasUpdate).toBe(true);
        });

    });
});
