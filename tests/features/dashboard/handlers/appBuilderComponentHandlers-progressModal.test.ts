/**
 * PL-59 — an operation the SC started on the integrations screen narrates to that
 * screen's modal: each stage with its step and expectation line, then a terminal
 * state. No notification opens for it, and the card still gets its one line.
 */
import {
    handleDeployAppBuilderComponent,
    handleRemoveAppBuilderComponent,
    mockEnsureAdobeIOAuth,
    mockRemoveAppBuilderComponent,
    mockTestDeveloperPermissions,
    mockSendAppBuilderComponentStatusUpdate,
    mockSendOperationProgress,
    resetHandlerMocks,
    setupMocks,
    setupModalMocks,
    modalScreen,
    vscodeMock,
    withComponentProgress,
} from './appBuilderComponentHandlers.testUtils';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain } from '@/core/utils/plainText';
import { handleGetOperationProgress, startModalRun } from '@/core/vscode/operationProgress';
import type { AppBuilderComponentState } from '@/types/base';

const STAGE = OPERATION_STAGES.deployingApp;

const DEPLOYED: Record<string, AppBuilderComponentState> = {
    'erp-sync': {
        kind: 'integration',
        status: 'deployed',
        name: 'ERP Sync',
        source: { owner: 'acme', repo: 'erp-sync' },
    },
};

function options(progress?: 'modal') {
    return {
        title: 'Deploying',
        id: 'erp-sync',
        label: 'ERP Sync',
        noun: 'Integration',
        logger: setupMocks().mockContext.logger,
        progress,
    };
}

beforeEach(() => {
    resetHandlerMocks();
    // The tests that drive withComponentProgress directly have no request to record
    // the screen from, so the run starts on the stand-in screen here.
    startModalRun('erp-sync', modalScreen);
});

describe('withComponentProgress — started from the integrations screen', () => {
    it('sends each stage with its step and expectation line to the modal', async () => {
        await withComponentProgress(options('modal'), async (report) => {
            report(STAGE.label, 'Running aio app deploy');
            return { success: true };
        });

        expect(mockSendOperationProgress).toHaveBeenCalledWith({
            id: 'erp-sync',
            state: 'running',
            stage: STAGE.label,
            step: 'Running aio app deploy',
            expectation: STAGE.expectation,
            startedAt: expect.any(Number),
        });
    });

    it("fills the step line with the stage's own detail when the report names none", async () => {
        await withComponentProgress(options('modal'), async (report) => {
            report(OPERATION_STAGES.subscribingApis.label);
            return { success: true };
        });

        expect(mockSendOperationProgress).toHaveBeenCalledWith(
            expect.objectContaining({
                stage: OPERATION_STAGES.subscribingApis.label,
                step: OPERATION_STAGES.subscribingApis.detail,
            }),
        );
    });

    it('ends with succeeded, and opens no notification', async () => {
        await withComponentProgress(options('modal'), async () => ({ success: true }));

        expect(mockSendOperationProgress).toHaveBeenLastCalledWith({
            id: 'erp-sync',
            state: 'succeeded',
        });
        expect(vscodeMock.window.withProgress).not.toHaveBeenCalled();
    });

    it("ends with the run's notes as the modal's warning, so the SC reads them there", async () => {
        await withComponentProgress(options('modal'), async () => ({
            success: true,
            warnings: [plain('Tailspin ERP owns every product again.'), plain('Tailspin ERP: 2 products are sellable again.')],
        }));

        expect(mockSendOperationProgress).toHaveBeenLastCalledWith({
            id: 'erp-sync',
            state: 'succeeded',
            warning: 'Tailspin ERP owns every product again. Tailspin ERP: 2 products are sellable again.',
        });
    });

    it('ends with failed and the reason', async () => {
        await withComponentProgress(options('modal'), async () => ({
            success: false,
            error: plain('Adobe refused this'),
        }));

        expect(mockSendOperationProgress).toHaveBeenLastCalledWith({
            id: 'erp-sync',
            state: 'failed',
            error: 'Adobe refused this',
        });
    });

    it('still gives the card its one line', async () => {
        await withComponentProgress(options('modal'), async () => ({ success: true }));

        expect(mockSendAppBuilderComponentStatusUpdate).toHaveBeenCalledWith(
            'erp-sync',
            'deploying',
            'Deploying Integration',
        );
    });

    it('keeps a failure so a reopened modal can read it, and forgets a success', async () => {
        const { mockContext } = setupModalMocks();
        await withComponentProgress(options('modal'), async () => ({
            success: false,
            error: plain('boom'),
        }));

        await expect(
            handleGetOperationProgress(mockContext, { id: 'erp-sync' }),
        ).resolves.toStrictEqual({
            success: true,
            data: { id: 'erp-sync', state: 'failed', error: 'boom' },
        });

        await withComponentProgress(options('modal'), async () => ({ success: true }));

        await expect(
            handleGetOperationProgress(mockContext, { id: 'erp-sync' }),
        ).resolves.toStrictEqual({ success: true, data: null });
    });
});

