/**
 * "Remove the API Mesh and Integrations" on a project delete (AB-87, owner 2026-12-07): the
 * project's API Mesh and App Builder integrations, taken out of Adobe before its files go.
 *
 * Each one goes through the Integrations screen's own Remove (`removeWithCleanup`, handed in by
 * the two doors as an {@link AdobeRemovalDoor}), so a delete undeploys exactly as a Remove does,
 * the ERP store setup undone first. The owner's three answers:
 *
 * 1. A removal that stops keeps the project, and the delete lists what is still in Adobe, as a
 *    stopped datapack removal does: the project is the only record of what is still deployed.
 * 2. The Adobe sign-in is asked for as the GitHub one is, and refused when nobody can be asked
 *    (the agent's `delete_project`). It runs AFTER the storefront part: a forced Adobe sign-in
 *    cancels the DA.live sign-in the storefront part needs. What can be checked without asking
 *    (signed in, the org, the App Builder permission) is checked before anything runs, so a
 *    refusal there deletes nothing.
 * 3. Ticked by default. Kept, and said so, when another local project uses the same Adobe
 *    workspace: its mesh and integrations are that project's too. The workspace is each one's
 *    own: since AB-23 an integration added on its own has a workspace of its own
 *    (`componentWorkspace.ts`), shared only by a project that records it.
 *
 * A later answer (7 December): a storefront the delete leaves (the SC kept it, or its deletion did
 * not go through) is republished without what was removed, as Remove does; one the delete took
 * down is not. A mesh the demo needs is then said to be needed, in the removal's own note.
 *
 * @module features/projects-dashboard/services/adobeDeploymentRemoval
 */

