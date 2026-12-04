/**
 * The reset's Save As question (owner, 2026-11-04): the name is required, and losing the changes is
 * its own answer, as in Create Datapack and the Datapacks screen's removal. Asked in the reset's
 * progress window when one is open, else in VS Code's dialogs.
 */

jest.mock('@/core/vscode/operationPrompt', () => ({
    askForDetailsDuringOperation: jest.fn(),
    modalIsAsking: jest.fn(),
}));

// The dialogs question goes through the plain-words door: its own fake records what it is handed.
const mockShowPlainWarning = jest.fn();
jest.mock('@/core/vscode/plainNotice', () => ({
    showPlainWarning: (...args: unknown[]) => mockShowPlainWarning(...args),
}));

import { plain } from '@/core/utils/plainText';
import { askForDetailsDuringOperation, modalIsAsking } from '@/core/vscode/operationPrompt';
import { askSaveAsNameWith } from '@/features/eds/services/reset/edsResetDatapack';

const mockedAsk = askForDetailsDuringOperation as jest.MockedFunction<typeof askForDetailsDuringOperation>;
const mockedInWindow = modalIsAsking as jest.MockedFunction<typeof modalIsAsking>;

const showInputBox = jest.fn();
const vscode = { window: { showInputBox } } as unknown as typeof import('vscode');
const asked = { sentence: plain('You changed 2 things since it was installed.') };

beforeEach(() => {
    jest.clearAllMocks();
});

describe('in the progress window', () => {
    beforeEach(() => mockedInWindow.mockReturnValue(true));

    it('asks the name, starting empty as Create Datapack\'s does, with both answers in the removal words', async () => {
        mockedAsk.mockResolvedValueOnce({ action: 'Save As New and Uninstall', values: { name: '  My Bodea ' } });

        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toStrictEqual({ saveAs: 'My Bodea' });
        expect(mockedAsk).toHaveBeenCalledWith({
            message: asked.sentence,
            fields: [{ id: 'name', label: 'Save Changes As', value: '' }],
            actions: ['Save As New and Uninstall', 'Uninstall Without Saving'],
        });
    });

    it('asks again when the name is empty, saying it is required', async () => {
        mockedAsk
            .mockResolvedValueOnce({ action: 'Save As New and Uninstall', values: { name: ' ' } })
            .mockResolvedValueOnce({ action: 'Save As New and Uninstall', values: { name: 'My Bodea' } });

        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toStrictEqual({ saveAs: 'My Bodea' });
        expect(mockedAsk.mock.calls[1][0].fields).toStrictEqual([{ id: 'name', label: 'Save Changes As', value: ' ', description: 'Datapack name is required' }]);
    });

    it('answers drop for Uninstall Without Saving, and nothing when closed', async () => {
        mockedAsk.mockResolvedValueOnce({ action: 'Uninstall Without Saving', values: {} }).mockResolvedValueOnce({ action: undefined, values: {} });

        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toBe('drop');
        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toBeUndefined();
    });
});

describe("in VS Code's dialogs, with no window", () => {
    beforeEach(() => mockedInWindow.mockReturnValue(false));

    it('asks which answer, then the name, which the box will not take empty', async () => {
        mockShowPlainWarning.mockResolvedValueOnce('Save As New and Uninstall');
        showInputBox.mockResolvedValueOnce('My Bodea');

        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toStrictEqual({ saveAs: 'My Bodea' });
        expect(mockShowPlainWarning).toHaveBeenCalledWith(asked.sentence, { modal: true }, 'Save As New and Uninstall', 'Uninstall Without Saving');
        const { validateInput } = showInputBox.mock.calls[0][0];
        expect(validateInput('  ')).toBe('Datapack name is required');
        expect(validateInput('My Bodea')).toBeUndefined();
        expect(mockedAsk).not.toHaveBeenCalled();
    });

    it('answers drop for Uninstall Without Saving without asking a name, and nothing when either is closed', async () => {
        mockShowPlainWarning.mockResolvedValueOnce('Uninstall Without Saving').mockResolvedValueOnce(undefined).mockResolvedValueOnce('Save As New and Uninstall');
        showInputBox.mockResolvedValueOnce(undefined);

        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toBe('drop');
        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toBeUndefined();
        await expect(askSaveAsNameWith(vscode)(asked)).resolves.toBeUndefined();
        expect(showInputBox).toHaveBeenCalledTimes(1);
    });
});
