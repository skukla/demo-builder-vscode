/**
 * Delete Adobe Project Handler
 *
 * Handles the delete-adobe-project message: after a native confirmation
 * modal, tears down a Console project (event registrations + 3rd-party
 * providers, then the project itself) via `teardownConsoleProject`, and
 * finalizes on the extension side — project-list refresh and an outcome toast.
 * The Console selection is cleared by the teardown itself (PL-104 fix 8).
 *
 * Ordering mirrors the house handler shape (validate → org gate → confirm →
 * service → shaped result). Per-entity failures never throw; the teardown
 * result travels back to the webview as `data`.
 */

import * as vscode from 'vscode';
import { resolveOrgContext, sendOrgMismatch } from './projectHandlers';
import { BASELINE_API } from '@/core/constants';
import { inBrackets } from '@/core/utils/failureSentence';
import { PlainError, plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { stageLine } from '@/core/utils/stageLine';
import { validateOrgId, validateProjectId } from '@/core/validation/validators/AdobeResourceValidator';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';
import { AUTH_NOT_AVAILABLE, INVALID_PROJECT_ID } from '@/features/authentication/services/authenticationErrors';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import {
    teardownConsoleProject,
    teardownItemName,
    type ConsoleProjectTeardownResult,
    type TeardownDeps,
    type TeardownItem,
    type TeardownTarget,
} from '@/features/authentication/services/consoleProjectTeardown';
import { IoEventsClient } from '@/features/authentication/services/ioEventsClient';
import {
    NOT_PROJECT_OWNER_MESSAGE,
    stampProjectsDeletable,
    verifyProjectOwnership,
} from '@/features/authentication/services/projectOwnership';
import { ErrorCode } from '@/types/errorCodes';
import { HandlerContext, HandlerResponse } from '@/types/handlers';

/** Confirm-button label; the modal resolves to this string when accepted. */
const DELETE_CONFIRM_LABEL = 'Delete Project';

/**
 * Display cap for the webview-supplied `projectTitle` (it is unvalidated —
 * only the ids are). Keeps the confirm modal readable and un-spoofable-by-length;
 * the immutable `projectId` shown in the modal detail is the real anchor.
 */
const MAX_TITLE_LENGTH = 100;

export interface DeleteAdobeProjectPayload {
    projectId: string;
    projectTitle?: string;
    orgId: string;
}

/**
 * Build the narrow {@link TeardownDeps} adapter over AuthenticationService.
 * Exported for tests — the adapter is where the service-call shapes live
 * (BASELINE_API serviceInfo array, token guard, workspace mapping).
 */
export function createTeardownDeps(authService: AuthenticationService): TeardownDeps {
    return {
        getWorkspaces: async ({ orgId, projectId }) => {
            const { workspaceReads } = await authService.getEntityServices();
            const workspaces = await workspaceReads.getWorkspaces({ orgId, projectId });
            return workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }));
        },
        getWorkspaceS2SCredential: async (orgId, projectId, workspaceId) => {
            const { credentials } = await authService.getEntityServices();
            return credentials.getWorkspaceS2SCredential(orgId, projectId, workspaceId);
        },
        createWorkspaceS2SCredentialFor: async (orgId, projectId, workspaceId) => {
            const { credentials } = await authService.getEntityServices();
            return credentials.createWorkspaceS2SCredentialFor(orgId, projectId, workspaceId);
        },
        subscribeManagementApi: async (orgId, idIntegration) => {
            const { orgServices } = await authService.getEntityServices();
            return orgServices.subscribeOAuthServerToServerIntegrationToServices(orgId, idIntegration, [
                { sdkCode: BASELINE_API, licenseConfigs: null, roles: null },
            ]);
        },
        deleteConsoleProject: async (orgId, projectId) => {
            const { projectOps } = await authService.getEntityServices();
            return projectOps.deleteConsoleProject(orgId, projectId);
        },
        // `getCachedProject()` mirrors the resolved console selection, so comparing its
        // id is the smallest correct check before the store-mutating clear.
        clearConsoleSelectionIfCurrent: async (projectId) => {
            if (authService.getCacheManager().getCachedProject()?.id !== projectId) return;
            const { selector } = await authService.getEntityServices();
            await selector.clearConsoleContext();
        },
        getAccessToken: async () => {
            const inspection = await authService.getTokenManager().inspectToken();
            if (!inspection.valid || !inspection.token) {
                throw new PlainError(plain('Adobe sign-in required — no valid access token available.'));
            }
            return inspection.token;
        },
        isProjectOwner: (target) => verifyProjectOwnership(authService, target),
        createEventsClient: (auth) => new IoEventsClient(auth),
    };
}

