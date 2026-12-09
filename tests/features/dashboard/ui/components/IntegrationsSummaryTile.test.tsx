/**
 * IntegrationsSummaryTile Tests (integrations surface)
 *
 * The dashboard's ENTIRE integrations footprint after the grid moved to its own
 * surface: a single tile carrying the WORST status across every card, opening
 * the surface on press. That dot is what mitigates integrations being one click
 * away instead of visible on arrival — so it must survive hover, and it must
 * never be outvoted by healthier siblings.
 *
 * Worst-status precedence (most alarming wins): error > needs-auth > stale >
 * config-incomplete > deploying > not-deployed > deployed. `checking` ranks
 * nowhere — it is in flight, not health.
 *
 * Strict TDD: written BEFORE the component exists.
 */

import '../../../../helpers/webviewClientMock';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IntegrationsSummaryTile } from '@/features/dashboard/ui/components/IntegrationsSummaryTile';
import type { AppBuilderComponentState } from '@/types/base';
import '@testing-library/jest-dom';

jest.mock('@adobe/react-spectrum', () => ({
    // The tile now routes through DashboardTile, which wraps it in a
    // TooltipTrigger so the dot has words. Rendered inline for queryability.
    TooltipTrigger: ({ children }: any) => <>{children}</>,
    Tooltip: ({ children }: any) => <span role="tooltip">{children}</span>,
    ActionButton: ({
        children,
        onPress,
        isDisabled,
        isQuiet: _q,
        UNSAFE_className,
        ...props
    }: any) => (
        <button onClick={onPress} disabled={isDisabled} className={UNSAFE_className} {...props}>
            {children}
        </button>
    ),
    Text: ({ children, UNSAFE_className, ...props }: any) => (
        <span className={UNSAFE_className} {...props}>
            {children}
        </span>
    ),
}));

jest.mock('@spectrum-icons/workflow/Data', () => ({
    __esModule: true,
    default: () => <span data-testid="icon-data" />,
}));

function getClient() {
    const { webviewClient } = require('@/core/ui/utils/WebviewClient');
    return webviewClient as { postMessage: jest.Mock };
}

const DEPLOYED: AppBuilderComponentState = {
    kind: 'integration',
    status: 'deployed',
    source: { owner: 'acme', repo: 'a' },
};

function components(
    // 'deploying' is the live row-status vocabulary (AppBuilderComponentRowStatus);
    // the tile ranks it in SEVERITY even though the persisted union lacks it.
    ...statuses: Array<AppBuilderComponentState['status'] | 'deploying'>
): Record<string, AppBuilderComponentState> {
    return Object.fromEntries(
        statuses.map((status, i) => [
            `app-${i}`,
            { ...DEPLOYED, status } as AppBuilderComponentState,
        ])
    );
}

beforeEach(() => {
    jest.clearAllMocks();
});

