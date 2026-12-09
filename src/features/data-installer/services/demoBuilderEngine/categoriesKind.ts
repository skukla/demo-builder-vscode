/**
 * The `categories` kind: a pack's category tree, found or made under its root, and taken back
 * exactly as far as this engine made it (DI-5; catalog spec §4).
 *
 * A pack holds `{ root_category?, categories: [{ category }] }`. Each category's `path` is the
 * chain of its PARENTS' names, starting with the root's (Bodea: `"Bodea/Products"`), never its
 * own. Ids in the rows come from the store the pack was exported from and are never sent.
 *
 * Where this deliberately differs from the service: it looks a category up by parent AND name,
 * one filter group each, which Commerce joins with AND; the service put both in one group,
 * which Commerce joins with OR, so a real match could be missed and a duplicate made. A
 * category whose parent cannot be found stops the install, where the service quietly hung it
 * from the store's root. Removal deletes only what this engine made, by its own ids.
 *
 * Endpoints (spec §4): `GET categories/list`, `POST categories`, `DELETE categories/{id}`.
 *
 * A new root category shows on a storefront only once the store uses it as its root, and no API
 * can set that. So when the store's root is its own, the install leaves the pack's root out and
 * its categories go under the store's (`packRoot.ts`); when it is shared, the root is made and the
 * SC is asked for the one Admin step (`packRootStep.ts`, step 12).
 *
 * @module features/data-installer/services/demoBuilderEngine/categoriesKind
 */

import { z } from 'zod';
import { adoptFound, adoptedRow } from './adoptedObjects';
import { deleteIfPresent, eachFewAtOnce, firstOfEach, type KindContext, ownedId, segment } from './kindContext';
import { keyOf } from './packForm';
import { createOne } from './pendingCreates';
import { skipRow, tryRow } from './refusedRows';
import { counted } from './rowCount';
import { PlainError, plain, plainLine, plainName } from '@/core/utils/plainText';
import type { CommerceGet, CommerceSend } from '@/types/commerceWire';

export const CATEGORY_KIND = 'categories';

/** The top of Commerce's category tree, which every root category hangs from. */
export const TREE_ROOT_ID = 1;

const fields = {
    name: z.string().min(1),
    is_active: z.boolean().optional(),
    include_in_menu: z.boolean().optional(),
    position: z.number().optional(),
    custom_attributes: z.array(z.object({ attribute_code: z.string(), value: z.unknown() })).optional(),
};

const packSchema = z.object({
    root_category: z.object(fields).passthrough().optional(),
    categories: z.array(z.object({ category: z.object({ ...fields, path: z.string() }).passthrough() })),
});

export type CategoryPack = z.infer<typeof packSchema>;
type CategoryFields = z.infer<z.ZodObject<typeof fields>>;

export interface FoundCategory {
    id: number;
    name?: string;
    parent_id?: number;
}

/** The pack's categories, or why they cannot be installed. */
export function parseCategoryPack(records: unknown): CategoryPack {
    const parsed = packSchema.safeParse(records);
    if (!parsed.success) {
        throw new PlainError(
            plain("The datapack's categories are not in the shape Commerce takes."),
            `The datapack's categories are not in the shape Commerce takes: ${parsed.error.issues[0]?.message}`,
        );
    }
    return parsed.data;
}

/** The fields Commerce is sent: never the source store's ids, path or parent. */
function body(category: CategoryFields & Record<string, unknown>, parentId: number): unknown {
    const { id: _id, parent_id: _parent, path: _path, ...rest } = category;
    return { category: { ...rest, parent_id: parentId } };
}

