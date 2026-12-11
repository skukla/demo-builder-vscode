/**
 * AdobeWorkspacePicker — inline Adobe I/O workspace selector
 *
 * The workspace-selection body extracted from the retired `AdobeWorkspaceStep` so
 * it can be folded into the Integrations area's Mesh tile (slice 2b). It owns the
 * SAME `useSelectionStep` wiring the step used:
 *  - loads workspaces via `get-workspaces`,
 *  - auto-selects a single workspace OR the "Stage" workspace when present,
 *  - search/filter + caching in wizard state,
 *  - writes `state.adobeWorkspace` on select,
 *  - surfaces the same "no workspaces found" messaging,
 *  - refuses to load until a project is selected.
 *
 * Unlike the step, this component does NOT own a Continue gate — it never calls
 * `setCanProceed`. The owning tile/step decides whether the selection blocks
 * Continue (see `isIntegrationsComplete`).
 *
 * @module features/authentication/ui/components/AdobeWorkspacePicker
 */

import { Text } from '@adobe/react-spectrum';
import React from 'react';
import { ADOBE_SLOW_HELPER } from './adobeListWait';
import type { SelectionDialogHost } from '@/core/ui/components/selection/selectionDialogHost';
import { SelectionStepContent } from '@/core/ui/components/selection/SelectionStepContent';
import { useSelectionStep } from '@/core/ui/hooks/useSelectionStep';
import { plain } from '@/core/utils/plainText';
import type { WizardSessionState, Workspace, WizardState } from '@/types/webview';

/** Constant per call site — see PROJECT_SEARCH_FIELDS in AdobeProjectPicker. */
const WORKSPACE_SEARCH_FIELDS: ReadonlyArray<keyof Workspace> = ['title', 'name'];

export interface AdobeWorkspacePickerProps {
    /** Current wizard state (provides project + cached workspaces + selection). */
    state: WizardSessionState;
    /** Updates wizard state (writes `adobeWorkspace`). */
    updateState: (updates: Partial<WizardState>) => void;
    /** Optional header action (e.g. a "New" button) rendered in the list header. */
    headerAction?: React.ReactNode;
    /**
     * Suppress the Stage/single auto-select. Set when the user explicitly reopened
     * this picker via "Change" — otherwise it would instantly re-pick Stage and snap
     * shut before they can choose a different workspace.
     */
    suppressAutoSelect?: boolean;
    /**
     * Overrides the highlighted row (defaults to `state.adobeWorkspace?.id`). The
     * Add-Integration flow's DestinationStage passes its MODAL-LOCAL draft pending
     * workspace id so the highlight tracks the uncommitted pick, not the committed
     * default.
     */
    selectedWorkspaceId?: string;
    /**
     * Overrides the default commit. When provided, selecting a workspace calls this
     * (DestinationStage writes its modal-local draft pending) instead of writing
     * `state.adobeWorkspace`. Omitted on the mesh path → byte-identical default behavior.
     */
    onWorkspaceSelect?: (ws: { id: string; name: string; title?: string }) => void;
    /** The dialog this picker sits in, whose title takes its error and empty states. */
    dialogHost?: SelectionDialogHost;
}

/**
 * Inline Adobe I/O workspace selector. Writes `adobeWorkspace` to wizard state.
 *
 * @param props - Wizard state + updater
 * @returns The searchable workspace list
 */
export function AdobeWorkspacePicker({
    state,
    updateState,
    headerAction,
    suppressAutoSelect = false,
    selectedWorkspaceId,
    onWorkspaceSelect,
    dialogHost,
}: AdobeWorkspacePickerProps): React.ReactElement {
    const {
        items: workspaces,
        filteredItems: filteredWorkspaces,
        showLoading,
        isLoading,
        isRefreshing,
        hasLoadedOnce,
        error,
        errorCode,
        errorRetryable,
        searchQuery,
        setSearchQuery,
        load: loadWorkspaces,
        refresh,
        selectItem,
    } = useSelectionStep<Workspace>({
        cacheKey: 'workspacesCache',
        messageType: 'get-workspaces',
        // Thread the selected org + project so the backend targets THEM, not the stale
        // in-memory cache (the selection isn't cached — it's threaded per-op).
        messagePayload: { orgId: state.adobeOrg?.id, projectId: state.adobeProject?.id },
        errorMessageType: 'workspace-error',
        state,
        updateState,
        selectedItem: state.adobeWorkspace,
        autoSelectSingle: !suppressAutoSelect,
        searchFields: WORKSPACE_SEARCH_FIELDS,
        // Prefer the workspace the PROJECT already records, then a workspace named
        // exactly "Stage". Unless the user reopened this picker to change it, in
        // which case leave it to them.
        //
        // This matched the substring "stage" until 2026-09-20. Two reasons it cannot:
        // creation no longer adds a Stage workspace (AB-24), so new projects have
        // none; and under workspace-per-add a project holds a workspace per
        // integration, where any title containing "stage" would match and which one
        // `find` reaches first is Adobe's ordering rather than ours. The recorded
        // workspace is the only answer that is right for all three populations —
        // new projects, projects made before this, and Console-made projects.
        autoSelectCustom: suppressAutoSelect
            ? undefined
            : (items) =>
                  items.find((ws) => ws.id === state.adobeWorkspace?.id) ??
                  items.find((ws) => ws.name === 'Stage'),
        onSelect: (workspace) => {
            const ws = { id: workspace.id, name: workspace.name, title: workspace.title };
            if (onWorkspaceSelect) {
                onWorkspaceSelect(ws);
            } else {
                updateState({ adobeWorkspace: ws });
            }
        },
        validateBeforeLoad: () => {
            if (!state.adobeProject?.id) {
                return {
                    valid: false,
                    error: plain('No project selected. Please select a project first.'),
                };
            }
            return { valid: true };
        },
    });

    return (
        <SelectionStepContent
            headerAction={headerAction}
            items={workspaces}
            filteredItems={filteredWorkspaces}
            showLoading={showLoading}
            isLoading={isLoading}
            isRefreshing={isRefreshing}
            hasLoadedOnce={hasLoadedOnce}
            error={error}
            errorCode={errorCode}
            errorRetryable={errorRetryable}
            dialogHost={dialogHost}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onLoad={loadWorkspaces}
            onRefresh={refresh}
            selectedId={selectedWorkspaceId ?? state.adobeWorkspace?.id}
            onSelect={selectItem}
            labels={{
                loadingMessage: 'Loading workspaces',
                loadingHelper: ADOBE_SLOW_HELPER,
                loadingSubMessage: state.adobeProject
                    ? `Fetching from project: ${state.adobeProject.title || state.adobeProject.name}`
                    : undefined,
                errorTitle: plain('Error Loading Workspaces'),
                emptyTitle: 'No Workspaces Found',
                emptyMessage: `No workspaces found in project ${state.adobeProject?.title || state.adobeProject?.name}. Please create a workspace in Adobe Console first.`,
                searchPlaceholder: 'Type to filter workspaces',
                itemNoun: 'workspace',
                ariaLabel: 'Adobe I/O Workspaces',
            }}
            renderDescription={(item) => {
                // Show name as description if different from title.
                if (item.title && item.name && item.title !== item.name) {
                    return (
                        <Text slot="description" UNSAFE_className="text-sm text-gray-600">
                            {item.name}
                        </Text>
                    );
                }
                return null;
            }}
        />
    );
}
