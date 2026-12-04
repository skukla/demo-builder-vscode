/**
 * InlineRenameField tests — the shared rename-in-place affordance.
 *
 * Display mode shows the name + a hover-revealed pencil; clicking the pencil
 * swaps in a prefilled, focused input. Enter/blur commit through the async
 * `onRename` (null = success → display mode; string = error → stay editing,
 * show it inline); Escape cancels; trimmed-empty or unchanged input exits
 * silently without calling `onRename`. `disabled` renders the text only.
 * The wrapper stops click/keydown propagation so a hosting click-to-open card
 * neither opens on interaction nor hijacks Enter.
 *
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import '@testing-library/jest-dom';
import { plain, type PlainText } from '@/core/utils/plainText';

import { InlineRenameField } from '@/core/ui/components/forms/InlineRenameField';

type Props = React.ComponentProps<typeof InlineRenameField>;

function renderField(props: Partial<Props> = {}): {
    onRename: jest.Mock;
    outerClick: jest.Mock;
    outerKeyDown: jest.Mock;
} {
    const onRename = props.onRename
        ? (props.onRename as jest.Mock)
        : jest.fn().mockResolvedValue(null);
    const outerClick = jest.fn();
    const outerKeyDown = jest.fn();
    render(
        <Provider theme={defaultTheme} colorScheme="light">
            {/* Simulates the hosting click-to-open card tile. */}
            <div onClick={outerClick} onKeyDown={outerKeyDown} data-testid="host-tile">
                {/* Spread AFTER the defaults so a new prop reaches the component
                    without editing this helper. The list used to be enumerated by
                    hand, which meant a prop added to the component silently never
                    arrived here — the test then failed as "element not found",
                    pointing at the component rather than at this line. */}
                <InlineRenameField
                    name={props.name ?? 'My Project'}
                    {...props}
                    onRename={onRename}
                />
            </div>
        </Provider>
    );
    return { onRename, outerClick, outerKeyDown };
}

function pencil(name = 'My Project'): HTMLElement {
    return screen.getByRole('button', { name: `Rename ${name}` });
}

function enterEditMode(): HTMLInputElement {
    fireEvent.click(pencil());
    return screen.getByRole('textbox');
}

