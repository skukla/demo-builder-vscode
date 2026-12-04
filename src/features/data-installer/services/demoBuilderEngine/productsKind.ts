/**
 * The `products` kind: each product the store lacks, made with this store's ids, and removed
 * again by its SKU (DI-5; catalog spec §8).
 *
 * Products go through Commerce's bulk queue in two waves (`bulkProducts.ts`): everything that
 * links nothing, then the configurable, bundle and grouped products that link them, so a child
 * exists before its parent is made whatever order the pack holds them in.
 *
 * Where this deliberately differs from the service: a SKU the store already has is left alone
 * and recorded as the store's own (`adoptedObjects.ts`, since walk F187), so removal never deletes
 * it. Records written before that do not list it at all. The service posts every row, which
 * overwrites a product the store had, and its removal deletes every SKU the pack names.
 *
 * Not handled here: images. A row names image files by path, and nothing in a pack carries
 * the files; the service sends the paths as they are, and so does this.
 *
 * Endpoints (spec §8): `GET products` filtered to the pack's SKUs, `POST V1/async/bulk/products`
 * (and `POST products` for a row the queue did not finish), `DELETE products/{sku}`.
 *
 * @module features/data-installer/services/demoBuilderEngine/productsKind
 */

import { z } from 'zod';
import { adoptedRow } from './adoptedObjects';
import { OPTION_INPUTS } from './attributeInputs';
import { ATTRIBUTE_OPTION_KIND } from './attributesKind';
import { BULK_WAIT, type BulkRun, type BulkWait, createProductsInBulk, productIdsInStore, type ProductToMake } from './bulkProducts';
import { amountsForStore, withoutAmounts } from './giftCardAmounts';
import { deleteIfPresent, type KindContext, MissingNameError } from './kindContext';
import { createOne } from './pendingCreates';
import { type ExportRow, importProductRows, productsLine } from './productExportKind';
import { additionalAsCustom, importRowLookups, importRowOf } from './productImportRows';
import { GIFT_CARD_KIND, PRODUCT_KIND, PRODUCT_KINDS } from './productKinds';
import { isNumeric, type ProductLookups, productLookups } from './productLookups';
import { tryRow } from './refusedRows';
import { PlainError, plain } from '@/core/utils/plainText';
import type { CommerceSend } from '@/types/commerceWire';

/**
 * Fields only Commerce's own storefront reads, never an Edge Delivery or headless one. A value
 * the store does not offer is left out, so the product keeps the store's default, rather than
 * stopping the install: every Frescopa product names Page Builder's "product-full-width", which
 * an ACCS store has no option for (first live install, 2026-10-29).
 */
const LAYOUT_FIELDS = new Set(['page_layout', 'custom_layout', 'custom_design']);

/** Told once per layout value the store does not offer. */
type LeftAtDefault = (code: string, value: string) => void;

const productSchema = z
    .object({
        sku: z.string().min(1),
        name: z.string(),
        type_id: z.string(),
        attribute_set_id: z.union([z.string(), z.number()]),
        custom_attributes: z.array(z.object({ attribute_code: z.string(), value: z.unknown() })).optional(),
        /** Code → value, an export form the service turns into custom attributes (`additionalAsCustom`). */
        additional_attributes: z.record(z.string(), z.unknown()).optional(),
        extension_attributes: z.record(z.string(), z.unknown()).optional(),
        tier_prices: z
            .array(z.object({ customer_group_id: z.union([z.string(), z.number()]) }).passthrough())
            .optional(),
    })
    .passthrough();

const rowsSchema = z.array(z.object({ product: productSchema }));

export type ProductRow = z.infer<typeof productSchema>;
type CustomAttribute = NonNullable<ProductRow['custom_attributes']>[number];

/** The pack's products, or why they cannot be installed. */
export function parseProductRows(records: unknown): ProductRow[] {
    const parsed = rowsSchema.safeParse(records);
    if (!parsed.success) {
        throw new PlainError(
            plain("The datapack's products are not in the shape Commerce takes."),
            `The datapack's products are not in the shape Commerce takes: ${parsed.error.issues[0]?.message}`,
        );
    }
    return parsed.data.map((row) => row.product);
}

