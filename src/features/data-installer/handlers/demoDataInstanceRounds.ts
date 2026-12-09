/**
 * Clear Commerce Instance's removals, one pack at a time, and the further rounds for packs that
 * kept part (DI-24, owner 2026-11-30). Its own file so `demoDataInstanceClear` keeps the
 * clearing's order.
 *
 * Each removal is told what the clearing deletes next, less what the other listed packs' records
 * still list. A pack that kept a container for something another pack made keeps it on its
 * record; once that other pack's removal has taken it, the container may be empty. So packs that
 * kept part are removed again, round by round, while a round took something.
 *
 * @module features/data-installer/handlers/demoDataInstanceRounds
 */

import { readInstallRecord, readProjectRecords } from '../services/demoBuilderEngine/installRecord';
import type { ClearRun } from '../services/demoDataWipe/clearRunRows';
import { alsoLeavingOf } from '../services/demoDataWipe/wipePlan';
import type { AlsoLeaving } from '../services/importRequest';
import { onAnotherInstance } from '../services/instanceKey';
import { partKeptLine } from '../ui/clearDemoDataWords';
import { removalSaid } from './demoDataClear';
import { type DemoDataDeps, LOG_PREFIX, type ShownPlan } from './demoDataStore';
import { createNonSwitchingStateManager } from '@/core/state/workingProjectStateManager';
import { type PlainText, plainJoin } from '@/core/utils/plainText';
import type { SaveAsAnswer } from '@/features/eds/services/reset/edsResetDatapack';
import type { DatapackRemoval } from '@/features/eds/services/reset/resetDatapackStep';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

export type Removals = NonNullable<ShownPlan['instance']>['removals'];

/** How each removal went, in the list's order: skipped when its project no longer named a pack. */
export interface Uninstalled {
    path: string;
    name: string;
    leftInStore: boolean;
    /** What the removal said in its plain lines (`removalSaid`): what it kept and why, and what it took out of a shared catalog. */
    said?: PlainText;
    /** Of that, only what it took out of a shared catalog (DI-25): a further removal finds it gone, so it is kept to be said. */
    detached?: PlainText;
    skipped?: true;
}

/** What every removal of one clearing shares. */
export interface RemovalRun {
    deps: DemoDataDeps;
    context: HandlerContext;
    shown: ShownPlan;
    removals: Removals;
    run: ClearRun;
    /** The Commerce instance being cleared (`deriveImportInstance` of the open project). */
    instance: string | undefined;
}

/**
 * What this removal is told the clearing deletes next: the shown list, less what the other listed
 * projects' records list now, since their removals may keep it (DI-24 review 3 F1). Every record of
 * each such project is read where it is now: an earlier removal's Save As moves its record to the
 * new pack's name (`saveStore.ts`), so the name the list showed would find nothing (third review).
 * A record from another Commerce instance is left out. A record that cannot be read could list
 * anything, so the read throws (`InstallRecordError`) and the clearing stops before this removal, as
 * its up-front check does: nothing more is removed and nothing is wiped (fourth review F4).
 *
 * @throws InstallRecordError when another listed project's record cannot be read
 */
async function leavingFor(r: RemovalRun, at: number): Promise<AlsoLeaving> {
    const others = r.removals.filter((_, i) => i !== at);
    const read = await Promise.all(others.map((o) => readProjectRecords(r.deps.files, o.path)));
    // Another instance's record lists that instance's ids, as the up-front check reads it.
    const here = read.flat().filter((record) => !onAnotherInstance(record.instance, r.instance));
    return alsoLeavingOf(r.shown.plan, here);
}

/**
 * The removal at `at`, on `project`, saved without making it the open project, its row spinning
 * meanwhile.
 */
export async function removeAt(
    r: RemovalRun,
    project: Project,
    at: number,
    given: SaveAsAnswer,
): Promise<DatapackRemoval> {
    const { deps, context, run } = r;
    const runContext: HandlerContext = {
        ...context,
        stateManager: createNonSwitchingStateManager(context.stateManager),
    };
    run.uninstalling(true, at);
    try {
        return await deps.remove(project, runContext, run.report, given, await leavingFor(r, at), r.shown.plan.websiteCodes);
    } finally {
        run.uninstalling(false, at);
    }
}

/** How many things the pack's record lists: none once it is gone; unknown when it can't be read. */
async function recordSize(
    r: RemovalRun,
    path: string,
    pack: Project['datapack'],
): Promise<number | undefined> {
    if (!pack) return 0;
    try {
        const record = await readInstallRecord(r.deps.files, path, pack);
        return record ? record.created.length + (record.pending?.length ?? 0) : 0;
    } catch {
        return undefined;
    }
}

