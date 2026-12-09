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

import type { AppManagementUninstallResult } from './appManagementUninstaller';
import type { CommerceDetachResult } from './erpDetach';
import { leftoverReason, verifyRuntimeTeardown, type RuntimeCleanupSummary } from './runtimeLeftoverCleanup';
import { commandFailure, runInNamespace, runtimeNamespaceEnv, type DeclaredRuntime } from './runtimeNamespace';
import type { SystemWipeResult } from './systemRecordsWipe';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { MESH_DELETE_COMMAND, inMeshDeleteFolder, saysNoMeshFound } from '@/core/shell/meshDeleteCommand';
import { withOrgContext, type OrgContextTarget } from '@/core/shell/orgContextEnv';
import { inBrackets, knownCause } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import {
    PlainError,
    plain,
    plainClause,
    plainJoin,
    plainLine,
    plainName,
    type PlainText,
} from '@/core/utils/plainText';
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
    /**
     * Whether a component's folder is on disk. A removal undeploys an app only from its own
     * folder, and says the code may be left when the folder is gone (AB-97, AB-98).
     */
    componentFolderExists: (componentPath: string) => Promise<boolean>;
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
    ) => Promise<AppManagementUninstallResult>;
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
    /** The step's own words, for an agent. */
    raw?: string;
}

/** Why a clean-up step did not finish: in our words when known, and its own. */
interface StepStopped {
    detail?: PlainText;
    reason?: string;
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
): Promise<StepStopped | undefined> {
    if (!deps.uninstallAppManagement || state.kind !== 'integration' || entry.lifecycle !== 'app-management') {
        return undefined;
    }
    try {
        const result = await deps.uninstallAppManagement(project, id, (message) =>
            deps.onProgress?.(OPERATION_STAGES.removingFromCommerce.label, message),
        );
        return result.status === 'failed' ? result : undefined;
    } catch (error) {
        const reason = toError(error).message;
        return { detail: explainMissingDeveloperAccess(reason) ?? knownCause(error), reason };
    }
}

/**
 * Delete a system's records. No-op for every other kind, and when the caller
 * wired no wipe.
 *
 * @returns why it did not finish, or undefined
 */
async function wipeIfSystem({ project, state, entry }: TeardownTarget, deps: TeardownDeps): Promise<StepStopped | undefined> {
    if (!deps.wipeSystemRecords || state.kind !== 'system') {
        return undefined;
    }
    deps.onProgress?.(OPERATION_STAGES.clearingRecords.label);
    const result = await deps.wipeSystemRecords(project, entry, state.deployedUrls, state.name ?? entry.name);
    return result.status === 'failed' ? result : undefined;
}

/** A stopped step as the log has it: its own words, else ours. */
const loggedReason = (stopped: StepStopped): string => stopped.reason ?? stopped.detail ?? 'no reason given';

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
            raw: commerceDetach.reason,
        });
    }
    const uninstall = await uninstallIfAppManagement(target, deps);
    if (uninstall) {
        deps.logger.warn(`[AppBuilderComponent Runner] ${target.id} Commerce uninstall did not finish: ${loggedReason(uninstall)}`);
        unfinished.push({
            what: plainLine`${name} could not be uninstalled from Commerce${inBrackets(uninstall.detail)}`,
            leaves: plain('its webhooks and event subscriptions in Commerce'),
            raw: uninstall.reason,
        });
    }
    const wipe = await wipeIfSystem(target, deps);
    if (wipe) {
        deps.logger.warn(`[AppBuilderComponent Runner] ${target.id} records wipe did not finish: ${loggedReason(wipe)}`);
        unfinished.push({
            what: plainLine`${name}'s records could not be deleted${inBrackets(wipe.detail)}`,
            leaves: plainLine`its records in the workspace's database, and they come back if ${name} is added again`,
            raw: wipe.reason,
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

/** The unfinished steps' own words, for an agent; undefined when there are none. */
export function rawOf(unfinished: Unfinished[]): string | undefined {
    return unfinished.map((u) => u.raw).filter(Boolean).join(' ') || undefined;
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
    agentDetail?: string;
} {
    const reasons = plainJoin(
        unfinished.map((u) => plainLine`${u.what}; removing anyway leaves ${u.leaves}.`),
    );
    return {
        success: false,
        error: plainLine`Nothing was removed. ${reasons} Remove again to retry, or remove anyway.`,
        code: ErrorCode.COMPONENT_REMOVAL_STOPPED,
        agentDetail: rawOf(unfinished),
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
        const result = await withOrgContext(target, () =>
            inMeshDeleteFolder(componentPath, (cwd) => deps.commandManager.execute(MESH_DELETE_COMMAND, {
                cwd,
                useNodeVersion: demoBuilderNode(),
                enhancePath: true,
                streaming: true,
                shell: true,
                timeout: TIMEOUTS.LONG,
            })),
        );
        // The executor rejects only on a timeout, so a refused delete is only its exit code (AB-99).
        // "No mesh found" is the CLI's answer for a workspace with none: already gone.
        if (result.code !== 0 && !saysNoMeshFound(`${result.stdout}${result.stderr}`)) {
            throw new Error(commandFailure(MESH_DELETE_COMMAND, result));
        }
        return;
    }
    // Never from anywhere else (AB-97): with no cwd the command runs in whatever folder the
    // extension is in, and undeploys whatever app that folder holds from this namespace.
    if (!componentPath) {
        throw new PlainError(plain('Its folder on this computer is missing, so it was not undeployed.'));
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
    const notes = [own.note, systems.note].filter((note): note is PlainText => Boolean(note));
    const agentDetail = [own.agentDetail, systems.agentDetail].filter(Boolean).join(' ');
    const goneWithWorkspace = own.goneWithWorkspace ?? systems.goneWithWorkspace;
    return {
        verified: own.verified && systems.verified,
        deleted: [...own.deleted, ...systems.deleted],
        failed: [...own.failed, ...systems.failed],
        ...(notes.length > 0 ? { note: plainJoin(notes) } : {}),
        ...(agentDetail ? { agentDetail } : {}),
        ...(goneWithWorkspace ? { goneWithWorkspace } : {}),
        ...(own.notUndeployed || systems.notUndeployed ? { notUndeployed: true } : {}),
    };
}
