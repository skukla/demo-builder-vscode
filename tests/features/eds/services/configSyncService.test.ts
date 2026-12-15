/**
 * Unit Tests: Config Sync Service
 *
 * Tests the syncConfigToRemote function which syncs locally generated
 * config.json to GitHub and publishes to Helix CDN.
 *
 * These tests verify:
 * 1. Reading local config.json
 * 2. Pushing to GitHub
 * 3. Publishing to Helix CDN
 * 4. CDN verification with cache invalidation
 * 5. Error handling for each step
 */

// Delays in this path are real wall-clock waits on the node project's real timers.
// Mocking the shared sleep keeps the orchestration under test and drops the waiting.
// Assertions here pin the SEQUENCE of attempts, never elapsed duration.
jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn().mockResolvedValue(undefined) }));

import {
    syncConfigToRemote,
    ConfigSyncParams,
} from '@/features/eds/services/configSyncService';
import { plain } from '@/core/utils/plainText';
import { DaLiveAuthError } from '@/features/eds/services/types';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { promises as fsPromises } from 'fs';
import type * as vscode from 'vscode';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';

import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import { createMockAuthenticationService } from '../../../helpers/authenticationServiceFake';
// Mock the dependencies
jest.mock('fs', () => ({
    promises: {
        readFile: jest.fn(),
    },
}));

jest.mock('@/features/eds/services/github/githubTokenService', () => ({
    GitHubTokenService: jest.fn().mockImplementation(() => ({
        getToken: jest.fn().mockResolvedValue('mock-github-token'),
    })),
}));

// The subject now asks the service cache instead of constructing its own token
// service. This delegates to the SAME mocked class above, so the suite's
// behaviour is unchanged — only the route to it is.
jest.mock('@/features/eds/handlers/edsServiceCache', () => ({
    getGitHubServices: jest.fn(() => {
        const { GitHubTokenService } = jest.requireMock(
            '@/features/eds/services/github/githubTokenService'
        );
        return { tokenService: new GitHubTokenService() };
    }),
}));

jest.mock('@/features/eds/services/github/githubFileOperations', () => ({
    GitHubFileOperations: jest.fn().mockImplementation(() => ({
        getFileContent: jest.fn(),
        createOrUpdateFile: jest.fn(),
    })),
}));

// HelixService is NOT module-mocked. It arrives through the `makeHelix` seam on
// ConfigSyncParams, so the suite hands in the one method this service calls.
/** The one Helix call syncConfigToRemote makes, handed in through the seam. */
const mockPreviewCode = jest.fn();

/** The local-copy refresh, handed in through the seam (EDS-133). */
const mockLevelCopy = jest.fn();

// Mock global fetch for CDN verification
const mockFetch = jest.fn();
global.fetch = mockFetch;

