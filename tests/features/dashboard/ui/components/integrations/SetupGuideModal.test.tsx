/**
 * SetupGuideModal — an integration's demo setup steps, every step in view (AB-26x).
 *
 * Asserted by what it shows and the REQUESTS it sends: the steps are drawn from the card
 * model and change only when the extension saves and pushes them back, so a re-render with
 * a new model stands in for that push.
 */

import { mockRequest } from '../../../../../helpers/webviewClientMock';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import '@testing-library/jest-dom';

import type { IntegrationCardModel } from '@/features/dashboard/ui/components/integrations/integrationCardModel';
import { DONE_COPY, SetupGuideModal, setupNextStep } from './SetupGuideModal.testUtils';
import { NO_ANSWER } from '@/features/dashboard/ui/components/integrations/useSetupChecklist';
import type { SetupChecklistItem } from '@/types/appBuilderComponents';

const step = (overrides: Partial<SetupChecklistItem>): SetupChecklistItem => ({
    id: 'confirmed-status',
    title: 'Create the "Confirmed in ERP" order status',
    why: 'An order the ERP confirmed looks different in the Orders grid.',
    where: 'Stores > Settings > Order Status',
    state: 'open',
    checkable: false,
    ...overrides,
});

const THREE = [
    step({ id: 'a', title: 'Step A', label: 'A', state: 'done' }),
    step({ id: 'b', title: 'Step B', label: 'B' }),
    step({ id: 'c', title: 'Step C', checkable: true }),
];

/** A step as the catalog now describes it: the path, the values, the follow-up. */
const STRUCTURED = step({
    id: 'confirmed-status',
    label: 'Confirmed in ERP status',
    title: 'Create the "Confirmed in ERP" order status',
    path: ['Stores', 'Settings', 'Order Status'],
    enter: ['erp_confirmed', 'Confirmed in ERP'],
    then: 'Assign the status to the Pending state.',
});

const model = (items: SetupChecklistItem[]) =>
    ({
        id: 'erp-integration',
        name: 'Northwind ERP Integration',
        setupChecklist: items,
    }) as IntegrationCardModel;

/** Render the guide and let its sign-in ahead of the checks settle, as it does on open. */
async function renderGuide(
    items: SetupChecklistItem[] = THREE,
    props: { onClose?: () => void; onOpenAdmin?: () => Promise<unknown> } = {}
) {
    const rendered = render(
        <SetupGuideModal
            model={model(items)}
            onClose={props.onClose ?? jest.fn()}
            onOpenAdmin={props.onOpenAdmin ?? jest.fn().mockResolvedValue(undefined)}
        />
    );
    await act(async () => {});
    return rendered;
}

/** The guide's sign-in ahead of the checks, answered at once unless a test holds it. */
const PREPARED = { success: true, data: { ready: true } };

/** Answer check (and save) requests with `answer`; the sign-in ahead of them answers at once. */
function answerChecks(answer: (type: string, payload: unknown) => Promise<unknown>): void {
    mockRequest.mockImplementation((type: string, payload: unknown) =>
        type === 'prepareSetupChecks' ? Promise.resolve(PREPARED) : answer(type, payload),
    );
}

/** The check requests sent, without the sign-in ahead of them. */
const checkCalls = () => mockRequest.mock.calls.filter(([type]) => type === 'checkSetupSteps');

/** The detail pane: the one shown step. */
const shown = () => screen.getByTestId('setup-guide-step');
/** The step's status banner, in the house `InlineNotice`: its title, then one short sentence at most. */
const status = () => within(shown()).getByTestId('setup-guide-step-status');
// The icon mock renders its name as text; the banner's words follow it.
// The banner keeps a blank second line when a state has nothing to say (same height every state).
const says = () => status().textContent?.replace(/^DefaultIcon/u, '').replace(/\u00a0$/u, '');

beforeEach(() => {
    jest.clearAllMocks();
    answerChecks(async () => ({ success: true }));
});

