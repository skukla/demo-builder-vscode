/**
 * Clear Commerce Instance's reads (datapack-simplification step 06, C4), through `check-demo-data`:
 *
 * - `websites: []`: the instance's websites, each naming the local projects on THIS instance that use
 *   it (`instanceWebsites`); a website none uses names none (P6-Q7).
 * - website codes: what clearing those websites would do, whoever put the data there. Ownership is
 *   ignored only where Demo Builder can undo it (`readInstanceClaims`): a project's records on the
 *   chosen websites stop being respected only when its datapack, every record of it on a chosen
 *   website of this instance, is uninstalled first. Any other project keeps its data, and the answer
 *   says why (`ClearProject.kept`). The answer adds the projects, each datapack uninstalled first with
 *   its changes read as a batch reads them, and what the batch save question needs (P6-Q4).
 *
 * Reads only. The plan is kept by its token in the instance's own plans, apart from Clear Demo
 * Data's, so neither handler clears the other's list.
 *
 * @module features/data-installer/handlers/demoDataInstanceCheck
 */

import { changesOnRemoval } from '../services/dataInstallerConfig';
import { type InstanceClaims, type InstanceUser, readInstanceClaims } from '../services/demoDataWipe/instanceClaims';
import { instanceWebsites, onSameInstance } from '../services/demoDataWipe/instanceProjects';
import { type ShownProject, noteShownProjects } from '../services/demoDataWipe/shownClears';
import { resolveWipeScope } from '../services/demoDataWipe/wipeScope';
import { rememberedPackName } from '../services/packNames';
import { keptElsewhere, keptNowhere, keptUnmatched } from '../ui/clearDemoDataWords';
import { answerOf, checkPlan } from './demoDataCheck';
import {
    type DemoDataDeps,
    type InstanceRemoval,
    type Opened,
    type ShownInstance,
    type ShownPlans,
    failure,
    keep,
    openStore,
} from './demoDataStore';
import { websiteNameIn } from '@/core/utils/commerceNames';
import { plain } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import type { CommerceStoreStructure } from '@/types/commerceStore';
import type { ProjectDatapack } from '@/types/datapack';
import type { ClearInstancePart, ClearProject, InstanceChoices } from '@/types/demoDataWipe';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

/** Marks an instance list's token, so it never equals a Clear Demo Data list's of the same websites. */
const INSTANCE_TOKEN = 'instance-';

/** The instance's websites, each with the projects on this instance using it. */
export async function instanceChoices(
    deps: DemoDataDeps,
    context: HandlerContext,
): Promise<HandlerResponse> {
    try {
        const opened = await openStore(deps, context);
        if ('response' in opened) return opened.response;
        const projects = onSameInstance(opened.project, opened.others);
        const data: InstanceChoices = {
            websites: await instanceWebsites(deps.files, opened.structure, projects),
        };
        return { success: true, data };
    } catch (error) {
        return failure(context, error, plain("The Commerce instance's websites could not be read."));
    }
}

/** The instance clearing's claims for these websites; the re-plan names the projects whose pack came out whole. */
export function instanceClaimsOf(
    deps: DemoDataDeps,
    opened: Opened,
    websites: readonly string[],
    uninstalled?: ReadonlySet<string>,
): Promise<InstanceClaims> {
    const matched = new Set(onSameInstance(opened.project, opened.others).map((p) => p.path));
    const scope = resolveWipeScope(opened.structure, websites);
    return readInstanceClaims(deps.files, opened.project, opened.others, scope, { matched, ...(uninstalled ? { uninstalled } : {}) });
}

/** The pack as the SC knows it: the name its save would go under, else the library's, else its id. */
function packNameOf(context: HandlerContext, pack: ProjectDatapack, saved?: string): string {
    const memory = context.context?.globalState;
    return saved ?? (memory ? rememberedPackName(memory, pack.name) : undefined) ?? pack.name;
}

/** Why a project keeps its data on these websites, when it does. */
function keptOf(context: HandlerContext, user: InstanceUser, name: string, structure: CommerceStoreStructure): string | undefined {
    const pack = user.project.datapack;
    const packName = pack ? packNameOf(context, pack) : '';
    // The other websites by name, as the Admin shows them (owner, 2026-11-15).
    const elsewhere = (user.elsewhere ?? []).map((code) => websiteNameIn(structure, code));
    if (user.decision === 'elsewhere') return keptElsewhere(name, packName, elsewhere);
    if (user.decision === 'nowhere') return keptNowhere(name, packName);
    return user.decision === 'unmatched' ? keptUnmatched(name) : undefined;
}