describe('InlineRenameField', () => {
    describe('display mode', () => {
        it('renders the name text with the caller class and a pencil button', () => {
            renderField({ textClassName: 'project-card-spectrum-name' });
            const text = screen.getByText('My Project');
            expect(text).toHaveClass('project-card-spectrum-name');
            expect(pencil()).toBeInTheDocument();
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        });

        it('renders text only (no pencil) when disabled', () => {
            renderField({ disabled: true });
            expect(screen.getByText('My Project')).toBeInTheDocument();
            expect(screen.queryByRole('button')).not.toBeInTheDocument();
        });

        // The pencil sits in a COLLAPSING slot so the hidden button's ~32px box
        // stops widening the wrapper past the name. Without it the wrapper spans
        // name + gap + button, and hovering that blank strip to the right of the
        // name pops the pencil — an affordance apparently owned by empty space.
        // jsdom applies no stylesheet, so the reveal itself can only be checked
        // in the Dev Host; this pins the hook the CSS collapses.
        it('wraps the pencil in the collapsing slot the hover rules target', () => {
            renderField();
            expect(pencil().closest('.inline-rename-pencil-slot')).not.toBeNull();
        });
    });

    describe('entering edit mode', () => {
        it('pencil click swaps in a prefilled, focused input', () => {
            renderField();
            const input = enterEditMode();
            expect(input.value).toBe('My Project');
            expect(input).toHaveFocus();
            expect(screen.queryByText('My Project')).not.toBeInTheDocument();
        });
    });

    // A project card: its menu's Rename asks, and no pencil sits beside the name (owner, 2026-11-05).
    describe('when the host offers Rename itself', () => {
        const field = (editRequest: number) => (
            <Provider theme={defaultTheme} colorScheme="light">
                <InlineRenameField name="My Project" onRename={jest.fn()} noPencil editRequest={editRequest} />
            </Provider>
        );

        it('shows no pencil', () => {
            render(field(0));
            expect(screen.queryByRole('button', { name: 'Rename My Project' })).not.toBeInTheDocument();
        });

        it('starts editing on each request, not before', () => {
            const { rerender } = render(field(0));
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

            rerender(field(1));

            expect(screen.getByRole('textbox')).toHaveFocus();
            expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('My Project');
        });
    });

    // The pencil's own label follows `name`, so a stale closure inside
    // `startEditing` shows up only in what the input is PREFILLED with.
    it('prefills the name the parent currently shows, not the one it mounted with', () => {
        const onRename = jest.fn().mockResolvedValue(null);
        const { rerender } = render(
            <Provider theme={defaultTheme} colorScheme="light">
                <InlineRenameField name="First Name" onRename={onRename} />
            </Provider>
        );
        rerender(
            <Provider theme={defaultTheme} colorScheme="light">
                <InlineRenameField name="Second Name" onRename={onRename} />
            </Provider>
        );

        fireEvent.click(pencil('Second Name'));

        expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Second Name');
    });

    describe('commit and cancel', () => {
        it('Enter commits the trimmed name through onRename and returns to display mode', async () => {
            const { onRename } = renderField();
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: '  New Name  ' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => {
                expect(onRename).toHaveBeenCalledWith('New Name');
            });
            await waitFor(() => {
                expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            });
        });

        it('Escape cancels without calling onRename', () => {
            const { onRename } = renderField();
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Changed' } });
            fireEvent.keyDown(input, { key: 'Escape' });
            expect(onRename).not.toHaveBeenCalled();
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            expect(screen.getByText('My Project')).toBeInTheDocument();
        });

        it('blur commits a changed name', async () => {
            const { onRename } = renderField();
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Blur Name' } });
            fireEvent.blur(input);
            await waitFor(() => {
                expect(onRename).toHaveBeenCalledWith('Blur Name');
            });
        });

        it('an unchanged name exits silently without calling onRename', () => {
            const { onRename } = renderField();
            const input = enterEditMode();
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(onRename).not.toHaveBeenCalled();
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        });

        it('a trimmed-empty name exits silently without calling onRename', () => {
            const { onRename } = renderField();
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: '   ' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(onRename).not.toHaveBeenCalled();
            expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        });
    });

    describe('normalize', () => {
        // Reuse the create-flow normalizer: spaces → hyphens, lowercase, etc.
        const normalize = (raw: string): string =>
            raw
                .toLowerCase()
                .replace(/[\s_]+/g, '-')
                .replace(/[^a-z0-9-]/g, '');

        it('transforms typed input live so a space becomes a hyphen', () => {
            renderField({ normalize });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'My New Name' } });
            expect(input.value).toBe('my-new-name');
        });

        it('commits the normalized value, not the raw keystrokes', async () => {
            const { onRename } = renderField({ normalize });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Cool Demo!' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => expect(onRename).toHaveBeenCalledWith('cool-demo'));
        });

        it('leaves input untouched when no normalize is supplied (generic default)', () => {
            renderField();
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'My New Name' } });
            expect(input.value).toBe('My New Name');
        });
    });

    describe('rejection safety and focus', () => {
        it('a REJECTING onRename shows a fallback error and does not wedge the field', async () => {
            const onRename = jest.fn().mockRejectedValue(new Error('boom'));
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'New Name' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => {
                expect(screen.getByText('Rename failed')).toBeInTheDocument();
            });
            // Not wedged: input re-enabled and a later commit still goes through.
            expect(screen.getByRole('textbox')).not.toBeDisabled();
            onRename.mockResolvedValue(null);
            fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
            await waitFor(() => {
                expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            });
        });

        it('refocuses the input after a failed commit even when focus was lost in flight', async () => {
            // Real browsers drop focus when the focused input is disabled during
            // the pending request — simulate the focus loss explicitly so the
            // refocus mechanism (post-render effect) is what this pin exercises.
            let resolveRename!: (value: PlainText | null) => void;
            const onRename = jest.fn(
                () =>
                    new Promise<PlainText | null>((res) => {
                        resolveRename = res;
                    })
            );
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Taken' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            // Focus drops while the input is disabled mid-flight (jsdom ignores
            // blur() on a disabled input, so steal focus with a decoy instead).
            const decoy = document.createElement('button');
            document.body.appendChild(decoy);
            decoy.focus();
            expect(screen.getByRole('textbox')).not.toHaveFocus();

            resolveRename(plain('taken'));
            await waitFor(() => {
                expect(screen.getByText('taken')).toBeInTheDocument();
            });
            expect(screen.getByRole('textbox')).toHaveFocus();
            decoy.remove();
        });

        // The blur handler has its own busy check, so a repeated BLUR never reaches
        // `commit`. Enter does — nothing guards the keydown path — which makes this
        // the only route to `commit`'s own re-entry guard.
        it('a second Enter while a commit is in flight never double-commits', async () => {
            let resolveRename!: (value: PlainText | null) => void;
            const onRename = jest.fn(
                () =>
                    new Promise<PlainText | null>((res) => {
                        resolveRename = res;
                    })
            );
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Pending Name' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });

            resolveRename(null);
            await waitFor(() => {
                expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            });
            expect(onRename).toHaveBeenCalledTimes(1);
        });

        it('a blur while a commit is in flight never double-commits (busy guard)', async () => {
            let resolveRename!: (value: PlainText | null) => void;
            const onRename = jest.fn(
                () =>
                    new Promise<PlainText | null>((res) => {
                        resolveRename = res;
                    })
            );
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Pending Name' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            // The disable-triggered blur fires while the request is pending.
            fireEvent.blur(screen.getByRole('textbox'));
            resolveRename(null);
            await waitFor(() => {
                expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            });
            expect(onRename).toHaveBeenCalledTimes(1);
        });
    });

    describe('pending and error states', () => {
        it('disables the input while the rename is in flight', async () => {
            let resolveRename!: (value: PlainText | null) => void;
            const onRename = jest.fn(
                () =>
                    new Promise<PlainText | null>((res) => {
                        resolveRename = res;
                    })
            );
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Pending Name' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(screen.getByRole('textbox')).toBeDisabled();
            resolveRename(null);
            await waitFor(() => {
                expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            });
        });

        it('an error keeps edit mode and shows the message inline', async () => {
            const onRename = jest
                .fn()
                .mockResolvedValue('A project folder named "Taken" already exists');
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Taken' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => {
                expect(
                    screen.getByText('A project folder named "Taken" already exists')
                ).toBeInTheDocument();
            });
            expect(screen.getByRole('textbox')).toBeInTheDocument();
            expect(screen.getByRole('textbox')).not.toBeDisabled();
        });

        // The message is a live region, not just text: a screen-reader user is told
        // the rename failed without moving focus. And there is no empty alert
        // sitting in the editor before anything has gone wrong.
        it('announces the error through an alert, and renders none before one', async () => {
            const onRename = jest.fn().mockResolvedValue('taken');
            renderField({ onRename });
            const input = enterEditMode();
            expect(screen.queryByRole('alert')).toBeNull();

            fireEvent.change(input, { target: { value: 'Taken' } });
            fireEvent.keyDown(input, { key: 'Enter' });

            await waitFor(() => {
                expect(screen.getByRole('alert')).toHaveTextContent('taken');
            });
        });

        it('a retry after an error can still succeed', async () => {
            const onRename = jest.fn().mockResolvedValueOnce('taken').mockResolvedValueOnce(null);
            renderField({ onRename });
            const input = enterEditMode();
            fireEvent.change(input, { target: { value: 'Taken' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => {
                expect(screen.getByText('taken')).toBeInTheDocument();
            });
            fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Free Name' } });
            fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
            await waitFor(() => {
                expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
            });
            expect(onRename).toHaveBeenCalledTimes(2);
        });
    });

    // The editor input hardcoded `aria-label="New project name"` for every
    // consumer. By the time this was caught the field had FIVE — including both
    // integration cards, where renaming an integration announced "New project
    // name". Sighted users never saw it; the label is invisible.
    describe('accessible name of the editor', () => {
        it('defaults to the project wording, so existing consumers are unchanged', () => {
            renderField();
            enterEditMode();

            expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument();
        });

        it('uses the caller’s label when given one', () => {
            renderField({ label: 'New integration name' });
            enterEditMode();

            expect(
                screen.getByRole('textbox', { name: 'New integration name' })
            ).toBeInTheDocument();
            expect(screen.queryByRole('textbox', { name: 'New project name' })).toBeNull();
        });
    });

    describe('propagation containment (hosting card tile)', () => {
        it('clicking the display-mode NAME reaches the host tile (card click-to-open keeps working)', () => {
            const { outerClick } = renderField();
            fireEvent.click(screen.getByText('My Project'));
            expect(outerClick).toHaveBeenCalledTimes(1);
        });

        it('pencil click does not reach the host tile', () => {
            const { outerClick } = renderField();
            fireEvent.click(pencil());
            expect(outerClick).not.toHaveBeenCalled();
        });

        it('typing and Enter in the input do not reach the host tile', () => {
            const { outerClick, outerKeyDown } = renderField();
            const input = enterEditMode();
            fireEvent.click(input);
            fireEvent.keyDown(input, { key: 'a' });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(outerClick).not.toHaveBeenCalled();
            expect(outerKeyDown).not.toHaveBeenCalled();
        });
    });
});

