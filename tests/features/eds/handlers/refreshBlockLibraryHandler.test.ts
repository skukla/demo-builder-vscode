/**
 * handleRefreshBlockLibraryHeadless — the headless block-library rebuild behind
 * the refresh_block_library MCP tool. Resolves the current project, gates on EDS,
 * runs the shared refreshBlockLibraryHeadless core with no UI callbacks, and
 * returns the real result.
 */

const mockRefresh = jest.fn();
jest.mock('@/features/eds/services/refreshBlockLibraryHeadless', () => ({
    refreshBlockLibraryHeadless: (...args: unknown[]) => mockRefresh(...args),
}));

const mockIsEds = jest.fn();
jest.mock('@/types/typeGuards', () => ({
    isEdsProject: (project: unknown) => mockIsEds(project),
}));

import { withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { handleRefreshBlockLibraryHeadless } from '@/features/eds/handlers/refreshBlockLibraryHandler';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext } from '@/types/handlers';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';

function ctx(project: unknown): HandlerContext {
    return createMockHandlerContext({
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(project),
        }),
        logger: createMockLogger(),
        context: createMockExtensionContext({ extensionPath: '/ext' }),
    });
}

describe('handleRefreshBlockLibraryHeadless', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockIsEds.mockReturnValue(true);
    });

    it('errors with PROJECT_NOT_FOUND when no project is loaded', async () => {
        const result = await handleRefreshBlockLibraryHeadless(ctx(undefined));
        expect(result).toEqual({
            success: false,
            error: 'No project loaded',
            code: ErrorCode.PROJECT_NOT_FOUND,
        });
        expect(mockRefresh).not.toHaveBeenCalled();
    });

    it('errors with INVALID_OPERATION for non-EDS projects', async () => {
        mockIsEds.mockReturnValue(false);
        const result = await handleRefreshBlockLibraryHeadless(ctx({ name: 'p', path: '/p' }));
        expect(result.success).toBe(false);
        expect(result.code).toBe(ErrorCode.INVALID_OPERATION);
        expect(result.error).toMatch(/EDS/i);
        expect(mockRefresh).not.toHaveBeenCalled();
    });

    it('runs the core with no notification of its own and returns libraryPaths', async () => {
        mockRefresh.mockResolvedValue({
            success: true,
            libraryPaths: ['/.da/library/blocks/hero'],
        });

        const result = await handleRefreshBlockLibraryHeadless(ctx({ name: 'p', path: '/p' }));

        const call = mockRefresh.mock.calls[0][0];
        expect(call.onProgress).toBeUndefined();
        // Asserts the FIELD, not the whole object. It read
        // `toEqual({ extensionPath: '/ext' })`, which also asserted that nothing
        // else was on the context — a claim about the FAKE's shape rather than
        // about the handler, and one that broke the moment the context became a
        // real `createMockExtensionContext`. What this test means is that the
        // extension context is threaded through with the right path.
        expect(call.context.extensionPath).toBe('/ext');
        expect(result).toEqual({
            success: true,
            data: { libraryPaths: ['/.da/library/blocks/hero'] },
        });
    });

    // Every flow names its steps the same way (owner, 2026-10-16). Under an agent the
    // steps reach the agent's notification and the chat through the phase channel;
    // anywhere else reporting a phase does nothing.
    it("tells an agent's notification each step, by its table name", async () => {
        mockRefresh.mockImplementation(async (deps: { onStep?: (stage: string, message: string) => void }) => {
            deps.onStep?.('Building block library', 'Building block library: 5 blocks');
            deps.onStep?.('Publishing the block list', 'Publishing the block list: 2 pages');
            return { success: true, libraryPaths: [] };
        });
        const phases: string[] = [];

        await withPhaseSinks([(m) => phases.push(m)], () =>
            handleRefreshBlockLibraryHeadless(ctx({ name: 'p', path: '/p' })),
        );

        expect(phases).toEqual(['Building block library', 'Publishing the block list']);
    });

    it('reports an empty path list, not undefined, when nothing was published', async () => {
        // The agent surface reads data.libraryPaths and iterates it. A core that
        // succeeded without publishing anything omits the field, and handing the
        // caller `undefined` where it expects a list breaks the tool rather than
        // reporting "nothing to publish".
        mockRefresh.mockResolvedValue({ success: true });

        const result = await handleRefreshBlockLibraryHeadless(ctx({ name: 'p', path: '/p' }));

        expect(result).toEqual({ success: true, data: { libraryPaths: [] } });
    });

    it('surfaces a refresh failure error', async () => {
        mockRefresh.mockResolvedValue({ success: false, error: 'publish failed' });
        const result = await handleRefreshBlockLibraryHeadless(ctx({ name: 'p', path: '/p' }));
        // No agentDetail key when the core gave none.
        expect(result).toStrictEqual({ success: false, error: 'publish failed' });
    });

    it('names the failure itself when the core gave no sentence, and passes the raw words to an agent', async () => {
        mockRefresh.mockResolvedValue({ success: false, agentDetail: 'HTTP 502 from admin.da.live' });
        const result = await handleRefreshBlockLibraryHeadless(ctx({ name: 'p', path: '/p' }));
        expect(result).toEqual({
            success: false,
            error: 'Block library refresh failed',
            agentDetail: 'HTTP 502 from admin.da.live',
        });
    });
});
