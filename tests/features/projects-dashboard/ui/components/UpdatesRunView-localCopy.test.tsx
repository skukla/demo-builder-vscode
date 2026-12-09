/**
 * The local copy step under the update it follows, once it was left as it is (EDS-130, owner
 * 2026-12-09): the update reached GitHub, so its row stays green and its project's icon too; the
 * copy says why in a quiet grey note, and offers Replace Changed Files when files there were
 * changed. The question naming the files is the extension's (`localCopyReplaceHandler`).
 *
 * Real Spectrum, as the run view's other suites render it.
 */

import { render, screen } from '@testing-library/react';
import React from 'react';
import { UpdatesRunView } from '@/features/projects-dashboard/ui/components/UpdatesRunView';
import type {
    RowFixControls,
    RowStatuses,
} from '@/features/projects-dashboard/ui/hooks/useUpdatesModal';
import { plain, translated } from '@/core/utils/plainText';
import type { PendingUpdateRow } from '@/types/pendingUpdates';
import type { OperationProgressPayload } from '@/types/webviewPayloads';
import { rowFixFake } from './rowFixFake';

const ROWS: PendingUpdateRow[] = [
    {
        id: 'template:0',
        kind: 'template',
        group: { key: '/p/tailspin', title: 'Tailspin' },
        label: 'EDS template',
        detail: 'Version 1.1.12',
        ticked: true,
    },
];
const COPY = 'localCopy:/p/tailspin';
const NOTE =
    "The storefront's copy on this computer was not refreshed because a file there was changed. " +
    'The storefront itself is updated.';
const ENDED = { state: 'succeeded' } as OperationProgressPayload;
const RUNNING = { state: 'running' } as OperationProgressPayload;

function draw(
    statuses: RowStatuses,
    progress: OperationProgressPayload,
    rowFix: RowFixControls = rowFixFake()
) {
    return render(
        <UpdatesRunView
            rows={ROWS}
            statuses={statuses}
            progress={progress}
            onTyped={jest.fn()}
            remaining={0}
            rowFix={rowFix}
        />
    );
}

const left = (changedFiles?: string[]): RowStatuses => ({
    'template:0': { id: 'template:0', state: 'done' },
    [COPY]: {
        id: COPY,
        state: 'done',
        message: translated(NOTE),
        ...(changedFiles ? { changedFiles } : {}),
    },
});

describe('a local copy left as it is, under an update that worked', () => {
    it('keeps the update green, with the note in grey and no warning colour', () => {
        const { container } = draw(left(['scripts/aem.js']), ENDED);

        const row = container.querySelector('.work-row') as HTMLElement;
        expect(row).toHaveAttribute('data-state', 'done');
        expect(row.querySelector('.text-notice')).toBeNull();
        expect(screen.getByText(NOTE)).toHaveClass('work-row-note');
    });

    it('offers Replace Changed File for the project once the run has ended', () => {
        const rowFix = rowFixFake();
        draw(left(['scripts/aem.js']), ENDED, rowFix);

        screen.getByRole('button', { name: 'Replace Changed File' }).click();

        expect(rowFix.replaceLocalChanges).toHaveBeenCalledWith('/p/tailspin');
    });

    it('says files when more than one was changed', () => {
        draw(left(['scripts/aem.js', 'head.html']), ENDED);

        expect(screen.getByRole('button', { name: 'Replace Changed Files' })).toBeInTheDocument();
    });

    it('offers no button while the run is still going', () => {
        draw(left(['scripts/aem.js']), RUNNING);

        expect(screen.queryByRole('button')).toBeNull();
    });

    it('offers no button when no file was changed, keeping the note', () => {
        draw(left(), ENDED);

        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByText(NOTE)).toBeInTheDocument();
    });

    it('presses nothing again while the replace is asking or running', () => {
        const rowFix = rowFixFake({ replacing: new Set(['/p/tailspin']) });
        draw(left(['scripts/aem.js']), ENDED, rowFix);

        screen.getByRole('button', { name: /Replace Changed File/ }).click();

        expect(rowFix.replaceLocalChanges).not.toHaveBeenCalled();
    });

    it('keeps a failed update its own fix, with no copy note under it', () => {
        draw(
            {
                ...left(['scripts/aem.js']),
                'template:0': { id: 'template:0', state: 'failed', message: plain('No.') },
            },
            ENDED
        );

        expect(screen.queryByText(NOTE)).toBeNull();
        expect(screen.queryByRole('button', { name: /Replace/ })).toBeNull();
    });
});
