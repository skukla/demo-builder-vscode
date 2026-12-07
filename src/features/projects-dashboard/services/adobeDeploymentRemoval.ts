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
 *    workspace: its mesh and integrations are that project's too.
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
    /** Remove one mesh or integration as the Integrations screen's Remove does, for a project being deleted. */
    remove(
        project: Project,
        id: string,
        report: (stage: string, step?: string) => void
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
 * Every mesh and integration the project has, integrations first and the mesh last, as their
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

/**
 * The other local projects that use the project's Adobe workspace: its mesh and integrations are
 * theirs too, so a delete keeps them.
 *
 * @param stateManager - where the local projects are read from (never saved)
 * @param project - the project being deleted
 * @param going - the projects being deleted with it, which do not count (the project's own path included)
 * @returns their names, as their cards name them
 */
export async function otherProjectsOnWorkspace(
    stateManager: StateManager,
    project: Project,
    going: readonly string[],
): Promise<string[]> {
    const workspace = project.adobe?.workspace;
    if (!workspace) return [];
    const others = (await stateManager.getAllProjects()).filter(
        (summary) => !going.includes(summary.path),
    );
    const loaded = await Promise.all(
        others.map((summary) => stateManager.loadProjectFromPath(summary.path, () => [])),
    );
    return loaded
        .filter((other): other is Project => other?.adobe?.workspace === workspace)
        .map((other) => getProjectDisplayName(other));
}

/** What a batch's later projects on the same workspace have too: theirs to remove, by id. */
export interface KeptForLater {
    ids: ReadonlySet<string>;
    /** Why they stay, said on the row. */
    kept: PlainText;
}

/**
 * The projects a batch deletes after this one, on the same Adobe workspace (AB-87): the meshes and
 * integrations they also record are theirs to remove, so this delete leaves them. A later one
 * that stops then still records something real, and nothing is removed twice.
 *
 * @param stateManager - where the projects are read from (never saved)
 * @param project - the project being deleted now
 * @param later - the paths the batch deletes after it
 * @returns their names and every id they record, or undefined when none shares the workspace
 */
export async function laterOnWorkspace(
    stateManager: StateManager,
    project: Project,
    later: readonly string[],
): Promise<{ names: string[]; ids: ReadonlySet<string> } | undefined> {
    const workspace = project.adobe?.workspace;
    if (!workspace || later.length === 0) return undefined;
    const loaded = await Promise.all(later.map((path) => stateManager.loadProjectFromPath(path, () => [])));
    const sharing = loaded.filter((other): other is Project => other?.adobe?.workspace === workspace);
    if (sharing.length === 0) return undefined;
    return {
        names: sharing.map((other) => getProjectDisplayName(other)),
        ids: new Set(sharing.flatMap((other) => Object.keys(other.appBuilderComponents ?? {}))),
    };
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
 */
export async function removeAdobeDeployments(
    door: AdobeRemovalDoor,
    project: Project,
    options: { nobodyToAsk: boolean; report: (step?: string) => void; keep?: KeptForLater },
): Promise<AdobeRemoval> {
    const { nobodyToAsk, report, keep } = options;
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
    const removed = await removeEach(door, project, { report, targetsOf });
    return keep && !removed.stopped ? { ...removed, kept: keep.kept } : removed;
}

/** The removals themselves, once the guards have passed: each of `targetsOf`, read again each turn. */
async function removeEach(
    door: AdobeRemovalDoor,
    project: Project,
    { report, targetsOf }: { report: (step?: string) => void; targetsOf: (p: Project) => AdobeDeployment[] },
): Promise<AdobeRemoval> {
    const all = targetsOf(project);
    const warnings: PlainText[] = [];
    for (let target = all[0]; target; target = targetsOf(project)[0]) {
        const { id, name } = target;
        report(name);
        const result = await door.remove(project, id, (stage, step) =>
            report(`${name}: ${step ?? stage}`),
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
