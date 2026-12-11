/**
 * ActionGrid Component
 *
 * Displays the project dashboard actions as labelled groups of tiles, one per
 * job the SC is doing (owner, 2026-10-06). Headings came back because the actions
 * no longer fit one row: they were dropped on 2026-07-09 when a single strip of
 * self-describing tiles needed no captions, and the overflow that grew instead
 * hid everyday doors (AEM Assets, Dev Console, Sync, Site Access) beside Delete.
 *
 *  - Open (cards): where you go to use the project. Start/Stop + Restart
 *    (non-EDS), Open in Browser, Author Content (EDS), Manage Commerce,
 *    Integrations, Datapacks, each saying where it leads. Every one opens a
 *    surface; none changes the project.
 *    Integrations moved up from Build on 2026-10-06 and Datapacks on 2026-11-05
 *    (owner): each is a destination of the same weight as the others.
 *  - Storefront (EDS only): keeping the site itself in shape. Republish (the
 *    remedy carrying the drift dot), Sync Storefront, Refresh Blocks, Site Access.
 *  - Build: what the demo contains. Edit (what it HAS), Configure (their
 *    values), AEM Assets (the products' images), then
 *    — set apart — Reset (a "Needs reset" dot when the storefront is behind how
 *    Demo Builder builds storefronts now) and Delete.
 *  - Share: moving a demo between people. Share Demo (one dialog, a link or a
 *    file, since 2026-10-22), Save as Package (EDS only, since EDS-72: the card
 *    on the SC's own Welcome step), Change Source (only for a project built on
 *    an added demo).
 *
 * AEM Assets and Dev Console sat beside the Open cards until Integrations made
 * a fourth card and they ran past the content band (owner, 2026-10-06). They
 * were never one job: AEM Assets prepares demo data (images for SKUs), so it
 * went to Build; Dev Console shows how an integration works, which
 * each integration card's Open already does at THAT integration's workspace —
 * the dashboard link reached only the project's main one — so it left the
 * dashboard.
 *
 * A status is a dot and nothing else on the surface, and its words are on hover
 * (owner, 2026-11-01). Storefront, Build and Share are compact lists, where the dot
 * sits right after the label; on an Open card it sits beside the title.
 *
 * (Logs moved to the sidebar Logs utility; Rename is inline on the dashboard
 * title / project card name. Deploy Mesh retired in ADR-011 D3 Step 08 — the
 * mesh deploys from its integrations-list row.)
 *
 * WHERE A STATUS GOES
 *
 * Environment health -> the masthead band (DashboardStatusHeader). Artifact
 * state -> the zone that owns the part.
 *
 * "Environment" means whether the tooling works at all: AI Ready, IMS Org.
 * Those would still be meaningful on an empty project, and each carries its own
 * one-shot fix on the badge. "Artifact" means the thing being built — the
 * frontend, the mesh, the integrations — whose fixes are actions down here.
 *
 * It is carried by a REMEDY TILE, not a status line: the button that fixes the
 * state, wearing an amber dot when the fix is due, with a tooltip saying why.
 * Every dotted tile goes through `DashboardTile`, whose `status` prop carries
 * the dot and its wording as one value — a dot with no explanation is not
 * expressible, which is how the integrations tile once shipped a naked one.
 * Restart in Primary, Republish in Storefront, and the Integrations tile that
 * routes to its surface. A status line inside a zone was tried first and
 * dangled off the end of the tile row.
 *
 * Which tile gets the dot is the load-bearing detail. Republish carries the
 * storefront's, NOT Sync Storefront: Sync pushes storefront CODE and never
 * touches `edsStorefrontStatusSummary`, so its dot would point at a button that
 * does not fix what it reports.
 *
 * The Primary zone gets no runtime status of its own — Start/Stop already says
 * whether the demo is up.
 *
 * The rule came from breaking it. The frontend's status lived in the masthead
 * while its fixes lived here — the republish buried in the More overflow, the
 * restart nowhere at all — so it was the only status that named a problem and
 * offered nothing to do about it. It also carried two unrelated axes in one
 * badge (EDS publish state and the non-EDS dev server); splitting it by zone
 * separated them.
 *
 * Republish Content left the More overflow when it gained a tile. One action,
 * one door — and the menu was the worse one, hiding the remedy for a state the
 * dashboard was displaying under "rarely used actions".
 *
 * Gating is behavioral, not displayed: Author Content and the Storefront row
 * render only for EDS projects; Start/Stop only for non-EDS. A tile whose
 * handler the host did not wire is absent, never a dead door.
 *
 * AI access is provided globally via the sidebar (Chat + Prompts) — the MCP
 * is wired at the extension level, so a project-scoped AI tile here would be
 * a redundant second door to the same surface.
 *
 * @module features/dashboard/ui/components/ActionGrid
 */

