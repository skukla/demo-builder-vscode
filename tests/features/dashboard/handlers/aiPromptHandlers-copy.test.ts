/**
 * aiPromptHandlers: copying a prompt's words.
 */

// The mock preamble lives in aiHandlers.testUtils, so it must be required BEFORE
// the module under test — hence this import first. The subjects then come from the
// module that DECLARES them, which is also what pairs this suite to that module in
// the mutation configs (tests/sop/mutation-config-pairing.test.ts).
import { createAiHandlerContext } from './aiHandlers.testUtils';
import { handleCopyAiPrompt } from '@/features/dashboard/handlers/aiPromptHandlers';
import { ErrorCode } from '@/types/errorCodes';

describe('aiPromptHandlers: copy', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('handleCopyAiPrompt', () => {
        it('writes the prompt body to the system clipboard and shows a confirmation toast', async () => {
            const vscode = jest.requireMock('vscode');
            const context = createAiHandlerContext();

            const result = await handleCopyAiPrompt(context, {
                prompt: 'Build a hero block',
                name: 'Hero Block Generator',
            });

            expect(vscode.env.clipboard.writeText).toHaveBeenCalledWith('Build a hero block');
            expect((vscode.window.setStatusBarMessage as jest.Mock).mock.calls[0][0]).toBe('✅ Prompt copied to clipboard');
            expect(result).toEqual({ success: true });
        });

        it('logs the prompt name only — never the prompt body', async () => {
            const context = createAiHandlerContext();
            const loggerInfo = context.logger.info as jest.Mock;

            await handleCopyAiPrompt(context, {
                prompt: 'SECRET_BODY_should_not_appear_in_logs',
                name: 'Hero Block Generator',
            });

            // The assertion is about WHAT reaches the log, not how it is worded: the
            // two checks below need a log line to have happened at all, and pinning
            // its prefix as well only fixes the wording in place.
            const logged = loggerInfo.mock.calls.map((c) => String(c[0])).join('\n');
            expect(logged).toContain('Hero Block Generator');
            expect(logged).not.toContain('SECRET_BODY_should_not_appear_in_logs');
        });

        it('rejects a payload with no prompt body and never touches the clipboard', async () => {
            const vscode = jest.requireMock('vscode');
            const context = createAiHandlerContext();

            const result = await handleCopyAiPrompt(context, {});

            expect(result).toEqual({
                success: false,
                error: 'Invalid prompt payload',
                code: ErrorCode.CONFIG_INVALID,
            });
            expect(vscode.env.clipboard.writeText).not.toHaveBeenCalled();
            expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
        });

        it('rejects an empty prompt body rather than clearing the clipboard', async () => {
            const vscode = jest.requireMock('vscode');
            const context = createAiHandlerContext();

            const result = await handleCopyAiPrompt(context, { prompt: '' });

            expect(result.success).toBe(false);
            expect(vscode.env.clipboard.writeText).not.toHaveBeenCalled();
        });

        it('rejects a missing payload entirely', async () => {
            // The kebab menu can invoke copy with nothing attached; reading
            // `payload.prompt` unguarded would throw out of the handler.
            const context = createAiHandlerContext();

            const result = await handleCopyAiPrompt(context);

            expect(result.success).toBe(false);
        });

        it('still copies and reports success when name is omitted', async () => {
            const vscode = jest.requireMock('vscode');
            const context = createAiHandlerContext();

            const result = await handleCopyAiPrompt(context, { prompt: 'Quick prompt' });

            expect(vscode.env.clipboard.writeText).toHaveBeenCalledWith('Quick prompt');
            expect(result).toEqual({ success: true });
        });
    });
});
