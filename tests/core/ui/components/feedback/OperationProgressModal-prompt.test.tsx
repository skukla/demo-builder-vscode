/**
 * The progress modal shows a question the work is paused on (PL-59, owner 2026-09-20).
 *
 * Republishing put this modal on screen saying "Checking requirements / Your DA.live
 * sign-in" while a notification asked for that sign-in. The question belongs here,
 * and these assertions are about what the modal RENDERS and what it posts back —
 * the extension half is `tests/core/vscode/operationPrompt.test.ts`.
 */

import { mockPostMessage } from '../../../../helpers/webviewClientMock';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { OperationProgressPayload } from '@/types/webviewPayloads';

jest.mock('@adobe/react-spectrum', () => ({
    DialogContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Flex: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    TextField: ({ label, type, value, onChange, description }: any) => (
        <label>
            {label}
            <input
                aria-label={label}
                type={type === 'password' ? 'password' : 'text'}
                value={value}
                onChange={(event) => onChange(event.target.value)}
            />
            {description ? <span data-testid={`${label}-description`}>{description}</span> : null}
        </label>
    ),
}));



// The real Modal, reduced to what these assertions read: its title and the title's status,
// its buttons and its dismiss affordance. Buttons carry their label, which is what a guard
// supplies.
jest.mock('@/core/ui/components/ui/Modal', () => ({
    Modal: ({ title, status, size, actionButtons = [], closeLabel, onClose, children }: any) => (
        <div role="dialog" aria-label={title} data-status={status} data-size={size}>
            {children}
            <button onClick={onClose}>{closeLabel}</button>
            {actionButtons.map((button: any) => (
                <button key={button.label} data-variant={button.variant} onClick={button.onPress}>
                    {button.label}
                </button>
            ))}
        </div>
    ),
}));

jest.mock('@/core/ui/components/feedback/LoadingDisplay', () => ({
    LoadingDisplay: ({ message }: { message: string }) => <div data-testid="loading">{message}</div>,
}));

let progress: OperationProgressPayload | null = null;
jest.mock('@/core/ui/hooks/useOperationProgress', () => ({
    useOperationProgress: () => progress,
}));

// The mocks hoist above this import; the component must bind to them, not the real ones.
import { OperationProgressModal } from '@/core/ui/components/feedback/OperationProgressModal';
import { plain } from '@/core/utils/plainText';

const OPERATION = {
    id: 'republish:bodea',
    title: 'Republishing Bodea',
    failureTitle: plain("Couldn't Republish Bodea"),
    successTitle: plain('Bodea Republished'),
    thing: 'Bodea',
    run: 1,
    resume: false,
};

function renderModal(): { onRetry: jest.Mock; onClose: jest.Mock } {
    const onRetry = jest.fn();
    const onClose = jest.fn();
    render(<OperationProgressModal operation={OPERATION} onRetry={onRetry} onClose={onClose} />);
    return { onRetry, onClose };
}

const user = (): ReturnType<typeof userEvent.setup> =>
    userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

beforeEach(() => {
    jest.clearAllMocks();
    progress = null;
});

// A question with buttons is the dialog's title, amber (dialog design rules, 2026-10-31).
it('asks the question as the title, in place of the spinner', () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        stage: 'Checking requirements',
        prompt: { message: 'Your DA.live session has expired.', actions: ['Sign In'] },
    };

    renderModal();

    expect(screen.getByRole('dialog', { name: 'Your DA.live session has expired.' })).toHaveAttribute('data-status', 'warning');
    expect(screen.queryByTestId('loading')).not.toBeInTheDocument();
});

it('offers each answer, the one that continues the work first', () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { message: 'Conflicts need your input.', actions: ['Continue', 'Cancel and Reset'] },
    };

    renderModal();

    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute(
        'data-variant',
        'accent',
    );
    expect(screen.getByRole('button', { name: 'Cancel and Reset' })).toHaveAttribute(
        'data-variant',
        'secondary',
    );
});

// A delete's question: its main answer is red, as the batch window's Delete (owner, 2026-11-05).
it('draws a destructive question\'s main answer red', () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { title: 'Delete Bodea?', message: 'Project files are removed from this machine.', actions: ['Delete'], destructive: true },
    };

    renderModal();

    expect(screen.getByRole('button', { name: 'Delete' })).toHaveAttribute('data-variant', 'negative');
});

