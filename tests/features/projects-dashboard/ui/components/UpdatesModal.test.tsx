/**
 * UpdatesModal — what the SC sees in Check for Updates on the projects list (PL-80):
 * the rows under their headings, which are ticked and which are locked, the Apply count,
 * and then the run, row by row. Checking and "up to date" are the notification's, not
 * this window's. The controls are handed in, so each view is driven directly.
 */

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { ActionButton } from '@/core/ui/components/ui/Modal';
import { ruleFor } from '../../../../helpers/cssRules';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { PendingUpdateRow } from '@/types/pendingUpdates';

jest.mock('@/core/ui/components/ui/Modal', () => ({
    Modal: ({
        title,
        status,
        size,
        actionButtons = [],
        onClose,
        closeLabel,
        hideClose,
        lockHeight,
        children,
    }: {
        title: string;
        status?: string;
        size?: string;
        actionButtons?: ActionButton[];
        onClose: () => void;
        closeLabel?: string;
        hideClose?: boolean;
        lockHeight?: boolean;
        children: React.ReactNode;
    }) => (
        // `data-locked`: the layouts' hold on the height a window opens at (rule 14).
        <div role="dialog" aria-label={title} data-size={size} data-status={status} data-locked={lockHeight ? 'true' : undefined}>
            {children}
            {!hideClose && <button onClick={onClose}>{closeLabel ?? 'Close'}</button>}
            {actionButtons.map((b) => (
                <button
                    key={b.label}
                    onClick={b.onPress}
                    disabled={b.isDisabled}
                    aria-busy={b.isPending ? 'true' : undefined}
                    data-size-labels={b.sizeLabels?.join('|')}
                >
                    {b.label}
                </button>
            ))}
        </div>
    ),
}));

// Below the mock on purpose: it must register before the component binds to Modal.
import { UpdatesModal } from '@/features/projects-dashboard/ui/components/UpdatesModal';
import { groupStatusOf } from '@/features/projects-dashboard/ui/components/UpdatesRunView';
import type {
    RowStatuses,
    UpdatesModalControls,
    UpdatesView,
} from '@/features/projects-dashboard/ui/hooks/useUpdatesModal';
import type { OperationProgressPayload } from '@/types/webviewPayloads';
import { plain } from '@/core/utils/plainText';
import { rowFixFake } from './rowFixFake';

const ROWS: PendingUpdateRow[] = [
    {
        id: 'extension',
        kind: 'extension',
        group: { key: 'extension', title: 'Demo Builder' },
        label: 'Demo Builder extension',
        detail: '1.0.0 → 1.1.0',
        ticked: true,
    },
    {
        id: 'blockLibrary:0',
        kind: 'blockLibrary',
        group: { key: '/p/tailspin', title: 'Tailspin', detail: 'org-e/tailspin' },
        label: 'Demo Builder Blocks',
        detail: 'Newer version',
        ticked: true,
    },
    {
        id: 'integration:0',
        kind: 'integration',
        group: { key: '/p/tailspin', title: 'Tailspin', detail: 'org-e/tailspin' },
        label: 'ERP Integration and Tailspin ERP',
        detail: 'update available',
        ticked: false,
        lockedReason: plain('This project uses a different Adobe organization'),
    },
];

/** Four updates in three groups, Bodea's last. */
const MANY: PendingUpdateRow[] = [
    ...ROWS,
    {
        id: 'blockLibrary:1',
        kind: 'blockLibrary',
        group: { key: '/p/bodea', title: 'Bodea' },
        label: 'Bodea Blocks',
        detail: 'Newer version',
        ticked: true,
    },
];

function controls(view: UpdatesView, ticked: string[] = []): jest.Mocked<UpdatesModalControls> {
    return {
        view,
        ticked: new Set(ticked),
        toggle: jest.fn(),
        toggleGroup: jest.fn(),
        apply: jest.fn(),
        close: jest.fn(),
        statuses: {},
        progress: null,
        answer: jest.fn(),
        onTyped: jest.fn(),
        remaining: 0,
        back: jest.fn(),
        rechecking: false,
        rowFix: rowFixFake(),
    };
}