describe('syncConfigToRemote', () => {
    let mockLogger: ReturnType<typeof createMockLogger>;

    let mockSecrets: jest.Mocked<vscode.SecretStorage>;

    let mockAuthManager: jest.Mocked<AuthenticationService>;

    let baseParams: ConfigSyncParams;

    beforeEach(() => {
        jest.clearAllMocks();
        mockPreviewCode.mockResolvedValue(undefined);

        mockLogger = createMockLogger();

        mockSecrets = createMockSecretStorage().secrets;

        mockAuthManager = createMockAuthenticationService({
            getTokenManager: jest.fn().mockReturnValue({
                getAccessToken: jest.fn().mockResolvedValue('mock-access-token'),
            }),
        });

        baseParams = {
            componentPath: '/path/to/eds-storefront',
            repoOwner: 'test-owner',
            repoName: 'test-repo',
            logger: mockLogger,
            secrets: mockSecrets,
            authManager: mockAuthManager,
            makeHelix: () => ({ previewCode: mockPreviewCode }),
            levelCopy: mockLevelCopy,
        };

        // Mock successful CDN verification response by default
        mockFetch.mockResolvedValue({
            ok: true,
            text: jest.fn().mockResolvedValue(
                JSON.stringify({
                    public: {
                        default: {
                            'commerce-endpoint': 'https://example.com/graphql',
                        },
                    },
                })
            ),
        });
    });

    describe('successful sync', () => {
        beforeEach(() => {
            // Mock successful file read
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');

            // Mock GitHub operations
            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            const mockGitHubFileOps = GitHubFileOperations.mock.results[0]?.value || {
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha' }),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            };
            GitHubFileOperations.mockImplementation(() => mockGitHubFileOps);
        });

        it('reads local config.json and pushes to GitHub', async () => {
            // Arrange
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {"test": "value"}}');

            // Act
            const result = await syncConfigToRemote(baseParams);

            // Assert
            expect(result.success).toBe(true);
            expect(result.githubPushed).toBe(true);
            expect(fsPromises.readFile).toHaveBeenCalledWith(
                '/path/to/eds-storefront/config.json',
                'utf-8'
            );
            expect(mockLogger.info).toHaveBeenCalledWith(
                expect.stringContaining('config.json pushed to GitHub')
            );
        });

        it('publishes config.json to Helix CDN after GitHub push', async () => {
            // Arrange
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');

            // Act
            const result = await syncConfigToRemote(baseParams);

            // Assert
            expect(result.success).toBe(true);
            expect(result.cdnPublished).toBe(true);
            expect(mockLogger.info).toHaveBeenCalledWith(
                expect.stringContaining('config.json published to Helix CDN')
            );
        });
    });

    // 2026-10-15: GitHub has it and the live site serves it, so there is nothing to do.
    describe('a config.json that is already live', () => {
        const SAME = '{"public":{"default":{"commerce-endpoint":"https://example.com/graphql"}}}';
        let ops: { getFileContent: jest.Mock; createOrUpdateFile: jest.Mock };

        beforeEach(() => {
            (fsPromises.readFile as jest.Mock).mockResolvedValue(SAME);
            ops = {
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha', content: SAME }),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            };
            const { GitHubFileOperations } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ops);
        });

        it('pushes nothing, publishes nothing, and answers success', async () => {
            const result = await syncConfigToRemote(baseParams);

            expect(ops.createOrUpdateFile).not.toHaveBeenCalled();
            expect(mockPreviewCode).not.toHaveBeenCalled();
            expect(result).toMatchObject({ success: true, cdnVerified: true, unchanged: true });
        });

        it('pushes and publishes as before when GitHub has other text — control', async () => {
            ops.getFileContent.mockResolvedValue({ sha: 'existing-sha', content: '{}' });

            const result = await syncConfigToRemote(baseParams);

            expect(ops.createOrUpdateFile).toHaveBeenCalled();
            expect(mockPreviewCode).toHaveBeenCalled();
            expect(result).not.toHaveProperty('unchanged');
        });
    });

    // EDS-133: the API write leaves the local copy behind GitHub; it is brought level after.
    describe('the local storefront copy', () => {
        let ops: { getFileContent: jest.Mock; createOrUpdateFile: jest.Mock };

        beforeEach(() => {
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');
            ops = {
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha', content: '{}' }),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            };
            const { GitHubFileOperations } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ops);
            const { GitHubTokenService } = require('@/features/eds/services/github/githubTokenService');
            GitHubTokenService.mockImplementation(() => ({
                getToken: jest.fn().mockResolvedValue({ token: 'gh-token' }),
            }));
        });

        it('is brought level with GitHub after config.json is pushed', async () => {
            await syncConfigToRemote(baseParams);

            expect(mockLevelCopy).toHaveBeenCalledWith(
                expect.objectContaining({
                    storefrontPath: '/path/to/eds-storefront',
                    repo: 'test-owner/test-repo',
                    logPrefix: '[ConfigSync]',
                }),
            );
            // The shared token service, read by the refresh itself.
            await expect(mockLevelCopy.mock.calls[0][0].tokens.getToken()).resolves.toEqual({ token: 'gh-token' });
            // After the write it follows, never before it.
            expect(ops.createOrUpdateFile.mock.invocationCallOrder[0]).toBeLessThan(
                mockLevelCopy.mock.invocationCallOrder[0],
            );
        });

        it('is brought level when GitHub already had this config.json (a copy left behind earlier)', async () => {
            ops.getFileContent.mockResolvedValue({ sha: 'existing-sha', content: '{"public": {}}' });
            mockFetch.mockResolvedValue({ ok: true, text: jest.fn().mockResolvedValue('{"public": {}}') });

            const result = await syncConfigToRemote(baseParams);

            expect(result.unchanged).toBe(true);
            expect(mockLevelCopy).toHaveBeenCalledWith(
                expect.objectContaining({ storefrontPath: '/path/to/eds-storefront' }),
            );
        });

        it('is left alone when the push to GitHub failed', async () => {
            ops.createOrUpdateFile.mockRejectedValue(new Error('409 conflict'));

            await syncConfigToRemote(baseParams);

            expect(mockLevelCopy).not.toHaveBeenCalled();
        });
    });

    describe('error handling', () => {
        it('returns error if local config.json not found', async () => {
            // Arrange
            (fsPromises.readFile as jest.Mock).mockRejectedValue(new Error('ENOENT: no such file'));

            // Act
            const result = await syncConfigToRemote(baseParams);

            // Assert
            expect(result.success).toBe(false);
            expect(result.githubPushed).toBe(false);
            expect(result.cdnPublished).toBe(false);
            expect(result.cdnVerified).toBe(false);
            expect(result.error).toBe("The storefront's settings file (config.json) is missing from this project.");
            expect(result.agentDetail).toContain('Local config.json not found');
        });

        it('returns error if GitHub push fails', async () => {
            // Arrange
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');

            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue(null),
                createOrUpdateFile: jest.fn().mockRejectedValue(new Error('GitHub API error')),
            }));

            // Act
            const result = await syncConfigToRemote(baseParams);

            // Assert
            expect(result.success).toBe(false);
            expect(result.githubPushed).toBe(false);
            expect(result.error).toBe("The storefront's settings couldn't be saved to GitHub.");
            expect(result.agentDetail).toContain('GitHub API error');
        });

        it('reports a failure raised before the GitHub step as a sync failure', async () => {
            // The only work outside an inner try/catch: if the service cache
            // cannot hand back a token service there is no push to report on,
            // and the outer catch is the one that has to answer.
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');
            (getGitHubServices as jest.Mock).mockImplementationOnce(() => {
                throw new Error('no secret storage');
            });

            const result = await syncConfigToRemote(baseParams);

            expect(result.success).toBe(false);
            expect(result.githubPushed).toBe(false);
            expect(result.error).toBe("The storefront's settings couldn't be saved to GitHub.");
            expect(result.agentDetail).toBe('no secret storage');
        });

        it('returns partial success if CDN publish fails but GitHub succeeds', async () => {
            // Arrange
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');

            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha' }),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            }));

            mockPreviewCode.mockRejectedValue(new Error('CDN API error'));

            // Act
            const result = await syncConfigToRemote(baseParams);

            // Assert
            expect(result.success).toBe(true); // Overall success because GitHub push succeeded
            expect(result.githubPushed).toBe(true);
            expect(result.cdnPublished).toBe(false);
            expect(result.cdnVerified).toBe(false);
            expect(result.cdnError).toBe("Adobe didn't publish the new settings.");
            expect(result.agentDetail).toBe('CDN API error');
            // No error set because GitHub (critical part) succeeded
            expect(result.error).toBeUndefined();
        });

        // PL-101 slice 4b: a passing failure is tried once more before the SC gets a step.
        function githubAcceptsThePush(): void {
            const { GitHubFileOperations } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha' }),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            }));
        }

        it('publishes config.json once more when the first publish fails, and reports it published', async () => {
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');
            githubAcceptsThePush();
            mockPreviewCode.mockRejectedValueOnce(new Error('503 Service Unavailable'));

            const result = await syncConfigToRemote(baseParams);

            expect(mockPreviewCode).toHaveBeenCalledTimes(2);
            expect(mockPreviewCode).toHaveBeenLastCalledWith('test-owner', 'test-repo', '/config.json');
            expect(result.cdnPublished).toBe(true);
        });

        it('does not try again when the publish is refused: that needs the SC', async () => {
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');
            githubAcceptsThePush();
            mockPreviewCode.mockRejectedValue(new DaLiveAuthError(plain('Not authorized')));

            const result = await syncConfigToRemote(baseParams);

            expect(mockPreviewCode).toHaveBeenCalledTimes(1);
            expect(result.cdnPublished).toBe(false);
        });
    });

    describe('the GitHub write', () => {
        beforeEach(() => {
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');
        });

        it('passes the existing SHA through so the push updates rather than duplicates', async () => {
            const createOrUpdateFile = jest.fn().mockResolvedValue(undefined);
            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha' }),
                createOrUpdateFile,
            }));

            await syncConfigToRemote({ ...baseParams, componentPath: '/p' });

            expect(createOrUpdateFile).toHaveBeenCalledWith(
                'test-owner',
                'test-repo',
                'config.json',
                '{"public": {}}',
                'chore: sync config.json with mesh endpoint',
                'existing-sha'
            );
        });

        it('pushes with no SHA when config.json is not on GitHub yet', async () => {
            // The repo has no config.json, so getFileContent answers null. Reading
            // `.sha` off it without the optional chain throws, and the throw lands
            // in the GitHub catch — a first-ever sync reported as a push failure.
            const createOrUpdateFile = jest.fn().mockResolvedValue(undefined);
            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue(null),
                createOrUpdateFile,
            }));

            const result = await syncConfigToRemote(baseParams);

            expect(result.githubPushed).toBe(true);
            expect(createOrUpdateFile).toHaveBeenCalledWith(
                'test-owner',
                'test-repo',
                'config.json',
                '{"public": {}}',
                'chore: sync config.json with mesh endpoint',
                undefined
            );
        });
    });

    describe('logging', () => {
        it('logs debug messages for each step', async () => {
            // Arrange
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');

            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue(null),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            }));

            // Act
            await syncConfigToRemote(baseParams);

            // Assert - verify debug logs for key steps
            expect(mockLogger.debug).toHaveBeenCalledWith(
                expect.stringContaining('Read local config.json')
            );
            expect(mockLogger.debug).toHaveBeenCalledWith(
                expect.stringContaining('Checking for existing config.json on GitHub')
            );
            expect(mockLogger.debug).toHaveBeenCalledWith(
                expect.stringContaining('Pushing config.json to GitHub')
            );
        });
    });

    describe('CDN verification', () => {
        /**
         * CDN verification tests verify that config.json is accessible
         * on the live CDN after publishing.
         *
         * Note: The cache invalidation mechanism (republish on 404) is tested
         * indirectly through the cdnVerified result. Internal retry timing
         * is not tested to avoid test flakiness.
         */

        beforeEach(() => {
            (fsPromises.readFile as jest.Mock).mockResolvedValue('{"public": {}}');

            const {
                GitHubFileOperations,
            } = require('@/features/eds/services/github/githubFileOperations');
            GitHubFileOperations.mockImplementation(() => ({
                getFileContent: jest.fn().mockResolvedValue({ sha: 'existing-sha' }),
                createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
            }));
        });

        it('sets cdnVerified to true when config.json is accessible with valid commerce-endpoint', async () => {
            // Arrange
            // CDN returns valid config immediately
            mockFetch.mockResolvedValue({
                ok: true,
                text: jest.fn().mockResolvedValue(
                    JSON.stringify({
                        public: { default: { 'commerce-endpoint': 'https://example.com/graphql' } },
                    })
                ),
            });

            // Act
            const result = await syncConfigToRemote(baseParams);

            // Assert
            expect(result.cdnVerified).toBe(true);
            expect(mockFetch).toHaveBeenCalledWith(
                expect.stringContaining('aem.live/config.json'),
                expect.any(Object)
            );
        });

        it('builds correct CDN URL from repo owner and name', async () => {
            // Arrange
            mockFetch.mockResolvedValue({
                ok: true,
                text: jest.fn().mockResolvedValue(
                    JSON.stringify({
                        public: { default: { 'commerce-endpoint': 'https://example.com/graphql' } },
                    })
                ),
            });

            // Act
            await syncConfigToRemote(baseParams);

            // Assert - URL should be https://main--{repo}--{owner}.aem.live/config.json
            expect(mockFetch).toHaveBeenCalledWith(
                'https://main--test-repo--test-owner.aem.live/config.json',
                expect.any(Object)
            );
        });
    });
});
