/**
 * Fix with AI on a progress window's failure (PL-106): it opens the SC's AI on what failed, through
 * the Chat command, and refuses a request that names no failure. A failure with no reason still opens.
 */

import * as vscode from 'vscode';
import { COULDNT_TELL, plain, plainName } from '@/core/utils/plainText';
import { handleFixOperationWithAi } from '@/core/vscode/operationFixWithAi';
import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';

beforeEach(() => {
    jest.clearAllMocks();
});

describe('handleFixOperationWithAi', () => {
    it('opens a new chat on the failure title and its reason', async () => {
        const result = await handleFixOperationWithAi(createMockHandlerContext(), {
            failureTitle: plain("Couldn't Redeploy ERP Integration"),
            reason: plain('Adobe refused this.'),
        });

        expect(result).toEqual({ success: true });
        expect(vscode.commands.executeCommand).toHaveBeenCalledWith('demoBuilder.openInClaude', {
            prompt: expect.stringContaining("In Demo Builder: Couldn't Redeploy ERP Integration."),
            fresh: true,
        });
        const [, request] = (vscode.commands.executeCommand as jest.Mock).mock.calls[0];
        expect(request.prompt).toContain('Reason: Adobe refused this.');
    });

    it('refuses, and opens nothing, when the failure is not named', async () => {
        const result = await handleFixOperationWithAi(createMockHandlerContext(), {
            reason: plain('Adobe refused this.'),
        });

        expect(result.success).toBe(false);
        expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
    });

    it('opens on a failure that gave no reason, saying Demo Builder could not tell why', async () => {
        const result = await handleFixOperationWithAi(createMockHandlerContext(), {
            failureTitle: plain("Couldn't Redeploy ERP Integration"),
        });

        expect(result).toEqual({ success: true });
        const [, request] = (vscode.commands.executeCommand as jest.Mock).mock.calls[0];
        expect(request.prompt).toContain(`Reason: ${COULDNT_TELL}`);
    });

    it('cuts a very long reason to fit, rather than opening nothing', async () => {
        const result = await handleFixOperationWithAi(createMockHandlerContext(), {
            failureTitle: plain("Couldn't Redeploy ERP Integration"),
            reason: plainName('y'.repeat(2500)),
        });

        expect(result).toEqual({ success: true });
        const [, request] = (vscode.commands.executeCommand as jest.Mock).mock.calls[0];
        expect(request.prompt).toContain(`Reason: ${'y'.repeat(2000)}…`);
        expect(request.prompt).not.toContain('y'.repeat(2001));
    });

    it('refuses a title too long to be one', async () => {
        const result = await handleFixOperationWithAi(createMockHandlerContext(), {
            failureTitle: plainName('x'.repeat(201)),
            reason: plain('Adobe refused this.'),
        });

        expect(result.success).toBe(false);
        expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
    });
});
