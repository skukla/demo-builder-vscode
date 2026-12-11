/**
 * Install Handler — two behaviours the decisions suite does not pin.
 *
 * Which Node a plugin installs under, when it is skipped, and what the user is
 * told are pinned in installHandler-decisions-plugins.test.ts. This file keeps the
 * warning a failed plugin leaves in the log and the numeric install order (PL-36),
 * which needs `getInstalledNodeVersions` faked as only this suite does.
 *
 * `aio-cli` ships one plugin — `api-mesh` — the API Mesh CLI plugin the
 * extension's mesh deployment depends on.
 */

// Mock all dependencies (MUST be at top before imports)
jest.mock('@/features/prerequisites/handlers/shared', () => {
    const actual = jest.requireActual('@/features/prerequisites/handlers/shared');
    return {
        ...actual,
        getNodeVersionMapping: jest.fn(),
        checkPerNodeVersionStatus: jest.fn(),
        hasNodeVersions: jest.fn(),
        getNodeVersionKeys: jest.fn(),
    };
});
jest.mock('@/core/di/serviceLocator');
jest.mock('@/features/prerequisites/services/versioning/MultiVersionDetector', () => ({
    ...jest.requireActual('@/features/prerequisites/services/versioning/MultiVersionDetector'),
    getInstalledNodeVersions: jest.fn(),
}));

import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { handleInstallPrerequisite } from '@/features/prerequisites/handlers/installHandler';
import { getInstalledNodeVersions } from '@/features/prerequisites/services/versioning/MultiVersionDetector';
import type { HandlerContext } from '@/types/handlers';
import {
    mockAioCliWithPlugin,
    mockNodeResult,
    createInstallHandlerContext,
    setupMockCommandExecutor,
    setupSharedUtilityMocks,
} from './installHandler.testUtils';

/** The Node the CLI and its plugins live under (`perNodeVersionMajors`). */
const CLI_NODE = demoBuilderNode();

const PLUGIN_COMMANDS = {
    message: 'Installing API Mesh plugin',
    commands: ['aio plugins:install @adobe/aio-cli-plugin-api-mesh'],
};

describe('Install Handler - plugins', () => {
    let mockContext: jest.Mocked<HandlerContext>;
    let mockExecute: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        mockExecute = setupMockCommandExecutor();
        setupSharedUtilityMocks();
        mockContext = createInstallHandlerContext();

        // The plugin-bearing prerequisite sits at index 0 for these tests.
        const states = new Map();
        states.set(0, { prereq: mockAioCliWithPlugin, result: mockNodeResult });
        mockContext.sharedState.currentPrerequisiteStates = states;

        (getInstalledNodeVersions as jest.Mock).mockResolvedValue(['18', '20', CLI_NODE]);

        // The shared-utility default reports NOTHING missing, which makes the handler
        // return early — before installPlugins is ever reached. Plugins are installed
        // as part of an install, so there has to be something to install.
        const shared = jest.requireMock('@/features/prerequisites/handlers/shared');
        (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
            perNodeVersionStatus: [{ version: `Node ${CLI_NODE}`, component: '', installed: false }],
            perNodeVariantMissing: true,
            missingVariantMajors: [CLI_NODE],
        });
    });

    it('does not fail the whole install when a plugin command fails', async () => {
        (mockContext.prereqManager!.getPluginInstallCommands as jest.Mock).mockResolvedValue(
            PLUGIN_COMMANDS
        );
        mockExecute.mockImplementation((cmd: string) => {
            if (cmd.includes('plugins:install')) {
                return Promise.reject(new Error('registry unreachable'));
            }
            return Promise.resolve({ stdout: '', stderr: '', code: 0, duration: 1 });
        });

        const result = await handleInstallPrerequisite(mockContext, { prereqId: 0 });

        // A plugin is an add-on: its failure is logged, not fatal.
        expect(result.success).toBe(true);
        expect(mockContext.logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Failed to install plugin')
        );
    });

    /**
     * THE ORDER A PER-VERSION TOOL IS INSTALLED IN (PL-36).
     *
     * The Node versions still missing the tool are sorted as NUMBERS before the
     * install steps run for each. As text, '8' sorts after '20' — and the version
     * the steps finish on is the one a "default" step would pin. The sibling sorts
     * are covered in the nodeVersions suite; this one lives here because its path
     * needs `getInstalledNodeVersions` faked, which only this suite does.
     */
    it('runs the install steps for the missing Node versions in numeric order', async () => {
        const shared = jest.requireMock('@/features/prerequisites/handlers/shared');
        // Out of order on purpose, and chosen so a text sort gives a DIFFERENT
        // answer ('10', '20', '8') from both this order and the numeric one.
        (shared.checkPerNodeVersionStatus as jest.Mock).mockResolvedValue({
            perNodeVersionStatus: [],
            perNodeVariantMissing: true,
            missingVariantMajors: ['20', '8', '10'],
        });
        (getInstalledNodeVersions as jest.Mock).mockResolvedValue(['20', '8', '10']);

        await handleInstallPrerequisite(mockContext, { prereqId: 0 });

        const versionsInstalledFor = (
            mockContext.progressUnifier!.executeStep as jest.Mock
        ).mock.calls.map(([, , , , options]) => (options as { nodeVersion?: string })?.nodeVersion);
        expect(versionsInstalledFor).toEqual(['8', '10', '20']);
    });
});
