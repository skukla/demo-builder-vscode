/**
 * IntegrationsSummaryTile — the dashboard's whole integrations footprint.
 *
 * The card grid moved to its own surface (integrations-surface plan), so the
 * dashboard keeps only this: the WORST status across every card, opening the
 * surface on press. That is what keeps integrations legible at a glance despite
 * being one click away, and it means the dashboard no longer grows with
 * integration count.
 *
 * There is deliberately NO count. It answered a question nobody asks from the
 * dashboard — "how many?" is idle trivia next to "is anything broken?" — while
 * adding a second number to a tile row whose neighbours carry none.
 *
 * Supersedes IntegrationsBlock, which hosted the grid inline.
 *
 * @module features/dashboard/ui/components/IntegrationsSummaryTile
 */

import Plug from '@spectrum-icons/workflow/Plug';
import React from 'react';
import type { MeshStatus } from '../hooks/useDashboardStatus';
import { DashboardTile } from './DashboardTile';
import { toMeshCardStatus, withUpdateStatus } from './integrations/integrationCardModel';
import { type StatusDotVariant } from '@/core/ui/components/ui/StatusDot';
import { getStatusDisplay, type DisplayStatus } from '@/core/ui/utils/statusVocabulary';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import type { AppBuilderComponentState } from '@/types/base';

export interface IntegrationsSummaryTileProps {
    /** Keyed persisted component map. */
    appBuilderComponents?: Record<string, AppBuilderComponentState>;
    /** Whether the project has a mesh — it counts as a peer card on the surface. */
    hasMesh?: boolean;
    /**
     * Live mesh status. The mesh is a peer card on the surface, so its health
     * has to reach this dot too — otherwise a broken mesh is invisible on the
     * dashboard, which is exactly what the tile exists to prevent.
     */
    meshStatus?: MeshStatus;
}

/** One ranked state: the word the tooltip names and the colour the dot wears. */
interface SeverityRank {
    status: DisplayStatus;
    variant: StatusDotVariant;
}

/**
 * Worst-status precedence, most alarming first. The tile shows one dot, so a
 * single failing integration must not be hidden behind four healthy ones.
 *
 * It ranks the WHOLE display vocabulary bar one: `checking` is in flight, not
 * health, so it deliberately has no row here and can never become the worst
 * status — which is also why nothing needs to filter it out on the way in.
 *
 * `needs-auth` and `config-incomplete` were missing until 2026-09-06, and both
 * are reachable MESH states (`MeshStatus` carries them and `toMeshCardStatus`
 * passes them straight through). A mesh whose session had expired, or whose
 * required config was never filled in, showed a warning dot on its card on the
 * integrations surface and no dot at all here — the exact disagreement this
 * tile exists to prevent.
 */
const SEVERITY: SeverityRank[] = [
    { status: 'error', variant: 'error' },
    { status: 'needs-auth', variant: 'warning' },
    { status: 'stale', variant: 'warning' },
    { status: 'config-incomplete', variant: 'warning' },
    { status: 'deploying', variant: 'info' },
    { status: 'not-deployed', variant: 'neutral' },
    { status: 'deployed', variant: 'success' },
];

/**
 * The most alarming rank present, or undefined when nothing here is rankable —
 * which is what "no health to report" looks like.
 *
 * ONE lookup, so the colour and the word come from the same row and cannot
 * disagree. The dot shipped without any words at all: amber or red with nothing
 * to hover, so the only way to learn whether the colour mattered was to open the
 * surface — the opposite of what a summary tile is for.
 */
function worstRank(statuses: string[]): SeverityRank | undefined {
    return SEVERITY.find((entry) => statuses.includes(entry.status));
}

/** A removal that stopped reads amber on its card; below a failure, it outranks the rest. */
const REMOVAL_STOPPED = { variant: 'warning' as const, label: 'Removal stopped' };

/** The dot's colour and words: the worst status, or a stopped removal above anything but a failure. */
function worstFace(
    statuses: string[],
    anyRemovalStopped: boolean,
): { variant: StatusDotVariant; label: string } | undefined {
    const worst = worstRank(statuses);
    if (anyRemovalStopped && worst?.status !== 'error') return REMOVAL_STOPPED;
    const label = getStatusDisplay(worst?.status)?.label;
    return worst && label ? { variant: worst.variant, label } : undefined;
}

/**
 * Rendered on every project, an Adobe org or not (release walk 2026-10-28). It used to need
 * one, and a project created without an integration or a mesh never gets one, since only the
 * add flow signs in to Adobe: that project could never add an integration at all. The add flow
 * on the integrations screen signs in and picks the Adobe project itself, and the first add
 * records that destination under the signed-in org (`projectDestinationRecord.ts`).
 */
export function IntegrationsSummaryTile({
    appBuilderComponents,
    hasMesh,
    meshStatus,
}: IntegrationsSummaryTileProps): React.ReactElement {
    // Integrations and the systems they use, each a card on the surface. A
    // `kind: 'mesh'` entry in the keyed map is the mesh's persisted record, not
    // a card of its own; the mesh counts via `hasMesh`.
    const integrations = Object.values(appBuilderComponents ?? {}).filter(
        (entry) => entry.kind === 'integration' || entry.kind === 'system',
    );
    // The mesh folds in through the SAME mapping the mesh card uses, so the dot
    // can never disagree with the card the surface shows. An in-flight
    // 'checking' mesh arrives here and simply ranks nowhere.
    const meshCardStatus = hasMesh ? toMeshCardStatus(meshStatus) : undefined;
    const reportable: string[] = [
        ...integrations.map((entry) => withUpdateStatus(entry.status, entry)),
        ...(meshCardStatus ? [meshCardStatus] : []),
    ];
    // The dot reports HEALTH, so with nothing rankable there is no worst state
    // and the tile carries no dot at all — an empty project used to be painted
    // green, "all good" about nothing. The tile still renders: it is the way in
    // to add the first integration.
    // An Open-row card beside Open in Browser, Author Content and Manage
    // Commerce (owner, 2026-10-06): integrations are a destination of the same
    // weight, not a line item under Build.
    //
    // Wording comes from the SHARED vocabulary, so the tooltip cannot disagree
    // with the card the integrations surface shows for the same state.
    // Every card that can say "Removal stopped": the mesh's too, when it has a card (AB-99).
    const meshEntries = hasMesh
        ? Object.values(appBuilderComponents ?? {}).filter((entry) => entry.kind === 'mesh')
        : [];
    const worst = worstFace(
        reportable,
        [...integrations, ...meshEntries].some((entry) => entry.removalStopped),
    );

    return (
        <DashboardTile
            label="Integrations"
            description="Connected systems"
            icon={<Plug size="L" />}
            onPress={() => webviewClient.postMessage('openIntegrations')}
            action="integrations"
            tooltip="View and manage this project's integrations"
            status={
                // Healthy says nothing, like every other dot on the dashboard:
                // a green "all good" was the one status always showing, so it
                // drew the eye to the one thing that needed nothing.
                worst && worst.variant !== 'success'
                    ? {
                          variant: worst.variant,
                          tooltip: worst.label,
                          testId: 'integrations-tile-dot',
                      }
                    : undefined
            }
        />
    );
}
