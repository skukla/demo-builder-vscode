/**
 * The dialog while it reads the org's Adobe APIs for the api-access stage: a wait with nothing else
 * on screen, and a failed read as its title and status icon rather than a big icon in the body. The
 * read itself is `useOrgApis.test.ts`.
 *
 * Shared preamble in AddIntegrationFlowModal.testUtils: import the SUT from there only.
 */

import { mockPostMessage } from '../../../../../helpers/webviewClientMock';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import {
    mockRequest,
    setPhases,
    APIS,
    COMMITTED_DEST,
    SIGNED_IN,
    renderFlowModal,
    click,
} from './AddIntegrationFlowModal.testUtils';

const RESERVED_IDS = new Set<string>();
const SIGNED_OUT_ANSWER = { success: false, error: 'Adobe Sign-In Required.', code: 'AUTH_REQUIRED' };
const FAILED_ANSWER = { success: false, error: 'Adobe API catalog unavailable.' };

function answerList(answer: unknown): void {
    mockRequest.mockImplementation(() =>
        answer instanceof Promise ? answer : Promise.resolve(answer),
    );
}

function footerButtons(): string[] {
    const footer = screen.getByRole('dialog').querySelector('.modal-footer-actions') as HTMLElement;
    return Array.from(footer.querySelectorAll('[role="button"]')).map((b) => b.textContent ?? '');
}

function renderEdit(onSignIn?: () => Promise<unknown>) {
    return renderFlowModal({
        mode: 'api-edit',
        initial: { ...SIGNED_IN, ...COMMITTED_DEST },
        reservedIds: RESERVED_IDS,
        onSignIn,
    });
}

/** The add journey as far as the api-access stage, by importing a repo. */
async function walkAddToApis(onSignIn?: () => Promise<unknown>) {
    const view = renderFlowModal({ initial: COMMITTED_DEST, reservedIds: RESERVED_IDS, onSignIn });
    await click(/Import Repository/);
    await click('Continue');
    fireEvent.change(screen.getByPlaceholderText('https://github.com/owner/repo'), {
        target: { value: 'https://github.com/acme/widget' },
    });
    await click('Continue');
    return view;
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRequest.mockReset();
    setPhases();
    answerList({ success: true, data: { apis: APIS } });
});

describe('AddIntegrationFlowModal — while it reads the APIs', () => {
    it('shows only the title, a spinner and Cancel: no destination line, no words, no Save', async () => {
        answerList(new Promise(() => {}));
        renderEdit();
        await act(async () => {});

        expect(screen.getByRole('heading', { name: 'Edit API Access' })).toBeInTheDocument();
        expect(screen.getByRole('dialog').querySelector('.modal-wait')).not.toBeNull();
        expect(screen.queryByText(/Loading Adobe APIs/)).not.toBeInTheDocument();
        expect(screen.queryByText('Demo Project')).not.toBeInTheDocument();
        expect(screen.queryByTestId('api-picker-stage')).not.toBeInTheDocument();
        expect(footerButtons()).toEqual(['Cancel']);
    });

    it('shows the destination line, the list and Save once it has read them', async () => {
        renderEdit();

        expect(await screen.findByTestId('api-picker-stage')).toBeInTheDocument();
        expect(screen.getByText('Demo Project')).toBeInTheDocument();
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Save']);
    });
});

describe('AddIntegrationFlowModal — a failed read of the APIs', () => {
    it('titles it with the red icon, says why, and offers Retry and not Save', async () => {
        answerList(FAILED_ANSWER);
        renderEdit();

        const title = await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });
        expect(title.innerHTML).toContain('text-negative');
        expect(screen.getByTestId('api-access-problem')).toHaveTextContent('Adobe API catalog unavailable.');
        expect(screen.queryByText('Demo Project')).not.toBeInTheDocument();
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Retry']);
    });

    it('reads again on Retry, back to the list', async () => {
        answerList(FAILED_ANSWER);
        renderEdit();
        await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });

        answerList({ success: true, data: { apis: APIS } });
        await click('Retry');

        expect(await screen.findByTestId('api-picker-stage')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Edit API Access' })).toBeInTheDocument();
    });

    // Picks are optional and change later in Manage APIs, so a failed read never stopped an add.
    it('still lets an add finish, with the main button last', async () => {
        answerList(FAILED_ANSWER);
        const { builder, onClose } = await walkAddToApis();

        await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Retry', 'Add Integration']);

        await click('Add Integration');
        await waitFor(() => expect(builder.onAddCustomAppBuilderComponent).toHaveBeenCalled());
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    // PL-106: Retry only while a retry can help; Fix with AI once it cannot.
    it('offers Fix with AI in Retry\'s place when the read says a retry cannot help', async () => {
        answerList({ ...FAILED_ANSWER, retryable: false });
        renderEdit();
        await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });

        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Fix with AI']);
        await click('Fix with AI');

        expect(mockPostMessage).toHaveBeenCalledWith('fixOperationWithAi', {
            failureTitle: "Couldn't Load Adobe APIs",
            reason: 'Adobe API catalog unavailable.',
        });
    });

    it('offers Fix with AI once two retries have not helped', async () => {
        answerList(FAILED_ANSWER);
        renderEdit();
        await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });

        await click('Retry');
        await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });
        await click('Retry');
        await screen.findByRole('heading', { name: "Couldn't Load Adobe APIs" });

        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Fix with AI']);
    });
});