const labels = (value: unknown): string[] =>
    (Array.isArray(value) ? value : String(value).split(',')).map((v) => String(v).trim()).filter(Boolean);

/**
 * The option id for one value: by label (or the option's own id) first, and a number Commerce has no
 * option for kept as it was, an id from the store the pack came from. A number used to be taken as an
 * id outright, so Luma's size "32" set option 32 where its option was "Size 32" (2026-11-06). One this
 * install skipped is no such id: the row needing it is skipped. A cart rule's conditions read it too.
 */
export async function optionOf(lk: ProductLookups, code: string, label: string): Promise<string> {
    if (!isNumeric(label)) return lk.optionId(code, label);
    try {
        return await lk.optionId(code, label);
    } catch (error) {
        if (error instanceof MissingNameError && error.kind !== ATTRIBUTE_OPTION_KIND) return label;
        throw error;
    }
}

/** A yes/no attribute's words, as Commerce's import file writes them, and the number REST takes. */
const YES_NO: Record<string, string> = { yes: '1', no: '0' };

/**
 * A custom attribute's value with labels and url keys turned into this store's ids, or null
 * for a layout field whose value the store does not offer.
 */
async function customAttribute(
    lk: ProductLookups,
    attr: CustomAttribute,
    leftAtDefault: LeftAtDefault,
): Promise<CustomAttribute | null> {
    const { attribute_code: code, value } = attr;
    if (code === 'category_ids') {
        return { attribute_code: code, value: await Promise.all(labels(value).map((key) => (isNumeric(key) ? key : lk.categoryId(key)))) };
    }
    if (value === null || value === undefined || typeof value === 'boolean') return attr;
    let input: string;
    try {
        input = (await lk.attribute(code)).frontend_input ?? '';
    } catch (error) {
        // A number on an attribute that cannot be read goes as it is, as every number used to.
        if (isNumeric(value)) return attr;
        throw error;
    }
    // A yes/no written as a word, as the Import API takes it; REST takes only 1 or 0 (live, 2026-11-06, Venia).
    const word = typeof value === 'string' ? YES_NO[value.trim().toLowerCase()] : undefined;
    if (input === 'boolean' && word !== undefined) return { attribute_code: code, value: word };
    if (!OPTION_INPUTS.has(input)) return attr;
    try {
        const ids = await Promise.all(labels(value).map((label) => optionOf(lk, code, label)));
        return { attribute_code: code, value: ids.join(',') };
    } catch (error) {
        if (!LAYOUT_FIELDS.has(code)) throw error;
        leftAtDefault(code, String(value));
        return null;
    }
}

interface ConfigurableOption {
    attribute_id: string | number;
    values?: Array<{ value_index: string | number }>;
    [key: string]: unknown;
}

async function configurableOptions(lk: ProductLookups, options: ConfigurableOption[]): Promise<unknown[]> {
    return Promise.all(
        options.map(async (option) => {
            const code = String(option.attribute_id);
            const attributeId = isNumeric(code) ? code : String((await lk.attribute(code)).attribute_id);
            const values = await Promise.all(
                (option.values ?? []).map(async (v) => ({
                    value_index: Number(await optionOf(lk, code, String(v.value_index))),
                })),
            );
            return { ...option, attribute_id: attributeId, values };
        }),
    );
}

