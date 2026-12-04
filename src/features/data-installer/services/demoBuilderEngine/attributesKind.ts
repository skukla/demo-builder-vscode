/**
 * The `product_attributes` kind: install creates each attribute the store lacks and, for one it
 * already has, only the options it lacks; removal takes back exactly those (DI-5).
 *
 * Where this deliberately differs from the service (catalog spec §1, "Where Demo Builder's
 * engine deliberately differs"): the service deletes and re-creates an attribute that already
 * exists, which drops it from every attribute set and wipes its values from every product.
 * This never deletes anything it did not create.
 *
 * Endpoints, from the spec and Magento's ProductAttributeRepository and
 * ProductAttributeOptionManagement routes: `GET|DELETE products/attributes/{code}`,
 * `POST products/attributes`, `GET|POST products/attributes/{code}/options`,
 * `DELETE products/attributes/{code}/options/{optionId}`.
 *
 * @module features/data-installer/services/demoBuilderEngine/attributesKind
 */

import { z } from 'zod';
import { takesOptions, withoutSampleFlags } from './attributeInputs';
import { sameText } from './b2bReads';
import { ATTRIBUTE_CODE, deleteIfPresent, eachFewAtOnce, firstOfEach, type KindContext, ownedId, readOrNull, segment } from './kindContext';
import { certainlyNotMade, createOne } from './pendingCreates';
import type { PendingObject } from './pendingRecord';
import { commerceSaid, skipRow, tryRow } from './refusedRows';
import { counted } from './rowCount';
import { SWATCH_INPUTS } from './swatchCarry';
import { PlainError, plain } from '@/core/utils/plainText';
import type { CommerceSend } from '@/types/commerceWire';

export const ATTRIBUTE_KIND = 'product_attributes';
/** An option added to an attribute the store already had; id is `<code>/<option id>`. */
export const ATTRIBUTE_OPTION_KIND = 'attribute_options';

/**
 * Kinds counted on their own that are no data type of their own: an option goes in with its
 * attribute, so a preview counts it apart and an install asks for the attribute (live, 2026-11-07:
 * an agent copied the preview's kinds into an import, which refused `attribute_options`).
 */
export const INSTALLS_WITH: Readonly<Record<string, string>> = { [ATTRIBUTE_OPTION_KIND]: ATTRIBUTE_KIND };

/*
 * Swatch attributes are made in the service's two steps (spec §1 step 6;
 * `ProductAttributeImportProcessor.js` L338-352, L475-525): the attribute without its options or
 * default, then each option through the options route, its `value` the swatch (a colour or a
 * text). The service says Commerce does not store the swatch when options come with the create.
 * Run on the test store 2026-11-16: the attribute read back with `swatch_input_type: VISUAL`.
 */

const optionSchema = z
    .object({ label: z.string(), value: z.unknown().optional(), sort_order: z.unknown().optional(), is_default: z.unknown().optional() })
    .passthrough();

const rowSchema = z.object({
    attribute: z
        .object({
            attribute_code: z.string().regex(ATTRIBUTE_CODE, 'is not a Commerce attribute code'),
            frontend_input: z.string(),
            options: z.array(optionSchema).optional(),
            frontend_labels: z.array(z.object({ store_id: z.number(), label: z.string() })).optional(),
        })
        .passthrough(),
});

export type AttributeRow = z.infer<typeof rowSchema>;
type PackOption = z.infer<typeof optionSchema>;

interface StoreOption {
    label?: string;
    value?: string;
}

/** The pack's rows, or why they cannot be installed. */
export function parseAttributeRows(records: unknown): AttributeRow[] {
    const parsed = z.array(rowSchema).safeParse(records);
    if (!parsed.success) {
        throw new PlainError(
            plain("The datapack's product attributes are not in the shape Commerce takes."),
            `The datapack's product attributes are not in the shape Commerce takes: ${parsed.error.issues[0]?.message}`,
        );
    }
    return parsed.data;
}

/** Create what the store lacks, record it, and leave what it has alone. */
export async function installAttributes(ctx: KindContext, rows: readonly AttributeRow[]): Promise<void> {
    // Attributes stand alone, so a few go at once; one attribute's options still go one by one.
    await eachFewAtOnce(firstOfEach(rows, (row) => row.attribute.attribute_code), (row) =>
        counted(ctx, ATTRIBUTE_KIND, row.attribute.attribute_code, () => installAttribute(ctx, row)),
    );
}

async function installAttribute(ctx: KindContext, row: AttributeRow): Promise<void> {
    const { attribute_code: code, frontend_input: input, options = [] } = row.attribute;
    // One this engine made and the SC deleted since stays deleted (step 05).
    if (ownedId(ctx.session, ATTRIBUTE_KIND, code) === null) return;
    const existing = await readOrNull<{ frontend_input?: string }>(ctx.get, `products/attributes/${segment(code)}`);
    if (existing && !ctx.recorder.has(ATTRIBUTE_KIND, code)) {
        // No swatch data on an attribute the store already had: it is every demo's on the instance
        // (owner, F140). Its new options go in plain; a pack that wants swatches brings its own
        // attribute, which this engine makes. A yes/no one takes none, whichever of the two says it is one.
        if (takesOptions(input) && takesOptions(existing.frontend_input)) await addMissingOptions(ctx, code, options);
        return;
    }
    // Step 14 item 3: an attribute Commerce refuses is skipped, and the rows that need it with it.
    if (!existing) await tryRow(ctx, { kind: ATTRIBUTE_KIND, key: code }, () => createAttribute(ctx, row));
}

