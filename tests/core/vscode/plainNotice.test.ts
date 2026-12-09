/**
 * The plain-words door for VS Code's error and warning pop-ups hands VS Code the same arguments a
 * direct call would: the message, the options when given, then the buttons.
 */

import * as vscode from 'vscode';
import { plain } from '@/core/utils/plainText';
import { showPlainError, showPlainWarning } from '@/core/vscode/plainNotice';

const showError = vscode.window.showErrorMessage as jest.Mock;
const showWarning = vscode.window.showWarningMessage as jest.Mock;

describe('the plain-words pop-ups', () => {
    beforeEach(() => {
        showError.mockReset();
        showWarning.mockReset();
    });

    it('hands an error and its buttons to VS Code, and answers the button pressed', async () => {
        showError.mockResolvedValue('Open Debug Logs');

        const pressed = await showPlainError(plain("Couldn't deploy."), 'Open Debug Logs', 'Retry');

        expect(showError).toHaveBeenCalledWith("Couldn't deploy.", 'Open Debug Logs', 'Retry');
        expect(pressed).toBe('Open Debug Logs');
    });

    it('passes a modal question with its detail line before the buttons', async () => {
        showWarning.mockResolvedValue(undefined);

        await showPlainWarning(plain('Remove it?'), { modal: true, detail: plain('Its workspace goes too.') }, 'Remove');

        expect(showWarning).toHaveBeenCalledWith(
            'Remove it?',
            { modal: true, detail: 'Its workspace goes too.' },
            'Remove',
        );
    });

    it('shows a warning with no buttons', async () => {
        showWarning.mockResolvedValue(undefined);

        await showPlainWarning(plain('The storefront is not current.'));

        expect(showWarning).toHaveBeenCalledWith('The storefront is not current.');
    });
});