/** The extension attributes, on this store's website and with this store's ids. */
async function extensionAttributes(lk: ProductLookups, row: ProductRow, websiteId: number): Promise<Record<string, unknown>> {
    const ext = row.extension_attributes ?? {};
    const out: Record<string, unknown> = { ...ext, website_ids: [websiteId] };
    const links = ext.category_links as Array<{ category_id: string | number; position?: number }> | undefined;
    if (links) {
        out.category_links = await Promise.all(
            links.map(async (l) => ({ ...l, category_id: isNumeric(l.category_id) ? String(l.category_id) : await lk.categoryId(String(l.category_id)) })),
        );
    }
    const options = ext.configurable_product_options as ConfigurableOption[] | undefined;
    if (options) out.configurable_product_options = await configurableOptions(lk, options);
    const children = ext.configurable_product_links as Array<string | number> | undefined;
    if (children) out.configurable_product_links = await Promise.all(children.map((c) => (isNumeric(c) ? Number(c) : lk.productId(String(c)))));
    const amounts = await amountsForStore(lk, ext, row.custom_attributes ?? []);
    if (amounts) out.giftcard_amounts = amounts;
    return out;
}

/** Commerce's tier price group for every group (`Magento\Customer\Model\Group::CUST_GROUP_ALL`). */
const ALL_GROUPS_ID = 32000;

/** A tier price's group id; "ALL GROUPS", as Commerce's export and Admin name it, is every group (DI-22). */
async function tierGroupId(lk: ProductLookups, group: unknown): Promise<number> {
    const name = String(group);
    return name.trim().toUpperCase() === 'ALL GROUPS' ? ALL_GROUPS_ID : lk.groupId(name);
}

/** The body Commerce is sent for one row. */
export async function toCommerceProduct(
    lk: ProductLookups,
    whole: ProductRow,
    websiteId: number,
    leftAtDefault: LeftAtDefault = () => undefined,
): Promise<{ product: unknown }> {
    const { additional_attributes: _asCustom, ...rest } = whole;
    const row: ProductRow = { ...rest, custom_attributes: additionalAsCustom(whole) };
    const setName = String(row.attribute_set_id);
    const tiers = await Promise.all(
        (row.tier_prices ?? []).map(async (tier) => ({
            ...tier,
            customer_group_id: await tierGroupId(lk, tier.customer_group_id),
            extension_attributes: { ...((tier.extension_attributes as object | undefined) ?? {}), website_id: 0 },
        })),
    );
    return {
        product: {
            ...row,
            attribute_set_id: isNumeric(setName) ? Number(setName) : await lk.setId(setName),
            custom_attributes: (
                await Promise.all(withoutAmounts(row.custom_attributes ?? []).map((a) => customAttribute(lk, a, leftAtDefault)))
            ).filter((a): a is CustomAttribute => a !== null),
            extension_attributes: await extensionAttributes(lk, row, websiteId),
            tier_prices: tiers,
        },
    };
}

/** Products that link others, made in a second wave once the ones they link exist. */
const LINKING_TYPES = new Set(['configurable', 'bundle', 'grouped']);

/** The rows in waves: everything that links nothing, then everything that links (`bulkProducts.ts`). */
function waves(rows: readonly ProductRow[]): ProductRow[][] {
    const leaves = rows.filter((row) => !LINKING_TYPES.has(row.type_id));
    const parents = rows.filter((row) => LINKING_TYPES.has(row.type_id));
    return [leaves, parents].filter((wave) => wave.length > 0);
}

/** One product on its own through `POST products`: a row the bulk queue did not finish, or a batch it refused. */
async function createSingle(ctx: KindContext, kind: string, product: ProductToMake): Promise<void> {
    // Step 14 item 3: a product Commerce refuses is skipped, and the install carries on.
    const made = await tryRow(ctx, { kind, key: product.sku }, () =>
        createOne(ctx, { kind, key: product.sku, id: product.sku }, async () => {
            await ctx.send('POST', 'products', product.body);
            return { kind, id: product.sku };
        }),
    );
    if (made) ctx.log(`created product ${product.sku}`);
}

/**
 * Make each product the store lacks and record it, through the bulk queue (`bulkProducts.ts`).
 *
 * @param kind - the kind it is recorded under: `products`, or `giftcards` for a pack's gift cards
 * @param wait - how a batch is waited on (injected for tests)
 */