/**
 * Refuse ids Adobe could not have made: they flow into Adobe Console/Events API paths (SECURITY).
 * Shared with the rename handler. Undefined when both are valid.
 */
export function refuseInvalidIds(
    context: HandlerContext,
    ids: { orgId: string; projectId: string },
): HandlerResponse | undefined {
    try {
        validateOrgId(ids.orgId);
        validateProjectId(ids.projectId);
        return undefined;
    } catch (validationError) {
        context.logger.error('[Project] Invalid Adobe resource ID', validationError as Error);
        return {
            success: false,
            error: INVALID_PROJECT_ID,
            agentDetail: (validationError as Error).message,
            code: ErrorCode.PROJECT_INVALID,
        };
    }
}

/** Validate the payload; returns a shaped failure or undefined when valid. */
function validateDeletePayload(
    context: HandlerContext,
    payload: DeleteAdobeProjectPayload | undefined,
): HandlerResponse | undefined {
    if (!payload?.projectId || !payload?.orgId) {
        return {
            success: false,
            error: plain('Choose a project to delete.'),
            agentDetail: 'projectId and orgId are required to delete an Adobe project.',
            code: ErrorCode.PROJECT_INVALID,
        };
    }
    return refuseInvalidIds(context, payload);
}

const DELETE_DETAIL_WHAT = plain('Permanently deletes this Adobe I/O project, its event registrations, ');
const DELETE_DETAIL_WHERE = plain('and event providers from Adobe Developer Console. This cannot be undone.');

/**
 * Native modal confirmation; resolves true only on an explicit "Delete Project".
 * The detail always names the validated, immutable `projectId` so the user can
 * verify WHAT gets deleted even if the (webview-supplied) title were misleading.
 */
async function confirmDeletion(title: string, projectId: string): Promise<boolean> {
    const choice = await showPlainWarning(
        plainLine`Delete "${plainName(title)}"?`,
        {
            modal: true,
            detail: plainLine`${DELETE_DETAIL_WHAT}${DELETE_DETAIL_WHERE}\n\nProject ID: ${plainName(projectId)}`,
        },
        DELETE_CONFIRM_LABEL,
    );
    return choice === DELETE_CONFIRM_LABEL;
}

/** Run the teardown under a notification progress bar ("Step N/M: message"). */
function runTeardownWithProgress(
    deps: TeardownDeps,
    target: TeardownTarget,
): Thenable<ConsoleProjectTeardownResult> {
    return vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'Deleting the Adobe Project',
            cancellable: false,
        },
        (progress) => teardownConsoleProject(deps, target, (p) =>
            progress.report({ message: stageLine(p.message, { index: p.step, total: p.totalSteps }) })),
    );
}

/**
 * Refresh the project list for the org after a change to it (mirrors
 * handleCreateAdobeProject; best-effort). The push goes through the SAME deletable
 * stamping as get-projects so the webview's delete affordances stay
 * ownership-accurate. Shared with the rename handler.
 */
export async function refreshProjects(context: HandlerContext, orgId: string): Promise<void> {
    try {
        const projects = await context.authManager?.getProjects({ orgId });
        if (projects) {
            await context.sendMessage(
                'get-projects',
                await stampProjectsDeletable(context.authManager, projects),
            );
        }
    } catch (refreshError) {
        context.debugLogger.debug('[Project] Project list refresh failed:', refreshError);
    }
}

/** Count deleted items of a kind for the outcome toast. */
function countDeleted(result: ConsoleProjectTeardownResult, kind: 'registration' | 'provider'): number {
    return result.items.filter((item) => item.kind === kind && item.outcome === 'deleted').length;
}

/** What else went with the project, for Debug Logs: the success line names only the project. */
function describeRemoved(result: ConsoleProjectTeardownResult): string {
    const registrations = countDeleted(result, 'registration');
    const providers = countDeleted(result, 'provider');
    return `${registrations} event registration(s) and ${providers} event provider(s) removed`;
}

// Never "the project was not deleted": a delete that got no answer may still finish at Adobe (PL-128).
const FAILURE_ADVICE = plain('Already-removed items stay removed; run Delete again to retry.');

/** What each kind of item is called. */
const ITEM_NOUN: Record<TeardownItem['kind'], PlainText> = {
    registration: plain('event registration'),
    provider: plain('event provider'),
    workspace: plain('workspace'),
    project: plain('project'),
};

/**
 * Failure warning: names every failed item WITH the reason for it, in our words, when it is
 * known; the delete is safely retryable. The reason was collected per item and dropped here
 * until 2026-10-09, when "Read-only project cannot be deleted" reached the owner as
 * `Failed: project "Acme Bodea Mesh"` and nothing else. Adobe's words are in the log.
 */