interface Again {
    now: Uninstalled;
    /** It stopped: it is not run again. */
    stopped?: true;
    /** Its record lists fewer things than before: something came out, which may free another's. */
    took: boolean;
}

/** The lines there are, as one; none when there are none. */
function joined(...lines: ReadonlyArray<PlainText | undefined>): PlainText | undefined {
    const there = lines.filter((line): line is PlainText => line !== undefined);
    return there.length > 0 ? plainJoin(there) : undefined;
}

/**
 * One more removal of a pack that kept part, handed "drop": its changes were settled the first
 * time, and "drop" saves and asks nothing (`settleChangesBeforeRemoval`), removing the record as it
 * stands. Its outcome replaces the one before. One that stops keeps the line before when it took
 * nothing; when it took part first, that line may no longer be true, so only "Part of … stayed" is
 * said (`partKeptLine`). What an earlier removal took out of a shared catalog is said first in each
 * case: it stays in the store, and a further removal no longer finds it there to say (DI-25).
 */
async function removeAgain(
    r: RemovalRun,
    project: Project,
    prior: Uninstalled,
    at: number,
): Promise<Again> {
    // The pack as named now: a removal that took everything stops the project naming it.
    const pack = project.datapack;
    const before = await recordSize(r, project.path, pack);
    const outcome = await removeAt(r, project, at, 'drop');
    const after = await recordSize(r, project.path, pack);
    const took = before !== undefined && after !== undefined && after < before;
    const { path, name } = prior;
    if (outcome.kept === undefined) {
        const leftInStore = outcome.leftInStore === true;
        const said = joined(prior.detached, removalSaid(outcome).said);
        const detached = joined(prior.detached, outcome.detached);
        return { now: { path, name, leftInStore, ...(said ? { said } : {}), ...(detached ? { detached } : {}) }, took };
    }
    r.context.logger.warn(
        `${LOG_PREFIX} ${name}: a further removal stopped, so part of it stays: ${outcome.kept}`,
    );
    const { detached } = prior;
    const earlier = detached ? { said: plainJoin([detached, partKeptLine(undefined, name)]), detached } : {};
    return { now: outcome.partly ? { path, name, leftInStore: true, ...earlier } : prior, stopped: true, took };
}

/**
 * Whether the pack at `at` is removed again this round: it kept part, its last removal did not
 * stop, and ANOTHER pack's removal took something last round. Only that can have emptied a
 * container it kept; a pack kept for an outside project, or because Commerce refused, is not run
 * again for nothing.
 */
function freedSince(
    now: readonly Uninstalled[],
    at: number,
    stopped: ReadonlySet<number>,
    took: ReadonlySet<number>,
): boolean {
    return now[at].leftInStore && !stopped.has(at) && [...took].some((i) => i !== at);
}

/**
 * After every listed removal ran, more rounds for each pack that kept part. A round frees one link
 * of a chain (A's container holds what B kept), so rounds repeat while one took something: at most
 * as many rounds as there are packs, each running a pack at most once, so at most packs × packs
 * extra removals. Each reads the store's containers again; a pack is run again only when another
 * pack's removal just took something (`freedSince`).
 *
 * @param load - the project a pack names, read right before its step
 */
export async function takeWhatIsFree(
    r: RemovalRun,
    load: (path: string) => Promise<Project | undefined>,
    done: readonly Uninstalled[],
): Promise<Uninstalled[]> {
    const now = [...done];
    const stopped = new Set<number>();
    // What the first pass took is not measured: every removal that ran counts as having taken
    // something, so the first round runs each pack that kept part, a pack kept only by a refusal too
    // (one extra removal). Later rounds go by each record's size (`removeAgain`).
    let took = new Set(now.flatMap((u, i) => (u.skipped ? [] : [i])));
    for (let round = 0; round < now.length && took.size > 0; round += 1) {
        const tookNow = new Set<number>();
        for (let at = 0; at < now.length; at += 1) {
            const freed = freedSince(now, at, stopped, took);
            const project = freed ? await load(now[at].path) : undefined;
            if (!project?.datapack) continue;
            const again = await removeAgain(r, project, now[at], at);
            if (again.stopped) stopped.add(at);
            if (again.took) tookNow.add(at);
            now[at] = again.now;
        }
        took = tookNow;
    }
    return now;
}
