/**
 * A pack whose yes/no attributes hold an API reference's sample text (DI-32): one option, "string", and
 * flags that say "string". An SC's install stopped with `Commerce did not keep the option "string" on
 * winter_tire.` in a store where the Data Installer had made the attribute already. A yes/no attribute
 * has Yes and No from Commerce and takes no options from a pack, on every path that reads a pack's
 * options. The rows are the real ones (`commerceSampleTextFixtures.ts`); `attributesKind.test.ts` is one
 * install step, this is the whole cycle for such a pack.
 */

import { NOW, PACK, PROJECT, fakeContext, memoryFiles } from './demoBuilderEngine.testUtils';
import { memoryStore } from './memoryStore.testUtils';
import { TARGET, commerce, opened } from './packCycle.testUtils';
import { configStore } from './storeConfig.testUtils';
import { deps as saveDeps } from './storeChanges.testUtils';
import {
    GIFTCARD_AMOUNTS_ROW,
    GLUTEN_FREE,
    WINTER_TIRE,
    WINTER_TIRE_CORRECTED,
} from '../../../../helpers/commerceSampleTextFixtures';
import {
    type AttributeRow,
    installAttributes,
} from '@/features/data-installer/services/demoBuilderEngine/attributesKind';
import { capturePack } from '@/features/data-installer/services/demoBuilderEngine/capture';
import { fingerprintRow } from '@/features/data-installer/services/demoBuilderEngine/fingerprint';
import {
    openInstallRecord,
    readInstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { planRepeat } from '@/features/data-installer/services/demoBuilderEngine/repeatInstall';
import { removePack } from '@/features/data-installer/services/demoBuilderEngine/packRemoval';
import { type PackItems, installPack } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { unchangedSince } from '@/features/data-installer/services/demoBuilderEngine/saveUnchanged';
import { previewChanges } from '@/features/data-installer/services/demoBuilderEngine/storeChanges';

const CARVELLO: PackItems = {
    product_attributes: [WINTER_TIRE, GLUTEN_FREE],
    products: [
        {
            product: {
                sku: 'tire-1',
                name: 'Snow Grip',
                type_id: 'simple',
                attribute_set_id: 'Default',
                custom_attributes: [
                    { attribute_code: 'url_key', value: 'tire-1' },
                    { attribute_code: 'winter_tire', value: 'Yes' },
                ],
            },
        },
    ],
};
const CORRECTED: PackItems = {
    ...CARVELLO,
    product_attributes: [WINTER_TIRE_CORRECTED, GLUTEN_FREE],
};
const NO_CHANGE = { add: 0, update: 0, remove: 0 };

/** A store and its record files, with what an SC can do to them. */
function shop() {
    const store = memoryStore();
    const access = commerce(store, configStore({ default: {} }));
    const files = memoryFiles();
    const open = (as = files) => opened(access, as, []);
    const deps = (rows: PackItems) => ({
        commerce: async () => access,
        readPack: async () => rows,
        describe: async () => ({ displayName: 'Carvello' }),
        projectPath: PROJECT,
        target: TARGET,
        files,
        log: () => undefined,
    });
    return {
        store,
        files,
        open,
        install: async (rows: PackItems, as = files) => installPack(await open(as), rows),
        remove: () => removePack(access, files, { projectPath: PROJECT, pack: PACK }),
        /** What the preview counts for one data type. */
        counts: async (rows: PackItems, kind: string) => {
            const preview = await previewChanges(deps(rows), PACK, 'library');
            const row = preview.kinds.find((k) => k.kind === kind);
            return { add: row?.add.count, update: row?.update.count, remove: row?.remove.count };
        },
        /** What was sent since last asked. */
        sent: () => store.sent.splice(0).map((c) => `${c.method} ${c.path}`),
        record: () => readInstallRecord(files, PROJECT, PACK),
    };
}

/** A store where the Data Installer put the attributes: there already, on no record of Demo Builder's. */
async function shopWithTheAttributes() {
    const s = shop();
    await s.install({ product_attributes: CORRECTED.product_attributes }, memoryFiles());
    s.sent();
    return s;
}

/** The attribute a create sends for a row. */
async function created(row: AttributeRow) {
    const ctx = await fakeContext();
    await installAttributes(ctx, [row]);
    return (ctx.sent[0].body as AttributeRow).attribute;
}

describe('a pack whose yes/no attributes have the option "string"', () => {
    it('goes into an empty store, again with nothing sent, and out with nothing left', async () => {
        const s = shop();
        const attributesBefore = [...s.store.attributes.keys()];

        const first = await s.install(CARVELLO);

        expect(first.skipped).toStrictEqual([]);
        expect(s.store.products.has('tire-1')).toBe(true);
        s.sent();
        await s.install(CARVELLO);
        expect(s.sent()).toStrictEqual([]);
        await expect(s.remove()).resolves.toMatchObject({ kept: [], refused: [] });
        expect([...s.store.attributes.keys()]).toEqual(attributesBefore);
        await expect(s.record()).resolves.toBeUndefined();
    });

    it('goes over a store that has the attributes, sends them nothing, and leaves them on uninstall', async () => {
        const s = await shopWithTheAttributes();

        const outcome = await s.install(CARVELLO);

        expect(outcome.skipped).toStrictEqual([]);
        expect(s.sent().filter((c) => c.includes('products/attributes'))).toStrictEqual([]);
        const record = await s.record();
        expect(record?.created.map((o) => o.kind)).toEqual(['products']);
        expect(record?.pending ?? []).toStrictEqual([]);

        await s.remove();

        expect(s.sent().filter((c) => c.includes('products/attributes'))).toStrictEqual([]);
        expect(s.store.products.has('tire-1')).toBe(false);
        expect(s.store.attributes.has('winter_tire')).toBe(true);
    });

    it.each(['installed again', 'uninstalled'])(
        'settles the record a failed install left when %s',
        async (next) => {
            const s = await shopWithTheAttributes();
            const recorder = await openInstallRecord(s.files, PROJECT, PACK, NOW, TARGET);
            await recorder.markPending([{ kind: 'attribute_options', key: 'winter_tire/string' }]);

            if (next === 'installed again') await s.install(CARVELLO);

            expect((await s.record())?.pending ?? []).toHaveLength(
                next === 'installed again' ? 0 : 1
            );
            await expect(s.remove()).resolves.toMatchObject({ kept: [], refused: [] });
            await expect(s.record()).resolves.toBeUndefined();
            expect(s.store.attributes.has('winter_tire')).toBe(true);
        }
    );

    it('is counted no option by the preview, before an install, after one, or over the attributes', async () => {
        const s = shop();
        await expect(s.counts(CARVELLO, 'attribute_options')).resolves.toEqual(NO_CHANGE);
        await s.install(CARVELLO);
        await expect(s.counts(CARVELLO, 'attribute_options')).resolves.toEqual(NO_CHANGE);

        const there = await shopWithTheAttributes();
        await expect(there.counts(CARVELLO, 'attribute_options')).resolves.toEqual(NO_CHANGE);
    });

    it('moves onto the corrected pack with nothing to update and nothing sent', async () => {
        const s = shop();
        await s.install(CARVELLO);
        s.sent();

        await expect(s.counts(CORRECTED, 'product_attributes')).resolves.toEqual(NO_CHANGE);
        await s.install(CORRECTED);

        expect(s.sent()).toStrictEqual([]);
    });

    it('reads a record made before the fix, hashed with "string" in it, as unchanged', async () => {
        const s = shop();
        await s.install(CARVELLO);
        const recorder = await openInstallRecord(s.files, PROJECT, PACK, NOW, TARGET);
        // What an install recorded until this fix: the code and the pack's own labels, "string" among them.
        const wrote = fingerprintRow({ code: 'winter_tire', options: ['string'] });
        await recorder.update({ kind: 'product_attributes', id: 'winter_tire', wrote });

        await expect(s.counts(CARVELLO, 'product_attributes')).resolves.toEqual(NO_CHANGE);
        await expect(s.counts(CORRECTED, 'product_attributes')).resolves.toEqual(NO_CHANGE);
    });

    it('is saved with Yes and No alone, and a save right after the install finds nothing changed', async () => {
        const store = {
            attribute_id: 301,
            attribute_code: 'winter_tire',
            frontend_input: 'boolean',
            is_user_defined: true,
            // Were Commerce to answer the sample option too, a save must not carry it on.
            options: [
                { label: 'Yes', value: '1' },
                { label: 'No', value: '0' },
                { label: 'string', value: '88' },
            ],
        };
        const { ctx } = await saveDeps(false, { 'products/attributes/winter_tire': store });
        const rows = { product_attributes: [WINTER_TIRE] };

        const saved = await capturePack(
            ctx,
            [{ kind: 'product_attributes', id: 'winter_tire' }],
            rows
        );

        const [row] = saved.items.product_attributes as AttributeRow[];
        expect(row.attribute.options).toEqual(WINTER_TIRE_CORRECTED.attribute.options);
        expect(unchangedSince(rows, { product_attributes: [row] }, false)).toBe(true);
    });
});

describe('a pack and a store that disagree on what kind of attribute it is', () => {
    const asDropdown: PackItems = {
        product_attributes: [
            {
                attribute: {
                    attribute_code: 'winter_tire',
                    frontend_input: 'select',
                    options: [{ label: 'Studded' }],
                },
            },
        ],
    };

    it('sends no option to a yes/no attribute the store has, though the pack calls it a dropdown', async () => {
        const s = await shopWithTheAttributes();

        await expect(s.counts(asDropdown, 'attribute_options')).resolves.toEqual(NO_CHANGE);
        await s.install(asDropdown);

        expect(s.sent()).toStrictEqual([]);
    });

    it('plans no update for a yes/no attribute it made, though a newer pack calls it a dropdown', async () => {
        const s = shop();
        await s.install(CARVELLO);
        const ctx = await s.open();

        const plans = await planRepeat(ctx, asDropdown, ctx.recorder.created);

        const attributes = plans.find((p) => p.kind === 'product_attributes')?.objects ?? [];
        expect(attributes.find((o) => o.object.id === 'winter_tire')?.outcome).toBe('unchanged');
    });

    it("leaves Commerce's own attribute alone when the pack's row for it is sample text throughout", async () => {
        const s = shop();
        const rows = { product_attributes: [GIFTCARD_AMOUNTS_ROW] };

        await expect(s.counts(rows, 'attribute_options')).resolves.toEqual(NO_CHANGE);
        const outcome = await s.install(rows);

        expect(s.sent()).toStrictEqual([]);
        expect(outcome.skipped).toStrictEqual([]);
    });
});

describe('what a create sends for a yes/no attribute', () => {
    it('sends no options and no flag that says "string", and every real value as it is', async () => {
        const { is_unique: _sample, options: _options, ...real } = WINTER_TIRE.attribute;

        await expect(created(WINTER_TIRE)).resolves.toEqual(real);
    });

    it('leaves out every such flag, and touches nothing else that says "string"', async () => {
        const sent = await created({ attribute: { ...GLUTEN_FREE.attribute, note: 'string' } });

        expect(Object.entries(sent).filter(([, v]) => v === 'string')).toEqual([
            ['note', 'string'],
        ]);
        expect(sent).not.toHaveProperty('used_in_product_listing');
        expect(sent).toMatchObject({ is_filterable: true, used_for_sort_by: true });
    });
});