// Walk F224 (owner, 2026-11-18): Enter on a rename showed no sign the save was under way. A small
// spinner sits where the pencil does while it saves, the house wait for a small control.
describe('InlineRenameField while it saves', () => {
    it('shows a small spinner beside the name until the save answers', async () => {
        let resolveRename!: (value: PlainText | null) => void;
        const onRename = jest.fn(
            () =>
                new Promise<PlainText | null>((res) => {
                    resolveRename = res;
                })
        );
        renderField({ onRename });
        const input = enterEditMode();
        fireEvent.change(input, { target: { value: 'Pending Name' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(await screen.findByRole('progressbar')).toBeInTheDocument();
        resolveRename(null);
        await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
    });

    it('CONTROL: shows no spinner while editing, before Enter', () => {
        renderField();
        enterEditMode();

        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
});

// Walk F225 (owner, 2026-11-18): after the spinner the old name showed for about a second, until the
// parent's re-read handed the new one. The name just saved shows at once.
describe('InlineRenameField after a save', () => {
    it('shows the saved name at once, before the parent hands it back', async () => {
        renderField({ onRename: jest.fn().mockResolvedValue(null) });
        const input = enterEditMode();
        fireEvent.change(input, { target: { value: 'Saved Name' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
        expect(screen.getByText('Saved Name')).toBeInTheDocument();
        expect(screen.queryByText('My Project')).not.toBeInTheDocument();
    });

    it('CONTROL: a refused save keeps the field open on the typed name', async () => {
        renderField({ onRename: jest.fn().mockResolvedValue('That name is taken') });
        const input = enterEditMode();
        fireEvent.change(input, { target: { value: 'Taken' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken');
        expect(screen.getByRole('textbox')).toHaveValue('Taken');
    });
});