describe('SetupGuideModal', () => {
    it('shows nothing when no guide is open', async () => {
        render(<SetupGuideModal model={null} onClose={jest.fn()} onOpenAdmin={jest.fn()} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('opens on the first step still to do, with what, where and why all in view', async () => {
        await renderGuide();
        expect(
            screen.getByRole('dialog', { name: 'Demo Setup: Northwind ERP Integration' })
        ).toBeInTheDocument();
        expect(within(shown()).getByRole('heading', { name: 'Step B' })).toBeInTheDocument();
        // No state word in the pane: the list marks done steps, the actions say the rest.
        expect(within(shown()).queryByText('To do')).not.toBeInTheDocument();
        expect(within(shown()).getByText('Stores > Settings > Order Status')).toBeInTheDocument();
        // The reason is one more labelled row, open, not a disclosure to click.
        expect(within(shown()).queryByText('Why this matters')).not.toBeInTheDocument();
        expect(within(shown()).getByText('Why')).toBeInTheDocument();
        expect(
            within(shown()).getByText(
                'An order the ERP confirmed looks different in the Orders grid.'
            )
        ).toBeInTheDocument();
        expect(screen.getAllByTestId('setup-guide-step')).toHaveLength(1);
    });

    it('opens past an optional step to the first one that must be done', async () => {
        await renderGuide([
            step({ id: 'a', title: 'Step A', state: 'done' }),
            step({ id: 'o', title: 'Step O', optional: true }),
            step({ id: 'b', title: 'Step B' }),
        ]);
        expect(within(shown()).getByRole('heading', { name: 'Step B' })).toBeInTheDocument();
    });

    it('labels an optional step Optional, and only that step', async () => {
        await renderGuide([step({ id: 'o', title: 'Step O', optional: true }), step({ id: 'b', title: 'Step B' })]);
        // The guide opens on Step B, the one every demo needs; it carries no label.
        expect(within(shown()).getByRole('heading', { name: 'Step B' })).toBeInTheDocument();
        expect(within(shown()).queryByTestId('badge')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: /Step O/ }));
        expect(within(shown()).getByTestId('badge')).toHaveTextContent('Optional');
    });

    it('lists every step by its short label with its state, and the list is the only progress', async () => {
        await renderGuide([...THREE, step({ id: 'd', title: 'Step D', state: 'dismissed' })]);
        const tabs = screen.getAllByRole('tab');
        // A label where the catalog gives one, the title where it does not.
        // The extension's done mark on the done step, a dash on the skipped one, nothing on an open one.
        const part = (tab: HTMLElement, cls: string) => tab.querySelector(cls)?.textContent;
        expect(tabs.map((tab) => part(tab, '.setup-guide-rail-title'))).toStrictEqual(['A', 'B', 'Step C', 'Step D']);
        const done = (tab: HTMLElement) => tab.querySelector('.setup-guide-rail-mark .text-positive') !== null;
        expect(tabs.map(done)).toStrictEqual([true, false, false, false]);
        expect(part(tabs[3], '.setup-guide-rail-mark')).toBe('–');
        expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('draws every step in one place so the pane is as tall as the tallest, showing only the chosen one', async () => {
        // A guide opening on a short step jumped when a taller one was chosen (2026-10-01).
        const { container } = await renderGuide();
        const panes = container.querySelectorAll('.setup-guide-panes > .setup-guide-step');
        expect(panes).toHaveLength(THREE.length);
        const hidden = Array.from(panes).filter((pane) => pane.classList.contains('setup-guide-step--hidden'));
        expect(hidden).toHaveLength(THREE.length - 1);
        // The hidden ones are out of the accessibility tree; one step answers to the test id.
        expect(hidden.every((pane) => pane.getAttribute('aria-hidden') === 'true')).toBe(true);
        expect(screen.getAllByTestId('setup-guide-step')).toHaveLength(1);
        expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toStrictEqual(['Step B']);
    });

    it('the list is the only navigation: no Back or Next, and any step is one click away', async () => {
        await renderGuide();
        expect(screen.queryByText('Back')).not.toBeInTheDocument();
        expect(screen.queryByText('Next')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: 'Step C' }));
        expect(within(shown()).getByRole('heading', { name: 'Step C' })).toBeInTheDocument();
    });

    it('draws the Admin path as breadcrumbs, the values as copyable pills, and the follow-up as one line', async () => {
        await renderGuide([STRUCTURED]);
        const pane = shown();
        expect(within(pane).getByLabelText('Stores > Settings > Order Status')).toBeInTheDocument();
        expect(within(pane).getAllByText(/^(Stores|Settings|Order Status)$/)).toHaveLength(3);
        expect(within(pane).getByText('erp_confirmed').closest('code')).toHaveClass(
            'copyable-text'
        );
        expect(within(pane).getByText('Confirmed in ERP').closest('code')).toHaveClass(
            'copyable-text'
        );
        expect(
            within(pane).getByText('Assign the status to the Pending state.')
        ).toBeInTheDocument();
        // The prose sentence is not repeated beside its structured form.
        expect(within(pane).queryByText(STRUCTURED.where)).not.toBeInTheDocument();
    });

    // A done step is a green Done banner saying how, never the check's sentence: that was noise
    // (owner, 2026-10-26: "reads horridly"). The how is what tells two done steps apart (2026-10-28).
    it('shows a passed check as a green Done banner saying the store has it, not the check\'s sentence', async () => {
        await renderGuide([
            step({
                id: 'c',
                title: 'Step C',
                checkable: true,
                state: 'done',
                note: '2 companies, each with its own catalog.',
                lastCheck: 'passed',
            }),
        ]);
        expect(says()).toBe(`Done${DONE_COPY.found}`);
        expect(status()).toHaveClass('inline-notice--success');
    });

    it('shows a failed check, and one that could not tell, as an amber banner with what it found', async () => {
        await renderGuide([
            step({ id: 'p', title: 'Step P', checkable: true, note: 'Payment on Account is off for the acme website.', lastCheck: 'failed' }),
            step({ id: 'q', title: 'Step Q', checkable: true, note: 'Could not check: Sign in to Adobe again.', lastCheck: 'unknown' }),
            step({ id: 'r', title: 'Step R', checkable: true, note: 'Could not check.', lastCheck: 'unknown' }),
        ]);
        expect(says()).toBe('Not set upPayment on Account is off for the acme website.');
        expect(status()).not.toHaveClass('inline-notice--info');
        fireEvent.click(screen.getByRole('tab', { name: 'Step Q' }));
        // The check's own "Could not check:" lead is not repeated beside the badge that says it.
        expect(says()).toBe("Couldn't checkSign in to Adobe again.");
        // With no cause to add, the banner's title says it all.
        fireEvent.click(screen.getByRole('tab', { name: 'Step R' }));
        expect(says()?.trim()).toBe("Couldn't check");
    });

    it('says only Not set up before a check has run, and Skipped on a skipped step', async () => {
        await renderGuide([
            step({ id: 'a', title: 'Step A', checkable: true }),
            step({ id: 'b', title: 'Step B', checkable: true, state: 'dismissed', note: 'x', lastCheck: 'failed' }),
        ]);
        expect(says()).toBe('Not set up');
        fireEvent.click(screen.getByRole('tab', { name: 'Step B' }));
        expect(says()).toBe('Skipped');
    });

    it('signs in to Commerce as it opens, ahead of any check', async () => {
        await renderGuide();
        expect(mockRequest).toHaveBeenCalledWith('prepareSetupChecks', { id: 'erp-integration' });
        expect(checkCalls()).toHaveLength(0);
    });

    // Live release test, 2026-10-22: the guide opened with every step unchecked and offered
    // Apply on steps the store already had, until the SC pressed Check all steps.
    it('checks every step never checked as it opens, one at a time, and leaves the checked ones', async () => {
        const items = [
            step({ id: 'a', title: 'Step A', checkable: true, checkState: 'unchecked' }),
            step({ id: 'b', title: 'Step B', checkable: true, checkState: 'passed', lastCheck: 'passed', state: 'done' }),
            step({ id: 'c', title: 'Step C', checkable: true, checkState: 'unchecked' }),
            step({ id: 'd', title: 'Step D', checkable: true, checkState: 'unchecked', state: 'dismissed' }),
            step({ id: 'e', title: 'Step E', checkState: 'unchecked' }),
        ];
        const pending: Array<(answer: unknown) => void> = [];
        answerChecks(() => new Promise((resolve) => pending.push(resolve)));
        await renderGuide(items);
        expect(checkCalls().map(([, payload]) => payload)).toStrictEqual([{ id: 'erp-integration', stepId: 'a' }]);
        expect(screen.getByRole('tab', { name: /Step A/ })).toHaveAttribute('aria-busy', 'true');
        await act(async () => pending[0]({ success: true, data: { items } }));
        await act(async () => pending[1]({ success: true, data: { items } }));
        expect(checkCalls().map(([, payload]) => (payload as { stepId: string }).stepId)).toStrictEqual(['a', 'c']);
    });

    it('checks on open once, not again when the pushed-back model redraws it', async () => {
        const items = [step({ id: 'a', title: 'Step A', checkable: true, checkState: 'unchecked' })];
        const { rerender } = await renderGuide(items);
        rerender(<SetupGuideModal model={model([...items])} onClose={jest.fn()} onOpenAdmin={jest.fn()} />);
        await act(async () => {});
        expect(checkCalls()).toHaveLength(1);
    });

    it('checks nothing on open when every step has a saved check', async () => {
        await renderGuide([step({ id: 'a', title: 'Step A', checkable: true, checkState: 'failed', lastCheck: 'failed' })]);
        expect(checkCalls()).toHaveLength(0);
    });

    // Waiting on the Commerce sign-in nothing else moves, so the button shows its own spinner;
    // once steps are checked, the list and the open step's banner show it (owner, 2026-10-31).
    it('shows the button busy while a run waits on the Commerce sign-in, then only disabled', async () => {
        let signedIn: (answer: unknown) => void = () => undefined;
        mockRequest.mockImplementation((type: string) =>
            type === 'prepareSetupChecks'
                ? new Promise((resolve) => (signedIn = resolve))
                : new Promise(() => undefined),
        );
        render(<SetupGuideModal model={model([step({ id: 'a', title: 'Step A', checkable: true })])} onClose={jest.fn()} onOpenAdmin={jest.fn()} />);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Check All Steps' }));
        });
        expect(screen.getByRole('button', { name: 'Check All Steps' })).toHaveAttribute('data-pending', 'true');
        await act(async () => signedIn(PREPARED));
        const button = screen.getByRole('button', { name: 'Check All Steps' });
        expect(button).toBeDisabled();
        expect(button).not.toHaveAttribute('data-pending');
    });

    it('closes from the dialog footer', async () => {
        const onClose = jest.fn();
        await renderGuide(THREE, { onClose });
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('marks the shown step done, by id, from the dialog footer', async () => {
        await renderGuide();
        // The footer holds the step's buttons after Close, the way every modal does.
        expect(
            screen.getAllByRole('button').slice(-3).map((button) => button.textContent)
        ).toStrictEqual(['Close', 'Mark as Done', 'Open Commerce Admin']);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Mark as Done' }));
        });
        expect(mockRequest).toHaveBeenCalledWith('setSetupStep', {
            id: 'erp-integration',
            stepId: 'b',
            state: 'done',
        });
    });

    it('skips the shown step, by id — a quiet link in the step, not a footer button', async () => {
        await renderGuide();
        expect(screen.queryByRole('button', { name: /Skip/ })).not.toBeInTheDocument();
        await act(async () => {
            fireEvent.click(within(shown()).getByRole('link', { name: 'Skip this step' }));
        });
        expect(mockRequest).toHaveBeenCalledWith('setSetupStep', {
            id: 'erp-integration',
            stepId: 'b',
            state: 'dismissed',
        });
    });

    it('marks a done step as not done, and offers only Open Commerce Admin beside Close', async () => {
        await renderGuide();
        fireEvent.click(screen.getByRole('tab', { name: 'A' }));
        expect(screen.queryByRole('button', { name: 'Mark as Done' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Open Commerce Admin' })).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(screen.getByRole('link', { name: 'Mark as not done' }));
        });
        expect(mockRequest).toHaveBeenCalledWith('setSetupStep', {
            id: 'erp-integration',
            stepId: 'a',
            state: 'open',
        });
    });

    it('a skipped step offers Undo skip, which reopens it', async () => {
        await renderGuide([step({ id: 'a', title: 'Step A', state: 'dismissed' })]);
        await act(async () => {
            fireEvent.click(within(shown()).getByRole('link', { name: 'Undo skip' }));
        });
        expect(mockRequest).toHaveBeenCalledWith('setSetupStep', { id: 'erp-integration', stepId: 'a', state: 'open' });
    });

    it('a step the check found set up has no link to take it back: the next check would redo it', async () => {
        await renderGuide([
            step({ id: 'a', title: 'Step A', checkable: true, state: 'done', note: 'Set.', lastCheck: 'passed' }),
        ]);
        // Positive control: the step and its badge rendered.
        expect(says()).toBe(`Done${DONE_COPY.found}`);
        expect(within(shown()).queryByRole('link')).not.toBeInTheDocument();
    });

    it('keeps Check All Steps at the footer\'s start, and offers no Mark as Done on a step Demo Builder can check', async () => {
        await renderGuide();
        // At the footer's start, under the list, with Apply all: it acts on the whole list, not the
        // shown step (2026-10-28), and in the body it was clipped by a long list (2026-11-03).
        expect(screen.getByRole('button', { name: 'Check All Steps' }).closest('[data-testid="modal-footer-start"]')).not.toBeNull();
        fireEvent.click(screen.getByRole('tab', { name: 'Step C' }));
        expect(screen.queryByRole('button', { name: 'Mark as Done' })).not.toBeInTheDocument();
    });

    it('checks the steps one at a time, showing which, then lands on the first still open', async () => {
        const checkable = [
            step({ id: 'a', title: 'Step A', checkable: true }),
            step({ id: 'b', title: 'Step B', checkable: true }),
            step({ id: 'c', title: 'Step C', checkable: true, state: 'dismissed' }),
            step({ id: 'd', title: 'Step D' }),
        ];
        const pending: Array<(answer: unknown) => void> = [];
        answerChecks(() => new Promise((resolve) => pending.push(resolve)));
        await renderGuide(checkable);
        fireEvent.click(screen.getByRole('button', { name: 'Check All Steps' }));

        // The first step is being checked: its mark is a spinner, the open step's banner shows the
        // spinner over its words, and the button only stops taking presses (no "Checking 1 of 2").
        expect(screen.getByRole('button', { name: 'Check All Steps' })).toBeDisabled();
        expect(screen.getByRole('tab', { name: /Step A/ })).toHaveAttribute('aria-busy', 'true');
        expect(screen.getByRole('progressbar', { name: 'Checking Step A' })).toBeInTheDocument();
        expect(within(shown()).getByTestId('setup-guide-step-status').parentElement).toHaveAttribute('aria-busy', 'true');
        expect(mockRequest).toHaveBeenLastCalledWith('checkSetupSteps', { id: 'erp-integration', stepId: 'a' });

        const afterA = checkable.map((item) => (item.id === 'a' ? { ...item, state: 'done' as const } : item));
        await act(async () => pending[0]({ success: true, data: { items: afterA } }));
        expect(screen.getByRole('tab', { name: /Step B/ })).toHaveAttribute('aria-busy', 'true');
        // A skipped step is not checked; a step with no check is not asked for.
        expect(mockRequest).toHaveBeenLastCalledWith('checkSetupSteps', { id: 'erp-integration', stepId: 'b' });

        await act(async () => pending[1]({ success: true, data: { items: afterA } }));
        expect(checkCalls()).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Check All Steps' })).toBeEnabled();
        // Step B is still open, so the guide lands there with its reason in view.
        expect(within(shown()).getByRole('heading', { name: 'Step B' })).toBeInTheDocument();
    });

    it('carries on past a step it cannot check, then names it in the house notice', async () => {
        // The guide's request limit ran out on step A (2026-10-01); B must still be checked.
        let asked = 0;
        answerChecks(async () => {
            asked += 1;
            if (asked === 1) throw new Error('Request timeout: checkSetupSteps');
            return { success: true, data: { items: [] } };
        });
        await renderGuide([
            step({ id: 'a', title: 'Step A', label: 'Price scope', checkable: true }),
            step({ id: 'b', title: 'Step B', checkable: true }),
        ]);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Check All Steps' }));
        });
        expect(checkCalls()).toHaveLength(2);
        const notice = await screen.findByTestId('setup-guide-notice');
        expect(notice).toHaveTextContent("Couldn't check this step.");
        expect(notice).toHaveTextContent(NO_ANSWER);
        // The person never reads the transport's own words.
        expect(notice).not.toHaveTextContent('Request timeout');
        expect(screen.getByRole('button', { name: 'Check All Steps' })).toBeEnabled();
    });

    it("passes on the extension's own sentence when it refuses a check", async () => {
        answerChecks(async () => ({ success: false, error: 'Adobe Sign-In Required.' }));
        await renderGuide([step({ id: 'a', title: 'Step A', checkable: true })]);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Check All Steps' }));
        });
        expect(await screen.findByTestId('setup-guide-notice')).toHaveTextContent(
            "Couldn't check this step. Adobe Sign-In Required.",
        );
        // A red problem line under the step it is about, where the SC is reading. It was a muted
        // note under the left list, which the SC could miss (owner, 2026-11-02).
        const notice = screen.getByTestId('setup-guide-notice');
        expect(notice).toHaveClass('dialog-problem', 'text-negative');
        expect(notice.closest('[data-testid="setup-guide-step"]')).not.toBeNull();
        // Control: the list column exists, so the null above is about where the notice sits.
        expect(document.querySelector('.guide-columns-list')).not.toBeNull();
        expect(notice.closest('.guide-columns-list')).toBeNull();
    });

    // Rules 13 and 14 (step-07 follow-up): every step holds one notice line's room at its end from
    // the first frame, so a notice arriving under a step's title never grows or scrolls the window.
    it("holds a notice line's room on every step until a notice takes it", async () => {
        answerChecks(async () => ({ success: false, error: 'Adobe Sign-In Required.' }));
        await renderGuide([step({ id: 'a', title: 'Step A', checkable: true }), step({ id: 'b', title: 'Step B' })]);
        const rooms = (): Element[] => Array.from(document.querySelectorAll('.setup-guide-step > .dialog-problem.modal-steps-ghost'));
        expect(rooms()).toHaveLength(2);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Check All Steps' }));
        });
        await screen.findByTestId('setup-guide-notice');

        // The shown step's notice took its room; the hidden step keeps its own.
        expect(rooms()).toHaveLength(1);
        expect(screen.getByTestId('setup-guide-step').querySelector('.modal-steps-ghost')).toBeNull();
    });

    it('says a failed check on its own step, and marks the others in the list', async () => {
        answerChecks(async (_type, payload) => ((payload as { stepId: string }).stepId === 'b'
            ? { success: false, error: 'Commerce did not answer.' }
            : { success: true, data: { items: [] } }));
        await renderGuide([
            step({ id: 'a', title: 'Step A', checkable: true }),
            step({ id: 'b', title: 'Step B', checkable: true }),
        ]);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Check All Steps' }));
        });

        // On step A, which is fine: nothing to read in the pane, and B's row says it failed.
        expect(screen.queryByTestId('setup-guide-notice')).toBeNull();
        const railB = screen.getByRole('tab', { name: 'Step B' });
        expect(railB.querySelector('[data-mark="failed"] .text-negative')).not.toBeNull();
        expect(screen.getByRole('tab', { name: 'Step A' }).querySelector('[data-mark="failed"]')).toBeNull();

        await act(async () => {
            fireEvent.click(railB);
        });
        expect(screen.getByTestId('setup-guide-notice')).toHaveTextContent("Couldn't check this step. Commerce did not answer.");
    });

    // Busy until the extension answers, once Chrome's private window is likely up (owner, 2026-10-31).
    it('opens Commerce Admin, the button busy until it has opened', async () => {
        let opened: () => void = () => undefined;
        const onOpenAdmin = jest.fn(() => new Promise<void>((resolve) => { opened = resolve; }));
        await renderGuide(THREE, { onOpenAdmin });
        fireEvent.click(screen.getByRole('button', { name: 'Open Commerce Admin' }));
        expect(onOpenAdmin).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Open Commerce Admin' })).toHaveAttribute('data-pending', 'true');

        await act(async () => opened());
        expect(screen.getByRole('button', { name: 'Open Commerce Admin' })).not.toHaveAttribute('data-pending');
    });

    it('stays on the step when the pushed-back model marks it done', async () => {
        const { rerender } = await renderGuide();
        const updated = THREE.map((item) =>
            item.id === 'b' ? { ...item, state: 'done' as const } : item
        );
        rerender(
            <SetupGuideModal model={model(updated)} onClose={jest.fn()} onOpenAdmin={jest.fn()} />
        );
        expect(within(shown()).getByRole('heading', { name: 'Step B' })).toBeInTheDocument();
        // The list now checks it off (the mark is decoration, so it is outside the tab's name).
        expect(screen.getByRole('tab', { name: 'B' }).querySelector('.text-positive')).not.toBeNull();
    });

    it('says why when the extension refuses', async () => {
        mockRequest.mockResolvedValue({ success: false, error: 'Adobe Sign-In Required.' });
        await renderGuide();
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Mark as Done' }));
        });
        const notice = await screen.findByTestId('setup-guide-notice');
        expect(notice).toHaveTextContent("Couldn't save the step");
        expect(notice).toHaveTextContent('Adobe Sign-In Required.');
        expect(notice).toHaveClass('dialog-problem', 'text-negative');
    });

    it('says a failed save on the step it was about, not on the next one the SC opens', async () => {
        mockRequest.mockResolvedValue({ success: false, error: 'Adobe Sign-In Required.' });
        await renderGuide(THREE);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Mark as Done' }));
        });
        await screen.findByTestId('setup-guide-notice');
        const others = screen.getAllByRole('tab').filter((tab) => tab.getAttribute('aria-selected') !== 'true');
        await act(async () => {
            fireEvent.click(others[0]);
        });
        expect(screen.queryByTestId('setup-guide-notice')).toBeNull();
    });

    it('words a save that got no answer for a person, not with the transport error', async () => {
        mockRequest.mockRejectedValue(new Error('Request timeout: setSetupStep'));
        await renderGuide();
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Mark as Done' }));
        });
        expect(await screen.findByTestId('setup-guide-notice')).toHaveTextContent(
            'No answer in time. Try again.',
        );
    });
});

