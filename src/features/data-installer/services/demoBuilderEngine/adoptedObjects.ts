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
 * addition, and an uninstall asks about it (DI-40) rather than leave it as the store's.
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
 * The data types a record a finished install or a save left lists whole (DI-43): those it holds a hashed
 * row of (`recordFingerprints`, `rebaseRecord`), so the run that hashed them found what the store had of
 * that type before. An install that stopped part way hashed nothing, and one that ran only some types
 * hashed only those: a type it never ran is still found as the store's.
 */
export function kindsListedWhole(created: readonly CreatedObject[]): ReadonlySet<string> {
    return new Set(created.filter((o) => o.fingerprint !== undefined).map((o) => o.kind));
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
