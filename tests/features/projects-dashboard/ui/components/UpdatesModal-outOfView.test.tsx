/**
 * UpdatesModal — a ticked update scrolled out of view (PL-140, owner 2026-12-14): Apply counted
 * every ticked update, seen or not, so its number did not match the boxes on screen. The count is
 * right (Apply applies exactly those); the list now says how many ticked ones are out of view.
 *
 * jsdom lays nothing out, so each box's place is set here: the list shows 100px under a 20px
 * header, a box every 50px from the top, moved up by `scrolled`.
 */

import { act, render, screen } from '@testing-library/react';
import React from 'react';
import type { ActionButton } from '@/core/ui/components/ui/Modal';
import type { PendingUpdateRow } from '@/types/pendingUpdates';

jest.mock('@/core/ui/components/ui/Modal', () => ({
    Modal: ({
        title,
        actionButtons = [],
        children,
    }: {
        title: string;
        actionButtons?: ActionButton[];
        children: React.ReactNode;
    }) => (
        <div role="dialog" aria-label={title}>
            {children}
            {actionButtons.map((b) => (
                <button key={b.label} onClick={b.onPress} disabled={b.isDisabled}>
                    {b.label}
                </button>
            ))}
        </div>
    ),
}));

// Below the mock on purpose: it must register before the component binds to Modal.
import { UpdatesModal } from '@/features/projects-dashboard/ui/components/UpdatesModal';
import type { UpdatesModalControls } from '@/features/projects-dashboard/ui/hooks/useUpdatesModal';
import { plain } from '@/core/utils/plainText';
import { rowFixFake } from './rowFixFake';

const group = (key: string, title: string) => ({ key, title });

/** Four rows, the third locked: their boxes sit at 20, 70, 120 and 170. */
const ROWS: PendingUpdateRow[] = [
    {
        id: 'extension',
        kind: 'extension',
        group: group('extension', 'Demo Builder'),
        label: 'Demo Builder extension',
        detail: '1.0.0 → 1.1.0',
        ticked: true,
    },
    {
        id: 'blockLibrary:0',
        kind: 'blockLibrary',
        group: group('/p/tailspin', 'Tailspin'),
        label: 'Demo Builder Blocks',
        detail: 'Newer version',
        ticked: true,
    },
    {
        id: 'integration:0',
        kind: 'integration',
        group: group('/p/tailspin', 'Tailspin'),
        label: 'ERP Integration',
        detail: 'update available',
        ticked: false,
        lockedReason: plain('This project uses a different Adobe organization'),
    },
    {
        id: 'blockLibrary:1',
        kind: 'blockLibrary',
        group: group('/p/bodea', 'Bodea'),
        label: 'Bodea Blocks',
        detail: 'Newer version',
        ticked: true,
    },
];
const ALL = ['extension', 'blockLibrary:0', 'blockLibrary:1'];

function controls(ticked: string[]): UpdatesModalControls {
    return {
        view: { phase: 'list', rows: ROWS },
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

let scrolled = 0;

beforeEach(() => {
    scrolled = 0;
    jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement
    ) {
        if (this.classList.contains('scroll-fade')) return new DOMRect(0, 0, 400, 100);
        if (this.tagName === 'THEAD') return new DOMRect(0, 0, 400, 20);
        const at = Array.from(document.querySelectorAll('tbody label')).indexOf(this);
        return at < 0 ? new DOMRect() : new DOMRect(0, 20 + at * 50 - scrolled, 400, 40);
    });
});

afterEach(() => jest.restoreAllMocks());

describe('UpdatesModal: a ticked update scrolled out of view', () => {
    it('is counted under the list, as many as are out of view', () => {
        render(<UpdatesModal controls={controls(ALL)} />);

        // Only Bodea's box, at 170, is below the list's edge at 100.
        expect(screen.getByText('1 ticked update is out of view.')).toHaveClass('dialog-note');
        expect(screen.getByRole('button', { name: 'Apply 3 Updates' })).toBeInTheDocument();
    });

    it('follows the scroll, above the list as well as below it', () => {
        const { container } = render(<UpdatesModal controls={controls(ALL)} />);

        // Scrolled 150: Demo Builder's and Tailspin's boxes are above the header, Bodea's in view.
        scrolled = 150;
        act(() => {
            container.querySelector('.scroll-fade')?.dispatchEvent(new Event('scroll'));
        });

        expect(screen.getByText('2 ticked updates are out of view.')).toBeInTheDocument();
    });

    it('says nothing when every ticked update is in view', () => {
        render(<UpdatesModal controls={controls(['extension', 'blockLibrary:0'])} />);

        expect(screen.queryByText(/out of view/)).toBeNull();
    });

    it('says nothing when the list has not been laid out', () => {
        jest.restoreAllMocks();

        render(<UpdatesModal controls={controls(ALL)} />);

        expect(screen.queryByText(/out of view/)).toBeNull();
    });
});
