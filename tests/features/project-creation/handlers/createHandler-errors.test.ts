import { handleCreateProject } from '@/features/project-creation/handlers/createHandler';

import * as executor from '@/features/project-creation/handlers/executor';
import * as _promiseUtils from '@/core/utils/promiseUtils';
import { ServiceLocator as _ServiceLocator } from '@/core/di/serviceLocator';
import * as vscode from 'vscode';
import * as _fs from 'fs';
import { promises as fsPromises } from 'fs';
import { GitHubAppNotInstalledError } from '@/features/eds/services/types';
import { getActiveOrgContext } from '@/core/shell/orgContextEnv';
import { plain, PlainError } from '@/core/utils/plainText';
import {
    createProjectCreationContext,
    setupDefaultMocks,
    mockTimeout,
    mockExecutionFailure,
    setupMeshCleanupScenario,
    mockProjectDirectoryExists,
    mockConfig,
} from './createHandler.testUtils';

// Mock all dependencies
jest.mock('@/core/validation/validators/ProjectNameValidator');
jest.mock('@/features/project-creation/handlers/executor');
jest.mock('@/core/utils/promiseUtils');
jest.mock('@/core/di/serviceLocator');
jest.mock('fs', () => ({
    existsSync: jest.fn(),
    promises: {
        rm: jest.fn().mockResolvedValue(undefined),
        // The empty folder a mesh delete runs from (meshDeleteCommand.ts, AB-97).
        mkdtemp: jest.fn().mockResolvedValue('/tmp/demo-builder-mesh-delete-test'),
    },
}));

