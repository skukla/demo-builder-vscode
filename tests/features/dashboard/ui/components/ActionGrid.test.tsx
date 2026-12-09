/**
 * ActionGrid Component Tests
 *
 * Zone membership, gating and interactions. Two siblings hold the rest:
 * ActionGrid-overflow.test.tsx (More menu contents, gating, Delete isolation)
 * and ActionGrid-zoneStatus.test.tsx (the per-zone status lines).
 *
 * Mocks, fixtures and the SUT import live in ActionGrid.testUtils — importing
 * ActionGrid here directly would bind it to real Spectrum (see that file).
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { ActionGrid, defaultProps, edsProps, getZone } from './ActionGrid.testUtils';

describe('ActionGrid', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('Datapacks tile', () => {
        // Demo Builder's datapack store works with no Data Installer address, so every SC
        // gets the tile; the address only adds the Data Installer's packs to the list.
        it('is offered with no Data Installer flag from the host', () => {
            render(<ActionGrid {...defaultProps} />);

            expect(screen.getByText('Datapacks')).toBeInTheDocument();
        });

        it('is offered on EDS projects too', () => {
            render(<ActionGrid {...edsProps} />);

            expect(screen.getByText('Datapacks')).toBeInTheDocument();
        });
    });

    describe('AI tile removal', () => {
        it('should not render an AI tile (AI lives in the sidebar)', () => {
            render(<ActionGrid {...defaultProps} />);

            expect(screen.queryByText('AI')).not.toBeInTheDocument();
        });

        it('should not render an AI tile for EDS projects', () => {
            render(<ActionGrid {...edsProps} />);

            expect(screen.queryByText('AI')).not.toBeInTheDocument();
        });

        it('should not render an Open in Claude Code tile', () => {
            render(<ActionGrid {...defaultProps} />);

            expect(screen.queryByText('Open in Claude Code')).not.toBeInTheDocument();
        });
    });

    describe('Labelled rows (owner, 2026-10-06)', () => {
        it.each([
            ['a non-EDS', () => defaultProps, ['Open', 'Build', 'Share']],
            ['an EDS', () => edsProps, ['Open', 'Storefront', 'Build', 'Share']],
        ])('gives %s project one headed row per job, in order', (_label, props, expected) => {
            render(<ActionGrid {...props()} />);

            expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
                expected
            );
        });

        it.each([
            ['open', 'Open'],
            ['build', 'Build'],
            ['share', 'Share'],
        ])('names the %s row by its heading, so it is announced as a group', (zone, title) => {
            const { container } = render(<ActionGrid {...defaultProps} />);

            expect(getZone(container, zone)).toHaveAttribute('aria-label', title);
        });
    });

    describe('Open row', () => {
        // PL-123: a local demo's row keeps room for Restart, so starting it changes no card's shape.
        it.each([
            ['a stopped local demo', () => defaultProps, true],
            ['a running local demo', () => ({ ...defaultProps, isRunning: true }), true],
            ['a storefront project', () => edsProps, false],
        ])('keeps room for six cards on %s: %s', (_label, props, expected) => {
            const { container } = render(<ActionGrid {...props()} />);

            const row = container.querySelector('.dashboard-card-row') as HTMLElement;
            expect(row.classList.contains('dashboard-card-row--six')).toBe(expected);
        });

        it('makes cards of the in-demo destinations, each saying where it goes', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const cards = Array.from(
                container.querySelectorAll('.dashboard-card-row > .dashboard-action-button')
            );
            // Integrations is on every project, an Adobe org or not (2026-10-28).
            expect(cards.map((n) => n.querySelector('.icon-label')?.textContent)).toEqual([
                'Open in Browser',
                'Author Content',
                'Manage Commerce',
                'Integrations',
                'Datapacks',
            ]);
            expect(cards.map((n) => n.querySelector('.dashboard-tile-description')?.textContent)).toEqual([
                'The live storefront',
                'Edit storefront pages',
                'The Commerce Admin',
                'Connected systems',
                // Datapacks names the demo's pack once the extension answers (DataInstallerTile.test).
                undefined,
            ]);
        });

        it('makes Integrations an Open card, not a Build line, with or without an Adobe org', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const cards = Array.from(
                container.querySelectorAll('.dashboard-card-row > .dashboard-action-button')
            );
            expect(cards.map((n) => n.querySelector('.icon-label')?.textContent)).toEqual([
                'Open in Browser',
                'Author Content',
                'Manage Commerce',
                'Integrations',
                'Datapacks',
            ]);
            expect(cards[3].querySelector('.dashboard-tile-description')?.textContent).toBe('Connected systems');
            expect(within(getZone(container, 'build')).queryByText('Integrations')).not.toBeInTheDocument();
        });

        it('keeps AEM Assets in Build, Datapacks out of it, and nothing beside the Open cards', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const build = Array.from(getZone(container, 'build').querySelectorAll('.icon-label')).map(
                (n) => n.textContent
            );
            expect(build).toContain('AEM Assets');
            expect(build).not.toContain('Datapacks');
            expect(getZone(container, 'open').querySelector('.dashboard-compact-list')).toBeNull();
        });

        it('has no Dev Console on the dashboard (each integration card opens its own workspace)', () => {
            render(<ActionGrid {...edsProps} />);

            expect(screen.queryByText('Dev Console')).not.toBeInTheDocument();
        });

        it('names a card by its title alone', () => {
            render(<ActionGrid {...edsProps} />);

            expect(screen.getByRole('button', { name: 'Manage Commerce' })).toBeInTheDocument();
        });

        it('renders only Open as big tiles; the other groups are compact lists', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const compact = Array.from(
                container.querySelectorAll('.dashboard-zone-section--compact')
            ).map((n) => n.getAttribute('data-zone'));
            expect(compact).toEqual(['storefront', 'build', 'share']);
            expect(getZone(container, 'open').className).not.toContain('--compact');
        });

        it('runs its handler when AEM Assets is pressed', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...defaultProps} />);

            await user.click(screen.getByText('AEM Assets'));

            expect(defaultProps.handleOpenAemAssets).toHaveBeenCalled();
        });

        it('should place Start in the Open row when not running (non-EDS)', () => {
            const { container } = render(<ActionGrid {...defaultProps} isRunning={false} />);

            const primary = getZone(container, 'open');
            expect(primary).toBeInTheDocument();
            expect(within(primary).getByText('Start')).toBeInTheDocument();
            expect(within(primary).queryByText('Stop')).not.toBeInTheDocument();
        });

        it('should place Stop in the Open row when running (non-EDS)', () => {
            const { container } = render(<ActionGrid {...defaultProps} isRunning={true} />);

            const primary = getZone(container, 'open');
            expect(within(primary).getByText('Stop')).toBeInTheDocument();
            expect(within(primary).queryByText('Start')).not.toBeInTheDocument();
        });

        it('should place Open in Browser in the Open row', () => {
            const { container } = render(<ActionGrid {...defaultProps} />);

            const primary = getZone(container, 'open');
            expect(within(primary).getByText('Open in Browser')).toBeInTheDocument();
        });

        it('should place the Author button in the Open row for EDS projects', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const primary = getZone(container, 'open');
            expect(within(primary).getByText('Author Content')).toBeInTheDocument();
        });

        it('labels the Author button "Author Content" regardless of the resolved experience', () => {
            render(<ActionGrid {...edsProps} />);

            // Static label — the resolved experience still decides WHERE the
            // action opens (backend-side), not the tile text.
            expect(screen.getByRole('button', { name: 'Author Content' })).toBeInTheDocument();
            expect(screen.queryByText(/Author in/)).not.toBeInTheDocument();
        });

        it('should not render an Author button for non-EDS projects', () => {
            render(<ActionGrid {...defaultProps} />);

            expect(screen.queryByText('Author Content')).not.toBeInTheDocument();
        });

        it('accents only the one primary action: Open in Browser for EDS', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const accented = Array.from(
                container.querySelectorAll('.dashboard-action-button--hero')
            ).map((n) => n.querySelector('.icon-label')?.textContent);
            expect(accented).toEqual(['Open in Browser']);
        });

        it('accents only the one primary action: Start/Stop for non-EDS', () => {
            const { container } = render(<ActionGrid {...defaultProps} />);

            const accented = Array.from(
                container.querySelectorAll('.dashboard-action-button--hero')
            ).map((n) => n.querySelector('.icon-label')?.textContent);
            expect(accented).toEqual(['Start']);
        });

        it('should not render Start/Stop in the Open row for EDS projects', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const primary = getZone(container, 'open');
            expect(within(primary).queryByText('Start')).not.toBeInTheDocument();
            expect(within(primary).queryByText('Stop')).not.toBeInTheDocument();
        });
    });

    describe('Manage Commerce Tile', () => {
        it('should place Manage Commerce in the Open row (non-EDS)', () => {
            const { container } = render(<ActionGrid {...defaultProps} />);

            const primary = getZone(container, 'open');
            expect(within(primary).getByText('Manage Commerce')).toBeInTheDocument();
        });

        it('should place Manage Commerce in the Open row for EDS projects', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const primary = getZone(container, 'open');
            expect(within(primary).getByText('Manage Commerce')).toBeInTheDocument();
        });

        it('should not disable Manage Commerce while isOpeningBrowser (resolves backend-side)', () => {
            render(<ActionGrid {...defaultProps} isOpeningBrowser={true} />);

            expect(screen.getByText('Manage Commerce').closest('button')).not.toBeDisabled();
        });

        it('should call handleOpenAdminPanel when Manage Commerce clicked', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...defaultProps} />);

            await user.click(screen.getByText('Manage Commerce'));

            expect(defaultProps.handleOpenAdminPanel).toHaveBeenCalled();
        });
    });

    describe('Storefront Zone (EDS only)', () => {
        it('should not render a storefront zone for non-EDS projects', () => {
            const { container } = render(<ActionGrid {...defaultProps} />);

            expect(getZone(container, 'storefront')).not.toBeInTheDocument();
        });

        it('should render a storefront zone for EDS projects', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            expect(getZone(container, 'storefront')).toBeInTheDocument();
        });

        it('orders Republish, Sync Storefront, Refresh Blocks, Site Access', () => {
            const { container } = render(
                <ActionGrid
                    {...edsProps}
                    handleRefreshBlockLibrary={jest.fn()}
                    handleOpenSiteAccess={jest.fn()}
                />
            );

            const labels = Array.from(
                getZone(container, 'storefront').querySelectorAll('.icon-label')
            ).map((n) => n.textContent);
            expect(labels).toEqual([
                'Republish',
                'Sync Storefront',
                'Refresh Blocks',
                'Site Access',
            ]);
        });

        it('says Refresh Blocks rebuilds the list from the storefront\'s code and pages', () => {
            // step-02 of the block-library plan: the list no longer comes from
            // component-definition.json, so the hover text names what it does read.
            render(<ActionGrid {...edsProps} handleRefreshBlockLibrary={jest.fn()} />);

            // The mocked TooltipTrigger renders the tooltip right after its button.
            const tip = screen.getByText('Refresh Blocks').closest('button')?.nextElementSibling;
            expect(tip?.getAttribute('role')).toBe('tooltip');
            expect(tip?.textContent).toBe(
                'Rebuild the DA.live block list from the storefront\'s code and pages',
            );
        });

        it('should not place the Author button in the storefront zone', () => {
            const { container } = render(<ActionGrid {...edsProps} />);

            const storefront = getZone(container, 'storefront');
            expect(within(storefront).queryByText('Author Content')).not.toBeInTheDocument();
        });

        it('should not render Sync Storefront for non-EDS projects', () => {
            render(<ActionGrid {...defaultProps} />);

            expect(screen.queryByText('Sync Storefront')).not.toBeInTheDocument();
        });

        it('survives without handleSyncStorefront — a tile with no handler is absent', () => {
            const { handleSyncStorefront: _handleSyncStorefront, ...edsNoSync } = edsProps;
            const { container } = render(<ActionGrid {...edsNoSync} />);

            expect(getZone(container, 'storefront')).toBeInTheDocument();
            expect(screen.queryByText('Sync Storefront')).not.toBeInTheDocument();
        });
    });

    describe('Build Zone', () => {

        it('should place Configure in the build zone', () => {
            const { container } = render(<ActionGrid {...defaultProps} />);

            const build = getZone(container, 'build');
            expect(within(build).getByText('Configure')).toBeInTheDocument();
        });

        it('never renders a Deploy Mesh tile (mesh lives in the integrations list, D3 Step 08)', () => {
            render(<ActionGrid {...defaultProps} />);

            expect(screen.queryByText('Deploy Mesh')).not.toBeInTheDocument();
        });
    });

    describe('Open Browser Gating', () => {
        it('should disable Open button when not running (non-EDS)', () => {
            render(<ActionGrid {...defaultProps} isRunning={false} />);

            const openButton = screen.getByText('Open in Browser').closest('button');
            expect(openButton).toBeDisabled();
        });

        it('should enable Open button when running (non-EDS)', () => {
            render(<ActionGrid {...defaultProps} isRunning={true} />);

            const openButton = screen.getByText('Open in Browser').closest('button');
            expect(openButton).not.toBeDisabled();
        });

        it('should disable Open button when isOpeningBrowser is true (non-EDS)', () => {
            render(<ActionGrid {...defaultProps} isRunning={true} isOpeningBrowser={true} />);

            const openButton = screen.getByText('Open in Browser').closest('button');
            expect(openButton).toBeDisabled();
        });

        it('should disable EDS Open in Browser only while isOpeningBrowser', () => {
            render(<ActionGrid {...edsProps} isOpeningBrowser={false} />);
            expect(screen.getByText('Open in Browser').closest('button')).not.toBeDisabled();
        });

        it('should disable EDS Open in Browser when isOpeningBrowser is true', () => {
            render(<ActionGrid {...edsProps} isOpeningBrowser={true} />);
            expect(screen.getByText('Open in Browser').closest('button')).toBeDisabled();
        });
    });

    describe('Start/Stop Gating', () => {
        it('should disable Start when isStartDisabled is true', () => {
            render(<ActionGrid {...defaultProps} isRunning={false} isStartDisabled={true} />);

            expect(screen.getByText('Start').closest('button')).toBeDisabled();
        });

        it('should disable Stop when isStopDisabled is true', () => {
            render(<ActionGrid {...defaultProps} isRunning={true} isStopDisabled={true} />);

            expect(screen.getByText('Stop').closest('button')).toBeDisabled();
        });
    });

    describe('Mesh Action Disabled State', () => {
        it('should disable Configure when isMeshActionDisabled is true', () => {
            render(<ActionGrid {...defaultProps} isMeshActionDisabled={true} />);

            const configureButton = screen.getByText('Configure').closest('button');
            expect(configureButton).toBeDisabled();
        });
    });

    describe('Button Interactions', () => {
        it('should call handleStartDemo when Start clicked', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...defaultProps} isRunning={false} />);

            await user.click(screen.getByText('Start'));

            expect(defaultProps.handleStartDemo).toHaveBeenCalled();
        });

        it('should call handleStopDemo when Stop clicked', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...defaultProps} isRunning={true} />);

            await user.click(screen.getByText('Stop'));

            expect(defaultProps.handleStopDemo).toHaveBeenCalled();
        });

        it('should call handleOpenBrowser when Open clicked (non-EDS)', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...defaultProps} isRunning={true} />);

            await user.click(screen.getByText('Open in Browser'));

            expect(defaultProps.handleOpenBrowser).toHaveBeenCalled();
        });

        it('should call handleConfigure when Configure clicked', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...defaultProps} />);

            await user.click(screen.getByText('Configure'));

            expect(defaultProps.handleConfigure).toHaveBeenCalled();
        });
    });

    describe('EDS-Specific Interactions', () => {
        it('should call handleOpenLiveSite when Open in Browser clicked (EDS)', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...edsProps} />);

            await user.click(screen.getByText('Open in Browser'));

            expect(edsProps.handleOpenLiveSite).toHaveBeenCalled();
        });

        it('should call handleOpenDaLive when the Author button clicked', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...edsProps} />);

            await user.click(screen.getByText('Author Content'));

            expect(edsProps.handleOpenDaLive).toHaveBeenCalled();
        });

        it('keeps the static "Author Content" label for the EW experience too', () => {
            render(<ActionGrid {...edsProps} />);

            expect(screen.getByRole('button', { name: 'Author Content' })).toHaveTextContent(
                'Author Content'
            );
        });

        it('renders no authoring-experience flip/switch control (relocated to Configure)', () => {
            // The flip control moved to the Configure webview (setup-time preference).
            render(<ActionGrid {...edsProps} />);

            expect(screen.queryByText('Switch to Experience Workspace')).not.toBeInTheDocument();
            expect(screen.queryByText('Switch to DA.live Classic')).not.toBeInTheDocument();
        });

        it('should call handleSyncStorefront when Sync Storefront clicked', async () => {
            const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
            render(<ActionGrid {...edsProps} />);

            await user.click(screen.getByText('Sync Storefront'));

            expect(edsProps.handleSyncStorefront).toHaveBeenCalled();
        });
    });
});