// The Adobe sign-in guard asks "Sign In" / "Cancel", and the modal's own dismiss
// already says Cancel: the reset showed both, side by side (2026-10-23).
it('shows one Cancel when the question offers its own', () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { message: 'Your Adobe sign-in has expired.', actions: ['Sign In', 'Cancel'] },
    };

    renderModal();

    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
});

it('draws the answer that continues the work last, as every main button is', () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { message: 'Your DA.live session has expired.', actions: ['Sign In', 'Open DA.live'] },
    };

    renderModal();

    const labels = screen.getAllByRole('button').map((button) => button.textContent);
    expect(labels).toEqual(['Cancel', 'Open DA.live', 'Sign In']);
});

it('hands the chosen answer back to the work waiting on it', async () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { message: 'Your DA.live session has expired.', actions: ['Sign In'] },
    };
    const { onClose } = renderModal();

    await user().click(screen.getByRole('button', { name: 'Sign In' }));

    expect(mockPostMessage).toHaveBeenCalledWith('answerOperationPrompt', {
        id: OPERATION.id,
        answer: 'Sign In',
        // A question with no fields still carries the (empty) form values, so the
        // extension side reads one shape whatever it asked for.
        values: {},
    });
    // The work carries on and the modal goes back to narrating it, so answering is
    // not closing.
    expect(onClose).not.toHaveBeenCalled();
});

// Backgrounding an unanswered question would leave the work waiting with nothing
// left to answer it, so the dismiss affordance says Cancel and IS the answer.
it('cancels rather than backgrounding while it waits', async () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { message: 'Your DA.live session has expired.', actions: ['Sign In'] },
    };
    const { onClose } = renderModal();

    await user().click(screen.getByRole('button', { name: 'Cancel' }));

    expect(mockPostMessage).toHaveBeenCalledWith('answerOperationPrompt', {
        id: OPERATION.id,
        answer: undefined,
        values: {},
    });
    expect(mockPostMessage).not.toHaveBeenCalledWith('backgroundOperation', expect.anything());
    expect(onClose).toHaveBeenCalled();
});