import React from 'react';
import type { OpeningTile } from '../hooks/useDashboardActions';
import type { MeshStatus, StatusDisplay } from '../hooks/useDashboardStatus';
import { BuildZone } from './BuildZone';
import { IntegrationsSummaryTile } from './IntegrationsSummaryTile';
import { OpenZone } from './OpenZone';
import { ShareZone } from './ShareZone';
import { StorefrontZone, type DraftExamplesTile } from './StorefrontZone';
import type { AppBuilderComponentState } from '@/types/base';
import type { FinishSetupStatus } from '@/types/webviewPayloads';

/**
 * Props for the ActionGrid component
 */
export interface ActionGridProps {
    /** Whether this is an EDS project (always published, no start/stop) */
    isEds?: boolean;
    /** Whether demo is currently running (ignored for EDS projects) */
    isRunning: boolean;
    /** Whether Start button should be disabled (ignored for EDS projects) */
    isStartDisabled: boolean;
    /** Whether Stop button should be disabled (ignored for EDS projects) */
    isStopDisabled: boolean;
    /** Whether mesh-related actions (Configure) should be disabled */
    isMeshActionDisabled: boolean;
    appBuilderComponents?: Record<string, AppBuilderComponentState>;
    hasMesh?: boolean;
    meshStatus?: MeshStatus;
    /** Whether browser is currently opening */
    isOpeningBrowser: boolean;
    /** The tile whose private Chrome window is opening; its icon is a spinner meanwhile. */
    openingTile?: OpeningTile;
    /**
     * The artifact's own status, rendered INSIDE the zone that owns it — the
     * runtime line in Primary for non-EDS, the publish line in Storefront for
     * EDS. It used to be a masthead badge beside AI Ready and IMS Org; those two
     * are environment health, this is the thing being built, and the split is
     * why this one named a problem while offering no fix.
     *
     * Its `remedy` selects the inline action: `restart` -> handleRestartDemo,
     * `republish` -> handleRepublishContent.
     */
    demoStatus?: StatusDisplay;
    /** Handler for the Restart remedy (non-EDS, config changed while running) */
    handleRestartDemo?: () => void;
    /** Handler for Start button (non-EDS only) */
    handleStartDemo: () => void;
    /** Handler for Stop button (non-EDS only) */
    handleStopDemo: () => void;
    /** Handler for Open in Browser button (non-EDS only) */
    handleOpenBrowser: () => void;
    /** Handler for Open Live Site button (EDS only) */
    handleOpenLiveSite?: () => void;
    /** Handler for Open DA.live button (EDS only) */
    handleOpenDaLive?: () => void;
    /** Handler for the Manage Commerce button (admin URL resolved backend-side) */
    handleOpenAdminPanel: () => void;
    /** Handler for Sync Storefront button (EDS projects only) */
    handleSyncStorefront?: () => void;
    /** Handler for the Site Access tile (EDS projects only) */
    handleOpenSiteAccess?: () => void;
    /** The storefront is behind how Demo Builder builds storefronts now: the Reset tile says so. */
    needsReset?: boolean;
    /** Handler for the Refresh Block Library tile (EDS projects only) */
    handleRefreshBlockLibrary?: () => void;
    /** The Draft Examples tile (EDS projects only, EDS-71 step 4c) */
    draftExamples?: DraftExamplesTile;
    /** Handler for the Republish tile (EDS projects only) */
    handleRepublishContent?: () => void;
    /** Handler for Configure button */
    handleConfigure: () => void;
    /**
     * Handler for the AEM Assets tile (EDS-21). Always offered: the
     * bound AEM is a setting the webview cannot read, so the host resolves it
     * and, when none is set, offers the setting instead of failing.
     */
    handleOpenAemAssets: () => void;
    /**
     * Handler for the Edit tile. Opens the wizard in edit mode for
     * the current project. Optional — gated like the kebab's Edit action
     * (EDS always; non-EDS only while stopped).
     */
    handleEditProject?: () => void;
    /** Handler for the Share Demo tile: the one dialog for a link or a file */
    handleShareDemo: () => void;
    /**
     * Handler for the Save as Package tile (EDS-72): the card on the SC's own Welcome step, to
     * build new projects from. Shown only for an EDS project, whose storefront the card builds from.
     */
    handleSavePackage?: () => void;
    /**
     * Handler for the Change Demo Source tile. Present only for a
     * project built on an added demo: it points the project at another copy
     * of that demo (the notice offers the same door when the source is gone).
     */
    handleChangeDemoSource?: () => void;
    /** Handler for Reset (always shown, at the foot of Build, before Delete) */
    handleResetProject: () => void;
    /** Handler for Delete button */
    handleDeleteProject: () => void;
    /**
     * What a run left to finish (PL-101): the tile that fixes an open step wears its dot,
     * Republish for the code, Manage Commerce for the root category.
     */
    finishSetup?: FinishSetupStatus;
}

/** Republish's hover while Republish the Code (or the Storefront) is open: why the dot is there. */
const CODE_STEP_TOOLTIP =
    'Republish needed — the live site does not serve the latest storefront code or settings yet';

