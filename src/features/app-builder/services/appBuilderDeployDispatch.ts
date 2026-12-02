/**
 * The deploy itself, dispatched by kind: a mesh through the mesh deploy, an app
 * through the isolated app deploy, then the leftover-action cleanup.
 *
 * Split from `appBuilderComponentRunner.ts` (decompose-god-file, 2026-10-07); that file keeps the
 * shared contract (`RunnerResult`, `AppBuilderComponentRunnerDeps`).
 *
 * @module features/app-builder/services/appBuilderDeployDispatch
 */

import type { AppBuilderComponentRunnerDeps } from './appBuilderComponentRunner';
import { identityOf, integrationOutcome, type DeployOutcome } from './appBuilderDeployOutcome';
import { entriesInSameWorkspace } from './componentWorkspace';
import {
    ensureCommerceAppId,
    ensureListId,
    resolveDeployInputs,
    resolveDisplayName,
} from './deployInputs';
import type { ErpEventsEnv } from './erpEventsDelivery';
import { deriveOwPackage } from './owPackageName';
import { APP_NOT_DEPLOYED } from './types';
import { nodeForAppBuilderEntry } from '@/core/shell/demoBuilderNode';
import { agentDetailOf, failureSentence } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainJoin, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
import type { MeshDeploymentResult } from '@/features/mesh/services/types';
import { MESH_NOT_DEPLOYED } from '@/features/mesh/utils/errorFormatter';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import type { Project } from '@/types/base';
import { toError } from '@/types/typeGuards';

/** The clone's commit, or undefined when this caller wired no way to read it. */
async function commitToShip(
    componentPath: string,
    deps: AppBuilderComponentRunnerDeps,
): Promise<string | undefined> {
    return deps.readCloneCommit ? deps.readCloneCommit(componentPath) : undefined;
}

/** A deploy's notes as one warning; undefined when there are none. */
function warningOf(...notes: Array<PlainText | undefined>): PlainText | undefined {
    const said = notes.filter((note): note is PlainText => Boolean(note));
    return said.length > 0 ? plainJoin(said) : undefined;
}

/** What a deploy answers; `agentDetail` holds the raw words behind its warning or its error. */
type Dispatched =
    | { ok: true; outcome: DeployOutcome; warning?: PlainText; agentDetail?: string }
    | { ok: false; error: PlainText; agentDetail?: string };

/**
 * An app's deploy env beyond its own inputs: its secrets, an added ERP's event address and
 * publishing credential (AB-16i; empty for anything else), and for an App Management app the
 * workspace S2S credential its actions authenticate with. Resolved here, the one kind-dispatched
 * seam, so add and redeploy cannot drift on it. A credential that cannot be read fails the deploy:
 * without it the app deploys BROKEN (its installer cannot authenticate, as the first live install
 * proved).
 */
async function resolveExtraEnv(
    project: Project,
    entry: AppBuilderComponentCatalogEntry,
    deps: AppBuilderComponentRunnerDeps,
): Promise<{ env: Record<string, string>; events?: ErpEventsEnv } | Extract<Dispatched, { ok: false }>> {
    const secrets = await deps.resolveSecretEnv?.(project, entry);
    const events = await deps.resolveEventsEnv?.(project, entry);
    if (events?.reason) {
        deps.logger.warn(`[AppBuilderComponent Runner] ${entry.id} events are not sent: ${events.reason}`);
    }
    const env = { ...secrets, ...events?.env };
    if (entry.lifecycle !== 'app-management' || !deps.resolveAppManagementEnv) return { env, events };
    deps.onProgress?.(OPERATION_STAGES.resolvingCommerceCredentials.label);
    try {
        return { env: { ...env, ...(await deps.resolveAppManagementEnv(project, entry.id)) }, events };
    } catch (error) {
        deps.logger.error("[AppBuilderComponent Runner] Could not read the app's credentials", toError(error));
        return {
            ok: false,
            error:
                explainAdobeAccessFailure(toError(error).message) ??
                failureSentence(plain("Couldn't read the app's Adobe credentials"), error),
            ...agentDetailOf(error),
        };
    }
}

