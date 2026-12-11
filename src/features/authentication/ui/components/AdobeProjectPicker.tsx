/**
 * AdobeProjectPicker — inline Adobe I/O project selector
 *
 * The project-selection body extracted from the retired `AdobeProjectStep` so it
 * can be folded into the Integrations area's Mesh tile (slice 2b). It owns the
 * SAME `useSelectionStep` wiring the step used:
 *  - loads projects via `get-projects` (org-context threaded through `messagePayload.orgId`),
 *  - auto-selects a single project,
 *  - search/filter + caching in wizard state,
 *  - writes `state.adobeProject` on select and clears the dependent workspace
 *    selection + cache so workspaces reload (and re-auto-select Stage) for the new project,
 *  - surfaces the same "no projects found" messaging.
 *
 * Each row's title is an inline rename field (`InlineRenameField`): its pencil turns
 * the title into an editor, and saving requests `rename-adobe-project` — the Adobe
 * project's TITLE only, never its name or id. A refusal stays inline under the
 * field; a success arrives as the handler's refreshed `get-projects` push.
 *
 * Each row also carries a quiet trash button that requests
 * `delete-adobe-project` (native confirm + teardown happen extension-side).
 * The row disables only once the handler confirms and signals
 * `project-delete-started` (NOT at click time) — so it never signals activity
 * while the user is still at the confirm modal, and a dismissed modal leaves the
 * row untouched. The native progress notification owns all "deleting…" messaging;
 * the row shows no spinner or text. The refreshed list arrives via the handler's
 * own `get-projects` push (the hook's message listener consumes it) — the
 * component never calls `refresh()` itself, so there is exactly one refresh
 * path. After any delete, single-item auto-select is suppressed so the last
 * remaining project isn't silently re-selected.
 *
 * It owns no Continue gate and never calls `setCanProceed`: the owning tile/step decides
 * (see `isIntegrationsComplete`). Mirrors the inline {@link RepoSelectionInline}.
 *
 * @module features/authentication/ui/components/AdobeProjectPicker
 */

import { ActionButton, Text } from '@adobe/react-spectrum';
import Delete from '@spectrum-icons/workflow/Delete';
import React, { useCallback, useEffect, useState } from 'react';
import { ADOBE_SLOW_HELPER } from './adobeListWait';
import { InlineRenameField } from '@/core/ui/components/forms/InlineRenameField';
import type { SelectionDialogHost } from '@/core/ui/components/selection/selectionDialogHost';
import { SelectionStepContent } from '@/core/ui/components/selection/SelectionStepContent';
import { useSelectionStep } from '@/core/ui/hooks/useSelectionStep';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { WizardSessionState, AdobeProject, WizardState } from '@/types/webview';

/** Constant per call site, so it lives at module level — an inline array is a new
 *  reference every render, and this one is named by the filter memo's deps. */
const PROJECT_SEARCH_FIELDS: ReadonlyArray<keyof AdobeProject> = ['title', 'name', 'description'];

/** The delete handler's response envelope (`webviewClient.request` resolves with this). */
interface DeleteProjectResult {
    success: boolean;
    cancelled?: boolean;
    error?: PlainText;
}

/** Fallback error when the handler returns a failure without a message. */
const DELETE_FALLBACK_ERROR = plain('Could not delete the project.');

/** Fallback when the rename handler answers a failure with no message. */
const RENAME_FALLBACK_ERROR = plain('Could not rename the project.');

// Stable reference for the "no delete in flight" case (infinite-loop gotcha).
const NO_DISABLED_IDS: string[] = [];

export interface AdobeProjectPickerProps {
    /** Current wizard state (provides org + cached projects + current selection). */
    state: WizardSessionState;
    /** Updates wizard state (writes `adobeProject`, clears dependent workspace). */
    updateState: (updates: Partial<WizardState>) => void;
    /** Optional header action (e.g. a "New" button) rendered in the list header. */
    headerAction?: React.ReactNode;
    /** Override the highlighted row (Adobe I/O pending-selection model). */
    selectedProjectId?: string;
    /**
     * Override the default commit: receive the clicked project INSTEAD of
     * writing `adobeProject` (Adobe I/O writes a pending pick that its
     * Continue commits). Also suppresses the single-item auto-select — a
     * pending model wants a deliberate click.
     */
    onProjectSelect?: (project: AdobeProject) => void;
    /** The dialog this picker sits in, whose title takes its error and empty states. */
    dialogHost?: SelectionDialogHost;
}