describe('IntegrationsSummaryTile', () => {
    // A project with no Adobe org still gets the tile: it is the only way in to add the first
    // integration, and the add flow signs in itself (release walk 2026-10-28).
    it('renders on a project with no integrations and no Adobe org, with no dot', () => {
        render(<IntegrationsSummaryTile appBuilderComponents={{}} />);

        expect(screen.getByText('Integrations')).toBeInTheDocument();
        expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
    });

    // No count: "how many?" is idle trivia from the dashboard next to "is
    // anything broken?", and it put a number on a tile whose row-neighbours
    // carry none. The status dot is the whole payload.
    it('renders NO count', () => {
        render(
            <IntegrationsSummaryTile
                hasMesh
                appBuilderComponents={components('deployed', 'deployed')}
            />
        );

        expect(screen.queryByTestId('integrations-tile-count')).not.toBeInTheDocument();
        expect(screen.getByRole('button')).not.toHaveTextContent(/\d/);
    });

    // REGRESSION: `.dashboard-action-button:hover *` blanks every descendant
    // background to transparent to kill Spectrum's internal hover fills. The dot
    // IS a background, so it vanished under the pointer — on the exact gesture
    // preceding a click through to check on it. The marker class is its exemption.
    it('carries the marker exempting the dot from the tile hover-blanking rule', () => {
        render(
            <IntegrationsSummaryTile appBuilderComponents={components('error')} />
        );

        expect(screen.getByTestId('integrations-tile-dot')).toHaveClass('tile-status-dot');
    });

    describe('worst-status dot (most alarming wins)', () => {
        it.each([
            [['deployed', 'not-deployed'], 'neutral'],
            [['not-deployed', 'deploying'], 'info'],
            [['deploying', 'stale'], 'warning'],
            [['stale', 'error'], 'error'],
            [['error', 'deployed'], 'error'],
        ])('%s → %s', (statuses, expected) => {
            render(
                <IntegrationsSummaryTile
                    appBuilderComponents={components(
                        ...(statuses as Array<AppBuilderComponentState['status']>)
                    )}
                />
            );

            expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute(
                'data-variant',
                expected
            );
        });
    });

    it('reads a deployed integration with a recorded update as needing one, as its card does', () => {
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={{
                    'erp-integration': {
                        kind: 'integration',
                        status: 'deployed',
                        source: { owner: 'skukla', repo: 'commerce-erp-integration' },
                        updateAvailable: { commit: 'abc123', checkedAt: '2026-09-17T00:00:00Z' },
                    },
                }}
            />
        );

        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute('data-variant', 'warning');
    });

    it("reports a system's health too: the ERP is a card of its own", () => {
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={{
                    'erp-integration': { ...DEPLOYED },
                    'demo-erp': { ...DEPLOYED, kind: 'system', status: 'error' },
                }}
            />
        );

        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute('data-variant', 'error');
    });

    it('reads a stopped removal as amber, with its words, below a failure only', () => {
        const stopped = { ...DEPLOYED, kind: 'system' as const, removalStopped: 'Nothing was removed.' };
        const { rerender } = render(
            <IntegrationsSummaryTile appBuilderComponents={{ a: { ...DEPLOYED }, b: stopped }} />
        );

        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute('data-variant', 'warning');
        expect(screen.getByRole('tooltip')).toHaveTextContent('Removal stopped');

        rerender(
            <IntegrationsSummaryTile
                appBuilderComponents={{ a: { ...DEPLOYED, status: 'error' }, b: stopped }}
            />
        );
        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute('data-variant', 'error');
    });

    // 'unknown' is a real persisted status and ranks nowhere, so a stopped removal
    // can be the ONLY thing the tile has to say. It must still say it.
    it('reads a stopped removal as amber when nothing else on the tile is rankable', () => {
        const stopped = { ...DEPLOYED, status: 'unknown', removalStopped: 'Nothing was removed.' };
        const map = { a: stopped } as unknown as Record<string, AppBuilderComponentState>;

        render(<IntegrationsSummaryTile appBuilderComponents={map} />);

        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute('data-variant', 'warning');
        expect(screen.getByRole('tooltip')).toHaveTextContent('Removal stopped');
    });

    // A mesh whose delete did not go through stops its removal like an integration (AB-99):
    // its card says "Removal stopped", so the tile must too.
    it('reads a stopped mesh removal as amber', () => {
        const mesh = { ...DEPLOYED, kind: 'mesh' as const, removalStopped: 'API Mesh was not deleted.' };

        render(<IntegrationsSummaryTile hasMesh meshStatus="deployed" appBuilderComponents={{ m: mesh }} />);

        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute('data-variant', 'warning');
        expect(screen.getByRole('tooltip')).toHaveTextContent('Removal stopped');
    });

    it('ignores a mesh record with no mesh card, as the surface does', () => {
        const mesh = { ...DEPLOYED, kind: 'mesh' as const, removalStopped: 'API Mesh was not deleted.' };

        render(<IntegrationsSummaryTile appBuilderComponents={{ a: { ...DEPLOYED }, m: mesh }} />);

        expect(screen.queryByTestId('integrations-tile-dot')).toBeNull();
    });

    describe('mesh health folds into the same dot', () => {
        // Without this the mesh could be broken and the dashboard would look
        // healthy — the regression the tile exists to prevent, since the mesh
        // card left the dashboard with the grid.
        it('reports a mesh error even when every integration is healthy', () => {
            render(
                <IntegrationsSummaryTile
                    hasMesh
                    meshStatus="error"
                    appBuilderComponents={components('deployed', 'deployed')}
                />
            );

            expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute(
                'data-variant',
                'error'
            );
        });

        it('maps mesh config drift to the warning dot (same mapping as the card)', () => {
            render(
                <IntegrationsSummaryTile
                    hasMesh
                    meshStatus="config-changed"
                    appBuilderComponents={components('deployed')}
                />
            );

            expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute(
                'data-variant',
                'warning'
            );
        });

        it('ignores the in-flight "checking" mesh state (not a health signal)', () => {
            render(
                <IntegrationsSummaryTile
                    hasMesh
                    meshStatus={undefined}
                    appBuilderComponents={components('deployed')}
                />
            );

            // Healthy wears no dot at all — the only signal is the absence of one.
            expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        });

        // BOTH of these were invisible here until 2026-09-06: the precedence
        // table ranked five states and the mesh can be in seven, so a mesh
        // needing sign-in or missing required config showed a warning dot on its
        // card on the integrations surface and NO dot on this tile. The tile
        // exists to stop the dashboard looking healthy while the mesh is not.
        it.each<[string, string, string]>([
            ['needs-auth', 'warning', 'Session expired'],
            ['config-incomplete', 'warning', 'Incomplete'],
        ])('reports a %s mesh with the same words its card uses', (status, variant, label) => {
            render(
                <IntegrationsSummaryTile
                    hasMesh
                    meshStatus={status as 'needs-auth'}
                    appBuilderComponents={components('deployed')}
                />
            );

            expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute(
                'data-variant',
                variant
            );
            expect(screen.getByRole('tooltip')).toHaveTextContent(label);
        });

        it('ignores mesh status entirely when the project has no mesh', () => {
            render(
                <IntegrationsSummaryTile
                    meshStatus="error"
                    appBuilderComponents={components('deployed')}
                />
            );

            // Healthy wears no dot at all — the only signal is the absence of one.
            expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        });
    });

    // The keyed map holds BOTH kinds. A `kind: 'mesh'` entry is the mesh's
    // persisted record, and the mesh reaches the dot through `hasMesh` +
    // `meshStatus` instead — counting the record too would let a torn-down mesh
    // keep voting through a stale row nothing else reads.
    describe('the persisted mesh record is not an integration', () => {
        it('ignores a failed mesh RECORD on a project with no mesh', () => {
            render(
                <IntegrationsSummaryTile
                    appBuilderComponents={{
                        'api-mesh': { ...DEPLOYED, kind: 'mesh', status: 'error' },
                        'app-0': DEPLOYED,
                    }}
                />
            );

            // Healthy wears no dot at all — the only signal is the absence of one.
            expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        });

        it('shows no dot at all when the mesh record is the only entry', () => {
            render(
                <IntegrationsSummaryTile
                    appBuilderComponents={{
                        'api-mesh': { ...DEPLOYED, kind: 'mesh', status: 'error' },
                    }}
                />
            );

            expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        });
    });

    // The dot reports HEALTH. With nothing deployed there is no health to
    // report, and a `?? 'success'` fallback on the precedence lookup painted an
    // empty project green — "all good" about nothing at all.
    describe('nothing to report → no dot', () => {
        it('shows no dot when the project has no integrations and no mesh', () => {
            render(<IntegrationsSummaryTile appBuilderComponents={{}} />);

            expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
            // The tile itself still renders — it is the way IN to add the first one.
            expect(screen.getByText('Integrations')).toBeInTheDocument();
        });

        it('shows no dot when the only mesh is still being checked', () => {
            render(
                <IntegrationsSummaryTile
                    hasMesh
                    meshStatus="checking"
                    appBuilderComponents={{}}
                />
            );

            expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        });

        it('still shows a dot once a mesh resolves, with no integrations', () => {
            render(
                <IntegrationsSummaryTile
                    hasMesh
                    meshStatus="error"
                    appBuilderComponents={{}}
                />
            );

            expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute(
                'data-variant',
                'error'
            );
        });
    });

    it('opens the integrations surface on press', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={components('deployed')}
            />
        );

        await user.click(screen.getByRole('button', { name: /integrations/i }));

        expect(getClient().postMessage).toHaveBeenCalledWith('openIntegrations');
    });

    // THE BUG (2026-08-04, reported live): the integration CARD's blue dot blinked
    // while work was in flight; the same blue dot on this tile sat still. The tile
    // hand-rolled its dot markup instead of using StatusDot, so it never got the
    // pulse — motion was a caller responsibility rather than a property of the
    // status. This tile is the surface that proved it.
    it('pulses while an integration is deploying', () => {
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={components('deploying')}
            />
        );

        const dot = screen.getByTestId('integrations-tile-dot');
        expect(dot).toHaveAttribute('data-variant', 'info');
        expect(dot).toHaveClass('status-dot--pulse');
    });

    it('does not pulse once everything has settled', () => {
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={components('stale')}
            />
        );

        expect(screen.getByTestId('integrations-tile-dot')).not.toHaveClass('status-dot--pulse');
    });
});