/** A project on these websites: why it keeps its data, or its datapack (uninstalled first) with its changes as a batch reads them. */
async function projectOf(deps: DemoDataDeps, context: HandlerContext, user: InstanceUser, structure: CommerceStoreStructure): Promise<ClearProject> {
    const name = getProjectDisplayName(user.project);
    const base: ClearProject = { path: user.project.path, name };
    const kept = keptOf(context, user, name, structure);
    if (kept) return { ...base, kept };
    if (user.decision !== 'uninstall' || !user.found) return base;
    const { pack, leftover } = user.found;
    // What is left over of a datapack the project no longer names has no changes to save.
    if (leftover) return { ...base, datapack: { name: packNameOf(context, pack) } };
    const changes = await deps.changes(context, user.project).catch(() => undefined);
    const packName = packNameOf(context, pack, changes?.packName);
    // Unread is not "no changes": a batch never discards changes nobody could see.
    if (!changes) return { ...base, datapack: { name: packName, changes: 'unchecked' } };
    if (changes.count > 0) return { ...base, datapack: { name: packName, changes: changes.packName ? 'saves' : 'asks' } };
    return { ...base, datapack: { name: packName } };
}

/** What the batch save question needs: the SC's names, read only when a pack has changes, and the setting. */
async function saveNamesOf(
    deps: DemoDataDeps,
    context: HandlerContext,
    projects: readonly ClearProject[],
): Promise<Omit<ClearInstancePart, 'projects'>> {
    const changed = projects.some(
        (p) => p.datapack?.changes === 'saves' || p.datapack?.changes === 'asks',
    );
    return {
        ownNames: changed ? await deps.ownNames(context) : [],
        alwaysSave: changesOnRemoval() === 'save',
    };
}

/** Each datapack the clearing uninstalls first, and each pack the service installed it forgets after, in the order listed. */
function packsOf(users: readonly InstanceUser[], projects: readonly ClearProject[]): ShownInstance {
    const removals: InstanceRemoval[] = [];
    const forgets: InstanceRemoval[] = [];
    users.forEach((user, at) => {
        const shown = projects[at];
        if (!shown) return;
        if (user.found && shown.datapack) removals.push({ path: user.project.path, ...user.found, name: `${shown.datapack.name} (${shown.name})` });
        const pack = user.project.datapack;
        if (user.decision === 'forget' && pack) forgets.push({ path: user.project.path, pack, name: shown.name });
    });
    return { removals, forgets, kept: projects.flatMap((p) => p.kept ?? []) };
}

/** A listed project as `clear_commerce_instance`'s consent names it (`shownClears.ts`). */
function shownProjectOf(project: ClearProject): ShownProject {
    const base = { path: project.path, name: project.name };
    if (project.kept) return { ...base, kept: true };
    return project.datapack ? { ...base, datapack: project.datapack.name } : base;
}

/** What clearing these websites would do, whoever put the data there, with the projects that lose it. */
export async function checkInstance(
    deps: DemoDataDeps,
    plans: ShownPlans,
    context: HandlerContext,
    websites: readonly string[],
): Promise<HandlerResponse> {
    try {
        const opened = await openStore(deps, context);
        if ('response' in opened) return opened.response;
        const claims = await instanceClaimsOf(deps, opened, websites);
        const made = await checkPlan(opened, claims, context);
        const plan = {
            ...made,
            check: { ...made.check, token: `${INSTANCE_TOKEN}${made.check.token}` },
            ...(claims.removing ? { setBack: claims.removing.setBack } : {}),
        };
        const projects = await Promise.all(claims.users.map((user) => projectOf(deps, context, user, opened.structure)));
        keep(plans, { plan, instance: packsOf(claims.users, projects) });
        const instance: ClearInstancePart = {
            projects,
            ...(await saveNamesOf(deps, context, projects)),
        };
        const answer = answerOf(plan, claims, opened.project);
        noteShownProjects(plan.check.token, projects.map(shownProjectOf));
        return { success: true, data: { ...answer, instance } };
    } catch (error) {
        return failure(context, error, plain('What these websites hold could not be read.'));
    }
}