describe('AddIntegrationFlowModal — signed out when it reads the APIs', () => {
    it('titles it amber and offers the sign-in, never a Retry and not Save', async () => {
        answerList(SIGNED_OUT_ANSWER);
        renderEdit(jest.fn().mockResolvedValue(undefined));

        const title = await screen.findByRole('heading', { name: 'Sign In to Adobe' });
        expect(title.innerHTML).toContain('text-notice');
        expect(screen.getByText(/Your Adobe session has ended/)).toBeInTheDocument();
        expect(screen.getByText('Adobe sign-in will open in your browser.')).toBeInTheDocument();
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Sign In with Adobe']);
    });

    it('reads again once the host sign-in finishes', async () => {
        answerList(SIGNED_OUT_ANSWER);
        const onSignIn = jest.fn().mockResolvedValue(undefined);
        renderEdit(onSignIn);
        await screen.findByRole('heading', { name: 'Sign In to Adobe' });

        answerList({ success: true, data: { apis: APIS } });
        await click('Sign In with Adobe');

        expect(onSignIn).toHaveBeenCalledTimes(1);
        expect(await screen.findByTestId('api-picker-stage')).toBeInTheDocument();
    });

    // Walk F248 (owner: tidy it): the window owns its sign-in, the one Sign In every screen sends,
    // so a host no longer passes its own copy of it.
    it('signs in by itself when the host passes nothing: the one Sign In, authenticate', async () => {
        answerList(SIGNED_OUT_ANSWER);
        renderEdit();

        await screen.findByRole('heading', { name: 'Sign In to Adobe' });
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Sign In with Adobe']);
        await click('Sign In with Adobe');
        expect(mockRequest).toHaveBeenCalledWith('authenticate');
    });

    it('puts the sign-in before the main button on an add', async () => {
        answerList(SIGNED_OUT_ANSWER);
        await walkAddToApis(jest.fn().mockResolvedValue(undefined));

        await screen.findByRole('heading', { name: 'Sign In to Adobe' });
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Sign In with Adobe', 'Add Integration']);
    });
});

// A destination stage's outcome reaches the dialog the same way, from a stage that has to stay
// mounted: the title and its status, what is left to read, Back and the stage's own action.
describe('AddIntegrationFlowModal — a destination stage that failed', () => {
    it('titles it in red and offers Retry in the footer, with no Continue', async () => {
        const retry = jest.fn();
        setPhases({ phase: 'failed', failedPhase: 'workspace', error: 'Adobe did not answer.', retry });
        renderFlowModal({ mode: 'destination', initial: SIGNED_IN, reservedIds: RESERVED_IDS });
        // The project is made in the create window (walk F286), so its setup fails there.
        await click('new-project');

        const title = screen.getByRole('heading', { name: 'Project Setup Failed' });
        expect(title.querySelector('.modal-status-icon .text-negative')).not.toBeNull();
        expect(screen.getByText('Adobe did not answer.')).toHaveClass('dialog-line');
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Retry']);

        await click('Retry');
        expect(retry).toHaveBeenCalledTimes(1);
    });

    it('CONTROL: goes back to the title and the journey\'s buttons once it passes', async () => {
        setPhases();
        renderFlowModal({ mode: 'destination', initial: SIGNED_IN, reservedIds: RESERVED_IDS });
        await act(async () => {});

        expect(screen.getByRole('heading', { name: 'Deployment Destination' })).toBeInTheDocument();
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Continue']);
    });
});

// The picker holds the read, so it stays mounted: the dialog takes the box it found and leaves only
// Cancel, as `Modal`'s own `waiting` would.
describe('AddIntegrationFlowModal — a destination list reading what it will show', () => {
    it('leaves only Cancel in the footer while it waits, and the journey\'s buttons after', async () => {
        setPhases();
        renderFlowModal({ mode: 'destination', initial: SIGNED_IN, reservedIds: RESERVED_IDS });
        await act(async () => {});

        await click('list-starts-waiting');
        expect(footerButtons()).toEqual(['Cancel']);
        expect(screen.getByRole('heading', { name: 'Deployment Destination' })).toBeInTheDocument();

        await click('list-stops-waiting');
        expect(footerButtons()).toEqual(['Back', 'Cancel', 'Continue']);
    });
});