/** The categories directly under `parentId` whose `field` is `value`: `GET categories/list`, two filter groups. */
export async function childrenWhere(get: CommerceGet, parentId: number, field: string, value: string): Promise<FoundCategory[]> {
    const criteria =
        'searchCriteria[filterGroups][0][filters][0][field]=parent_id' +
        `&searchCriteria[filterGroups][0][filters][0][value]=${parentId}` +
        `&searchCriteria[filterGroups][1][filters][0][field]=${field}` +
        `&searchCriteria[filterGroups][1][filters][0][value]=${encodeURIComponent(value)}`;
    const answer = (await get(`categories/list?${criteria}`)) as { items?: FoundCategory[] } | null;
    return (answer?.items ?? []).filter((c) => Number(c.parent_id) === parentId);
}

/** The category named `name` directly under `parentId`, if the store has one. */
export async function findChild(get: CommerceGet, parentId: number, name: string): Promise<number | undefined> {
    return (await childrenWhere(get, parentId, 'name', name)).find((c) => c.name === name)?.id;
}

/**
 * Find the category under its parent, or make it and record it. One this engine made before is
 * known by its id, renamed in the Admin or not; one the SC deleted since answers undefined, and
 * is left deleted (step 05).
 */
async function findOrCreate(
    ctx: KindContext,
    category: CategoryFields & Record<string, unknown>,
    parentId: number,
    path: string,
): Promise<number | undefined> {
    const key = keyOf(CATEGORY_KIND, { category: { ...category, path } }) ?? '';
    const owned = ownedId(ctx.session, CATEGORY_KIND, key);
    if (owned === null) return undefined;
    if (owned !== undefined) return Number(owned);
    const existing = await findChild(ctx.get, parentId, category.name);
    if (existing !== undefined) {
        // Walk F187: the store's own, on the record so a save follows it; no removal takes it.
        if (aboveRecorded(ctx, key)) await ctx.recorder.record(adoptedRow(CATEGORY_KIND, String(existing), key));
        else await adoptFound(ctx, CATEGORY_KIND, existing, key);
        return Number(existing);
    }
    const made = await createOne(ctx, { kind: CATEGORY_KIND, key, find: { parentId, name: category.name } }, async () => {
        const created = (await ctx.send('POST', 'categories', body(category, parentId))) as FoundCategory | null;
        if (created?.id === undefined) throw new PlainError(plainLine`Commerce made no category ${plainName(category.name)}.`);
        return { kind: CATEGORY_KIND, id: String(created.id) };
    });
    ctx.log(`created category ${category.name}`);
    return Number(made.id);
}

/**
 * A category above one the record lists (DI-43): Create's save pulls a pick's parent categories into the
 * datapack without listing them, and the store had them before. Once its record also holds a category
 * the engine made (a reinstall put back a pick deleted since), categories read as listed whole
 * (`kindsListedWhole`), and this keeps such a parent from reading as the SC's.
 */
const aboveRecorded = (ctx: KindContext, key: string): boolean =>
    ctx.recorder.created.some((o) => o.kind === CATEGORY_KIND && (o.key ?? '').startsWith(`${key}/`));

/** How deep a path is: `"Bodea/Products"` is 2. */
function depth(path: string): number {
    return path.split('/').length;
}

/** A category as a skipped row: its key, and the name and url key later rows know it by. */
function asRow(category: CategoryFields & Record<string, unknown>, path: string) {
    const urlKey = category.custom_attributes?.find((a) => a.attribute_code === 'url_key')?.value;
    const names = [category.name, ...(typeof urlKey === 'string' ? [urlKey] : [])];
    return { kind: CATEGORY_KIND, key: keyOf(CATEGORY_KIND, { category: { ...category, path } }) ?? `${path}/${category.name}`, names };
}

/** Find or make one category, or skip it when Commerce refuses it (step 14 item 3): `skipped` then. */
async function placed(ctx: KindContext, category: CategoryFields & Record<string, unknown>, parentId: number, path: string): Promise<number | undefined | 'skipped'> {
    const found = await tryRow(ctx, asRow(category, path), async () => ({ id: await findOrCreate(ctx, category, parentId, path) }));
    return found === undefined ? 'skipped' : found.id;
}