import { ADOBE_NOT_SIGNED_IN } from './deleteSignInRefusals';
import { plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import type { Project } from '@/types/base';
import type { StateManager } from '@/types/state';

/** What one removal answered: the Integrations screen's Remove result, as far as a delete reads it. */
export interface AdobeRemovalResult {
    success: boolean;
    error?: PlainText;
    /** What a removal that went through could not clean up, in the SC's words. */
    warnings?: PlainText[];
    /** The raw words behind `error`, for an agent and the log. */
    agentDetail?: string;
}

/**
 * The Adobe side of a delete, handed in by the door that runs it (the batch window's handler, the
 * agent's `delete_project`), since the removal and its guards are handler-layer.
 */
export interface AdobeRemovalDoor {
    /** Whether Adobe is signed in now, asking nothing. */
    isSignedIn(): Promise<boolean>;
    /** The App Builder guard chain: the sign-in (asked for when needed), the org, the permission. */
    guard(project: Project): Promise<{ error: PlainText } | undefined>;
    /**
     * Remove one mesh or integration as the Integrations screen's Remove does, for a project being
     * deleted. `storefrontGoing`: the delete took the storefront down, so it is not republished.
     */
    remove(
        project: Project,
        id: string,
        report: (stage: string, step?: string) => void,
        options: { storefrontGoing: boolean }
    ): Promise<AdobeRemovalResult>;
}

/** What a delete did in Adobe, for the window's row and the agent. */
export interface AdobeRemoval {
    /** The names of what was removed. */
    removed: string[];
    /** The names of what is still in Adobe. */
    left: string[];
    /** Why the delete stopped here; the project is kept. */
    stopped?: PlainText;
    /** Why nothing was removed on purpose: another local project uses the workspace. */
    kept?: PlainText;
    /** What the removals that went through could not clean up. */
    warnings?: PlainText[];
    /** The raw words behind `stopped`. */
    agentDetail?: string;
}

/** One mesh or integration a delete may remove. */
interface AdobeDeployment {
    id: string;
    name: string;
}

/** The mesh's name where its record has none. */
const API_MESH = 'API Mesh';

/**
 * Every mesh and integration the project has, in record order with the mesh last, as their
 * records name them. Empty when it has none, and the delete offers nothing.
 */
export function adobeDeploymentsOf(project: Project): AdobeDeployment[] {
    const entries = Object.entries(project.appBuilderComponents ?? {});
    const named = entries.map(([id, state]) => ({
        id,
        name: state.name ?? (state.kind === 'mesh' ? API_MESH : id),
        mesh: state.kind === 'mesh',
    }));
    return [...named.filter((d) => !d.mesh), ...named.filter((d) => d.mesh)].map(
        ({ id, name }) => ({ id, name }),
    );
}

/** The Adobe workspace one mesh or integration is in: its own since AB-23, else the project's. */
function workspaceOf(project: Project, id: string): string | undefined {
    return project.appBuilderComponents?.[id]?.workspace?.id ?? project.adobe?.workspace;
}

/** Every Adobe workspace a project uses: its own and each of its meshes' and integrations'. */
function workspacesOf(project: Project): Set<string> {
    const own = Object.values(project.appBuilderComponents ?? {}).map((state) => state.workspace?.id);
    return new Set([project.adobe?.workspace, ...own].filter((w): w is string => Boolean(w)));
}

/** One deployment's identity across projects: the workspace it is in, and its id there. None without a workspace. */
function deploymentKey(project: Project, id: string): string | undefined {
    const workspace = workspaceOf(project, id);
    return workspace === undefined ? undefined : `${workspace}/${id}`;
}

/** Every deployment's identity a project records. */
function deploymentKeysOf(project: Project): Set<string | undefined> {
    return new Set(Object.keys(project.appBuilderComponents ?? {}).map((id) => deploymentKey(project, id)));
}

/** Some of a project's meshes and integrations other projects have too, and those projects' names. */
export interface SharedDeployments {
    names: string[];
    /** The project's own ids of those shared. */
    ids: ReadonlySet<string>;
}

/** The projects at these paths, those that load. */
async function loadAll(stateManager: StateManager, paths: readonly string[]): Promise<Project[]> {
    const loaded = await Promise.all(paths.map((path) => stateManager.loadProjectFromPath(path, () => [])));
    return loaded.filter((other): other is Project => Boolean(other));
}

/** Of the project's meshes and integrations, those `matches` says another project has, with their names. */
function sharedWith(
    project: Project,
    others: readonly Project[],
    matches: (other: Project, id: string) => boolean,
): SharedDeployments | undefined {
    const ids = new Set<string>();
    const sharing = others.filter((other) => {
        const shared = adobeDeploymentsOf(project).filter((d) => matches(other, d.id));
        shared.forEach((d) => ids.add(d.id));
        return shared.length > 0;
    });
    return sharing.length > 0 ? { names: sharing.map((other) => getProjectDisplayName(other)), ids } : undefined;
}

/**
 * The other local projects that use the Adobe workspace one of the project's meshes or integrations
 * is in: those are theirs too, so a delete keeps them. One in a workspace of its own nobody else uses
 * is the project's alone, and goes.
 *
 * @param stateManager - where the local projects are read from (never saved)
 * @param project - the project being deleted
 * @param going - the projects being deleted with it, which do not count (the project's own path included)
 * @returns their names, as their cards name them, and the ids kept for them; undefined when none
 */
export async function otherProjectsOnWorkspace(
    stateManager: StateManager,
    project: Project,
    going: readonly string[],
): Promise<SharedDeployments | undefined> {
    const others = (await stateManager.getAllProjects()).filter((summary) => !going.includes(summary.path));
    const loaded = await loadAll(stateManager, others.map((summary) => summary.path));
    return sharedWith(project, loaded, (other, id) => {
        const workspace = workspaceOf(project, id);
        return workspace !== undefined && workspacesOf(other).has(workspace);
    });
}

/** What stays for others to remove or keep: the ids, and why, said on the row. */
export interface KeptForLater {
    ids: ReadonlySet<string>;
    /** Why they stay, said on the row. */
    kept: PlainText;
}

/**
 * The projects a batch deletes after this one that record the same deployments (AB-87): the same id
 * in the same Adobe workspace. Those are theirs to remove, so this delete leaves them. A later one
 * that stops then still records something real, and nothing is removed twice. The same id in
 * another workspace is another deployment, and this delete removes its own.
 *
 * @param stateManager - where the projects are read from (never saved)
 * @param project - the project being deleted now
 * @param later - the paths the batch deletes after it
 * @returns their names and this project's ids they record too, or undefined when none does
 */
export async function laterOnWorkspace(
    stateManager: StateManager,
    project: Project,
    later: readonly string[],
): Promise<SharedDeployments | undefined> {
    if (later.length === 0) return undefined;
    const loaded = await loadAll(stateManager, later);
    return sharedWith(project, loaded, (other, id) => {
        const key = deploymentKey(project, id);
        return key !== undefined && deploymentKeysOf(other).has(key);
    });
}

/**
 * What can be checked before anything is deleted, asking nothing: with Adobe signed in, the org
 * and the App Builder permission; with nobody to ask and no sign-in, a refusal. Signed out with
 * someone to ask, the sign-in waits for the Adobe step (after the storefront part).
 *
 * Why a refusal stops the WHOLE delete, where a refused GitHub sign-in skips only the repository
 * (`deleteSignInRefusals.ts`): a repository left behind is still listed on GitHub, but the
 * project's files are the only record of what it deployed in Adobe. Deleting them with the Adobe
 * side still there would leave it running with nothing to undo it from (CLAUDE.md, "whatever can
 * be done can be undone"; owner answer 1 keeps the project for the same reason). An agent that
 * wants the files gone anyway passes `removeAdobe: false`.
 *
 * @returns why the delete must not start, or undefined
 */
export async function adobeRefusalBeforeDelete(
    door: AdobeRemovalDoor,
    project: Project,
    nobodyToAsk: boolean,
): Promise<PlainText | undefined> {
    if (await door.isSignedIn()) {
        const refused = await door.guard(project);
        return refused
            ? plainLine`${refused.error} The API Mesh and integrations could not be removed, so nothing was deleted.`
            : undefined;
    }
    return nobodyToAsk ? ADOBE_NOT_SIGNED_IN : undefined;
}

/** A stop at the Adobe step: the project is kept, and what is still in Adobe is said. */
function stopAt(
    why: PlainText,
    removed: string[],
    left: string[],
    agentDetail?: string,
): AdobeRemoval {
    const still =
        left.length > 0
            ? plainLine` Still in Adobe: ${plainList(left.map(plainName))}.`
            : plain('');
    return {
        removed,
        left,
        stopped: plainLine`${why}${still}`,
        ...(agentDetail ? { agentDetail } : {}),
    };
}

/**
 * Remove each one, in order, through the door; stop at the first that does not finish. A
 * removal can take another with it (an integration takes the systems it brought), so each turn
 * reads what the project still has.
 *
 * @param door - the removal and its guards
 * @param project - the project being deleted; each removal updates its records
 * @param options.nobodyToAsk - refuse the sign-in rather than ask for it
 * @param options.report - the delete's step reporter, with the step's name
 * @param options.keep - those a later project in the batch removes instead, left alone here
 * @param options.storefrontGoing - the delete took the storefront down; else each removal
 *   republishes it, as Remove does (owner, 2026-12-07)
 */
export async function removeAdobeDeployments(
    door: AdobeRemovalDoor,
    project: Project,
    options: { nobodyToAsk: boolean; report: (step?: string) => void; keep?: KeptForLater; storefrontGoing: boolean },
): Promise<AdobeRemoval> {
    const { nobodyToAsk, report, keep, storefrontGoing } = options;
    const targetsOf = (p: Project) => adobeDeploymentsOf(p).filter((d) => !keep?.ids.has(d.id));
    const names = targetsOf(project).map((d) => d.name);
    report('Your Adobe sign-in');
    if (nobodyToAsk && !(await door.isSignedIn()))
        return stopAt(plain('Not signed in to Adobe, so the project was kept. Sign in to Adobe, then delete again.'), [], names);
    const refused = await door.guard(project);
    if (refused)
        return stopAt(
            plainLine`${refused.error} The API Mesh and integrations were not removed, so the project was kept.`,
            [],
            names,
        );
    const removed = await removeEach(door, project, { report, targetsOf, storefrontGoing });
    if (!keep || removed.stopped) return removed;
    // What was kept is still in Adobe, and said as `left` beside why.
    const stayed = adobeDeploymentsOf(project).filter((d) => keep.ids.has(d.id)).map((d) => d.name);
    return { ...removed, left: [...removed.left, ...stayed], kept: keep.kept };
}

/** The removals themselves, once the guards have passed: each of `targetsOf`, read again each turn. */
async function removeEach(
    door: AdobeRemovalDoor,
    project: Project,
    { report, targetsOf, storefrontGoing }: {
        report: (step?: string) => void;
        targetsOf: (p: Project) => AdobeDeployment[];
        storefrontGoing: boolean;
    },
): Promise<AdobeRemoval> {
    const all = targetsOf(project);
    const warnings: PlainText[] = [];
    for (let target = all[0]; target; target = targetsOf(project)[0]) {
        const { id, name } = target;
        report(name);
        const result = await door.remove(
            project,
            id,
            (stage, step) => report(`${name}: ${step ?? stage}`),
            { storefrontGoing },
        );
        const still = targetsOf(project);
        // A removal that answered success but left the record would come round again forever.
        if (!result.success || still.some((d) => d.id === id)) {
            const why = result.error ?? plainLine`${plainName(name)} did not finish removing.`;
            const stop = plainLine`Removing the API Mesh and integrations stopped, so the project was kept. ${why}`;
            return stopAt(
                stop,
                removedOf(all, still),
                still.map((d) => d.name),
                result.agentDetail,
            );
        }
        warnings.push(...(result.warnings ?? []));
    }
    return {
        removed: all.map((d) => d.name),
        left: [],
        ...(warnings.length > 0 ? { warnings } : {}),
    };
}

/** The names of those no longer in the project's records. */
function removedOf(all: readonly AdobeDeployment[], still: readonly AdobeDeployment[]): string[] {
    const left = new Set(still.map((d) => d.id));
    return all.filter((d) => !left.has(d.id)).map((d) => d.name);
}
