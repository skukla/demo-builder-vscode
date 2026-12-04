import Edit from '@spectrum-icons/workflow/Edit';
import Globe from '@spectrum-icons/workflow/Globe';
import PlayCircle from '@spectrum-icons/workflow/PlayCircle';
import Refresh from '@spectrum-icons/workflow/Refresh';
import StopCircle from '@spectrum-icons/workflow/StopCircle';
import UserAdmin from '@spectrum-icons/workflow/UserAdmin';
import React from 'react';
import type { OpeningTile } from '../hooks/useDashboardActions';
import { DashboardTile, type DashboardTileStatus } from './DashboardTile';
import { DashboardZone, RemedyTile } from './DashboardZone';
import { DataInstallerTile } from './DataInstallerTile';

/**
 * Start and Stop as ONE tile — they were always mutually exclusive, and merging
 * them lets the dot and tooltip be written once rather than twice.
 *
 * The tile shows running-vs-stopped by which verb it offers, so steady states
 * carry no dot. It cannot show the states in between, or a failure — mid-start
 * and mid-failure look identical on it — so those get one, with the wording in
 * the tooltip. That wording used to sit on the surface as a masthead badge.
 */
function LifecycleTile({
    isRunning,
    isDisabled,
    dot,
    statusText,
    onPress,
}: {
    isRunning: boolean;
    isDisabled: boolean;
    dot: 'info' | 'error' | undefined;
    statusText: string | undefined;
    onPress: () => void;
}): React.ReactElement {
    const label = isRunning ? 'Stop' : 'Start';
    return (
        <DashboardTile
            label={label}
            icon={isRunning ? <StopCircle size="L" /> : <PlayCircle size="L" />}
            onPress={onPress}
            isDisabled={isDisabled}
            className="dashboard-action-button--hero"
            description={isRunning ? 'Stop the local demo' : 'Run the demo locally'}
            tooltip={statusText ?? `${label} the demo`}
            status={
                dot
                    ? {
                          variant: dot,
                          // The status text IS the explanation here — "Starting…",
                          // "Error" — so the dot reuses it rather than inventing
                          // second wording for the same state.
                          tooltip: statusText ?? label,
                          testId: 'lifecycle-tile-dot',
                      }
                    : undefined
            }
        />
    );
}

/** Manage Commerce's dot while the Finish Setup step Set the Root Category is open (PL-101). */
const ADMIN_STEP_DOT: DashboardTileStatus = {
    variant: 'warning',
    tooltip: "Root category needed — the store does not show the datapack's categories yet",
    testId: 'manage-commerce-dot',
};

/** A tile whose host handler is optional still needs something to press. */
const NOOP = (): void => undefined;

/**
 * The Open zone — where the SC goes. The cards are the in-demo destinations (see
 * it as a customer, author it, manage it as an admin, its integrations), each
 * saying in one line where it leads. Every tile opens a surface; none changes
 * the project.
 *
 * Extracted whole: its conditionals were most of ActionGrid's complexity budget
 * (eslint counts every `&&`/`?:`), and a zone is a cohesive unit.
 */
export function OpenZone({
    isEds,
    isRunning,
    isStartDisabled,
    isStopDisabled,
    isOpeningBrowser,
    openingTile = null,
    lifecycleDot,
    statusText,
    canRestart,
    needsRestart,
    handleStartDemo,
    handleStopDemo,
    handleRestartDemo,
    handleOpenBrowser,
    handleOpenLiveSite,
    handleOpenDaLive,
    handleOpenAdminPanel,
    adminStepDue = false,
    integrations,
}: {
    isEds: boolean;
    isRunning: boolean;
    isStartDisabled: boolean;
    isStopDisabled: boolean;
    isOpeningBrowser: boolean;
    /** The tile whose private Chrome window is opening (live site, Admin): a spinner for its icon. */
    openingTile?: OpeningTile;
    lifecycleDot: 'info' | 'error' | undefined;
    statusText: string | undefined;
    canRestart: boolean;
    needsRestart: boolean;
    handleStartDemo: () => void;
    handleStopDemo: () => void;
    handleRestartDemo?: () => void;
    handleOpenBrowser: () => void;
    handleOpenLiveSite?: () => void;
    handleOpenDaLive?: () => void;
    handleOpenAdminPanel: () => void;
    /** The Finish Setup step Set the Root Category is open (PL-101): Manage Commerce wears its dot. */
    adminStepDue?: boolean;
    /** The Integrations card, built by the caller (it owns the status inputs). */
    integrations?: React.ReactNode;
}): React.ReactElement {
    return (
        <DashboardZone id="open" title="Open" sixCards={!isEds}>
            {!isEds && (
                <LifecycleTile
                    isRunning={isRunning}
                    isDisabled={isRunning ? isStopDisabled : isStartDisabled}
                    dot={lifecycleDot}
                    statusText={statusText}
                    onPress={isRunning ? handleStopDemo : handleStartDemo}
                />
            )}

            {/* Restart — the fix for a config change that landed while
                running. Start/Stop already says whether the demo is up, so
                only the amber "you need this" is new. */}
            {canRestart && handleRestartDemo && (
                <RemedyTile
                    label="Restart"
                    tooltip="Restart needed — configuration changed since the demo started"
                    idleTooltip="Stop and start the demo again"
                    needed={needsRestart}
                    icon={<Refresh size="L" />}
                    testId="restart-tile"
                    description="Apply changes"
                    onPress={handleRestartDemo}
                />
            )}

            {/* Open in Browser — EDS opens the live site, non-EDS the local
                demo. ONE tile: the two differed only in handler and
                disabled-when. */}
            <DashboardTile
                label="Open in Browser"
                icon={<Globe size="L" />}
                onPress={isEds ? (handleOpenLiveSite ?? NOOP) : handleOpenBrowser}
                isDisabled={isOpeningBrowser || (!isEds && !isRunning)}
                isBusy={openingTile === 'live'}
                className={isEds ? 'dashboard-action-button--hero' : undefined}
                description={isEds ? 'The live storefront' : 'The local storefront'}
            />

            {/* Author — EDS only. Static label: the resolved authoring
                experience decides WHERE this opens (backend-side). */}
            {isEds && (
                <DashboardTile
                    label="Author Content"
                    description="Edit storefront pages"
                    icon={<Edit size="L" />}
                    onPress={handleOpenDaLive ?? NOOP}
                    isDisabled={isOpeningBrowser}
                />
            )}

            {/* Manage Commerce — always visible; the admin URL resolves
                backend-side, so no isOpeningBrowser gating here. Busy while its
                private window opens (owner, 2026-10-31). */}
            <DashboardTile
                label="Manage Commerce"
                description="The Commerce Admin"
                icon={<UserAdmin size="L" />}
                onPress={handleOpenAdminPanel}
                isBusy={openingTile === 'admin'}
                status={adminStepDue ? ADMIN_STEP_DOT : undefined}
            />

            {integrations}

            {/* The global catalog, opened beside the dashboard. */}
            <DataInstallerTile />
        </DashboardZone>
    );
}

