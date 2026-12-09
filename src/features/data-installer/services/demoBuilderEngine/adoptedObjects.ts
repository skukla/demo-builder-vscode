/**
 * What the store had before a datapack, on that datapack's record (walk F187, owner 2026-11-16).
 *
 * A datapack made by Create holds what the SC built in the Admin; an install can find a row the
 * store already has. Neither made the row, but a save must follow it once it is renamed or edited,
 * and the save follows a datapack's rows by its record. So the record lists it, marked `adopted`:
 * a save, a repeat install and Save Changes read it as the datapack's, and every removal leaves it
 * in the store, as it found it: off the record once none of the datapack is left there (`removePack`).
 *
 * Not when the version installing already has a record here that a finished install or a save left
 * (DI-43, owner 2026-12-09): that record lists all the store had before the datapack of each type the
 * run that left it ran, so a row of such a type it does not list came after, and is the SC's. A save
 * takes such a row into the new version and leaves it off the record; installing that save again leaves it off too, so it stays the SC's
 * addition, and an uninstall asks about it (DI-40) rather than leave it as the store's. A record started
 * before every install path listed what the store had (`LISTED_WHOLE_SINCE`) is not trusted to: a row it
 * does not list may be one the store had, and a found row is the store's, as before (owner 2026-12-09).
 *
 * @module features/data-installer/services/demoBuilderEngine/adoptedObjects
 */

import { nounOf } from '../../plainFailure';
import type { CreatedObject, InstallRecorder } from './installRecord';
import type { KindContext } from './kindContext';
import { plainAnd, plainLine, type PlainText } from '@/core/utils/plainText';

/** How many of each data type, in the order first met: `{ products: 56, categories: 11 }`. */
export type CountsByKind = Record<string, number>;

/** What the store had before, counted by data type; undefined when there is none. */
export function adoptedCounts(objects: readonly CreatedObject[]): CountsByKind | undefined {
    const counts: CountsByKind = {};
    for (const o of objects) if (isAdopted(o)) counts[o.kind] = (counts[o.kind] ?? 0) + 1;
    return Object.keys(counts).length > 0 ? counts : undefined;
}

const countsInWords = (counts: CountsByKind): PlainText =>
    plainAnd(Object.entries(counts).map(([kind, n]) => plainLine`${n} ${nounOf(kind, n)}`));

const isOne = (counts: CountsByKind): boolean => Object.values(counts).reduce((a, b) => a + b, 0) === 1;

/**
 * An install's line for what the store already had (DI-20): left as it is, and an uninstall leaves
 * it, so "uninstalled" never reads as the pack's data gone.
 */
export function alreadyInStoreLine(counts: CountsByKind | undefined): PlainText | undefined {
    if (!counts) return undefined;
    const what = countsInWords(counts);
    return isOne(counts)
        ? plainLine`${what} was already in your store, so it was left as it is. Uninstall leaves it there.`
        : plainLine`${what} were already in your store, so they were left as they are. Uninstall leaves them there.`;
}

/** An uninstall's line for what it left because the store had it first, and what removes it (DI-20). */
export function leftAsFoundLine(counts: CountsByKind | undefined): PlainText | undefined {
    if (!counts) return undefined;
    const what = countsInWords(counts);
    return isOne(counts)
        ? plainLine`Left ${what} your store had before the datapack. Clear Demo Data can remove it.`
        : plainLine`Left ${what} your store had before the datapack. Clear Demo Data can remove them.`;
}

/** The store had it before the datapack: never removed. */
export const isAdopted = (object: Pick<CreatedObject, 'adopted'>): boolean =>
    object.adopted === true;

/** What a removal takes: everything but what the store had before. */
export const madeByEngine = <T extends Pick<CreatedObject, 'adopted'>>(
    objects: readonly T[],
): T[] => objects.filter((o) => !isAdopted(o));

/**
 * Take what the store had before off the record, leaving it in the store, and hand back the rest
 * for the removal to take.
 */
export async function leaveAdopted(
    recorder: Pick<InstallRecorder, 'drop'>,
    objects: readonly CreatedObject[],
): Promise<CreatedObject[]> {
    const adopted = objects.filter(isAdopted);
    if (adopted.length > 0) await recorder.drop(...adopted);
    return madeByEngine(objects);
}

/** A row the store already had, found by an install: on the record to be followed, never removed. */
export const adoptedRow = (kind: string, id: string, key: string): CreatedObject => ({
    kind,
    id,
    key,
    adopted: true,
});

/**
 * When a record's list of what the store had became whole (DI-43): commit 6cda64598 (2026-11-16, walk
 * F190) made every install path record a row the store already had, after 56691313e did it for
 * categories and products (F187) minutes before; the first release holding both is v1.0.0-beta.153,
 * tagged 2026-11-20T22:31:53Z. A record started before that, by beta.152 (2026-10-29) or a build of its
 * time, is hashed but lists none of what the store had. The release, not the commit, so a record from a
 * build of the days between is not read as whole. The record keeps no build, only its date: an older
 * build still run after the release dates its record after it, and that record is read as whole. A
 * record keeps the date it was started across reinstalls and saves, so one started before stays on the
 * old rule: a found row is the store's.
 */
const LISTED_WHOLE_SINCE = Date.parse('2026-11-20T22:31:53Z');

/**
 * The data types a record a finished install or a save left lists whole (DI-43): those it holds a hashed
 * row of that the engine made (`recordFingerprints`, `rebaseRecord`), so the install that made it found
 * what the store had of that type before. An install that stopped part way hashed nothing, and one that
 * ran only some types hashed only those: a type it never ran is still found as the store's. A type with
 * only rows the store had is not listed whole: Create's record lists only the SC's picks, and its save
 * pulled in more of the store's (a picked product's categories, its attribute set) that it does not
 * list. None for a record started before `LISTED_WHOLE_SINCE`, or whose date does not read.
 */
export function kindsListedWhole(record: { created: readonly CreatedObject[]; startedAt?: string }): ReadonlySet<string> {
    const started = Date.parse(record.startedAt ?? '');
    if (!(started >= LISTED_WHOLE_SINCE)) return new Set();
    return new Set(record.created.filter((o) => o.fingerprint !== undefined && !o.adopted).map((o) => o.kind));
}

/**
 * Record rows an install found the store already has (walk F187, F190), in one write; not those of a
 * type the store had them of only after the datapack (DI-43, `CatalogSession.foundCameAfter`).
 */
export async function adoptRows(ctx: Pick<KindContext, 'recorder' | 'session'>, rows: readonly CreatedObject[]): Promise<void> {
    const after = ctx.session.foundCameAfter;
    const adopted = after ? rows.filter((o) => !after.has(o.kind)) : rows;
    if (adopted.length > 0) await ctx.recorder.confirm([], adopted);
}

/** Record a row an install found the store already has, when the store named its id (walk F187, F190). */
export async function adoptFound(ctx: Pick<KindContext, 'recorder' | 'session'>, kind: string, id: number | string | undefined, key: string): Promise<void> {
    if (id !== undefined) await adoptRows(ctx, [adoptedRow(kind, String(id), key)]);
}
