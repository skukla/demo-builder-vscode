/**
 * A shared catalog the datapack made, under the name this version of it gives it (DI-25, 2026-12-04).
 *
 * Commerce holds one catalog per customer group, so a version that names its group's catalog
 * differently is given the one there (`sharedCatalogKinds.ts`, the stand-in). When that one is the
 * datapack's own, made by an earlier version, reading it as two catalogs loses it: the new name is
 * never recorded, and the old name is one the datapack no longer has, so the install takes the catalog
 * out with what it has just put in. The record says the new name instead. The catalog keeps its name in
 * Commerce: nothing here has ever sent a rename.
 *
 * What the catalog holds is recorded by the catalog's name too, so those names move with it.
 *
 * @module features/data-installer/services/demoBuilderEngine/catalogNames
 */

import { CATALOG_KIND, isAssignmentKind } from './b2bKeys';
import { readCatalogs } from './b2bReads';
import type { CreatedObject } from './installRecord';
import type { KindContext } from './kindContext';
import type { ProductLookups } from './productLookups';
import { type CatalogRows, catalogInPlaceOf, splitPair } from './sharedCatalogKinds';
import { packRowsOf, packedFingerprint } from './storeCopies';

/** The new name of each recorded catalog this version names differently, by the catalog's id. */
async function newNames(
    ctx: Pick<KindContext, 'get'>,
    lk: ProductLookups,
    items: Record<string, unknown>,
    created: readonly CreatedObject[],
): Promise<Map<string, string>> {
    const rows = packRowsOf(CATALOG_KIND, items) as Map<string, CatalogRows[number]>;
    const made = created.filter(
        (o) => o.kind === CATALOG_KIND && !o.adopted && o.key !== undefined,
    );
    const unnamed = made.filter((o) => !rows.has(o.key as string));
    const unmade = [...rows.keys()].filter((name) => !made.some((o) => o.key === name));
    const names = new Map<string, string>();
    if (unnamed.length === 0 || unmade.length === 0) return names;
    const catalogs = await readCatalogs(ctx.get);
    for (const name of unmade.filter((each) => !catalogs.some((c) => c.name === each))) {
        const code = rows.get(name)?.sharedCatalog.customer_group_id;
        const group =
            code === undefined ? undefined : await lk.groupId(String(code)).catch(() => undefined);
        const there = String(catalogInPlaceOf(catalogs, group)?.id);
        if (unnamed.some((o) => o.id === there)) names.set(there, name);
    }
    return names;
}

/**
 * The record's objects, a catalog this version names differently under that name, with what it holds.
 * The same list when none is. Reads only, and only when a recorded catalog's name is not in the pack.
 */
export async function underPackNames(
    ctx: Pick<KindContext, 'get'>,
    lk: ProductLookups,
    items: Record<string, unknown>,
    created: readonly CreatedObject[],
): Promise<readonly CreatedObject[]> {
    const names = await newNames(ctx, lk, items, created);
    if (names.size === 0) return created;
    const oldName = (id: string): string =>
        created.find((o) => o.kind === CATALOG_KIND && o.id === id)?.key ?? '';
    const renamed = (object: CreatedObject, key: string): CreatedObject => {
        const row = packRowsOf(object.kind, items).get(key);
        return {
            ...object,
            key,
            ...(row === undefined ? {} : { wrote: packedFingerprint(object.kind, row) }),
        };
    };
    return created.map((object) => {
        const id = isAssignmentKind(object.kind) ? splitPair(object.id).catalogId : object.id;
        const name = names.get(id);
        if (name === undefined || (object.kind !== CATALOG_KIND && !isAssignmentKind(object.kind)))
            return object;
        if (object.kind === CATALOG_KIND) return renamed(object, name);
        return object.key === undefined
            ? object
            : renamed(object, `${name}${object.key.slice(oldName(id).length)}`);
    });
}