/**
 * Dispatch the deploy by kind; returns success + the outcome to record.
 *
 * `workspaceJustMade`: an add that made the app's workspace in this run. Nothing can
 * have been left behind in it, so the left-behind code check is skipped; it cost a
 * new app about 16 seconds of waiting for nothing (AB-80, owner, 2026-10-17).
 */
export async function dispatchDeploy(
    project: Project,
    entry: AppBuilderComponentCatalogEntry,
    componentPath: string,
    deps: AppBuilderComponentRunnerDeps,
    options?: { workspaceJustMade?: boolean },
): Promise<Dispatched> {
    if (entry.kind === 'mesh') {
        // The .env must exist before `aio api-mesh` reads it, and it is rewritten
        // on every deploy — a redeploy after a credential change in Configure must
        // not ship the previous endpoints. Sits here, in the one kind-dispatched
        // seam, so add and redeploy cannot drift apart on it.
        try {
            // Step in the FIRST arg, matching the deploy tails' convention — the
            // caller renders arg 1 as the current step.
            deps.onProgress?.(OPERATION_STAGES.generatingMeshConfig.label);
            await deps.writeComponentEnv(project, entry.id, componentPath);
        } catch (error) {
            // Deploying anyway is the ENOENT this step exists to prevent, so fail
            // here and let the caller persist status:'error' with the folder kept.
            deps.logger.error('[AppBuilderComponent Runner] Could not write the mesh .env', toError(error));
            return {
                ok: false,
                error: failureSentence(plain("Couldn't write the API Mesh's settings file"), error),
                ...agentDetailOf(error),
            };
        }
        // The mesh tail picks create-vs-update internally (its own verification
        // resolves the existing mesh); D1 persists no separate meshId to pass.
        const shipped = await commitToShip(componentPath, deps);
        const result = await deps.deployMesh(
            componentPath,
            deps.commandManager,
            deps.logger,
            deps.onProgress,
        );
        if (!result.success) {
            return {
                ok: false,
                error: result.error ?? MESH_NOT_DEPLOYED,
                agentDetail: result.agentDetail,
            };
        }
        // Stamp the mesh id where meshVerifier looks for it. Without it, every
        // status request fell back to `aio api-mesh:describe` to recover the id,
        // which costs ~3s and logs a failure. The headless path has always done
        // this; only this one did not.
        const meshInstance = project.componentInstances?.[entry.id];
        if (meshInstance) {
            meshInstance.metadata = {
                ...meshInstance.metadata,
                meshId: result.data?.meshId || '',
                meshStatus: 'deployed',
            };
        }
        return {
            ok: true,
            outcome: {
                ...(await meshOutcome(entry, result.data, componentPath, deps.captureMeshBaseline)),
                deployedCommit: shipped,
            },
        };
    }
    const owPackage = deriveOwPackage(entry.id);
    // Before the inputs are read: a COPY's Commerce id is chosen once and recorded,
    // because Commerce names its webhooks and events from it and refuses to change it
    // on an upgrade (`commerceAppId.ts`). `resolveDeployInputs` reads it back.
    // A listed system's id in its integration's list is chosen once too, from the name
    // it deploys with, because every product it owns and every key-map row carries it
    // (`erpListId.ts`, AB-51).
    // Both run: `some` over the results, not `||`, which would skip the second.
    const recorded = [
        ensureCommerceAppId(project, entry, deps.catalog),
        ensureListId(project, entry),
    ];
    if (recorded.some(Boolean)) await deps.saveProject(project);
    // The app's own inputs — its settings, a bound integration's values, the
    // schema defaults, and what other components provide (the ERP's base URL to
    // its integration) — ride the deploy's process env, the same way the
    // credentials below do. Catalog app repos ship no `.env` by design.
    const inputs = resolveDeployInputs(project, entry);
    const resolved = await resolveExtraEnv(project, entry, deps);
    if ('ok' in resolved) return resolved;
    const { events } = resolved;
    const extraEnv: Record<string, string> = { ...inputs, ...resolved.env };
    // Read before the deploy: the commit this run ships, recorded only if it lands.
    const shipped = await commitToShip(componentPath, deps);
    const result = await deps.deployApp(
        componentPath,
        owPackage,
        deps.commandManager,
        deps.logger,
        {
            onProgress: deps.onProgress,
            nodeVersion: nodeForAppBuilderEntry(entry),
            layout: entry.layout,
            confirmToolchainRefresh: deps.confirmToolchainRefresh,
            extraEnv: Object.keys(extraEnv).length > 0 ? extraEnv : undefined,
            // The project's own logs folder, made at creation — see deployFailureLog.
            // A plain '/' join: Node accepts it on every platform, and a `path`
            // import here would take this file past its 15-import coupling line.
            failureLogFile: project.path
                ? `${project.path}/logs/${entry.id}-deploy.log`
                : undefined,
        },
    );
    if (!result.success) {
        return { ok: false, error: result.error ?? APP_NOT_DEPLOYED, agentDetail: result.agentDetail };
    }
    const leftovers = await deleteLeftBehindActions(project, entry, componentPath, deps, options);
    const warning = warningOf(events?.note, leftovers);
    return {
        ok: true,
        outcome: {
            ...integrationOutcome(entry, result.data, resolveDisplayName(entry, inputs)),
            // Explicit even when unknown: a stale commit left behind would read as code
            // never deployed, and send every later update to redeploy.
            deployedCommit: shipped,
        },
        ...(warning ? { warning } : {}),
        agentDetail: events?.reason,
    };
}