describe('withComponentProgress — everywhere else', () => {
    it('opens the notification and sends nothing to a modal', async () => {
        await withComponentProgress(options(), async (report) => {
            report(STAGE.label, 'Running aio app deploy');
            return { success: true };
        });

        expect(vscodeMock.window.withProgress).toHaveBeenCalled();
        expect(mockSendOperationProgress).not.toHaveBeenCalled();
    });
});

describe('a modal-hosted request always ends', () => {
    it('marks the run running before the handler does anything', async () => {
        const { mockContext } = setupModalMocks();
        (mockContext.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(undefined);

        await handleDeployAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' });

        expect(mockSendOperationProgress).toHaveBeenNthCalledWith(1, {
            id: 'erp-sync',
            state: 'running',
            startedAt: expect.any(Number),
        });
    });

    it('ends with the refusal when the handler stops before the operation starts', async () => {
        const { mockContext } = setupModalMocks();
        (mockContext.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(undefined);

        await handleDeployAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' });

        expect(mockSendOperationProgress).toHaveBeenLastCalledWith({
            id: 'erp-sync',
            state: 'failed',
            error: 'No project found',
            startedAt: expect.any(Number),
            tookMs: expect.any(Number),
        });
    });

    it('ends in plain words when the handler throws, and still throws', async () => {
        const { mockContext } = setupModalMocks();
        (mockContext.stateManager.getCurrentProject as jest.Mock).mockRejectedValue(
            new Error('ENOENT: .demo-builder.json'),
        );

        await expect(
            handleDeployAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' }),
        ).rejects.toThrow('ENOENT');
        expect(mockSendOperationProgress).toHaveBeenLastCalledWith({
            id: 'erp-sync',
            state: 'failed',
            error: "Demo Builder couldn't tell what went wrong.",
            // A missing file is not one a retry gets past: the window offers Fix with AI (PL-106).
            retryable: false,
            startedAt: expect.any(Number),
            tookMs: expect.any(Number),
        });
    });

    it('replaces an earlier failure the moment a new run starts', async () => {
        const { mockContext } = setupModalMocks();
        (mockContext.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(undefined);
        await handleDeployAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' });
        let held: unknown;
        (mockContext.stateManager.getCurrentProject as jest.Mock).mockImplementation(async () => {
            held = (await handleGetOperationProgress(mockContext, { id: 'erp-sync' })).data;
            return undefined;
        });

        await handleDeployAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' });

        expect(held).toStrictEqual({ id: 'erp-sync', state: 'running', startedAt: expect.any(Number) });
    });

    it('sends nothing to a modal for a request that did not ask for one', async () => {
        const { mockContext } = setupModalMocks();
        (mockContext.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(undefined);

        await handleDeployAppBuilderComponent(mockContext, { id: 'erp-sync' });

        expect(mockSendOperationProgress).not.toHaveBeenCalled();
    });

    it("shows a removal's notes in the modal only, with no warning pop-up (owner, 2026-10-09)", async () => {
        const { mockContext } = setupModalMocks({ appBuilderComponents: DEPLOYED });
        mockTestDeveloperPermissions(true);
        mockRemoveAppBuilderComponent.mockResolvedValue({
            success: true,
            runtimeCleanup: { verified: true, deleted: ['kit-a'], failed: ['kit-b'] },
            warnings: ['Tailspin ERP owns every product again.'],
        });

        const result = await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' });

        expect(vscodeMock.window.showWarningMessage).not.toHaveBeenCalled();
        const ended = mockSendOperationProgress.mock.calls.at(-1)![0] as { state: string; warning?: string };
        expect(ended.state).toBe('succeeded');
        expect(ended.warning).toContain('kit-b');
        expect(ended.warning).toContain('Tailspin ERP owns every product again.');
        // An agent still reads the same words in the answer.
        expect((result.data as { warning?: string }).warning).toBe(ended.warning);
    });

    it('shows a guard refusal in the modal only, with no warning pop-up', async () => {
        const { mockContext } = setupModalMocks({ appBuilderComponents: DEPLOYED });
        mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: false });

        await handleRemoveAppBuilderComponent(mockContext, { id: 'erp-sync', progress: 'modal' });

        expect(vscodeMock.window.showWarningMessage).not.toHaveBeenCalled();
        expect(mockSendOperationProgress).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: 'erp-sync', state: 'failed' }),
        );
    });
});