/**
 * The dot needs words. It shipped without any.
 *
 * This tile carried a coloured dot — amber for drift, red for a failed deploy —
 * with nothing to hover and no text anywhere on the dashboard saying what it
 * meant. You had to open the integrations surface to find out whether the colour
 * was worth caring about, which is the opposite of what a summary is for.
 *
 * The wording comes from the shared status vocabulary, so the tooltip cannot
 * disagree with the card the surface shows for the same state.
 */
describe('IntegrationsSummaryTile — the dot explains itself', () => {
    const integration = (status: AppBuilderComponentState['status']): AppBuilderComponentState => ({
        kind: 'integration',
        status,
        source: { owner: 'acme', repo: 'widget' },
    });

    it.each<[AppBuilderComponentState['status'], string]>([
        ['error', 'Deploy failed'],
        ['stale', 'Update needed'],
        ['not-deployed', 'Not deployed'],
    ])('says what a %s dot means', (status, label) => {
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={{ a: integration(status) }}
            />
        );

        expect(screen.getByRole('tooltip')).toHaveTextContent(label);
    });

    it('describes the WORST state, matching the dot', () => {
        // One failure behind three healthy integrations is the case the dot
        // exists for; the words must agree with the colour.
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={{
                    a: integration('deployed'),
                    b: integration('error'),
                    c: integration('deployed'),
                }}
            />
        );

        expect(screen.getByTestId('integrations-tile-dot')).toHaveAttribute(
            'data-variant',
            'error'
        );
        expect(screen.getByRole('tooltip')).toHaveTextContent('Deploy failed');
    });

    it('keeps its description, with the words on hover and in its accessible name', () => {
        render(
            <IntegrationsSummaryTile
                appBuilderComponents={{ a: integration('error') }}
            />
        );

        const card = screen.getByRole('button', { name: 'Integrations, Deploy failed' });
        expect(within(card).getByText('Connected systems')).toBeInTheDocument();
    });

    // Owner, 2026-10-06: the green dot was the one status always showing, and the
    // furthest from its label. Healthy is now silent, like every other tile.
    it('wears no dot and no words when everything is deployed', () => {
        render(
            <IntegrationsSummaryTile
                hasMesh
                meshStatus="deployed"
                appBuilderComponents={{ a: integration('deployed'), b: integration('deployed') }}
            />
        );

        expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        expect(screen.queryByText('Deployed')).not.toBeInTheDocument();
        expect(screen.getByRole('tooltip')).toHaveTextContent(/integrations/i);
    });

    it('still explains the tile when there is no dot to explain', () => {
        // Nothing deployed yet: no dot, but the tile is the way IN, so it says so.
        render(<IntegrationsSummaryTile appBuilderComponents={{}} />);

        expect(screen.queryByTestId('integrations-tile-dot')).not.toBeInTheDocument();
        expect(screen.getByRole('tooltip')).toHaveTextContent(/integrations/i);
    });
});