// Owner walk, 2026-11-16: Skip for Now closed the window and sent the run to the background. A
// question's own dismiss answer is the close button, and pressing it answers and stays.
it('makes a dismiss answer the close button, once, and answering it keeps the window', async () => {
    progress = {
        id: OPERATION.id,
        state: 'running',
        prompt: { title: 'One Step', message: 'Set it, then Save.', actions: ['Open Admin', 'Skip for Now'], dismiss: 'Skip for Now', tone: 'info' },
    };
    const { onClose } = renderModal();

    expect(screen.getAllByRole('button', { name: 'Skip for Now' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await user().click(screen.getByRole('button', { name: 'Skip for Now' }));

    expect(mockPostMessage).toHaveBeenCalledWith('answerOperationPrompt', { id: OPERATION.id, answer: 'Skip for Now', values: {} });
    expect(onClose).not.toHaveBeenCalled();
});

it('still offers Run in Background when nothing is being asked', async () => {
    progress = { id: OPERATION.id, state: 'running', stage: 'Publishing pages' };
    renderModal();

    await user().click(screen.getByRole('button', { name: 'Run in Background' }));

    // It ends in the window's own result titles (rule 21).
    expect(mockPostMessage).toHaveBeenCalledWith('backgroundOperation', {
        id: OPERATION.id,
        title: OPERATION.title,
        doneTitle: plain('Bodea Republished'),
        failedTitle: plain("Couldn't Republish Bodea"),
    });
});

// The target under a short title, not inside a long one that wrapped (2026-10-28).
describe('an operation with a subject', () => {
    const WITH_SUBJECT = { ...OPERATION, title: 'Changing Destination', subject: 'Acme Test App 2, Production' };

    it('titles the modal short and shows the subject on its own line', () => {
        progress = { id: OPERATION.id, state: 'running', stage: 'Redeploying' };
        render(<OperationProgressModal operation={WITH_SUBJECT} onRetry={jest.fn()} onClose={jest.fn()} />);

        expect(screen.getByRole('dialog', { name: 'Changing Destination' })).toBeInTheDocument();
        expect(screen.getByText('Acme Test App 2, Production')).toBeInTheDocument();
    });

    it('names the subject in the background notification', async () => {
        progress = { id: OPERATION.id, state: 'running', stage: 'Redeploying' };
        render(<OperationProgressModal operation={WITH_SUBJECT} onRetry={jest.fn()} onClose={jest.fn()} />);

        await user().click(screen.getByRole('button', { name: 'Run in Background' }));

        expect(mockPostMessage).toHaveBeenCalledWith('backgroundOperation', {
            id: OPERATION.id,
            title: 'Changing Destination: Acme Test App 2, Production',
            doneTitle: plain('Bodea Republished'),
            failedTitle: plain("Couldn't Republish Bodea"),
        });
    });
});

describe('a question that needs something typed', () => {
    const SIGN_IN = {
        message: 'Sign In to DA.live.',
        actions: ['Sign In', 'Open DA.live'],
        fields: [
            { id: 'orgName', label: 'DA.live namespace', value: 'acme' },
            { id: 'token', label: 'Token', secret: true, description: 'That token was refused.' },
        ],
    };

    // A sign-in is a task of its own (owner, 2026-11-04): its heading takes the window, amber,
    // and the how is numbered steps over the fields, not one long sentence.
    it('gives a question with a heading the title, and draws its steps in order', () => {
        progress = {
            id: OPERATION.id,
            state: 'running',
            prompt: {
                ...SIGN_IN,
                title: 'Sign In to DA.live',
                message: 'Your DA.live session has expired.',
                steps: ['Open DA.live and run the bookmarklet.', 'Paste the token it copies.'],
            },
        };

        renderModal();

        const dialog = screen.getByRole('dialog', { name: 'Sign In to DA.live' });
        expect(dialog).toHaveAttribute('data-status', 'warning');
        expect(screen.getByText('Your DA.live session has expired.')).toBeInTheDocument();
        // The sentence and its steps are one group; the fields another (owner, 2026-11-04: flat
        // 16px gaps between every line read as noise).
        const text = screen.getByText('Your DA.live session has expired.').parentElement as HTMLElement;
        expect(text).toHaveClass('operation-question-text');
        expect(text.querySelector('ol')).not.toBeNull();
        const steps = screen.getAllByRole('listitem').map((item) => item.textContent);
        expect(steps).toEqual(['Open DA.live and run the bookmarklet.', 'Paste the token it copies.']);
        expect(screen.getByLabelText('Token')).toHaveAttribute('type', 'password');
    });

    it('renders the fields, masking the credential', () => {
        progress = { id: OPERATION.id, state: 'running', prompt: SIGN_IN };

        renderModal();

        expect(screen.getByText('Sign In to DA.live.')).toBeInTheDocument();
        expect(screen.getByLabelText('DA.live namespace')).toHaveValue('acme');
        expect(screen.getByLabelText('Token')).toHaveAttribute('type', 'password');
        expect(screen.getByTestId('Token-description')).toHaveTextContent('That token was refused.');
    });

    it('hands back what was typed with the action', async () => {
        progress = { id: OPERATION.id, state: 'running', prompt: SIGN_IN };
        renderModal();

        await user().type(screen.getByLabelText('Token'), 'eyJnew');
        await user().click(screen.getByRole('button', { name: 'Sign In' }));

        expect(mockPostMessage).toHaveBeenCalledWith('answerOperationPrompt', {
            id: OPERATION.id,
            answer: 'Sign In',
            values: { orgName: 'acme', token: 'eyJnew' },
        });
    });

    // Going to da.live must not cost what is already typed: the values ride along,
    // and the extension asks again with them.
    it('carries the values through the trip to da.live', async () => {
        progress = { id: OPERATION.id, state: 'running', prompt: SIGN_IN };
        renderModal();

        await user().click(screen.getByRole('button', { name: 'Open DA.live' }));

        expect(mockPostMessage).toHaveBeenCalledWith('answerOperationPrompt', {
            id: OPERATION.id,
            answer: 'Open DA.live',
            values: { orgName: 'acme', token: '' },
        });
    });
});

describe('the end of a run', () => {
    // It used to vanish the instant the run succeeded, so an operation the SC had
    // watched ended by saying nothing (owner, 2026-09-20).
    // Walk F195 (owner, 2026-11-17): every result waits for Close.
    // Walk F222 (owner, 2026-11-17): the title names the thing, with no icon; the outcome is under
    // the large mark in the body.
    it('shows the success and waits for Close', async () => {
        progress = { id: OPERATION.id, state: 'succeeded' };
        const { onClose } = renderModal();

        expect(screen.getByRole('dialog', { name: 'Bodea' })).not.toHaveAttribute('data-status');
        expect(document.querySelector('.result-mark')).toHaveAttribute('data-status', 'success');
        expect(screen.getByText('Republished')).toHaveClass('result-outcome');
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => {
            jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
        });

        expect(onClose).not.toHaveBeenCalled();
    });

    // An ending's outcome sits under the mark, and the sentence under it (walk F222).
    it("shows a success's note as the sentence under its outcome", () => {
        progress = { id: OPERATION.id, state: 'succeeded', note: plain('Added Demo Team Block Collection (9 blocks).') };
        renderModal();

        expect(document.querySelector('.result-mark')).toHaveAttribute('data-status', 'success');
        expect(screen.getByTestId('operation-end')).toHaveTextContent('Added Demo Team Block Collection (9 blocks).');
    });

    it("marks a failure red, with its reason under it", () => {
        progress = { id: OPERATION.id, state: 'failed', error: plain('Adobe refused this.') };
        renderModal();

        expect(screen.getByRole('dialog', { name: 'Bodea' })).not.toHaveAttribute('data-status');
        expect(document.querySelector('.result-mark')).toHaveAttribute('data-status', 'error');
        expect(screen.getByText("Couldn't Republish")).toHaveClass('result-outcome');
        expect(screen.getByTestId('operation-end')).toHaveTextContent('Adobe refused this.');
    });

    // A failure has a reason to read and a Retry to press, so it waits.
    it('leaves a failure on screen', async () => {
        progress = { id: OPERATION.id, state: 'failed', error: plain('Adobe refused this.') };
        const { onClose } = renderModal();

        await act(async () => {
            jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
        });

        expect(screen.getByRole('dialog', { name: 'Bodea' })).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });

    // Plan step-03 S1: a row with a problem keeps the window open, warning or not.
    it('waits to be read when a row ended with a problem and the run sent no warning', async () => {
        progress = {
            id: OPERATION.id,
            state: 'succeeded',
            rows: [{ kind: 'products', label: 'Products', status: 'warning', problem: { text: plain('3 products had no price'), failed: false } }],
        };
        const { onClose } = renderModal();

        await act(async () => {
            jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
        });

        expect(screen.getByText('3 products had no price')).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });

    // Neither ending has anything left to narrate, so neither offers the background.
    it('offers Close rather than Run in Background once it has ended', () => {
        progress = { id: OPERATION.id, state: 'succeeded' };
        renderModal();

        expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Run in Background' }),
        ).not.toBeInTheDocument();
    });
});

// A success with something left to do (AB-26x: an install that leaves demo setup steps)
// says what is left and offers it, and waits for the SC rather than closing by itself.
describe('a next step on success', () => {
    const NEXT = { message: 'Next: 2 setup steps in Commerce for the demo.', action: 'Open Demo Setup' };

    function renderWithNext(): { onClose: jest.Mock; onPress: jest.Mock } {
        const onClose = jest.fn();
        const onPress = jest.fn();
        render(
            <OperationProgressModal
                operation={OPERATION}
                onRetry={jest.fn()}
                onClose={onClose}
                next={{ ...NEXT, onPress }}
            />,
        );
        return { onClose, onPress };
    }

    it('says what is left under the success outcome, and offers it', () => {
        progress = { id: OPERATION.id, state: 'succeeded' };
        renderWithNext();

        expect(screen.getByRole('dialog', { name: 'Bodea' })).toBeInTheDocument();
        expect(screen.getByText(NEXT.message)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Open Demo Setup' })).toHaveAttribute('data-variant', 'accent');
    });

    it('waits for the SC instead of closing by itself', async () => {
        progress = { id: OPERATION.id, state: 'succeeded' };
        const { onClose } = renderWithNext();

        await act(async () => {
            jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
        });

        expect(onClose).not.toHaveBeenCalled();
    });

    it('closes, then starts the next step', async () => {
        progress = { id: OPERATION.id, state: 'succeeded' };
        const { onClose, onPress } = renderWithNext();

        await user().click(screen.getByRole('button', { name: 'Open Demo Setup' }));

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('is not offered while the work is still running', () => {
        progress = { id: OPERATION.id, state: 'running', stage: 'Deploying' };
        renderWithNext();

        expect(screen.queryByRole('button', { name: 'Open Demo Setup' })).not.toBeInTheDocument();
    });
});

// AB-74: a next step the RUN offered (`offer`), turned into a button by the screen. "Add
// another ERP" whose new ERP owns nothing offers "Assign products" this way.
describe('a next step the run offered', () => {
    const OFFER = {
        action: 'assign-erp-products' as const,
        id: 'erp-integration',
        erp: 'demo-erp-2',
        name: 'Accuform ERP',
        message: 'Next: Accuform ERP owns no products yet. Assign Products to it.',
    };

    it("shows the screen's button for it on success, and starts it after closing", async () => {
        progress = { id: OPERATION.id, state: 'succeeded', offer: OFFER };
        const onClose = jest.fn();
        const onPress = jest.fn();
        const offerStep = jest.fn(() => ({ message: OFFER.message, action: 'Assign Products', onPress }));
        render(<OperationProgressModal operation={OPERATION} onRetry={jest.fn()} onClose={onClose} offerStep={offerStep} />);

        expect(offerStep).toHaveBeenCalledWith(OFFER);
        expect(screen.getByText(OFFER.message)).toBeInTheDocument();
        await user().click(screen.getByRole('button', { name: 'Assign Products' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenCalledTimes(1);
    });

    // A Clear the store refused offers Clear Again: running it again unchanged would only be
    // refused again, so the offer takes Retry's place (owner, 2026-11-29).
    it("puts a failed run's offer in place of Retry, starting it after closing", async () => {
        const clearAgain = { action: 'clear-again' as const, window: 'clear' as const };
        progress = { id: OPERATION.id, state: 'failed', error: plain("The demo data wasn't cleared. Clear it again to finish."), offer: clearAgain };
        const onClose = jest.fn();
        const onRetry = jest.fn();
        const onPress = jest.fn();
        const offerStep = jest.fn(() => ({ action: 'Clear Again', onPress }));
        render(<OperationProgressModal operation={OPERATION} onRetry={onRetry} onClose={onClose} offerStep={offerStep} />);

        expect(offerStep).toHaveBeenCalledWith(clearAgain);
        expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Open Debug Logs' })).toBeInTheDocument();
        await user().click(screen.getByRole('button', { name: 'Clear Again' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenCalledTimes(1);
        expect(onRetry).not.toHaveBeenCalled();
    });

    it('CONTROL: keeps Retry on a failure that offered nothing', () => {
        progress = { id: OPERATION.id, state: 'failed', error: plain('The publish failed.') };

        renderModal();

        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });
});

// Owner, 2026-11-20, over walk F222's "a result keeps the run's size": a clean success, with no rows
// to keep and no list of changes, is a small window of its own; a result with a list to read, or a
// failure, keeps the run's window.
describe('how big its result is', () => {
    const size = (): string | null => screen.getByRole('dialog').getAttribute('data-size');

    it('ends a clean success small', () => {
        progress = { id: OPERATION.id, state: 'succeeded' };

        renderModal();

        expect(size()).toBe('S');
        expect(screen.getByText('Republished')).toHaveClass('result-outcome');
    });

    it('runs at the size of a list', () => {
        progress = { id: OPERATION.id, state: 'running', stage: 'Publishing pages' };

        renderModal();

        expect(size()).toBe('M');
    });

    it("CONTROL: keeps the run's window for a success whose rows have a problem to read", () => {
        progress = {
            id: OPERATION.id,
            state: 'succeeded',
            rows: [{ kind: 'pages', label: 'Pages', status: 'warning', problem: { text: plain('3 pages not published.'), failed: false } }],
        };

        renderModal();

        expect(size()).toBe('M');
    });

    it("CONTROL: keeps the run's window for a failure", () => {
        progress = { id: OPERATION.id, state: 'failed', error: plain('The publish failed.') };

        renderModal();

        expect(size()).toBe('M');
    });
});
