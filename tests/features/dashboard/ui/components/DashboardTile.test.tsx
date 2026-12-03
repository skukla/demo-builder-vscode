/**
 * A dot and the words explaining it are ONE thing.
 *
 * Three dashboard tiles grew a status dot independently — the lifecycle tile,
 * the remedy tiles, and the integrations summary — and the third shipped without
 * a tooltip, so its amber/red dot was a coloured pixel with no way to learn what
 * it meant. Convention did not hold across three call sites.
 *
 * So the pairing is structural: `status` carries the variant AND its tooltip in
 * one object. There is no way to pass a dot without saying what it means, which
 * is the rule this component exists to keep.
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('@adobe/react-spectrum', () => {
    const { domProps } = jest.requireActual('../../../../helpers/spectrumStubProps');
    return {
        ActionButton: ({ children, onPress, isDisabled, ...props }: any) => (
            <button onClick={onPress} disabled={isDisabled} {...domProps(props)}>
                {children}
            </button>
        ),
        Text: ({ children, ...props }: any) => <span {...domProps(props)}>{children}</span>,
        TooltipTrigger: ({ children }: any) => <>{children}</>,
        Tooltip: ({ children, UNSAFE_className }: any) => (
            <span role="tooltip" className={UNSAFE_className}>
                {children}
            </span>
        ),
        ProgressCircle: ({ 'aria-label': label }: any) => <span role="progressbar" aria-label={label} />,
    };
});

// Imported after the Spectrum mock above — see ActionGrid.testUtils for why
// this ordering matters.
import { DashboardTile } from '@/features/dashboard/ui/components/DashboardTile';

const icon = <span data-testid="icon" />;

describe('DashboardTile', () => {
    it('renders a dot together with the tooltip that explains it', () => {
        render(
            <DashboardTile
                label="Republish"
                icon={icon}
                onPress={jest.fn()}
                status={{
                    variant: 'warning',
                    tooltip: 'Republish needed — configuration changed',
                    testId: 'republish-tile-dot',
                }}
            />
        );

        expect(screen.getByTestId('republish-tile-dot')).toHaveAttribute('data-variant', 'warning');
        expect(screen.getByRole('tooltip')).toHaveTextContent(
            'Republish needed — configuration changed'
        );
    });

    it('shows the idle tooltip and no dot when there is no status', () => {
        render(
            <DashboardTile
                label="Republish"
                icon={icon}
                onPress={jest.fn()}
                tooltip="Push config and authored content to the CDN"
            />
        );

        expect(screen.queryByTestId('republish-tile-dot')).not.toBeInTheDocument();
        expect(screen.getByRole('tooltip')).toHaveTextContent(
            'Push config and authored content to the CDN'
        );
    });

    it('prefers the status tooltip over the idle one when dotted', () => {
        render(
            <DashboardTile
                label="Restart"
                icon={icon}
                onPress={jest.fn()}
                tooltip="Stop and start the demo again"
                status={{ variant: 'warning', tooltip: 'Restart needed', testId: 'd' }}
            />
        );

        expect(screen.getByRole('tooltip')).toHaveTextContent('Restart needed');
    });

    it('renders no tooltip at all when neither is given', () => {
        // Permitted — a plain action tile. What is NOT permitted is a dot
        // without one, and the type makes that unrepresentable.
        render(<DashboardTile label="Configure" icon={icon} onPress={jest.fn()} />);

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    it('fires onPress and can be disabled', () => {
        const onPress = jest.fn();
        const { rerender } = render(<DashboardTile label="Start" icon={icon} onPress={onPress} />);
        screen.getByText('Start').click();
        expect(onPress).toHaveBeenCalledTimes(1);

        rerender(<DashboardTile label="Start" icon={icon} onPress={onPress} isDisabled />);
        expect(screen.getByRole('button')).toBeDisabled();
    });

    // Owner, 2026-11-01: a status is the dot alone, its words on hover.
    it('on a card, keeps the description and puts the dot beside the title', () => {
        const { container } = render(
            <DashboardTile
                label="Integrations"
                description="Connected systems"
                icon={icon}
                onPress={jest.fn()}
                status={{ variant: 'warning', tooltip: 'Needs sign-in', testId: 'dot' }}
            />
        );

        expect(within(screen.getByRole('button')).getByText('Connected systems')).toBeInTheDocument();
        const title = container.querySelector('.dashboard-tile-title') as HTMLElement;
        expect(within(title).getByText('Integrations')).toBeInTheDocument();
        expect(within(title).getByTestId('dot')).toHaveAttribute('data-variant', 'warning');
        expect(screen.getAllByTestId('dot')).toHaveLength(1);
    });

    it('on a tile with no description, keeps the dot in the corner slot', () => {
        const { container } = render(
            <DashboardTile
                label="Integrations"
                icon={icon}
                onPress={jest.fn()}
                status={{ variant: 'warning', tooltip: 'Needs sign-in', testId: 'dot' }}
            />
        );

        const corner = container.querySelector('.dashboard-tile-status') as HTMLElement;
        expect(corner.closest('.dashboard-tile-title')).toBeNull();
        expect(within(corner).getByTestId('dot')).toHaveAttribute('data-variant', 'warning');
    });

    it("gives a screen reader the dot's words in the tile's name, since it cannot hover", () => {
        render(
            <DashboardTile
                label="Republish"
                icon={icon}
                onPress={jest.fn()}
                status={{ variant: 'warning', tooltip: 'Republish needed', testId: 'dot' }}
            />
        );

        expect(screen.getByRole('button', { name: 'Republish, Republish needed' })).toBeInTheDocument();
    });

    it('on a card with nothing to report, keeps the description', () => {
        render(
            <DashboardTile label="Integrations" description="Connected systems" icon={icon} onPress={jest.fn()} />
        );

        expect(within(screen.getByRole('button')).getByText('Connected systems')).toBeInTheDocument();
    });

    // PL-123: below 900px a card shows no second line, so the hover text holds it. The stylesheet
    // decides at which widths it shows (openRowLayout.test.ts).
    describe('the second line on hover', () => {
        it('is the whole hover text of a card with nothing else to say', () => {
            render(
                <DashboardTile
                    label="Manage Commerce"
                    description="The Commerce Admin"
                    icon={icon}
                    onPress={jest.fn()}
                />
            );

            const tip = screen.getByRole('tooltip');
            expect(tip).toHaveTextContent(/^The Commerce Admin$/);
            expect(tip).toHaveClass('dashboard-tile-tooltip--line-only');
        });

        it('comes before what the card says anyway, which shows at every width', () => {
            render(
                <DashboardTile
                    label="Integrations"
                    description="Connected systems"
                    tooltip="View and manage"
                    icon={icon}
                    onPress={jest.fn()}
                />
            );

            const tip = screen.getByRole('tooltip');
            expect(tip).not.toHaveClass('dashboard-tile-tooltip--line-only');
            expect(tip.firstElementChild).toHaveTextContent('Connected systems');
            expect(tip.firstElementChild).not.toHaveClass('dashboard-tile-tooltip-line--always');
            expect(tip).toHaveTextContent(/View and manage$/);
        });

        it('shows at every width when the card can cut it short', () => {
            render(
                <DashboardTile
                    label="Datapacks"
                    description="A Very Long Datapack Name, eds-compatible"
                    descriptionCanBeCut
                    icon={icon}
                    onPress={jest.fn()}
                />
            );

            expect(screen.getByRole('tooltip').firstElementChild).toHaveClass('dashboard-tile-tooltip-line--always');
        });
    });

    it('keeps the dot inside the tile so hover targets one element', () => {
        render(
            <DashboardTile
                label="Integrations"
                icon={icon}
                onPress={jest.fn()}
                status={{ variant: 'error', tooltip: 'Deploy failed', testId: 'dot' }}
            />
        );

        expect(within(screen.getByRole('button')).getByTestId('dot')).toBeInTheDocument();
    });

    // A tile opening a private Chrome window: a spinner in the icon's place, presses ignored,
    // until the extension answers (owner, 2026-10-31).
    describe('busy', () => {
        it("shows a spinner in the icon's place and ignores presses", () => {
            const onPress = jest.fn();
            render(<DashboardTile label="Manage Commerce" icon={icon} onPress={onPress} isBusy />);

            const button = screen.getByRole('button');
            expect(button).toHaveAttribute('aria-busy', 'true');
            expect(within(button).getByRole('progressbar', { name: 'Opening' })).toBeInTheDocument();
            expect(within(button).queryByTestId('icon')).not.toBeInTheDocument();
            expect(within(button).getByText('Manage Commerce')).toBeInTheDocument();

            button.click();
            expect(onPress).not.toHaveBeenCalled();
        });

        it('shows the icon and takes presses when not busy', () => {
            const onPress = jest.fn();
            render(<DashboardTile label="Manage Commerce" icon={icon} onPress={onPress} />);

            const button = screen.getByRole('button');
            expect(button).not.toHaveAttribute('aria-busy');
            expect(within(button).getByTestId('icon')).toBeInTheDocument();
            button.click();
            expect(onPress).toHaveBeenCalledTimes(1);
        });
    });
});