function buildFailureMessage(result: ConsoleProjectTeardownResult, title: string): PlainText {
    const failed = plainList(
        result.items
            .filter((item) => item.outcome === 'failed')
            .map((item) =>
                plainLine`${ITEM_NOUN[item.kind]} "${plainName(teardownItemName(item))}"${inBrackets(item.said)}`),
    );
    return plainLine`Could not delete Adobe project "${plainName(title)}". Failed: ${failed}. ${FAILURE_ADVICE}`;
}

/** Post-teardown finalization: refresh and outcome toast. */
async function finalizeTeardown(
    context: HandlerContext,
    result: ConsoleProjectTeardownResult,
    target: { orgId: string; projectId: string; title: string },
): Promise<void> {
    if (result.projectDeleted) {
        // The teardown has cleared the Console selection itself (PL-104 fix 8).
        await refreshProjects(context, target.orgId);
        // As every success reads (owner, 2026-10-15): a ✅ line that goes by itself. An
        // information notification stayed in the corner until closed (2026-10-28).
        context.debugLogger.debug(`[Project] Deleted Adobe project "${target.title}": ${describeRemoved(result)}`);
        showSuccessInStatusBar(`Deleted Adobe project "${target.title}"`);
    } else {
        const reasons = result.items
            .filter((item) => item.outcome === 'failed')
            .map((item) => `${item.kind} ${item.id}: ${item.error}`);
        context.logger.warn(`[Project] Could not delete Adobe project ${target.projectId}: ${reasons.join('; ')}`);
        void showPlainWarning(buildFailureMessage(result, target.title));
    }
}

/**
 * Handler: delete-adobe-project
 *
 * Deletes an Adobe I/O Console project after removing its event registrations
 * and 3rd-party event providers. Confirmation is a native modal on the
 * extension side; a dismissal returns `{ success: false, cancelled: true }`
 * (house convention — cf. projectResetService). Never throws.
 */
export async function handleDeleteAdobeProject(
    context: HandlerContext,
    payload: DeleteAdobeProjectPayload,
): Promise<HandlerResponse> {
    const invalid = validateDeletePayload(context, payload);
    if (invalid) {
        return invalid;
    }
    if (!context.authManager) {
        return { success: false, error: AUTH_NOT_AVAILABLE };
    }

    const { projectId, orgId, projectTitle } = payload;
    // SECURITY: length-cap the unvalidated webview-supplied title for display.
    const title = (projectTitle || projectId).slice(0, MAX_TITLE_LENGTH);

    // Org gate — never tear down under a wrong-org context.
    const ctxResult = await resolveOrgContext(context, orgId);
    if (ctxResult.status !== 'ok') {
        // Spread into a fresh literal: DataResult lacks HandlerResponse's index signature.
        return { ...(await sendOrgMismatch(context, 'delete-adobe-project', ctxResult)) };
    }

    // SECURITY: ownership gate — only the project's creator may delete it.
    // who_created is fetched independently (never trusted from the webview)
    // and compared to the token's own user id; unknowns fail closed. The teardown
    // owns this check for every door (walk F270); the button asks the same dep
    // first so nobody confirms a delete that will be refused.
    const deps = createTeardownDeps(context.authManager);
    if (!(await deps.isProjectOwner({ orgId, projectId }))) {
        return {
            success: false,
            error: NOT_PROJECT_OWNER_MESSAGE,
            code: ErrorCode.NOT_PROJECT_OWNER,
        };
    }

    if (!(await confirmDeletion(title, projectId))) {
        return { success: false, cancelled: true };
    }

    // Confirmed: signal the webview that teardown is starting so the picker can
    // disable the row. Deferring this until AFTER the modal keeps the row from
    // signalling activity while the user is still deciding (the native modal
    // blocks the window, so no row change is perceivable before this point).
    await context.sendMessage('project-delete-started', { projectId });

    try {
        const result = await runTeardownWithProgress(deps, { orgId, projectId, projectTitle });
        await finalizeTeardown(context, result, { orgId, projectId, title });
        return { success: result.success, data: result };
    } catch (error) {
        // teardownConsoleProject never throws by design — anything landing here
        // is unexpected. Log the full error; return a sanitized shaped failure.
        context.logger.error('[Project] Delete Adobe project failed unexpectedly:', error as Error);
        return {
            success: false,
            error: plain('Failed to delete the Adobe project. Check the logs for details.'),
            code: ErrorCode.UNKNOWN,
        };
    }
}