/** The run of the two open rows: where each is, and where the run is. */
function running(statuses: RowStatuses, progress: Partial<OperationProgressPayload> = {}): jest.Mocked<UpdatesModalControls> {
    return {
        ...controls({ phase: 'applying', rows: [ROWS[0], ROWS[1]] }),
        statuses,
        progress: { id: 'updates', state: 'running', ...progress },
    };
}

const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

describe('UpdatesModal', () => {
    it('renders nothing while closed', () => {
        render(<UpdatesModal controls={controls({ phase: 'closed' })} />);

        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('lists the rows under their headings, ticked as the check said, the locked one unticked with its reason', () => {
        render(<UpdatesModal controls={controls({ phase: 'list', rows: ROWS }, ['extension', 'blockLibrary:0'])} />);

        expect(screen.getByText('Demo Builder')).toBeInTheDocument();
        expect(screen.getByText('Tailspin')).toBeInTheDocument();
        // The Apply header (every open row ticked), then each row: Demo Builder's, Tailspin's two.
        const boxes = screen.getAllByRole('checkbox', { hidden: true });
        expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([true, true, true, false]);
        expect(boxes.map((b) => (b as HTMLInputElement).disabled)).toEqual([false, false, false, true]);
        expect(screen.getByText('This project uses a different Adobe organization')).toBeInTheDocument();
        expect(screen.getByText('Newer version')).toBeInTheDocument();
    });

    it('counts the ticked rows on Apply, and ticks one through the controls', async () => {
        const c = controls({ phase: 'list', rows: MANY }, ['extension', 'blockLibrary:0']);
        render(<UpdatesModal controls={c} />);

        // The Apply header, then the rows: Demo Builder's, then Tailspin's first.
        await user().click(screen.getAllByRole('checkbox')[2]);
        await user().click(screen.getByRole('button', { name: 'Apply 2 Updates' }));

        expect(c.toggle).toHaveBeenCalledWith('blockLibrary:0');
        expect(c.apply).toHaveBeenCalledTimes(1);
    });

    it('disables Apply when nothing is ticked', () => {
        render(<UpdatesModal controls={controls({ phase: 'list', rows: ROWS })} />);

        // No number with nothing ticked: "Apply 0 Updates" read as a broken count (2026-11-03).
        expect(screen.getByRole('button', { name: 'Apply Updates' })).toBeDisabled();
    });

    // Ticking a row changed the label's width and moved Close (owner, 2026-11-04).
    it('hands Apply every label it can show, so ticking moves nothing', () => {
        render(<UpdatesModal controls={controls({ phase: 'list', rows: ROWS })} />);

        const unlocked = ROWS.filter((r) => !r.lockedReason).length;
        const apply = screen.getByRole('button', { name: 'Apply Updates' });
        expect(apply).toHaveAttribute('data-size-labels', `Apply 1 Update|Apply ${unlocked} Updates`);
    });

    // Each ticked row as the Prerequisites step draws its checks (owner, 2026-10-21).
    it('shows the run row by row: no checkboxes, the running row saying what it is doing', () => {
        const c = running(
            { extension: { id: 'extension', state: 'done' }, 'blockLibrary:0': { id: 'blockLibrary:0', state: 'running' } },
            { stage: 'Updating add-ons', step: 'Demo Builder Blocks in Tailspin' },
        );
        const { container } = render(<UpdatesModal controls={c} />);

        expect(screen.getByRole('dialog', { name: 'Applying Updates' })).not.toHaveAttribute('data-status');
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(screen.getByText('Updating add-ons')).toBeInTheDocument();
        expect(screen.queryByText('Demo Builder Blocks in Tailspin')).toBeNull();
        expect(screen.getByText('1.0.0 → 1.1.0')).toBeInTheDocument();
        expect(Array.from(container.querySelectorAll('.work-row')).map((r) => r.getAttribute('data-state'))).toEqual([
            'done',
            'running',
        ]);
        expect(screen.getByRole('button', { name: 'Run in Background' })).toBeInTheDocument();
    });

    it('says under a row why it did not apply, and titles the end by it', () => {
        const c = running(
            {
                extension: { id: 'extension', state: 'done' },
                'blockLibrary:0': { id: 'blockLibrary:0', state: 'failed', message: plain('Demo Builder Blocks: rate limited') },
            },
            { state: 'succeeded', warning: plain('1 update did not apply.') },
        );
        render(<UpdatesModal controls={c} />);

        expect(screen.getByText('Demo Builder Blocks: rate limited')).toHaveClass('work-row-why');
        // The run ends in place, as Prerequisites does (owner, 2026-11-19): the outcome is the title.
        expect(screen.getByRole('dialog', { name: "Some Updates Didn't Apply" })).toHaveAttribute('data-status', 'warning');
        expect(document.querySelector('.result-mark')).toBeNull();
        expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    });

    // Decisions Phase 1b (J1-3d build item): a warning's note is orange, as the dialog rules say;
    // it was grey.
    it("says why a row was left alone in the warning's orange, not a failure's red", () => {
        const c = running(
            { 'blockLibrary:0': { id: 'blockLibrary:0', state: 'skipped', message: plain('Not updated — your blocks were kept.') } },
            { state: 'succeeded', warning: plain('1 update did not apply.') },
        );
        render(<UpdatesModal controls={c} />);

        expect(screen.getByText('Not updated — your blocks were kept.')).toHaveClass('dialog-problem', 'text-notice');
        expect(screen.getByText('Not updated — your blocks were kept.')).not.toHaveClass('work-row-why');
    });

    it('ends a run where everything applied on "Applied", a note under its row', () => {
        const c = running(
            {
                extension: { id: 'extension', state: 'done' },
                'blockLibrary:0': { id: 'blockLibrary:0', state: 'done', message: plain('One block left out.') },
            },
            { state: 'succeeded' },
        );
        render(<UpdatesModal controls={c} />);

        expect(screen.getByRole('dialog', { name: 'Updates Applied' })).toHaveAttribute('data-status', 'success');
        expect(screen.getByText('One block left out.')).toHaveClass('work-row-note');
    });

    // EDS-56, 2026-10-30: the row the SC's AI was fixing turns done when the AI finishes,
    // after the run ended with "1 update did not apply"; the title follows the rows.
    it('ends the run on "Applied" once a row that did not apply is done after all', () => {
        const c = running(
            {
                extension: { id: 'extension', state: 'done' },
                'blockLibrary:0': { id: 'blockLibrary:0', state: 'done', message: plain('Updated by your AI.') },
            },
            { state: 'succeeded', warning: plain('1 update did not apply.') },
        );
        render(<UpdatesModal controls={c} />);

        expect(screen.getByRole('dialog', { name: 'Updates Applied' })).toHaveAttribute('data-status', 'success');
        expect(screen.getByText('Updated by your AI.')).toHaveClass('work-row-note');
    });

    it('says why a run failed outright, and offers the logs', () => {
        const c = running({}, { state: 'failed', error: plain('This list of updates is out of date. Check for updates again.') });
        render(<UpdatesModal controls={c} />);

        expect(screen.getByRole('dialog', { name: "Couldn't Apply the Updates" })).toHaveAttribute('data-status', 'error');
        expect(screen.getByText('This list of updates is out of date. Check for updates again.')).toHaveClass('dialog-line');
        expect(screen.getByRole('button', { name: 'Open Debug Logs' })).toBeInTheDocument();
    });

    it('says a failed run\'s reason once when a row already says it', () => {
        const c = running(
            { extension: { id: 'extension', state: 'failed', message: plain('The download failed.') } },
            { state: 'failed', error: plain('The download failed.') },
        );
        render(<UpdatesModal controls={c} />);

        expect(screen.getAllByText('The download failed.')).toHaveLength(1);
    });

    it('keeps a failed run\'s reason above the list when no row says the same', () => {
        const c = running(
            { extension: { id: 'extension', state: 'failed', message: plain('The download failed.') } },
            { state: 'failed', error: plain('The run stopped.') },
        );
        const { container } = render(<UpdatesModal controls={c} />);

        // Above the list, which stays where it was.
        const reason = screen.getByText('The run stopped.');
        expect(reason).toHaveClass('dialog-line');
        const list = container.querySelector('.updates-group-list') as HTMLElement;
        expect(reason.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    // A question is asked under the row it is about, the list still in view (owner,
    // 2026-10-21); its answers are the only buttons, since a dismiss would repeat one.
    it('asks a question under the row asking it, its answers the only buttons', async () => {
        const prompt = { message: '"Replace Blocks" puts in the new versions.', actions: ['Replace Blocks', 'Keep My Blocks'] };
        const c = running({ 'blockLibrary:0': { id: 'blockLibrary:0', state: 'running' } }, { prompt, step: 'Lib A' });
        const { container } = render(<UpdatesModal controls={c} />);

        const row = container.querySelector('.work-row[data-state="running"]') as HTMLElement;
        expect(row).toHaveTextContent('Demo Builder Blocks');
        expect(row.querySelector('.updates-run-question')).toHaveTextContent('"Replace Blocks" puts in the new versions.');
        expect(screen.getByText('Demo Builder extension')).toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: 'Applying Updates' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /cancel|close|run in background/i })).toBeNull();
        await user().click(screen.getByRole('button', { name: 'Keep My Blocks' }));

        expect(c.answer).toHaveBeenCalledWith('Keep My Blocks');
    });

    // A sign-in is a task about no one row (owner, 2026-11-04, layout A): it takes the window,
    // and Cancel is its way out, answering it and keeping the window for the rest.
    it('gives a sign-in the window: its heading, amber, and Cancel', async () => {
        const prompt = {
            title: 'Sign In to DA.live',
            message: 'Your DA.live session has expired.',
            steps: ['Open DA.live and run the bookmarklet.', 'Paste the token it copies.'],
            actions: ['Sign In', 'Open DA.live'],
            fields: [{ id: 'token', label: 'Token', secret: true }],
        };
        const c = running({ 'blockLibrary:0': { id: 'blockLibrary:0', state: 'running' } }, { prompt });
        const { container } = render(<UpdatesModal controls={c} />);

        expect(screen.getByRole('dialog', { name: 'Sign In to DA.live' })).toHaveAttribute('data-status', 'warning');
        expect(container.querySelector('.work-row')).toBeNull();
        expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel', 'Open DA.live', 'Sign In']);
        await user().click(screen.getByRole('button', { name: 'Cancel' }));

        expect(c.answer).toHaveBeenCalledWith(undefined);
        expect(c.close).not.toHaveBeenCalled();
    });

    // A prompt names its main answer first; a dialog's main button goes last.
    it('puts the main answer of a question last, whatever the prompt lists first', () => {
        const prompt = { message: 'Three ways on.', actions: ['Main', 'Second', 'Third'] };
        const c = running({ 'blockLibrary:0': { id: 'blockLibrary:0', state: 'running' } }, { prompt });
        render(<UpdatesModal controls={c} />);

        expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Second', 'Third', 'Main']);
    });

    it('asks a question no row is running for above the list', () => {
        const prompt = { message: 'Bodea is running. Stop it to update it?', actions: ['Stop and Update', 'Skip'] };
        const c = running({}, { prompt });
        const { container } = render(<UpdatesModal controls={c} />);

        const list = container.querySelector('.updates-group-list') as HTMLElement;
        expect(list.firstElementChild).toHaveClass('updates-run-question');
        expect(list.firstElementChild).toHaveTextContent('Bodea is running. Stop it to update it?');
        expect(screen.getByText('Demo Builder Blocks')).toBeInTheDocument();
    });

    // After a project's updates, its local copy is brought up to GitHub: one more step
    // in its panel that keeps its outcome (owner, 2026-10-21: a stage line vanished).
    // The local copy is the last step of the update it follows, not a row of its own (owner,
    // 2026-11-19): the update's row runs again for it, its bar saying the step.
    it('brings the local copy up to date as the last step of its update, not a row of its own', () => {
        const c = running({
            'blockLibrary:0': { id: 'blockLibrary:0', state: 'done' },
            'localCopy:/p/tailspin': { id: 'localCopy:/p/tailspin', state: 'running' },
        });
        const { container } = render(<UpdatesModal controls={c} />);

        const tailspin = Array.from(container.querySelectorAll('.updates-group')).find((p) =>
            p.textContent?.includes('Tailspin'),
        ) as HTMLElement;
        const rows = Array.from(tailspin.querySelectorAll('.work-row'));
        expect(rows).toHaveLength(1);
        expect(rows[0]).toHaveAttribute('data-state', 'running');
        expect(rows[0]).toHaveTextContent('Updating your local copy');
        expect(screen.queryByText('Your Local Copy')).toBeNull();
        expect(tailspin.querySelector('.updates-run-header [role="progressbar"]')).not.toBeNull();
    });

    // The update reached GitHub, so it stays green; the copy says why in a quiet note (EDS-130).
    it("keeps the update green and says in a grey note why the local copy was left as it is", () => {
        const note = "The storefront's copy on this computer was not refreshed: it has commits GitHub does not have. The storefront itself is updated.";
        const c = running(
            {
                'blockLibrary:0': { id: 'blockLibrary:0', state: 'done' },
                'localCopy:/p/tailspin': { id: 'localCopy:/p/tailspin', state: 'done', message: plain(note) },
            },
            { state: 'succeeded' },
        );
        render(<UpdatesModal controls={c} />);

        expect(screen.queryByText('Your Local Copy')).toBeNull();
        expect(screen.getByText(note)).toHaveClass('work-row-note');
        expect(screen.getByText(note)).not.toHaveClass('text-notice');
        expect(screen.getByText(note).closest('.work-row')).toHaveAttribute('data-state', 'done');
        // No changed files: nothing to replace, so no button.
        expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull();
    });

    // No sentence under the title unless a listed update reaches the live site, and the extension's
    // own update does not (below; owner, 2026-11-05).
    it('opens large, titled "Updates Available", straight onto the list', () => {
        const { container } = render(<UpdatesModal controls={controls({ phase: 'list', rows: [ROWS[0]] })} />);

        const dialog = screen.getByRole('dialog', { name: 'Updates Available' });
        expect(dialog).toHaveAttribute('data-size', 'L');
        expect(container.querySelector('.updates-table')).not.toBeNull();
        expect(container.querySelector('.lead-text')).toBeNull();
    });

    // F50 (owner, 2026-11-07): Reset Selected's table. A project per row, its name as the SC wrote it
    // with its repository under it, its updates in the Apply column.
    it("draws each project as Reset Selected does: its name as written, its repository under it", () => {
        render(<UpdatesModal controls={controls({ phase: 'list', rows: ROWS }, ['extension', 'blockLibrary:0'])} />);

        const name = screen.getByText('Tailspin');
        expect(name).toHaveClass('checkbox-row-label');
        expect(name.closest('th')).toHaveTextContent('org-e/tailspin');
        expect(screen.getByText('Project')).toHaveClass('batch-project-head');
        expect(screen.getByText('Demo Builder Blocks').closest('td')).toHaveTextContent('ERP Integration and Tailspin ERP');
    });

    // The column header ticks every update that can be applied, locked ones never.
    it('heads the Apply column with a box that ticks every update that can be applied', async () => {
        const c = controls({ phase: 'list', rows: MANY }, ['extension', 'blockLibrary:0']);
        render(<UpdatesModal controls={c} />);

        await user().click(screen.getAllByRole('checkbox')[0]);

        expect(c.toggleGroup).toHaveBeenCalledWith(['extension', 'blockLibrary:0', 'blockLibrary:1']);
    });

    // At one class the batch table's "the name takes what is left" won, loading later, and every update
    // wrapped (owner, 2026-11-07): the share is held by both classes.
    it("gives a project's name two fifths of the row, outranking the batch table's rule", () => {
        expect(ruleFor('.batch-delete-table.updates-table tbody th')).toMatch(/width:\s*40%/);
    });

    // Nothing folds away (owner, 2026-11-07): a long list scrolls instead, so every row shows.
    it('shows every update, however many', () => {
        render(<UpdatesModal controls={controls({ phase: 'list', rows: MANY }, ['extension', 'blockLibrary:0'])} />);

        for (const row of MANY) expect(screen.getByText(row.label)).toBeVisible();
        expect(screen.queryByRole('button', { name: /Tailspin/ })).toBeNull();
    });

    // A row waiting for the SC shows itself, unticked, so no group says how many wait.
    it('never counts the rows that need attention: an unticked row shows itself', () => {
        const redeploy: PendingUpdateRow = { ...ROWS[2], id: 'integration:1', lockedReason: undefined };
        render(<UpdatesModal controls={controls({ phase: 'list', rows: [...ROWS, redeploy] }, ['extension'])} />);

        expect(screen.queryByText(/needs? attention/)).not.toBeInTheDocument();
        expect(screen.getAllByText('ERP Integration and Tailspin ERP')).toHaveLength(2);
    });

    // It was on every such row (owner, 2026-11-05): the window says it once, and only then.
    it('says once that storefront updates go to the live site, when one is listed', () => {
        const template: PendingUpdateRow = { ...ROWS[1], id: 'template:0', kind: 'template', label: 'EDS template' };
        render(<UpdatesModal controls={controls({ phase: 'list', rows: [template] })} />);

        expect(screen.getByText('Storefront updates go to the live site.')).toHaveClass('lead-text');
    });

    it('draws a row with nothing to add as its name alone', () => {
        const noDetail: PendingUpdateRow = { ...ROWS[1], detail: '' };
        const { container } = render(<UpdatesModal controls={controls({ phase: 'list', rows: [noDetail] })} />);

        expect(container.querySelector('.checkbox-row-detail')).toBeNull();
    });

    it('shows the Apply header as mixed while some updates are ticked', () => {
        const rows: PendingUpdateRow[] = [ROWS[1], { ...ROWS[1], id: 'template:0', label: 'EDS template' }];
        render(<UpdatesModal controls={controls({ phase: 'list', rows }, ['template:0'])} />);

        const heading = screen.getAllByRole('checkbox')[0];
        expect(heading).toHaveAttribute('aria-checked', 'mixed');
        expect(heading).not.toBeChecked();
    });

    // The checkboxes show what is ticked, so a count beside a name would say it twice.
    it("shows no ticked count beside a project's name", () => {
        render(<UpdatesModal controls={controls({ phase: 'list', rows: MANY }, ['extension', 'blockLibrary:0'])} />);

        expect(screen.queryByText(/\d+ of \d+/)).not.toBeInTheDocument();
    });

    // Owner, 2026-10-22: after applying only some, the SC can go back to the rest.
    describe('once a run leaves updates the SC unticked still waiting', () => {
        const ended = (remaining: number, progress: Partial<OperationProgressPayload> = { state: 'succeeded' }) => ({
            ...running({ extension: { id: 'extension', state: 'done' } }, progress),
            remaining,
        });

        it('says how many above the list, and offers Back to Updates beside Close', async () => {
            const c = ended(2, { state: 'succeeded', warning: plain('1 update did not apply.') });
            const { container } = render(<UpdatesModal controls={c} />);

            const list = container.querySelector('.updates-group-list') as HTMLElement;
            const pending = screen.getByText('2 updates pending');
            expect(pending).toHaveClass('dialog-line');
            expect(pending.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            expect(screen.getByRole('dialog', { name: "Some Updates Didn't Apply" })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
            await user().click(screen.getByRole('button', { name: 'Back to Updates' }));

            expect(c.back).toHaveBeenCalledTimes(1);
        });

        it('says one in the singular', () => {
            render(<UpdatesModal controls={ended(1)} />);

            expect(screen.getByText('1 update pending')).toHaveClass('dialog-line');
            // The second update was never told done: one that did not apply, amber by the one rule (I3).
            expect(screen.getByRole('dialog', { name: "Some Updates Didn't Apply" })).toHaveAttribute('data-status', 'warning');
        });

        it('offers only Close when nothing the SC left is waiting', () => {
            render(<UpdatesModal controls={ended(0)} />);

            expect(screen.queryByText(/still waiting/)).toBeNull();
            expect(screen.queryByRole('button', { name: 'Back to Updates' })).toBeNull();
            expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
        });

        // A run where every update applied keeps its window and its rows, the outcome in the title
        // (owner, 2026-11-19; walk F222's large mark over the rows until then).
        const allApplied = (remaining: number) => ({
            ...running(
                { extension: { id: 'extension', state: 'done' }, 'blockLibrary:0': { id: 'blockLibrary:0', state: 'done' } },
                { state: 'succeeded' },
            ),
            remaining,
        });

        // Owner, 2026-11-20: a clean end is a small window of its own, the thing as the title and the
        // outcome under its mark; the cards have nothing left to say.
        it('ends a clean run in a small window of its own, "Applied" under the mark, with no cards', () => {
            const { container } = render(<UpdatesModal controls={allApplied(0)} />);

            const dialog = screen.getByRole('dialog', { name: 'Updates' });
            expect(dialog).toHaveAttribute('data-size', 'S');
            expect(screen.getByText('Applied')).toHaveClass('result-outcome');
            expect(container.querySelector('.updates-group-list')).toBeNull();
            expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
        });

        it('says under the outcome how many updates the SC left, with Back to Updates', () => {
            render(<UpdatesModal controls={allApplied(2)} />);

            expect(screen.getByRole('dialog', { name: 'Updates' })).toHaveAttribute('data-size', 'S');
            expect(screen.getByText('2 updates pending')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Back to Updates' })).toBeInTheDocument();
        });

        it('CONTROL: keeps the cards, large, when every update applied but a card has a note', () => {
            const c = running(
                {
                    extension: { id: 'extension', state: 'done' },
                    'blockLibrary:0': { id: 'blockLibrary:0', state: 'done', message: plain('One block left out.') },
                },
                { state: 'succeeded' },
            );
            render(<UpdatesModal controls={c} />);

            expect(screen.getByRole('dialog', { name: 'Updates Applied' })).toHaveAttribute('data-size', 'L');
        });

        // Walk F195 (owner, 2026-11-17): a clean end waits for Close.
        it('keeps a clean end until Close when nothing is left (walk F195)', () => {
            const c = allApplied(0);
            render(<UpdatesModal controls={c} />);

            act(() => {
                jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
            });

            expect(c.close).not.toHaveBeenCalled();
        });

        it('CONTROL: keeps a clean end open while it says how many updates wait', () => {
            const c = allApplied(2);
            render(<UpdatesModal controls={c} />);

            act(() => {
                jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
            });

            expect(c.close).not.toHaveBeenCalled();
        });

        it('CONTROL: a run with a row that failed stays on its rows, large', () => {
            const c = running(
                {
                    extension: { id: 'extension', state: 'done' },
                    'blockLibrary:0': { id: 'blockLibrary:0', state: 'failed', message: plain('Demo Builder Blocks: rate limited') },
                },
                { state: 'succeeded', warning: plain('1 update did not apply.') },
            );
            const { container } = render(<UpdatesModal controls={c} />);

            expect(screen.getByRole('dialog', { name: "Some Updates Didn't Apply" })).toHaveAttribute('data-size', 'L');
            expect(container.querySelector('.updates-group-list')).not.toBeNull();
        });

        // The button's spinner, not a "Checking for updates" label (owner, 2026-10-31).
        it('shows the button busy while the check runs, so it cannot be pressed again', () => {
            render(<UpdatesModal controls={{ ...ended(1), rechecking: true }} />);

            expect(screen.getByRole('button', { name: 'Back to Updates' })).toHaveAttribute('aria-busy', 'true');
        });

        it('offers nothing new while the run is still going', () => {
            render(<UpdatesModal controls={ended(1, { state: 'running' })} />);

            expect(screen.queryByRole('button', { name: 'Back to Updates' })).toBeNull();
            expect(screen.queryByText(/still waiting/)).toBeNull();
        });
    });

    // Step-07 Win1: the list is a Steps window and the run the Progress layout's; each holds the
    // height it opens at, so a question under a row never grows the window (rule 14).
    it('holds the height the list opens at, and the height the run opens at', () => {
        const { unmount } = render(<UpdatesModal controls={controls({ phase: 'list', rows: ROWS })} />);
        expect(screen.getByRole('dialog', { name: 'Updates Available' })).toHaveAttribute('data-locked', 'true');
        unmount();

        render(<UpdatesModal controls={running({ 'blockLibrary:0': { id: 'blockLibrary:0', state: 'running' } })} />);
        const run = screen.getByRole('dialog', { name: 'Applying Updates' });
        expect(run).toHaveAttribute('data-locked', 'true');
        expect(run).toHaveAttribute('data-size', 'L');
    });

    it('closes through the controls', async () => {
        const c = controls({ phase: 'list', rows: ROWS });
        render(<UpdatesModal controls={c} />);

        await user().click(screen.getByRole('button', { name: 'Close' }));

        expect(c.close).toHaveBeenCalledTimes(1);
    });
});

// One icon per project: what went wrong first, else whether it is still going.
describe('groupStatusOf', () => {
    it.each([
        [['done', 'failed', 'running'], 'error'],
        [['done', 'running', 'waiting'], 'checking'],
        [['done', 'waiting'], 'pending'],
        [['done', 'skipped'], 'warning'],
        [['done', 'done'], 'success'],
    ] as const)('%j reads as %s', (states, icon) => {
        expect(groupStatusOf([...states])).toBe(icon);
    });
});

// Height fits the content (dialog design rules): a set height left 295px empty under two rows.
// Asserted against the stylesheet: jsdom resolves no layout.
describe('the Updates list', () => {
    // The fade is `.scroll-fade` and the height and scroll `.scroll-fade--capped`, shared with
    // the projects batch window and (the fade) the API picker (owner, 2026-11-05).
    it('is as tall as its rows, and scrolls past a cap', () => {
        const { container } = render(<UpdatesModal controls={controls({ phase: 'list', rows: ROWS })} />);
        expect(container.querySelector('.updates-table')?.parentElement).toHaveClass('scroll-fade', 'scroll-fade--capped');
        const rule = ruleFor('.scroll-fade--capped');

        expect(rule).toMatch(/max-height:\s*[^;]+;/);
        expect(rule).not.toMatch(/(^|[;{\s])height:/);
        expect(rule).toMatch(/overflow-y:\s*auto/);
    });

    // Projects apart by a hairline, as in the batch windows; no box around a project or a question.
    it('draws a hairline between projects, and no box around a project or its questions', () => {
        expect(ruleFor('.batch-delete-table tbody tr + tr > th, .batch-delete-table tbody tr + tr > td')).toMatch(/border-top:\s*1px solid/);
        expect(ruleFor('.updates-table tbody th, .updates-table tbody td')).not.toMatch(/border|background/);
        expect(ruleFor('.updates-run-question')).not.toMatch(/border/);
    });

    // A cut-off panel at the bottom edge did not read as "more below" (owner, 2026-10-20).
    it('fades its bottom edge by how much is left to scroll, and not at all when it fits', () => {
        const rule = ruleFor('.scroll-fade');

        expect(rule).toMatch(/mask-image:[^;]*var\(--scroll-fade\)/);
        expect(rule).toMatch(/animation-timeline:\s*scroll\(self\)/);
        // No scroll, no running animation: the registered starting value is what shows.
        expect(ruleFor('@property --scroll-fade')).toMatch(/initial-value:\s*0px/);
    });

    // Spectrum's 32px checkbox made the rows tall (owner, 2026-10-20); here alone they
    // take 24px, the box and one line of text.
    it('draws its rows thinner than the checkbox default, and only inside the list', () => {
        expect(ruleFor('.updates-table .checkbox-row')).toMatch(/padding:\s*0;/);
        expect(ruleFor(".updates-table .checkbox-row label[class*='spectrum-Checkbox']")).toMatch(
            /min-height:\s*24px/,
        );
    });
});