/** Whether a row is a swatch, made in two steps. */
const isSwatch = (input: string | undefined): boolean => SWATCH_INPUTS.has(input ?? '');

async function createAttribute(ctx: KindContext, row: AttributeRow): Promise<void> {
    // An id from the store the pack was exported from means nothing here (the service strips it too).
    const { attribute_id: _sourceId, options, ...fields } = row.attribute;
    const whole = withoutSampleFlags(fields);
    const swatch = isSwatch(whole.frontend_input);
    // A swatch's options come after it, and its default names one not made yet (the service drops it too).
    const { default_value: _default, ...withoutDefault } = whole;
    const withOptions = options && takesOptions(whole.frontend_input) ? { ...whole, options } : whole;
    const attribute = swatch ? withoutDefault : withOptions;
    const labels = attribute.frontend_labels?.map((l) => ({ ...l, store_id: ctx.session.storeId }));
    const code = attribute.attribute_code;
    await createOne(ctx, { kind: ATTRIBUTE_KIND, key: code, id: code }, async () => {
        await ctx.send('POST', 'products/attributes', {
            attribute: { ...attribute, ...(labels ? { frontend_labels: labels } : {}) },
        });
        return { kind: ATTRIBUTE_KIND, id: code };
    });
    ctx.log(`created attribute ${attribute.attribute_code}`);
    if (!swatch) return;
    // Its options go with it on removal, so they are not recorded one by one.
    for (const option of options ?? []) await sendOption(ctx, whole.attribute_code, swatchOption(option));
}

/** The service's body for one swatch option (`_addSwatchOptions`, L475-525). */
function swatchOption(option: PackOption): Record<string, unknown> {
    return {
        label: option.label,
        value: option.value === undefined ? '' : String(option.value),
        sort_order: option.sort_order ?? 0,
        is_default: option.is_default === true || option.is_default === 'true',
        ...(Array.isArray(option.store_labels) ? { store_labels: option.store_labels } : {}),
    };
}

function sendOption(ctx: KindContext, code: string, option: Record<string, unknown>): Promise<unknown> {
    return ctx.send('POST', `products/attributes/${segment(code)}/options`, { option });
}

/** Why an option Commerce accepted and does not list is skipped. */
const NOT_KEPT = plain('Commerce did not keep it');

async function readOptions(ctx: KindContext, code: string): Promise<StoreOption[]> {
    return (await ctx.get(`products/attributes/${segment(code)}/options`)) as StoreOption[] | null ?? [];
}

/**
 * Add the pack's options an existing attribute lacks, matched by label. The new option's id is
 * read back by label rather than taken from the POST's answer, whose shape no live answer in
 * this repo records. An option Commerce does not list back is skipped, and the rows that name it with
 * it (`optionId` in `productLookups.ts`). Its pending entry goes: Commerce answered the write and then
 * said it has no such option, and an entry left behind would take one the SC adds by hand for the
 * pack's, which an uninstall would then delete.
 *
 * @param input - the row's `frontend_input`, given only for an attribute this engine made: a swatch
 *   option keeps its `value`, which is the swatch; any other option's `value` is the source store's
 *   option id and is dropped
 * @returns whether Commerce now has all of them; false when one was skipped
 */
export async function addMissingOptions(ctx: KindContext, code: string, options: readonly PackOption[], input?: string): Promise<boolean> {
    const have = await readOptions(ctx, code);
    const missing = firstOfEach(
        options.filter((o) => !have.some((h) => sameText(h.label, o.label))),
        (o) => o.label.trim().toLowerCase(),
    );
    const pendingOf = (option: PackOption): PendingObject => ({ kind: ATTRIBUTE_OPTION_KIND, key: `${code}/${option.label}` });
    // Each sent in turn (one attribute's options are not sent at once), each pending first; then one read
    // for all their ids. A read after each send made Luma's twelve colours take eleven seconds (2026-11-06).
    const sent: PackOption[] = [];
    for (const option of missing) {
        const { value: _sourceValue, ...body } = option;
        const posted = await tryRow(ctx, pendingOf(option), async () => {
            await ctx.recorder.markPending([pendingOf(option)]);
            try {
                await sendOption(ctx, code, isSwatch(input) ? swatchOption(option) : body);
            } catch (error) {
                if (certainlyNotMade(error)) await ctx.recorder.forgetPending([pendingOf(option)]);
                throw error;
            }
            return true;
        });
        if (posted) sent.push(option);
    }
    if (sent.length === 0) return missing.length === 0;
    let added = 0;
    const now = await readOptions(ctx, code);
    for (const option of sent) {
        const listed = now.find((h) => sameText(h.label, option.label));
        if (!listed?.value) {
            await ctx.recorder.forgetPending([pendingOf(option)]);
            skipRow(ctx, { ...pendingOf(option), reason: NOT_KEPT, cause: commerceSaid(NOT_KEPT) });
            continue;
        }
        await ctx.recorder.confirm([pendingOf(option)], [{ kind: ATTRIBUTE_OPTION_KIND, id: `${code}/${listed.value}`, key: pendingOf(option).key }]);
        added += 1;
        ctx.log(`added option "${option.label}" to ${code}`);
    }
    return added === missing.length;
}

/** Take back one attribute this engine created. */
export function removeAttribute(send: CommerceSend, code: string): Promise<void> {
    return deleteIfPresent(send, `products/attributes/${segment(code)}`);
}

/** Take back one option this engine added; `id` is `<code>/<option id>`. */
export function removeAttributeOption(send: CommerceSend, id: string): Promise<void> {
    const [code, optionId] = id.split('/');
    return deleteIfPresent(send, `products/attributes/${segment(code)}/options/${segment(optionId)}`);
}
