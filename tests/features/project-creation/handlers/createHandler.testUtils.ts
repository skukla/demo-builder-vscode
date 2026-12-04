import { HandlerContext } from '@/types/handlers';
import { validateProjectNameSecurity } from '@/core/validation/validators/ProjectNameValidator';
import { CREATION_TIMED_OUT } from '@/features/project-creation/handlers/creationRun';
import * as executor from '@/features/project-creation/handlers/executor';
import { PlainError, plainName } from '@/core/utils/plainText';
import { TimeoutError } from '@/core/utils/timeoutError';
import { ServiceLocator } from '@/core/di/serviceLocator';
import * as vscode from 'vscode';
import * as fs from 'fs';
import { createMockLogger } from '../../../helpers/loggerFake';

import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { mockWorkspace } from '../../../helpers/vscodeMockViews';
/**
 * Shared test utilities for createHandler tests
 */

export interface MockCommandExecutor {
    execute: jest.Mock;
}

export interface TestSetup {
    mockContext: jest.Mocked<HandlerContext>;
    mockCommandExecutor: MockCommandExecutor;
}

/**
 * Creates a mock HandlerContext with sensible defaults.
 *
 * DELIBERATELY NOT delegating to the canonical `createMockHandlerContext`
 * (ADR-016), unlike its eight siblings. The canonical fills every absent field
 * with a placeholder — `{} as jest.Mocked<...>` — and this suite's handler
 * behaves differently when those fields are PRESENT-BUT-EMPTY rather than
 * absent: the cancellation test's mesh cleanup stops running. Verified by
 * stashing the delegation, where the suite passes, and restoring it, where it
 * does not.
 *
 * The general lesson, recorded because it bounds the consolidation: a suite
 * that omits a context field may be expressing something, and a canonical
 * fixture that fills every gap with a truthy empty object is not neutral.
 */
export function createProjectCreationContext(
    overrides?: Partial<jest.Mocked<HandlerContext>>
): jest.Mocked<HandlerContext> {
    return {
        sendMessage: jest.fn().mockResolvedValue(undefined),
        logger: createMockLogger(),
        debugLogger: createMockLogger(),
        context: createMockExtensionContext({
            globalState: {
                get: jest.fn().mockReturnValue(false),
                update: jest.fn().mockResolvedValue(undefined),
                keys: jest.fn().mockReturnValue([]),
                setKeysForSync: jest.fn(),
            },
        }),
        panel: undefined,
        communicationManager: undefined,
        stateManager: createMockStateManager({
            getAllProjects: jest.fn().mockResolvedValue([]),
            getCurrentProject: jest.fn().mockResolvedValue(undefined),
            saveProject: jest.fn().mockResolvedValue(undefined),
            clearProject: jest.fn().mockResolvedValue(undefined),
        }),
        sharedState: {
            isAuthenticating: false,
            projectCreationAbortController: undefined,
            meshCreatedForWorkspace: undefined,
            meshExistedBeforeSession: undefined,
        },
        ...overrides,
    };
}

/**
 * Standard test configuration object
 */
export const mockConfig = {
    projectName: 'test-project',
    components: {
        frontend: 'react-app',
        backend: 'nodejs',
    },
};

/**
 * Sets up all common mocks with default behavior
 * Call this in beforeEach() of each test file
 */
export function setupDefaultMocks(): MockCommandExecutor {
    jest.clearAllMocks();

    // Mock CommandExecutor
    const mockCommandExecutor: MockCommandExecutor = {
        execute: jest.fn().mockResolvedValue({ code: 0, stdout: 'success', stderr: '' }),
    };
    (ServiceLocator.getCommandExecutor as jest.Mock).mockReturnValue(mockCommandExecutor);

    // Mock validation
    (validateProjectNameSecurity as jest.Mock).mockImplementation(() => {});

    // Mock executor
    (executor.executeProjectCreation as jest.Mock).mockResolvedValue(undefined);

    // Mock vscode
    (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(undefined);
    mockWorkspace.isTrusted = true;

    // Mock fs
    (fs.existsSync as jest.Mock).mockReturnValue(false);

    return mockCommandExecutor;
}

/**
 * Configures mocks for a validation error scenario
 */
export function mockValidationError(errorMessage: string): void {
    // The validator throws its sentence as a PlainError.
    (validateProjectNameSecurity as jest.Mock).mockImplementation(() => {
        throw new PlainError(plainName(errorMessage));
    });
}

/**
 * Configures mocks for a timeout scenario
 */
export function mockTimeout(): void {
    // The run's own limit ran out (`creationLimit.ts`): the run rejects with its TimeoutError.
    (executor.executeProjectCreation as jest.Mock).mockRejectedValue(
        new TimeoutError(CREATION_TIMED_OUT, 30 * 60 * 1000),
    );
}

/**
 * Configures mocks for a cancellation scenario
 */
export function mockCancellation(): void {
    (executor.executeProjectCreation as jest.Mock).mockRejectedValue(
        new Error('Operation cancelled by user')
    );
}

/**
 * Configures mocks for a general failure scenario
 */
export function mockExecutionFailure(errorMessage: string): void {
    (executor.executeProjectCreation as jest.Mock).mockRejectedValue(new Error(errorMessage));
}

/**
 * Configures mocks for workspace trust scenarios
 */
export function mockUntrustedWorkspace(tipAlreadyShown = false): jest.Mock {
    mockWorkspace.isTrusted = false;
    (vscode.window.showInformationMessage as jest.Mock).mockResolvedValue(undefined);

    // Return function that gets current mock implementation
    const getTipShown = () => tipAlreadyShown;

    // Create mock that calls the function
    const getMock = jest.fn().mockImplementation((key: string, defaultValue: boolean) => {
        if (key === 'demoBuilder.trustTipShown') {
            return getTipShown();
        }
        return defaultValue;
    });

    return getMock;
}

/**
 * Configures mocks for mesh cleanup scenarios
 */
export function setupMeshCleanupScenario(
    context: jest.Mocked<HandlerContext>,
    meshExistedBefore: boolean
): void {
    context.sharedState.meshCreatedForWorkspace = 'workspace-123';
    context.sharedState.meshExistedBeforeSession = meshExistedBefore ? 'workspace-123' : undefined;
}

/**
 * Configures mocks for project directory cleanup
 */
export function mockProjectDirectoryExists(exists = true): void {
    (fs.existsSync as jest.Mock).mockReturnValue(exists);
}