describe('setupNextStep', () => {
    const cards = [
        { id: 'erp-integration', componentId: 'erp-integration', setupChecklist: THREE },
        { id: 'mesh', componentId: 'eds-accs-mesh' },
    ] as IntegrationCardModel[];

    // The button alone: a "Next: 2 setup steps …" sentence said the same (owner, 2026-10-26).
    it('offers the guide of the card the operation was for, as its button alone', async () => {
        const openGuide = jest.fn();
        const next = setupNextStep(cards, 'erp-integration', openGuide);

        expect(next).toStrictEqual({ action: 'Open Demo Setup', onPress: expect.any(Function) });
        next?.onPress();
        expect(openGuide).toHaveBeenCalledWith('erp-integration');
    });

    it('does not count an open optional step as left', async () => {
        const withOptional = [
            {
                ...cards[0],
                setupChecklist: [...THREE, step({ id: 'o', title: 'Step O', optional: true })],
            },
        ];
        expect(setupNextStep(withOptional, 'erp-integration', jest.fn())?.action).toBe('Open Demo Setup');
        const onlyOptional = [{ ...cards[0], setupChecklist: [step({ id: 'o', optional: true })] }];
        expect(setupNextStep(onlyOptional, 'erp-integration', jest.fn())).toBeUndefined();
    });

    it('offers nothing for a card with no steps left, or no operation', async () => {
        expect(setupNextStep(cards, 'eds-accs-mesh', jest.fn())).toBeUndefined();
        expect(setupNextStep(cards, undefined, jest.fn())).toBeUndefined();
        const done = [
            {
                ...cards[0],
                setupChecklist: THREE.map((item) => ({ ...item, state: 'done' as const })),
            },
        ];
        expect(setupNextStep(done, 'erp-integration', jest.fn())).toBeUndefined();
    });
});
