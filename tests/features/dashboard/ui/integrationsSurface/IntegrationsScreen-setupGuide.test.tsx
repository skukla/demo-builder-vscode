/**
 * IntegrationsScreen — the trip out of the setup guide and back (AB-82).
 *
 * A guide step whose run stops on a question closes the guide and hands the run to the
 * progress window, which the screen opens told the run has already begun. Closing that
 * window brings the SC back to the guide on the step they left.
 *
 * The guide itself has its own suites; here it is a stub that does what its hand-off
 * does (close, then `onAsk` with the run and the step on view), so this file pins only
 * what the SCREEN wires between the guide and the progress window.
 */

jest.mock('@/features/dashboard/ui/components/integrations/SetupGuideModal', () => ({
    SetupGuideModal: ({ model, startAt, onClose, onAsk }: any) =>
        model ? (
            <div data-testid="setup-guide" data-card={model.id} data-start-at={startAt ?? ''}>
                <button
                    onClick={() => {
                        onClose();
                        onAsk(mockAskedRun, 'step-2');
                    }}
                >
                    guide-ask
                </button>
            </div>
        ) : null,
}));

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';

import {
    DEPLOYED,
    IntegrationsScreen,
    captureHandlers,
    resetIntegrationsScreenMocks,
    settleStatus,
} from './IntegrationsScreen.testUtils';
import type { StartableOperation } from '@/core/ui/hooks/useOperationRunner';
import { plain } from '@/core/utils/plainText';
import type { AppBuilderComponentState } from '@/types/base';

/**
 * An integration with demo setup steps still open: its catalog entry (the bundled ERP
 * integration) declares them, and none is saved as done. Keyed `erp-sync`, the id the
 * adapter stub's `send-add` reports, so an Add can run on the same card.
 */
const WITH_OPEN_SETUP: AppBuilderComponentState = { ...DEPLOYED, catalogId: 'erp-integration' };
const COMPONENTS = { 'erp-sync': WITH_OPEN_SETUP };

/** The run the guide hands over: a step's apply that stopped on a question. */
const mockAskedRun: StartableOperation = {
    id: 'erp-sync',
    name: 'ERP Sync',
    message: 'applySetupStep',
    title: 'Applying the Demo Setup',
    thing: 'ERP Sync',
    failureTitle: plain("Couldn't Apply the Demo Setup"),
    successTitle: plain('Demo Setup Applied'),
};

beforeEach(() => {
    resetIntegrationsScreenMocks();
});

function renderScreen() {
    const handlers = captureHandlers();
    render(<IntegrationsScreen hasAdobeContext appBuilderComponents={COMPONENTS} />);
    settleStatus(handlers);
    return userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
}

async function askFromGuide() {
    const user = renderScreen();
    await user.click(screen.getByRole('button', { name: 'guide-erp-sync' }));
    expect(screen.getByTestId('setup-guide')).toHaveAttribute('data-start-at', '');
    await user.click(screen.getByRole('button', { name: 'guide-ask' }));
    return user;
}

async function addFromGrid() {
    const user = renderScreen();
    await user.click(screen.getByRole('button', { name: 'grid-add' }));
    await user.click(screen.getByRole('button', { name: 'send-add' }));
    return user;
}

describe('IntegrationsScreen — a guide step that stops on a question', () => {
    it('closes the guide and opens the progress window on the run, told it has begun', async () => {
        await askFromGuide();

        expect(screen.queryByTestId('setup-guide')).not.toBeInTheDocument();
        const modal = screen.getByTestId('operation-modal');
        expect(modal).toHaveAttribute('data-id', 'erp-sync');
        expect(modal).toHaveAttribute('data-resume', 'true');
    });

    it('offers no "Open Demo Setup" for the guide the SC is about to come back to', async () => {
        await askFromGuide();

        expect(screen.getByTestId('operation-modal')).toHaveAttribute('data-next', '');
    });

    it('closing the progress window comes back to the guide on the step left', async () => {
        const user = await askFromGuide();

        await user.click(screen.getByRole('button', { name: 'close-operation' }));

        expect(screen.queryByTestId('operation-modal')).not.toBeInTheDocument();
        expect(screen.getByTestId('setup-guide')).toHaveAttribute('data-card', 'erp-sync');
        expect(screen.getByTestId('setup-guide')).toHaveAttribute('data-start-at', 'step-2');
    });
});

describe('IntegrationsScreen — a progress window the guide did not open', () => {
    it('offers "Open Demo Setup" on a card with setup steps still open (the control)', async () => {
        await addFromGrid();

        expect(screen.getByTestId('operation-modal')).toHaveAttribute(
            'data-next',
            'Open Demo Setup'
        );
    });

    it('closes and opens no guide', async () => {
        const user = await addFromGrid();

        await user.click(screen.getByRole('button', { name: 'close-operation' }));

        expect(screen.queryByTestId('operation-modal')).not.toBeInTheDocument();
        expect(screen.queryByTestId('setup-guide')).not.toBeInTheDocument();
    });
});
