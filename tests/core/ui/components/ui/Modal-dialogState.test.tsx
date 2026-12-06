/**
 * Modal's states as the SC sees them: the classes the stylesheet keys on for a held, locked or
 * measuring window, the close button's own look, and the spinner a busy button shows.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { Modal, DialogButton, type ActionButton, renderWithProvider } from './Modal.testUtils';

// Spectrum draws a spinner's colour as a CSS-module class, which is blank under jest, so the
// one primitive whose look is asserted here reports the colour it was handed. Everything else
// is real Spectrum.
jest.mock('@adobe/react-spectrum', () => ({
    ...jest.requireActual('@adobe/react-spectrum'),
    ProgressCircle: ({ 'aria-label': label, staticColor }: { 'aria-label'?: string; staticColor?: string }) => (
        <div role="progressbar" aria-label={label} data-static-color={staticColor} />
    ),
}));

const WAIT = { label: 'Reading demo data' };

function dialog(): HTMLElement {
    return screen.getByRole('dialog');
}

describe('Modal: the window states the stylesheet keys on', () => {
    it('marks a window that keeps the height it opened at', () => {
        renderWithProvider(<Modal title="Guide" onClose={jest.fn()} lockHeight>body</Modal>);

        expect(dialog()).toHaveAttribute('class', 'modal-dialog is-locked');
    });

    it('marks a window that is measuring before it is seen', () => {
        renderWithProvider(<Modal title="Guide" onClose={jest.fn()} measuring>body</Modal>);

        expect(dialog()).toHaveAttribute('class', 'modal-dialog is-measuring');
    });
});

// A wait keeps the box it found and centres itself in it (`is-holding`); the content that
// follows takes its own size again. The hold runs on Element.animate, which jsdom lacks.
describe('Modal: a wait holds the box it found', () => {
    const realAnimate = HTMLElement.prototype.animate;

    beforeEach(() => {
        HTMLElement.prototype.animate = jest.fn(() => ({ cancel: jest.fn() })) as unknown as HTMLElement['animate'];
    });

    afterEach(() => {
        HTMLElement.prototype.animate = realAnimate;
    });

    function view(extra: Partial<React.ComponentProps<typeof Modal>>): React.ReactElement {
        return (
            <Provider theme={defaultTheme}>
                <Modal title="Install" onClose={jest.fn()} {...extra}>
                    <p>The form</p>
                </Modal>
            </Provider>
        );
    }

    it('holds when the content gives way to a wait', () => {
        const { rerender } = render(view({}));

        rerender(view({ waiting: WAIT }));

        expect(dialog()).toHaveClass('is-holding');
    });

    it('holds for a body that is a wait of its own and keeps its buttons', () => {
        const { rerender } = render(view({}));

        rerender(view({ holdSize: true }));

        expect(dialog()).toHaveClass('is-holding');
        expect(screen.getByText('The form')).toBeInTheDocument();
    });

    it('lets the box go when the wait ends', () => {
        const { rerender } = render(view({}));
        rerender(view({ waiting: WAIT }));

        rerender(view({ waiting: false }));

        expect(dialog()).not.toHaveClass('is-holding');
    });

    it('does not hold a box whose content only changed — control', () => {
        const { rerender } = render(view({}));

        rerender(view({ title: 'Install Again' }));

        expect(dialog()).not.toHaveClass('is-holding');
    });
});

describe('Modal: the close button', () => {
    it('is drawn secondary unless told otherwise', () => {
        renderWithProvider(<Modal title="Guide" onClose={jest.fn()}>body</Modal>);

        expect(screen.getByRole('button', { name: 'Close' })).toHaveClass(
            'modal-button',
            'modal-button-secondary',
        );
    });

    it('takes the variant it is given', () => {
        renderWithProvider(
            <Modal title="Guide" onClose={jest.fn()} closeLabel="Done" closeVariant="accent">
                body
            </Modal>,
        );

        expect(screen.getByRole('button', { name: 'Done' })).toHaveClass('modal-button-primary');
    });
});

// The spinner sits on the button's own colour: white on a filled button, the default on a
// plain one, and it tells a screen reader the button is working.
describe("Modal: a busy button's spinner", () => {
    function spinnerOf(variant: ActionButton['variant']): HTMLElement {
        renderWithProvider(
            <Modal
                title="Guide"
                onClose={jest.fn()}
                actionButtons={[{ label: 'Check', variant, onPress: jest.fn(), isPending: true }]}
            >
                body
            </Modal>,
        );
        return screen.getByRole('progressbar', { name: 'Working' });
    }

    it.each(['primary', 'accent', 'negative'] as const)('is white on a %s button', (variant) => {
        expect(spinnerOf(variant)).toHaveAttribute('data-static-color', 'white');
    });

    it.each(['secondary', 'quiet'] as const)('keeps its own colour on a %s button', (variant) => {
        expect(spinnerOf(variant)).not.toHaveAttribute('data-static-color');
    });
});

describe('DialogButton', () => {
    it("draws a body row's button as the footer draws it, and presses it", () => {
        const onPress = jest.fn();
        renderWithProvider(
            <DialogButton button={{ label: 'Open Admin', variant: 'secondary', onPress }} />,
        );

        const button = screen.getByRole('button', { name: 'Open Admin' });
        button.click();

        expect(button).toHaveClass('modal-button', 'modal-button-secondary');
        expect(onPress).toHaveBeenCalledTimes(1);
    });
});