/**
 * Inline Adobe I/O project selector. Writes `adobeProject` to wizard state.
 * @param props - Wizard state + updater
 * @returns The searchable project list
 */
export function AdobeProjectPicker({
    state,
    updateState,
    headerAction,
    selectedProjectId,
    onProjectSelect,
    dialogHost,
}: AdobeProjectPickerProps): React.ReactElement {
    // The in-flight row, an inline failure, and whether ANY delete has happened (auto-select off).
    const [deletingId, setDeletingId] = useState<string | undefined>();
    const [deleteError, setDeleteError] = useState<PlainText | undefined>();
    const [hasDeleted, setHasDeleted] = useState(false);

    // The extension pushes `project-delete-started` only AFTER the user confirms
    // the native modal — that is when the row disables + auto-select suppresses.
    // Setting these at click time would signal activity during the (blocking)
    // confirm modal and flash the row on a cancelled delete.
    useEffect(() => {
        const unsubscribe = webviewClient.onMessage('project-delete-started', (data: unknown) => {
            const projectId = (data as { projectId?: string })?.projectId;
            if (projectId) {
                setDeletingId(projectId);
                setHasDeleted(true);
            }
        });
        return unsubscribe;
    }, []);

    const handleDelete = useCallback(
        async (project: AdobeProject): Promise<void> => {
            if (deletingId) {
                return; // One delete at a time.
            }
            setDeleteError(undefined);
            try {
                const res = await webviewClient.request<DeleteProjectResult>(
                    'delete-adobe-project',
                    {
                        projectId: project.id,
                        projectTitle: project.title || project.name,
                        orgId: state.adobeOrg?.id,
                    },
                );
                // The row only disabled if `project-delete-started` fired (i.e. the
                // user confirmed); a cancelled delete never touched it.
                if (res?.success) {
                    if (state.adobeProject?.id === project.id) {
                        // Mirror onSelect's dependent-state clearing: the
                        // selected project is gone, so the workspace under it is too.
                        updateState({
                            adobeProject: undefined,
                            adobeWorkspace: undefined,
                            workspacesCache: undefined,
                        });
                    }
                } else if (!res?.cancelled) {
                    setDeleteError(res?.error ?? DELETE_FALLBACK_ERROR);
                }
            } catch (e) {
                setDeleteError(failureSentence(plain("Deleting the project didn't finish"), e));
            } finally {
                setDeletingId(undefined);
            }
        },
        [deletingId, state.adobeOrg?.id, state.adobeProject?.id, updateState],
    );

    // Row content rendered INSIDE SelectionStepContent's <Item> wrapper (which
    // owns the key/textValue): the default label Text plus the trash affordance
    // at the row end. The trash renders ONLY on rows the extension stamped
    // `deletable` (ownership match against the token user; missing flag fails
    // closed → no affordance). During a delete the row is disabled via
    // `disabledIds` (no spinner/text here — the progress notification messages it).
    // Resolve null on success (the refreshed list brings the new title) or the
    // reason to show inline — `InlineRenameField`'s contract.
    const handleRename = useCallback(
        async (project: AdobeProject, title: string): Promise<PlainText | null> => {
            try {
                const res = await webviewClient.request<{ success: boolean; error?: PlainText }>(
                    'rename-adobe-project',
                    { orgId: state.adobeOrg?.id, projectId: project.id, title },
                );
                if (!res?.success) return res?.error ?? RENAME_FALLBACK_ERROR;
                // The selected project carries its title into the destination line;
                // same fields the row click writes.
                if (state.adobeProject?.id === project.id) {
                    updateState({
                        adobeProject: {
                            id: project.id,
                            name: project.name,
                            title,
                            description: project.description,
                            org_id: project.org_id,
                        },
                    });
                }
                return null;
            } catch (e) {
                return failureSentence(plain("Renaming didn't finish"), e);
            }
        },
        [state.adobeOrg?.id, state.adobeProject?.id, updateState],
    );

    const renderProjectRow = useCallback(
        (item: AdobeProject): React.ReactNode => {
            const title = item.title || item.name;
            return (
                <>
                    {/* Text slot: ListView's row grid places only slotted children. */}
                    <Text>
                        <span className="inline-rename-row">
                            <InlineRenameField
                                name={title}
                                label={`New Name for ${title}`}
                                onRename={(next) => handleRename(item, next)}
                            />
                        </span>
                    </Text>
                    {item.deletable === true && (
                        <ActionButton
                            isQuiet
                            aria-label={`Delete project ${title}`}
                            // Spectrum presses don't bubble to the row's
                            // selection handler, so no propagation handling.
                            onPress={() => void handleDelete(item)}
                        >
                            <Delete size="S" />
                        </ActionButton>
                    )}
                </>
            );
        },
        [handleDelete, handleRename],
    );

    // "Switch IMS Org" = forced login. The handler verifies which org the token
    // actually landed in, so this never assumes the switch succeeded.
    const switchOrg = useCallback((): void => {
        void webviewClient.request('switchOrg').catch(() => undefined);
    }, []);

    const {
        items: projects,
        filteredItems: filteredProjects,
        showLoading,
        isLoading,
        isRefreshing,
        hasLoadedOnce,
        error,
        errorCode,
        errorRetryable,
        searchQuery,
        setSearchQuery,
        load: loadProjects,
        refresh,
        selectItem,
    } = useSelectionStep<AdobeProject>({
        cacheKey: 'projectsCache',
        messageType: 'get-projects',
        errorMessageType: 'project-error',
        state,
        updateState,
        selectedItem: state.adobeProject,
        searchFilterKey: 'projectSearchFilter',
        // After a delete, never auto-select the last remaining project — the
        // user is curating the list, not picking from it. A pending-selection
        // caller (onProjectSelect) never auto-selects: the pick must be a
        // deliberate click, committed by that flow's Continue.
        autoSelectSingle: !hasDeleted && !onProjectSelect,
        searchFields: PROJECT_SEARCH_FIELDS,
        // Thread the wizard-selected org into get-projects so the handler can
        // establish org-context targeting (the handler consumes payload.orgId).
        messagePayload: { orgId: state.adobeOrg?.id },
        onSelect: (project) => {
            const picked = {
                id: project.id,
                name: project.name,
                title: project.title,
                description: project.description,
                org_id: project.org_id, // Numeric org ID for Adobe Console URLs
            };
            if (onProjectSelect) {
                onProjectSelect(picked);
                return;
            }
            updateState({
                adobeProject: picked,
                // Clear dependent state when parent selection changes so the
                // workspace re-loads (and re-auto-selects Stage) for the new project.
                adobeWorkspace: undefined,
                workspacesCache: undefined,
            });
        },
        validateBeforeLoad: () => {
            if (!state.adobeOrg?.id) {
                return { valid: false, error: plain('No organization available. Please authenticate again.') };
            }
            return { valid: true };
        },
    });

    return (
        <>
            <SelectionStepContent
                headerAction={headerAction}
                items={projects}
                filteredItems={filteredProjects}
                showLoading={showLoading}
                isLoading={isLoading}
                isRefreshing={isRefreshing}
                hasLoadedOnce={hasLoadedOnce}
                error={error}
                errorCode={errorCode}
                errorRetryable={errorRetryable}
                // Org mismatch is unrecoverable by retry: the token reaches ONE org. A FORCED
                // sign-in is the only way into another (rule 3); the landed org is re-checked.
                onSwitchOrg={switchOrg}
                dialogHost={dialogHost}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onLoad={loadProjects}
                onRefresh={refresh}
                selectedId={selectedProjectId ?? state.adobeProject?.id}
                onSelect={selectItem}
                disabledIds={deletingId ? [deletingId] : NO_DISABLED_IDS}
                labels={{
                    heading: '',
                    loadingMessage: 'Loading your Adobe projects',
                    loadingHelper: ADOBE_SLOW_HELPER,
                    loadingSubMessage: state.adobeOrg?.name
                        ? `Fetching from organization: ${state.adobeOrg.name}`
                        : 'Fetching projects',
                    errorTitle: plain('Error Loading Projects'),
                    emptyTitle: 'No Projects Found',
                    emptyMessage: state.adobeOrg?.name
                        ? `No projects found in organization ${state.adobeOrg.name}. Please create a project in Adobe Console first.`
                        : 'No projects found. Please create a project in Adobe Console first.',
                    searchPlaceholder: 'Type to filter projects',
                    itemNoun: 'project',
                    ariaLabel: 'Adobe I/O Projects',
                }}
                renderItem={renderProjectRow}
                renderDescription={(item) =>
                    item.description ? (
                        <Text slot="description" UNSAFE_className="text-sm text-gray-600">
                            {item.description}
                        </Text>
                    ) : null
                }
            />
            {deleteError ? <Text UNSAFE_className="text-negative">{deleteError}</Text> : null}
        </>
    );
}
