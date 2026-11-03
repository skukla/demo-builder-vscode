/**
 * WelcomeStep with added demos: their cards select like a brand and carry the
 * row (D2); a shipped brand clears it; the plus card opens the dialog.
 */

import { fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { addedDemoId, packageFromAddedDemo } from '@/features/components/services/storefrontResolver';
import { makeAddedDemo } from '../../../../helpers/demoPackageFixtures';
import { PACKAGES, STACKS, renderWelcome } from './WelcomeStep.testUtils';

jest.mock('@/core/ui/utils/vscode-api', () => ({
    webviewClient: { request: jest.fn() },
}));

import { webviewClient } from '@/core/ui/utils/vscode-api';
import { act } from '@testing-library/react';

const ROBIN = makeAddedDemo({ configDefaults: { ACCS_WEBSITE_CODE: 'isle5' } });
const ROBIN_CARD = packageFromAddedDemo(ROBIN, undefined);

describe('WelcomeStep — added demos', () => {
    it("selecting an added demo's card records its id and its row, with its own defaults", () => {
        const { updateState } = renderWelcome({ packages: [...PACKAGES, ROBIN_CARD], stacks: STACKS, addedDemos: [ROBIN] });

        fireEvent.click(screen.getByRole('button', { name: /^Isle5 by Robin:/ }));

        expect(updateState).toHaveBeenCalledWith(
            expect.objectContaining({
                selectedPackage: addedDemoId(ROBIN),
                demo: ROBIN,
                packageConfigDefaults: { ACCS_WEBSITE_CODE: 'isle5' },
                selectedStack: undefined,
            }),
        );
    });

    it('selecting a shipped brand afterwards clears the row', () => {
        const { updateState } = renderWelcome({
            packages: [...PACKAGES, ROBIN_CARD],
            stacks: STACKS,
            addedDemos: [ROBIN],
            state: { selectedPackage: addedDemoId(ROBIN), demo: ROBIN },
        });

        fireEvent.click(screen.getByRole('button', { name: /^CitiSignal:/ }));

        expect(updateState).toHaveBeenCalledWith(
            expect.objectContaining({ selectedPackage: 'citisignal', demo: undefined }),
        );
    });

    it('opens the Add a Demo Package dialog from the plus card', () => {
        renderWelcome({ packages: PACKAGES, stacks: STACKS });
        expect(screen.queryByRole('heading', { name: 'Add a Demo Package' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('add-demo-card'));

        expect(screen.getByRole('heading', { name: 'Add a Demo Package' })).toBeInTheDocument();
    });
});

describe('WelcomeStep — forgetting an added demo', () => {
    const request = webviewClient.request as jest.Mock;

    beforeEach(() => {
        request.mockReset();
    });

    it('asks the host to forget the demo by name and source', async () => {
        request.mockResolvedValue({ success: true, result: { forgotten: true } });
        renderWelcome({ packages: [...PACKAGES, ROBIN_CARD], stacks: STACKS, addedDemos: [ROBIN] });

        await act(async () => {
            screen.getByLabelText('More actions for Isle5 by Robin').click();
        });
        await act(async () => {
            screen.getByRole('menuitem', { name: 'Remove' }).click();
        });

        expect(request).toHaveBeenCalledWith('forget-added-demo', {
            name: 'Isle5 by Robin',
            source: { owner: 'robin', repo: 'isle5-demo' },
        });
    });

    it('deselects a forgotten demo that was the selection, row included; leaves a cancelled one alone', async () => {
        request.mockResolvedValueOnce({ success: true, result: { forgotten: false } });
        const { updateState } = renderWelcome({
            packages: [...PACKAGES, ROBIN_CARD],
            stacks: STACKS,
            addedDemos: [ROBIN],
            state: { selectedPackage: addedDemoId(ROBIN), demo: ROBIN },
        });
        updateState.mockClear();

        await act(async () => {
            screen.getByLabelText('More actions for Isle5 by Robin').click();
        });
        await act(async () => {
            screen.getByRole('menuitem', { name: 'Remove' }).click();
        });
        expect(updateState).not.toHaveBeenCalled();

        request.mockResolvedValueOnce({ success: true, result: { forgotten: true } });
        await act(async () => {
            screen.getByLabelText('More actions for Isle5 by Robin').click();
        });
        await act(async () => {
            screen.getByRole('menuitem', { name: 'Remove' }).click();
        });
        expect(updateState).toHaveBeenCalledWith({ selectedPackage: undefined, demo: undefined });
    });
});

describe('WelcomeStep — editing an added demo', () => {
    const request = webviewClient.request as jest.Mock;

    beforeEach(() => {
        request.mockReset();
    });

    async function openEdit(): Promise<void> {
        await act(async () => {
            screen.getByLabelText('More actions for Isle5 by Robin').click();
        });
        await act(async () => {
            screen.getByRole('menuitem', { name: 'Edit' }).click();
        });
    }

    it('opens Edit Demo Package with the name and description filled in, and saves both by the demo\'s repository', async () => {
        const described = { ...ROBIN, description: 'Old words' };
        const edited = { ...described, name: 'Isle5 luxury', description: 'New words' };
        request.mockResolvedValue({ success: true, result: { demo: edited } });
        const { updateState } = renderWelcome({
            packages: [...PACKAGES, packageFromAddedDemo(described, undefined)],
            stacks: STACKS,
            addedDemos: [described],
            state: { selectedPackage: addedDemoId(described), demo: described },
        });
        updateState.mockClear();

        await openEdit();
        expect(screen.getByRole('heading', { name: 'Edit Demo Package' })).toBeInTheDocument();
        const name = screen.getByLabelText('Demo Name', { selector: 'input' }) as HTMLInputElement;
        const description = screen.getByLabelText('Description', { selector: 'textarea' }) as HTMLTextAreaElement;
        expect(name.value).toBe('Isle5 by Robin');
        expect(description.value).toBe('Old words');
        // Where the card reads from, in a plain read-only field (owner, 2026-09-15): a new
        // repository is re-added through Add a demo package, which reads it.
        const repository = screen.getByLabelText(/^GitHub Repository/, { selector: 'input' }) as HTMLInputElement;
        expect(repository.value).toBe('https://github.com/robin/isle5-demo');
        expect(repository).toHaveAttribute('readonly');
        expect(screen.getByText('To use a different repository, remove this demo package and add it again.')).toBeInTheDocument();
        expect(screen.queryByText('Package Details')).not.toBeInTheDocument();

        fireEvent.change(name, { target: { value: 'Isle5 luxury' } });
        fireEvent.change(description, { target: { value: 'New words' } });
        await act(async () => {
            screen.getByRole('button', { name: 'Save' }).click();
        });

        expect(request).toHaveBeenCalledWith('edit-added-demo', {
            source: { owner: 'robin', repo: 'isle5-demo' },
            name: 'Isle5 luxury',
            description: 'New words',
        });
        // The selected card's row follows, so the Build summary shows the new name.
        expect(updateState).toHaveBeenCalledWith({ demo: edited });
        expect(screen.queryByRole('heading', { name: 'Edit Demo Package' })).not.toBeInTheDocument();
    });

    it('will not save a blank name, and keeps the dialog open with the refusal when the host says no', async () => {
        request.mockResolvedValue({ success: false, error: 'robin/isle5-demo is not on your Welcome step.' });
        renderWelcome({ packages: [...PACKAGES, ROBIN_CARD], stacks: STACKS, addedDemos: [ROBIN] });

        await openEdit();
        const name = screen.getByLabelText('Demo Name', { selector: 'input' });
        fireEvent.change(name, { target: { value: '   ' } });
        expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');

        fireEvent.change(name, { target: { value: 'Isle5' } });
        await act(async () => {
            screen.getByRole('button', { name: 'Save' }).click();
        });

        expect(screen.getByTestId('edit-demo-error')).toHaveTextContent('robin/isle5-demo is not on your Welcome step.');
        expect(screen.getByRole('heading', { name: "Couldn't Save the Changes" })).toBeInTheDocument();
        expect(screen.getByLabelText('Demo Name', { selector: 'input' })).toHaveValue('Isle5');
    });
});