export async function installProducts(ctx: KindContext, rows: readonly ProductRow[], kind = PRODUCT_KIND, wait: BulkWait = BULK_WAIT): Promise<void> {
    const websiteId = ctx.session.websiteId;
    if (websiteId === undefined) throw new PlainError(plain('The install target names no website, so the datapack\'s products have nowhere to be sold.'));
    const lk = productLookups(ctx);
    const told = new Set<string>();
    const leftAtDefault: LeftAtDefault = (code, value) => {
        const key = `${code}=${value}`;
        if (told.has(key)) return;
        told.add(key);
        ctx.log(`left ${code} "${value}" at the store's default: the store does not offer it`);
    };
    // On the record at all, made here or the store's own (walk F187): handled already.
    const onRecord = new Set(ctx.recorder.created.filter((o) => PRODUCT_KINDS.includes(o.kind)).map((o) => o.id));
    const todo = rows.filter((row) => !onRecord.has(row.sku));
    const there = await productIdsInStore(ctx.get, todo.map((row) => row.sku));
    const known = (ctx.session.productIds ??= new Map());
    for (const [sku, id] of there) known.set(sku, id);
    const fresh = todo.filter((row) => !there.has(row.sku.toLowerCase()));
    const had = todo.filter((row) => there.has(row.sku.toLowerCase()));
    for (const row of had) ctx.log(`left ${row.sku} alone: the store already has it`);
    // Walk F187: the store's own, on the record (one write) so a save follows them; no removal takes them.
    if (had.length > 0) await ctx.recorder.confirm([], had.map((row) => adoptedRow(kind, row.sku, row.sku)));
    const run: BulkRun = {
        kind,
        noun: kind === GIFT_CARD_KIND ? 'gift cards' : 'products',
        total: fresh.length,
        done: 0,
        single: (product) => createSingle(ctx, kind, product),
    };
    // "0 of N" at once, as every other kind says it (`startRowCount`): the first count otherwise came
    // only when Commerce confirmed a whole import call, so a small pack's Products sat on its bare name
    // until it was done (owner, 2026-11-20). Reporting only.
    if (run.total > 0) ctx.progress?.(productsLine(0, run.total, run.noun, false));
    // Through the Import API where the row converts without loss (`productImportRows.ts`), the rest by
    // the bulk queue: the pack stays in its own form, only the route differs.
    const look = importRowLookups(lk);
    const bySku = new Map(rows.map((row) => [row.sku.toLowerCase(), row]));
    for (const wave of waves(fresh)) {
        const viaImport: ExportRow[] = [];
        const prepared: ProductToMake[] = [];
        for (const row of wave) {
            // A row naming something the store lacks, or a row that was skipped, is skipped too, whichever
            // route it would take: every row is checked by building its record first.
            const body = await tryRow(ctx, { kind, key: row.sku }, () => toCommerceProduct(lk, row, websiteId, leftAtDefault));
            if (!body) {
                run.total -= 1;
                continue;
            }
            const converted = kind === PRODUCT_KIND ? await importRowOf(look, row, bySku) : undefined;
            if (converted) viaImport.push(converted);
            else prepared.push({ sku: row.sku, body });
        }
        await importWave(ctx, run, viaImport, LINKING_TYPES.has(wave[0].type_id));
        await createProductsInBulk(ctx, run, prepared, wait);
    }
}

/**
 * One wave's converted rows through the Import API, counted in the run's progress, then their ids
 * learned for a parent the bulk queue makes that links them by id.
 */
async function importWave(ctx: KindContext, run: BulkRun, rows: readonly ExportRow[], parents: boolean): Promise<void> {
    if (rows.length === 0) return;
    await importProductRows(ctx, rows, {
        skipKind: run.kind,
        parents,
        onDone: (count) => {
            run.done += count;
            ctx.progress?.(productsLine(run.done, run.total, run.noun, parents));
        },
    });
    const known = (ctx.session.productIds ??= new Map());
    for (const [sku, id] of await productIdsInStore(ctx.get, rows.map((r) => r.sku))) known.set(sku, id);
}

/** Take back one product this engine made. */
export function removeProduct(send: CommerceSend, sku: string): Promise<void> {
    return deleteIfPresent(send, `products/${encodeURIComponent(sku)}`);
}