/**
 * Build the persisted state from a successful mesh deploy.
 *
 * Captures the STALENESS BASELINE (`envVars` + `sourceHash`) as well as the
 * endpoint. The headless path gets these from `updateMeshState`; this path
 * called nothing equivalent, so a dashboard-added mesh persisted an endpoint
 * with no baseline — and `detectMeshChanges`, finding an empty one, went to
 * Adobe I/O on every window open and gave up ("Failed to parse mesh data").
 * A mesh that can never be found stale can never prompt a redeploy.
 *
 * The two clears mirror updateMeshState: a freshly deployed mesh is no longer
 * a declined update.
 */
async function meshOutcome(
    entry: AppBuilderComponentCatalogEntry,
    data: MeshDeploymentResult['data'],
    componentPath: string,
    captureBaseline: AppBuilderComponentRunnerDeps['captureMeshBaseline'],
): Promise<DeployOutcome> {
    const endpoint = data?.endpoint ?? '';
    const { envVars, sourceHash } = await captureBaseline(componentPath);
    return {
        status: 'deployed',
        ...identityOf(entry),
        endpoint,
        lastDeployed: new Date().toISOString(),
        envVars,
        sourceHash,
        userDeclinedUpdate: undefined,
        declinedAt: undefined,
        providesEnvVars: entry.providesEnvVars?.includes('MESH_ENDPOINT')
            ? { MESH_ENDPOINT: endpoint }
            : undefined,
    };
}

/**
 * After an app deploy: delete what the deploy left behind — actions in the app's own
 * packages it no longer declares, and the rules and triggers that started them — and answer a warning when some could not be deleted
 * or the namespace could not be read. Every component deploying into the same workspace
 * is passed, so a pair's two apps keep each other's actions safe.
 */
async function deleteLeftBehindActions(
    project: Project,
    entry: AppBuilderComponentCatalogEntry,
    componentPath: string,
    deps: AppBuilderComponentRunnerDeps,
    options?: { workspaceJustMade?: boolean },
): Promise<PlainText | undefined> {
    // A workspace this add made holds nothing to leave behind (AB-80).
    if (!deps.deleteUndeclaredActions || options?.workspaceJustMade) return undefined;
    deps.onProgress?.(
        OPERATION_STAGES.checkingLeftovers.label,
        // In its Runtime namespace: the stage's detail says so. "Looking", because it
        // deletes only what it finds; "Deleting" read as a claim, and "Checking for
        // code no longer declared" as jargon (owner, 2026-10-17).
        'Looking for old code to remove',
    );
    const sharing = entriesInSameWorkspace(deps.catalog, project, entry)
        .map((other) => project.componentInstances?.[other.id]?.path)
        .filter((other): other is string => Boolean(other) && other !== componentPath);
    const cleanup = await deps.deleteUndeclaredActions([componentPath, ...sharing]);
    if (cleanup.failed.length > 0) {
        return plainLine`Code the app no longer uses is still deployed: ${plainList(cleanup.failed.map(plainName))}.`;
    }
    return cleanup.note;
}