/**
 * Install the tree, shallowest first, so every parent exists before its children. A category
 * Commerce refuses is skipped with everything under it, each named (step 14 item 3).
 */
export async function installCategories(ctx: KindContext, pack: CategoryPack): Promise<void> {
    // Under a category skipped: skipped with it, by name.
    const skipped = new Set<string>();
    if (pack.root_category) {
        const root = pack.root_category;
        const id = await counted(ctx, CATEGORY_KIND, asRow(root, '').key, () => placed(ctx, root, TREE_ROOT_ID, ''));
        if (id === 'skipped') skipped.add(pack.root_category.name);
        else if (id === undefined) {
            ctx.log(`left the pack's categories out: the SC deleted its root, ${pack.root_category.name}`);
            return;
        } else {
            ctx.session.rootCategory = { id, name: pack.root_category.name };
            ctx.session.packRoot = { id, name: pack.root_category.name };
        }
    }
    const rows = [...pack.categories].sort((a, b) => depth(a.category.path) - depth(b.category.path));
    // A pack with no root of its own names the root of the store it came from first in every
    // path ("Default Category/…"); here that means this store's root, whatever it is called.
    const rootLabel = pack.root_category?.name ?? rows[0]?.category.path.split('/')[0] ?? '';
    const tree: Tree = { byPath: new Map([[rootLabel, ctx.session.rootCategory.id]]), skipped, deleted: new Set() };
    // A level's categories stand alone once the level above is made, so a few go at once.
    for (const level of levels(rows)) {
        await eachFewAtOnce(level, ({ category }) => counted(ctx, CATEGORY_KIND, asRow(category, category.path).key, () => placeInTree(ctx, category, tree)));
    }
}

/** Where the tree has got to: ids by path, and the paths skipped or deleted with everything under them. */
interface Tree {
    byPath: Map<string, number>;
    skipped: Set<string>;
    deleted: Set<string>;
}

type CategoryRow = CategoryPack['categories'][number];

/** The rows by depth, shallowest first, each path and name once (a second row found the first). */
function levels(sorted: readonly CategoryRow[]): CategoryRow[][] {
    const byDepth = new Map<number, CategoryRow[]>();
    for (const row of firstOfEach(sorted, ({ category }) => `${category.path}/${category.name}`)) {
        const at = depth(row.category.path);
        byDepth.set(at, [...(byDepth.get(at) ?? []), row]);
    }
    return [...byDepth.values()];
}

/** Place one category under its parent, made on the level above, or leave it out with its parent. */
async function placeInTree(ctx: KindContext, category: CategoryRow['category'], tree: Tree): Promise<void> {
    const own = `${category.path}/${category.name}`;
    if (tree.skipped.has(category.path)) {
        tree.skipped.add(own);
        const parent = category.path.split('/').pop() ?? category.path;
        skipRow(ctx, {
            ...asRow(category, category.path),
            reason: plainLine`its parent category ${plainName(parent)} was skipped`,
            cause: { by: 'needs', kind: CATEGORY_KIND, name: parent },
        });
        return;
    }
    // Under a category the SC deleted: left out with it.
    if (tree.deleted.has(category.path)) {
        tree.deleted.add(own);
        return;
    }
    const parentId = tree.byPath.get(category.path);
    if (parentId === undefined) {
        throw new PlainError(plainLine`The category ${plainName(category.name)} sits under "${plainName(category.path)}", which the datapack does not make.`);
    }
    const id = await placed(ctx, category, parentId, category.path);
    if (id === 'skipped') tree.skipped.add(own);
    else if (id === undefined) tree.deleted.add(own);
    else tree.byPath.set(own, id);
}

/** Take back one category this engine made; Commerce takes its children with it. */
export function removeCategory(send: CommerceSend, id: string): Promise<void> {
    return deleteIfPresent(send, `categories/${segment(id)}`);
}