/** Which tiles a Finish Setup step dots, and the Republish hover that says why. */
function finishSetupDots(finishSetup: FinishSetupStatus | undefined): {
    republishDue: boolean;
    republishTooltip?: string;
    adminDue: boolean;
} {
    const republishDue = finishSetup?.republishDue === true;
    return {
        republishDue,
        ...(republishDue ? { republishTooltip: CODE_STEP_TOOLTIP } : {}),
        adminDue: finishSetup?.adminDue === true,
    };
}

/**
 * Which demo-status colours the Start/Stop tile cannot express on its own.
 *
 * Green and gray are steady states the tile already shows by which verb it
 * offers; dotting those would state the same fact twice. Blue (starting,
 * stopping, configuring) and red (error) look identical on the tile, so they
 * get the dot — and the tooltip supplies the wording.
 */
const LIFECYCLE_DOT: Partial<Record<string, 'info' | 'error'>> = {
    blue: 'info',
    red: 'error',
};

/**
 * Action grid: the dashboard’s tiles in labelled zones (Open, then Storefront,
 * Build and Share as compact lists).
 *
 * Tiles are conditionally rendered/disabled based on project type and state.
 *
 * @param props - Component props
 */
export function ActionGrid({
    isEds = false,
    isRunning,
    isStartDisabled,
    isStopDisabled,
    isMeshActionDisabled,
    isOpeningBrowser,
    openingTile = null,
    demoStatus,
    handleRestartDemo,
    appBuilderComponents,
    hasMesh,
    meshStatus,
    handleStartDemo,
    handleStopDemo,
    handleOpenBrowser,
    handleOpenLiveSite,
    handleOpenDaLive,
    handleOpenAdminPanel,
    handleSyncStorefront,
    handleRefreshBlockLibrary,
    draftExamples,
    handleRepublishContent,
    handleConfigure,
    handleOpenAemAssets,
    handleOpenSiteAccess,
    needsReset = false,
    handleEditProject,
    handleShareDemo,
    handleSavePackage,
    handleChangeDemoSource,
    handleResetProject,
    handleDeleteProject,
    finishSetup,
}: ActionGridProps): React.ReactElement {
    // Edit gating mirrors the kebab's Edit: non-EDS only while stopped, EDS always.
    const canEdit = Boolean(handleEditProject) && (isEds || !isRunning);

    // Which fix is due, from the status named where the state is decided.
    const needsRestart = demoStatus?.remedy === 'restart';
    const steps = finishSetupDots(finishSetup);
    const needsRepublish = demoStatus?.remedy === 'republish' || steps.republishDue;
    // Extracted rather than inlined: a 4-operand && chain in JSX trips the
    // complex-expression SOP scan (tests/sop/complex-expressions.test.ts).
    const canRestart = !isEds && isRunning && Boolean(handleRestartDemo);

    // The Start/Stop tile shows running-vs-stopped by WHICH verb it offers, so a
    // steady state needs no dot. It cannot show the states in between, or a
    // failure, so those get one, and the tooltip carries the words.
    const lifecycleDot = LIFECYCLE_DOT[demoStatus?.color ?? 'green'];

    return (
        <div className="dashboard-zones">
            <OpenZone
                isEds={isEds}
                isRunning={isRunning}
                isStartDisabled={isStartDisabled}
                isStopDisabled={isStopDisabled}
                isOpeningBrowser={isOpeningBrowser}
                openingTile={openingTile}
                lifecycleDot={lifecycleDot}
                statusText={demoStatus?.text}
                canRestart={canRestart}
                needsRestart={needsRestart}
                handleStartDemo={handleStartDemo}
                handleStopDemo={handleStopDemo}
                handleRestartDemo={handleRestartDemo}
                handleOpenBrowser={handleOpenBrowser}
                handleOpenLiveSite={handleOpenLiveSite}
                handleOpenDaLive={handleOpenDaLive}
                handleOpenAdminPanel={handleOpenAdminPanel}
                adminStepDue={steps.adminDue}
                integrations={
                    <IntegrationsSummaryTile
                        appBuilderComponents={appBuilderComponents}
                        hasMesh={hasMesh}
                        meshStatus={meshStatus}
                    />
                }
            />
            <div className="dashboard-zones-secondary">
            {isEds && (
                <StorefrontZone
                    needsRepublish={needsRepublish}
                    republishTooltip={steps.republishTooltip}
                    handleRepublishContent={handleRepublishContent}
                    handleSyncStorefront={handleSyncStorefront}
                    handleRefreshBlockLibrary={handleRefreshBlockLibrary}
                    handleOpenSiteAccess={handleOpenSiteAccess}
                    draftExamples={draftExamples}
                />
            )}
            <BuildZone
                canEdit={canEdit}
                isMeshActionDisabled={isMeshActionDisabled}
                handleEditProject={handleEditProject}
                handleConfigure={handleConfigure}
                handleOpenAemAssets={handleOpenAemAssets}
                handleResetProject={handleResetProject}
                handleDeleteProject={handleDeleteProject}
                needsReset={needsReset}
            />
            <ShareZone
                handleShareDemo={handleShareDemo}
                handleSavePackage={isEds ? handleSavePackage : undefined}
                handleChangeDemoSource={handleChangeDemoSource}
            />
            </div>
        </div>
    );
}