describe('Project Creation - Create Handler - Errors & Cleanup', () => {
    let mockContext: ReturnType<typeof createProjectCreationContext>;
    let mockCommandExecutor: ReturnType<typeof setupDefaultMocks>;

    beforeEach(() => {
        mockCommandExecutor = setupDefaultMocks();
        mockContext = createProjectCreationContext();
    });

    describe('timeout handling', () => {
        it('should timeout after 30 minutes', async () => {
            mockTimeout();

            const result = await handleCreateProject(mockContext, mockConfig);

            expect(result.success).toBe(true); // Handler doesn't fail
            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationFailed',
                expect.objectContaining({
                    error:
                        'Project creation timed out after 30 minutes. This may indicate a network issue ' +
                        'or very large components. Please check your connection and try again.',
                    isTimeout: true,
                })
            );
        });

        it('should cleanup project directory on timeout', async () => {
            mockTimeout();
            mockProjectDirectoryExists(true);

            await handleCreateProject(mockContext, mockConfig);

            expect(fsPromises.rm).toHaveBeenCalledWith(expect.stringContaining('test-project'), {
                recursive: true,
                force: true,
            });
        });

        it('should log timeout with elapsed time', async () => {
            mockTimeout();

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.logger.error).toHaveBeenCalledWith(
                expect.stringContaining('[Project Creation] Failed after'),
                expect.any(Error)
            );
        });
    });

    describe('error handling', () => {
        it('should handle general creation failure', async () => {
            mockExecutionFailure('npm install failed');

            const result = await handleCreateProject(mockContext, mockConfig);

            expect(result.success).toBe(true); // Handler doesn't fail
            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationFailed',
                expect.objectContaining({
                    error: 'Demo Builder could not finish the project.',
                    isTimeout: false,
                })
            );
        });

        // PL-102: a failure that carries its own plain sentence shows that sentence, never the raw
        // message it keeps for the log.
        it("shows a PlainError's own sentence, not its raw message", async () => {
            (executor.executeProjectCreation as jest.Mock).mockRejectedValue(
                new PlainError(plain("Couldn't reach GitHub."), 'getaddrinfo ENOTFOUND api.github.com'),
            );

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationFailed',
                expect.objectContaining({ error: "Couldn't reach GitHub." }),
            );
        });

        it('should cleanup project directory on failure', async () => {
            mockExecutionFailure('Component installation failed');
            mockProjectDirectoryExists(true);

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.logger.debug).toHaveBeenCalledWith(
                expect.stringContaining('Cleaning up partial project')
            );
            expect(fsPromises.rm).toHaveBeenCalled();
        });

        it('should handle cleanup failure gracefully', async () => {
            mockExecutionFailure('Creation failed');
            mockProjectDirectoryExists(true);
            (fsPromises.rm as jest.Mock).mockRejectedValue(new Error('Permission denied'));

            const result = await handleCreateProject(mockContext, mockConfig);

            expect(result.success).toBe(true);
            expect(mockContext.logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('Failed to cleanup partial project'),
                expect.any(Error)
            );
            // Original error should still be reported
            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationFailed',
                expect.objectContaining({
                    error: 'Demo Builder could not finish the project.',
                })
            );
        });

        it('should set progress to "Failed" on error', async () => {
            mockExecutionFailure('General error');

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationProgress',
                expect.objectContaining({
                    currentOperation: 'Failed',
                })
            );
        });

        it('should log error with elapsed time', async () => {
            mockExecutionFailure('Failed');

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.logger.error).toHaveBeenCalledWith(
                expect.stringMatching(/Failed after \d+m \d+s/),
                expect.any(Error)
            );
        });
    });

    describe('mesh cleanup on error', () => {
        it('should handle mesh cleanup failure gracefully', async () => {
            mockExecutionFailure('Creation failed');
            setupMeshCleanupScenario(mockContext, false);
            mockCommandExecutor.execute.mockRejectedValue(new Error('Mesh delete failed'));

            const result = await handleCreateProject(mockContext, mockConfig);

            expect(result.success).toBe(true);
            expect(mockContext.logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('Error during mesh cleanup'),
                expect.any(Error)
            );
        });

        it('targets the delete at the mesh-created workspace via withOrgContext', async () => {
            mockExecutionFailure('Failed');
            setupMeshCleanupScenario(mockContext, false); // meshCreatedForWorkspace = 'workspace-123'

            let capturedTarget: ReturnType<typeof getActiveOrgContext>;
            mockCommandExecutor.execute.mockImplementation(async (cmd: string) => {
                if (cmd.includes('api-mesh:delete')) capturedTarget = getActiveOrgContext();
                return { code: 0, stdout: 'Deleted', stderr: '' };
            });

            await handleCreateProject(mockContext, {
                ...mockConfig,
                adobe: { organization: 'org-x', projectId: 'proj-x', workspace: 'ws-committed' },
            });

            // The delete runs targeted at the CREATED workspace (meshCreatedForWorkspace
            // wins over the config's committed workspace), org/project from the config —
            // never the ambient CLI selection.
            expect(capturedTarget).toMatchObject({
                orgId: 'org-x',
                projectId: 'proj-x',
                workspaceId: 'workspace-123',
            });
        });

        it('should successfully delete mesh with exit code 0', async () => {
            mockExecutionFailure('Failed');
            setupMeshCleanupScenario(mockContext, false);
            mockCommandExecutor.execute.mockResolvedValue({
                code: 0,
                stdout: 'Deleted',
                stderr: '',
            });

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.logger.debug).toHaveBeenCalledWith(
                '[Project Creation] Successfully deleted orphaned mesh'
            );
        });

        it('should handle mesh delete with non-zero exit code', async () => {
            mockExecutionFailure('Failed');
            setupMeshCleanupScenario(mockContext, false);
            mockCommandExecutor.execute.mockResolvedValue({
                code: 1,
                stdout: '',
                stderr: 'Mesh not found',
            });

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('Failed to delete orphaned mesh')
            );
        });
    });

    describe('cleanup logic', () => {
        it('should not cleanup if project directory does not exist', async () => {
            mockExecutionFailure('Failed');
            mockProjectDirectoryExists(false);

            await handleCreateProject(mockContext, mockConfig);

            expect(fsPromises.rm).not.toHaveBeenCalled();
        });
    });

    describe('GitHub App not installed error', () => {
        it('should handle GitHubAppNotInstalledError with specific message', async () => {
            const gitHubAppError = new GitHubAppNotInstalledError(
                'test-owner',
                'test-repo',
                'https://github.com/apps/aem-code-sync/installations/select_target'
            );
            (executor.executeProjectCreation as jest.Mock).mockRejectedValue(gitHubAppError);

            const result = await handleCreateProject(mockContext, mockConfig);

            expect(result.success).toBe(true); // Handler doesn't fail
            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationProgress',
                expect.objectContaining({
                    currentOperation: 'GitHub App Required',
                    error: expect.stringContaining('AEM Code Sync GitHub App must be installed'),
                })
            );
        });

        it('should send structured error with installation details for UI', async () => {
            const installUrl = 'https://github.com/apps/aem-code-sync/installations/select_target';
            const gitHubAppError = new GitHubAppNotInstalledError(
                'test-owner',
                'test-repo',
                installUrl
            );
            (executor.executeProjectCreation as jest.Mock).mockRejectedValue(gitHubAppError);

            await handleCreateProject(mockContext, mockConfig);

            // Should NOT auto-open browser - UI handles this
            expect(vscode.env.openExternal).not.toHaveBeenCalled();

            // Should send structured error for UI to render installation instructions
            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationFailed',
                expect.objectContaining({
                    errorType: 'GITHUB_APP_NOT_INSTALLED',
                    errorDetails: {
                        owner: 'test-owner',
                        repo: 'test-repo',
                        installUrl: installUrl,
                    },
                })
            );
        });

        it('should send creationFailed message with repo info', async () => {
            const gitHubAppError = new GitHubAppNotInstalledError(
                'my-org',
                'my-repo',
                'https://github.com/apps/aem-code-sync/installations/select_target'
            );
            (executor.executeProjectCreation as jest.Mock).mockRejectedValue(gitHubAppError);

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.sendMessage).toHaveBeenCalledWith(
                'creationFailed',
                expect.objectContaining({
                    error: expect.stringContaining('my-org/my-repo'),
                    isTimeout: false,
                })
            );
        });

        it('should log GitHub App error details', async () => {
            const installUrl = 'https://github.com/apps/aem-code-sync/installations/select_target';
            const gitHubAppError = new GitHubAppNotInstalledError(
                'test-owner',
                'test-repo',
                installUrl
            );
            (executor.executeProjectCreation as jest.Mock).mockRejectedValue(gitHubAppError);

            await handleCreateProject(mockContext, mockConfig);

            expect(mockContext.logger.info).toHaveBeenCalledWith(
                expect.stringContaining('GitHub App not installed')
            );
            expect(mockContext.logger.info).toHaveBeenCalledWith(
                expect.stringContaining(installUrl)
            );
        });
    });
});
