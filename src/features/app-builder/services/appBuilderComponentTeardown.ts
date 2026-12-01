/**
 * Removing an App Builder component, the remote half: the clean-up only its
 * deployed code can do, then the undeploy, then a check of what the undeploy
 * left running.
 *
 * The clean-up comes first because the undeploy deletes the code that does it:
 * the ERP integration's undo of its Commerce writes, an App Management app's
 * uninstall from Commerce, a system's wipe of its records. A clean-up that
 * fails stops the removal (`cleanUpBeforeUndeploy` answers the reasons),
 * unless the SC chose to remove anyway; then the same reasons are reported as
 * what stays behind.
 *
 * Split from `appBuilderComponentRunner`; `appBuilderRemoveRun` orchestrates the removal.
 *
 * @module features/app-builder/services/appBuilderComponentTeardown
 */

import type { CommerceDetachResult } from './erpDetach';
import { leftoverReason, verifyRuntimeTeardown, type RuntimeCleanupSummary } from './runtimeLeftoverCleanup';
import { commandFailure, runInNamespace, runtimeNamespaceEnv, type DeclaredRuntime } from './runtimeNamespace';
import type { SystemWipeResult } from './systemRecordsWipe';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { MESH_DELETE_COMMAND } from '@/core/shell/meshDeleteCommand';
import { withOrgContext, type OrgContextTarget } from '@/core/shell/orgContextEnv';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { notYetPlain, plain, plainClause, plainJoin, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { explainMissingDeveloperAccess } from '@/features/authentication/services/authenticationErrorFormatter';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import type { AppBuilderComponentState, Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import type { Logger } from '@/types/logger';
import { toError } from '@/types/typeGuards';

/** What removal needs from the runner's dependencies. */
export interface TeardownDeps {
    commandManager: CommandExecutor;
    logger: Logger;
    onProgress?: (message: string, subMessage?: string) => void;
    /** How the leftover retries pause (runtimeLeftoverCleanup); a real sleep when absent, a no-op in tests. */
    wait?: (ms: number) => Promise<void>;
    /**
     * Undo the ERP integration's writes onto Commerce (erpDetach) BEFORE its
     * uninstall and undeploy take the action away. Skipped for every component
     * that deploys no `erp/detach`. Optional: bare unit tests never need it.
     */
    detachFromCommerce?: (
        project: Project,
        deployedUrls: Record<string, string> | undefined,
        onProgress?: (message: string) => void,
    ) => Promise<CommerceDetachResult>;
    /**
     * Uninstall an app-management lifecycle app from Commerce BEFORE its remove
     * tears the actions down (appManagementUninstaller). `aio app undeploy`
     * removes only the actions — the app's installer created I/O Events
     * registrations, binding packages, and Commerce-side eventing config that
     * only the app's own uninstall API removes, and once the actions are gone
     * that API is gone with them. Optional: mesh paths and bare tests never need it.
     */
    uninstallAppManagement?: (
        project: Project,
        componentId: string,
        onProgress?: (message: string) => void,
    ) => Promise<{ status: 'uninstalled' | 'skipped' | 'failed'; detail?: string }>;
    /** Delete a system's records before its undeploy (systemRecordsWipe). */
    wipeSystemRecords?: (
        project: Project,
        entry: AppBuilderComponentCatalogEntry,
        deployedUrls: Record<string, string> | undefined,
        name: string,
    ) => Promise<SystemWipeResult>;
}

/** One component about to be removed, as the clean-up needs it. */
export interface TeardownTarget {
    project: Project;
    id: string;
    state: AppBuilderComponentState;
    entry: AppBuilderComponentCatalogEntry;
}

/** One clean-up that did not finish: what failed, and what removing anyway leaves. */
interface Unfinished {
    what: PlainText;
    leaves: PlainText;
}

/** What the clean-up did, and what it could not do. */
export interface CleanupOutcome {
    commerceDetach?: CommerceDetachResult;
    unfinished: Unfinished[];
}

/**
 * Undo what the ERP integration wrote onto Commerce. Undefined when nothing
 * applied.
 */
async function detachIfErpIntegration(
    { project, id, state }: TeardownTarget,
    deps: TeardownDeps,
): Promise<CommerceDetachResult | undefined> {
    if (!deps.detachFromCommerce || state.kind !== 'integration') {
        return undefined;
    }
    const result = await deps.detachFromCommerce(project, state.deployedUrls, (message) =>
        deps.onProgress?.(OPERATION_STAGES.undoingCommerceChanges.label, message),
    );
    if (result.status === 'skipped') {
        return undefined;
    }
    if (result.status === 'failed') {
        deps.logger.warn(`[AppBuilderComponent Runner] ${id} Commerce detach did not finish: ${result.detail}`);
    }
    return result;
}

/**
 * The uninstall pass for `lifecycle: 'app-management'` apps. No-op for every
 * other entry, and when the caller wired no uninstaller. Never throws.
 *
 * @returns why it did not finish, or undefined
 */
async function uninstallIfAppManagement(
    { project, id, state, entry }: TeardownTarget,
    deps: TeardownDeps,
): Promise<string | undefined> {
    if (!deps.uninstallAppManagement || state.kind !== 'integration' || entry.lifecycle !== 'app-management') {
        return undefined;
    }
    try {
        const result = await deps.uninstallAppManagement(project, id, (message) =>
            deps.onProgress?.(OPERATION_STAGES.removingFromCommerce.label, message),
        );
        return result.status === 'failed' ? (result.detail ?? 'no reason given') : undefined;
    } catch (error) {
        return toError(error).message;
    }
}

/**
 * Delete a system's records. No-op for every other kind, and when the caller
 * wired no wipe.
 *
 * @returns why it did not finish, or undefined
 */
async function wipeIfSystem({ project, state, entry }: TeardownTarget, deps: TeardownDeps): Promise<string | undefined> {
    if (!deps.wipeSystemRecords || state.kind !== 'system') {
        return undefined;
    }
    deps.onProgress?.(OPERATION_STAGES.clearingRecords.label);
    const result = await deps.wipeSystemRecords(project, entry, state.deployedUrls, state.name ?? entry.name);
    return result.status === 'failed' ? (result.detail ?? 'no reason given') : undefined;
}

/**
 * A clean-up's reason as the SC reads it: Adobe refusing the workspace credential
 * because they are not a developer on every product profile it uses (a read-only
 * project, AB-18) in plain words; anything else as written. The caller has already
 * logged Adobe's own words.
 */
function inPlainWords(reason: string): PlainText {
    const said = explainMissingDeveloperAccess(reason);
    return plainClause(said ?? notYetPlain(reason));
}

/**
 * Everything only the deployed code can clean up, run before the undeploy
 * takes that code away. Each step is attempted even when an earlier one
 * failed, so a retry has less to do and the SC hears every reason at once.
 *
 * @param target - the component, its record and its catalog entry
 * @param deps - the clean-up calls
 * @returns what was undone in Commerce, and what did not finish
 */
export async function cleanUpBeforeUndeploy(target: TeardownTarget, deps: TeardownDeps): Promise<CleanupOutcome> {
    const name = plainName(target.state.name ?? target.id);
    const unfinished: Unfinished[] = [];
    const commerceDetach = await detachIfErpIntegration(target, deps);
    if (commerceDetach?.status === 'failed') {
        if (commerceDetach.reason) {
            const raw = commerceDetach.reason;
            deps.logger.warn(`[AppBuilderComponent Runner] ${target.id} Commerce undo failed: ${raw}`);
        }
        unfinished.push({
            what:
                commerceDetach.detail === undefined
                    ? plainLine`Not everything ${name} changed in Commerce was undone`
                    : plainClause(commerceDetach.detail),
            leaves: plain('those changes in Commerce'),
        });
    }
    const uninstall = await uninstallIfAppManagement(target, deps);
    if (uninstall) {
        deps.logger.warn(`[AppBuilderComponent Runner] ${target.id} Commerce uninstall did not finish: ${uninstall}`);
        unfinished.push({
            what: plainLine`${name} could not be uninstalled from Commerce (${inPlainWords(uninstall)})`,
            leaves: plain('its webhooks and event subscriptions in Commerce'),
        });
    }
    const wipe = await wipeIfSystem(target, deps);
    if (wipe) {
        deps.logger.warn(`[AppBuilderComponent Runner] ${target.id} records wipe did not finish: ${wipe}`);
        unfinished.push({
            what: plainLine`${name}'s records could not be deleted (${inPlainWords(wipe)})`,
            leaves: plainLine`its records in the workspace's database, and they come back if ${name} is added again`,
        });
    }
    return { ...(commerceDetach ? { commerceDetach } : {}), unfinished };
}

/**
 * After the undeploy: find and delete what the app left in Runtime, trying until every
 * avenue is spent (runtimeLeftoverCleanup), and say whether the removal may finish. A
 * leftover still deployed, or a namespace that could not be checked, stops it: the caller
 * keeps the card, folder and workspace that name the app, so nothing is orphaned (owner,
 * 2026-09-26: a complete cleanup, whatever it takes).
 *
 * @param target - the org context to run under
 * @param id - the component id
 * @param declared - what its config declared
 * @param name - the component's name as the SC knows it
 * @param deps - the command runner, logger, progress and pause
 * @returns the summary, and the stopped result when the removal must not finish
 */
export async function checkRuntimeLeftovers(
    target: OrgContextTarget,
    id: string,
    declared: DeclaredRuntime,
    name: string,
    deps: TeardownDeps,
): Promise<{ cleanup: RuntimeCleanupSummary; stopped?: { success: false; error: PlainText; code: ErrorCode } }> {
    const cleanup = await verifyRuntimeTeardown(target, id, declared, deps);
    const reason = leftoverReason(name, cleanup);
    if (!reason) return { cleanup };
    return { cleanup, stopped: { success: false, error: reason, code: ErrorCode.COMPONENT_REMOVAL_STOPPED } };
}

/**
 * A removal stopped AFTER its undeploy, for a reason already in words (a leftover Runtime
 * holds, a registration Adobe kept): the same code the card and the agent act on.
 *
 * @param reason - why it stopped, in plain words
 * @returns the failed result
 */
export function stoppedAfterUndeploy(reason: PlainText): { success: false; error: PlainText; code: ErrorCode } {
    return { success: false, error: reason, code: ErrorCode.COMPONENT_REMOVAL_STOPPED };
}

/**
 * The words for a removal that stopped: nothing was undeployed, and why.
 *
 * @param unfinished - what did not finish
 * @returns the failed result, with the code the card and the agent act on
 */
export function removalStopped(unfinished: Unfinished[]): {
    success: false;
    error: PlainText;
    code: ErrorCode;
} {
    const reasons = plainJoin(
        unfinished.map((u) => plainLine`${u.what}; removing anyway leaves ${u.leaves}.`),
    );
    return {
        success: false,
        error: plainLine`Nothing was removed. ${reasons} Remove again to retry, or remove anyway.`,
        code: ErrorCode.COMPONENT_REMOVAL_STOPPED,
    };
}

/**
 * What a forced removal leaves behind, as warnings. The Commerce undo is left
 * out: its result travels as `commerceDetach`, which the handler words itself.
 *
 * @param outcome - the clean-up outcome
 * @returns one sentence per unfinished step
 */
export function leftBehind(outcome: CleanupOutcome): PlainText[] {
    const detachFailed = outcome.commerceDetach?.status === 'failed';
    return outcome.unfinished
        .slice(detachFailed ? 1 : 0)
        .map((u) => plainLine`${u.what}; ${u.leaves} stay behind.`);
}

/**
 * Tear down a component's REMOTE artifacts, leaving the local clone and the keyed
 * state alone. A move between destinations never calls this: undeploy is the
 * only irreversible step, and a move leaves the old one serving.
 *
 * @param target - the org context to run under
 * @param componentPath - the component's folder
 * @param kind - mesh or app
 * @param deps - the command runner
 */
export async function teardownRemote(
    target: OrgContextTarget,
    componentPath: string | undefined,
    kind: AppBuilderComponentState['kind'],
    deps: TeardownDeps,
): Promise<void> {
    if (kind === 'mesh') {
        await withOrgContext(target, () =>
            deps.commandManager.execute(MESH_DELETE_COMMAND, {
                cwd: componentPath,
                useNodeVersion: demoBuilderNode(),
                enhancePath: true,
                streaming: true,
                shell: true,
                timeout: TIMEOUTS.LONG,
            }),
        );
        return;
    }
    // With the namespace key, as deploy has it (see runtimeNamespace.ts), and a
    // refusal is thrown: a silent exit 2 left the ERP pair running on 2026-09-21.
    const result = await withOrgContext(target, async () =>
        runInNamespace(deps, 'aio app undeploy', await runtimeNamespaceEnv(deps), {
            cwd: componentPath,
            streaming: true,
        }),
    );
    if (result.code !== 0) {
        throw new Error(commandFailure('aio app undeploy', result));
    }
}

/**
 * One Runtime summary for an integration and the systems removed with it, so a
 * system's leftover package is reported like the integration's own.
 *
 * @param own - the integration's summary
 * @param systems - its systems' merged summary
 * @returns the two as one
 */
export function mergeCleanup(
    own: RuntimeCleanupSummary | undefined,
    systems: RuntimeCleanupSummary | undefined,
): RuntimeCleanupSummary | undefined {
    if (!own || !systems) return own ?? systems;
    const note = [own.note, systems.note].filter(Boolean).join(' ');
    const goneWithWorkspace = own.goneWithWorkspace ?? systems.goneWithWorkspace;
    return {
        verified: own.verified && systems.verified,
        deleted: [...own.deleted, ...systems.deleted],
        failed: [...own.failed, ...systems.failed],
        ...(note ? { note } : {}),
        ...(goneWithWorkspace ? { goneWithWorkspace } : {}),
    };
}
