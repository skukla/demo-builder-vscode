/**
 * What becomes of a datapack's shared catalog, and of the SC's things in it, when the datapack is
 * replaced (DI-25; owner, 2026-12-04): "A different datapack clears the old catalog away and keeps your
 * products in the store. A newer version of the same datapack leaves the catalog and your products in it
 * alone." Same datapack means the same name, whatever the version.
 *
 * The engine's own jobs, over `memoryStore`: install, replace, install again, uninstall.
 */

import { PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { memoryStore } from './memoryStore.testUtils';
import { B2B_ROWS, TARGET, commerce } from './packCycle.testUtils';
import { configStore } from './storeConfig.testUtils';
import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import { changesFromPreview } from '@/features/data-installer/removalChanges';
import { demoBuilderEngine } from '@/features/data-installer/services/demoBuilderEngine/engine';
import {
    forgetInstallRecord,
    readInstallRecord,
    readProjectRecords,
    writeInstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import type { PackItems } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { previewChanges } from '@/features/data-installer/services/demoBuilderEngine/storeChanges';
import type { ImportRequest } from '@/features/data-installer/services/importRequest';
import type { DatapackId } from '@/types/datapack';
import { COMPANY_21 } from '../../../../helpers/commerceB2bFixtures';

const V1: DatapackId = { name: 'cycle', version: 'v1' };
const V2: DatapackId = { name: 'cycle', version: 'v2' };
const OTHER: DatapackId = { name: 'other', version: 'v1' };
const SAVED: DatapackId = { name: 'my-cycle', version: '20261204-100000' };

const HELMET = {
    product: {
        sku: 'cycle-helmet',
        name: 'Cycle Helmet',
        type_id: 'simple',
        attribute_set_id: 'Default',
        price: 50,
    },
};
const SC_PRODUCT = {
    product: {
        sku: 'sc-lamp',
        name: 'Their Lamp',
        type_id: 'simple',
        attribute_set_id: 'Default',
        price: 9,
    },
};
/** The catalog's rows under a name, holding these products. */
const catalogRows = (name: string, ...skus: string[]): PackItems => ({
    b2b_shared_catalogs: [
        {
            sharedCatalog: {
                name,
                customer_group_id: 'Cycle Club',
                type: 0,
                store_id: 0,
                tax_class_id: 3,
            },
        },
    ],
    b2b_shared_catalog_company_assignments: [
        { assignment: { shared_catalog_name: name, companies: [{ company_name: 'Cycle Club' }] } },
    ],
    b2b_shared_catalog_categories: { catalogs: [{ name, categories: [{ id: 'cycle-racks' }] }] },
    b2b_shared_catalog_products: { catalogs: [{ name, products: skus.map((sku) => ({ sku })) }] },
});
const withProduct = (product: unknown) => ({
    products: [...(B2B_ROWS.products as unknown[]), product],
});

/** The next version: one more product, in the catalog too. */
const V2_ROWS: PackItems = {
    ...B2B_ROWS,
    ...withProduct(HELMET),
    ...catalogRows('Cycle Club', 'cycle-jersey', 'cycle-helmet'),
};
/** The same, its catalog under another name, for the same customer group. */
const RENAMED_ROWS: PackItems = {
    ...V2_ROWS,
    ...catalogRows('Cycle Members', 'cycle-jersey', 'cycle-helmet'),
};
/** The SC's saved copy: their product and its place in the catalog are rows of it. */
const SAVED_ROWS: PackItems = {
    ...B2B_ROWS,
    ...withProduct(SC_PRODUCT),
    ...catalogRows('Cycle Club', 'cycle-jersey', 'sc-lamp'),
};
const OTHER_ROWS: PackItems = { products: [HELMET] };

const CATALOG = 'b2b_shared_catalogs';
const TOOK = 'Took 1 product out of the shared catalog Cycle Club; it stays in the store.';

/** A store with the SC's product, the datapack's first version installed, and the product in its catalog. */
async function demo(next: PackItems = V2_ROWS) {
    const packs = new Map(
        [
            [V1, B2B_ROWS],
            [V2, next],
            [OTHER, OTHER_ROWS],
            [SAVED, SAVED_ROWS],
        ].map(([id, rows]) => [
            `${(id as DatapackId).name}@${(id as DatapackId).version}`,
            rows as PackItems,
        ])
    );
    const rowsOf = (id: DatapackId): PackItems => packs.get(`${id.name}@${id.version}`) ?? {};
    const store = memoryStore();
    const real = commerce(store, configStore({ default: {} }));
    /** The write Commerce refuses now, by how it starts ("DELETE customers/"). */
    let refused: string | undefined;
    const access: typeof real = {
        get: real.get,
        send: async (method, path, ...rest) => {
            if (refused && `${method} ${path}`.startsWith(refused)) throw new CommerceReadError('Commerce answered 400: in use', 400);
            return real.send(method, path, ...rest);
        },
    };
    await access.send('POST', 'products', SC_PRODUCT);
    const files = memoryFiles();
    const logged: string[] = [];
    const deps = {
        commerce: async () => access,
        readPack: async (id: DatapackId) => rowsOf(id),
        projectPath: PROJECT,
        log: (line: string) => void logged.push(line),
        files,
    };
    const engine = demoBuilderEngine(deps);
    const run = async (
        job: 'startImport' | 'startDelete',
        id: DatapackId,
        more: Partial<ImportRequest> = {}
    ) => {
        const { activationId } = await engine[job]({
            id,
            commerceInstance: 'ignored by this engine',
            dataTypes: Object.keys(rowsOf(id)),
            target: TARGET,
            ...more,
        });
        for (let i = 0; i < 2000; i += 1) {
            const status = await engine.getJobStatus(activationId);
            if (status.processingTimeMs !== undefined)
                return {
                    ...status,
                    failed: (await engine.getJobFailureReason(activationId))?.error,
                };
            await new Promise((resolve) => setImmediate(resolve));
        }
        throw new Error('the job never finished');
    };
    const catalog = () => [...store.catalogs.values()].find((c) => c.name !== 'Default (General)');
    const held = () => store.catalogHoldings.get(Number(catalog()?.id));
    await run('startImport', V1);
    await access.send('POST', `sharedCatalog/${catalog()?.id}/assignProducts`, {
        products: [{ sku: 'sc-lamp' }],
    });
    return {
        store,
        files,
        logged,
        refuse: (write: string | undefined) => void (refused = write),
        catalog,
        held,
        preview: (id: DatapackId, replaces?: DatapackId) =>
            previewChanges(
                { ...deps, describe: async () => ({ displayName: 'Cycle' }), target: TARGET },
                id,
                'library',
                undefined,
                replaces ? { replaces } : {}
            ),
        install: (id: DatapackId, more?: Partial<ImportRequest>) => run('startImport', id, more),
        uninstall: (id: DatapackId, more?: Partial<ImportRequest>) => run('startDelete', id, more),
        record: (id: DatapackId) => readInstallRecord(files, PROJECT, id),
        /** Install the same version again, and what that sent. */
        sentAgain: async (id: DatapackId) => {
            store.sent.length = 0;
            await run('startImport', id);
            return store.sent.map((c) => `${c.method} ${c.path}`);
        },
    };
}

describe('a newer version of the same datapack', () => {
    it("leaves the catalog and the SC's product in it alone, with the new version's own things beside it", async () => {
        const d = await demo();
        const before = d.catalog()?.id;

        const done = await d.install(V2, { replaces: V1 });

        expect(done.failed).toBeUndefined();
        expect(done.skipped).toBeUndefined();
        expect(d.catalog()?.id).toBe(before);
        expect(d.held()?.products.sort()).toEqual(['cycle-helmet', 'cycle-jersey', 'sc-lamp']);
        expect(d.held()?.categories).toHaveLength(1);
        expect(d.held()?.companies).toHaveLength(1);
        // Nothing the SC reads calls it a leftover, and nothing was taken out of it; the log says what stayed.
        expect([...(done.scLines ?? []), done.note ?? ''].join(' ')).not.toMatch(
            /Kept|Took|shared catalog/u
        );
        expect(
            d.logged.some(
                (line) =>
                    line.includes("What stayed is cycle@v2's now") && line.includes('Cycle Club')
            )
        ).toBe(true);
    });

    it('takes the catalog over, so installing again changes nothing and the uninstall takes it', async () => {
        const d = await demo();
        await d.install(V2, { replaces: V1 });

        expect(await d.record(V1)).toBeUndefined();
        expect((await d.record(V2))?.created.filter((o) => o.kind === CATALOG)).toEqual([
            expect.objectContaining({ id: String(d.catalog()?.id), key: 'Cycle Club' }),
        ]);
        // All of it is the datapack's: nothing is taken for the store's own.
        expect((await d.record(V2))?.created.filter((o) => o.adopted)).toStrictEqual([]);
        expect(await d.sentAgain(V2)).toStrictEqual([]);
        expect(changesFromPreview(await d.preview(V2))).toEqual({ count: 0, kinds: [] });

        const removed = await d.uninstall(V2);

        expect(removed.detached).toBe(TOOK);
        expect(removed.leftInStore).toBeUndefined();
        expect(d.catalog()).toBeUndefined();
        expect([...d.store.products.keys()]).toEqual(['sc-lamp']);
        expect(await readProjectRecords(d.files, PROJECT)).toStrictEqual([]);
    });

    it('previews the catalog as there already, not as new', async () => {
        const d = await demo();

        const { kinds } = await d.preview(V2, V1);

        const catalogs = kinds.find((k) => k.kind === CATALOG);
        expect(catalogs?.add.names).toStrictEqual([]);
        expect(catalogs?.inStore.names).toEqual(['Cycle Club']);
        // The control: what the old version takes with it is new again.
        expect(kinds.find((k) => k.kind === 'products')?.add.names.sort()).toEqual([
            'cycle-helmet',
            'cycle-jersey',
        ]);
    });

    it.each<[string, Partial<ImportRequest>]>([
        ['uninstalled first', { replaces: V1 }],
        ['written over the old one, as Update does', { updates: V1 }],
    ])(
        "keeps the group's catalog as its own when it names it differently, %s",
        async (_how, how) => {
            const d = await demo(RENAMED_ROWS);
            const before = d.catalog()?.id;

            const done = await d.install(V2, how);

            expect(done.failed).toBeUndefined();
            expect(d.catalog()?.id).toBe(before);
            expect(d.held()?.products.sort()).toEqual(['cycle-helmet', 'cycle-jersey', 'sc-lamp']);
            expect(d.held()?.categories).toHaveLength(1);
            expect(d.held()?.companies).toHaveLength(1);
            expect(done.note ?? '').not.toMatch(/Kept the|Took out/u);
            expect(
                (await d.record(V2))?.created.filter((o) => o.kind === CATALOG).map((o) => o.key)
            ).toEqual(['Cycle Members']);
            expect(await d.sentAgain(V2)).toStrictEqual([]);
            expect((await d.uninstall(V2)).leftInStore).toBeUndefined();
            expect(d.catalog()).toBeUndefined();
        }
    );

    // Review, 2026-12-04: the SC's changes were saved as a new datapack first, so the record is under that name.
    it('leaves the catalog alone too when a save gave the old version another name first', async () => {
        const d = await demo();
        const record = await d.record(V1);
        if (!record) throw new Error('no record to move');
        await writeInstallRecord(d.files, PROJECT, { ...record, pack: SAVED });
        await forgetInstallRecord(d.files, PROJECT, V1);
        const before = d.catalog()?.id;

        const done = await d.install(V2, { replaces: SAVED, sameDatapack: true });

        expect(done.failed).toBeUndefined();
        expect(d.catalog()?.id).toBe(before);
        expect(d.held()?.products.sort()).toEqual(['cycle-helmet', 'cycle-jersey', 'sc-lamp']);
        expect(await d.record(SAVED)).toBeUndefined();
        expect((await d.record(V2))?.created.filter((o) => o.kind === CATALOG)).toHaveLength(1);
    });

    // Review, 2026-12-04: the edit was dropped before the removal, and the category stays for the SC's product.
    it.each<[string, DatapackId]>([
        ['the next version', V2],
        ['a Restore of the same version', V1],
    ])('brings back to the datapack what the SC changed and what stays, with %s', async (_what, id) => {
        const d = await demo();
        const racks = [...d.store.categories.values()].find((c) => c.name !== 'Default Category');
        const lamp = d.store.products.get('sc-lamp');
        if (!racks || !lamp) throw new Error('the demo has no category or product');
        d.store.categories.set(racks.id, { ...racks, name: 'My Racks' });
        d.store.products.set('sc-lamp', { ...lamp, extension_attributes: { ...lamp.extension_attributes, category_links: [{ category_id: String(racks.id), position: 0 }] } });

        const done = await d.install(id, { replaces: V1, sameDatapack: true });

        expect(done.failed).toBeUndefined();
        expect(d.store.categories.get(racks.id)?.name).toBe(racks.name);
        expect(await d.sentAgain(id)).toStrictEqual([]);
        expect(changesFromPreview(await d.preview(id))).toEqual({ count: 0, kinds: [] });
    });

    // Second review: Commerce refuses part of the uninstall, so nothing is installed, and the SC tries again.
    it('brings it back also when the first try stopped on something Commerce refused', async () => {
        const d = await demo();
        const racks = [...d.store.categories.values()].find((c) => c.name !== 'Default Category');
        const lamp = d.store.products.get('sc-lamp');
        if (!racks || !lamp) throw new Error('the demo has no category or product');
        d.store.categories.set(racks.id, { ...racks, name: 'My Racks' });
        d.store.products.set('sc-lamp', { ...lamp, extension_attributes: { ...lamp.extension_attributes, category_links: [{ category_id: String(racks.id), position: 0 }] } });

        d.refuse('DELETE customers/');
        const stopped = await d.install(V1, { replaces: V1, sameDatapack: true });
        expect(stopped.failed).toBeDefined();
        expect(d.store.categories.get(racks.id)?.name).toBe('My Racks');
        d.refuse(undefined);

        const done = await d.install(V1, { replaces: V1, sameDatapack: true });

        expect(done.failed).toBeUndefined();
        expect(d.store.categories.get(racks.id)?.name).toBe(racks.name);
    });

    // An Edit uninstalls and installs in two jobs: the uninstall is told what comes next.
    it('is left alone by an uninstall that is told the next version, which then has it on its record', async () => {
        const d = await demo();

        const removed = await d.uninstall(V1, { next: { pack: V2, target: TARGET } });

        expect(removed.leftInStore).toBeUndefined();
        expect(removed.scLines).toBeUndefined();
        expect(d.held()?.products).toEqual(['sc-lamp']);
        expect((await d.record(V2))?.created.map((o) => o.kind).sort()).toEqual([
            CATALOG,
            'customer_groups',
        ]);
    });

    it('takes nothing on when it goes to another website: the kept catalog is said, and stays on the old record', async () => {
        const d = await demo();

        const removed = await d.uninstall(V1, {
            next: { pack: V2, target: { websiteCode: 'elsewhere', storeCode: 'default' } },
        });

        expect(removed.leftInStore).toBe(true);
        expect(removed.scLines?.join(' ')).toContain('Cycle Club');
        expect(await d.record(V1)).toBeDefined();
        expect(await d.record(V2)).toBeUndefined();
    });
});

describe('a different datapack', () => {
    it("clears the old catalog away, keeps the SC's product in the store, and says so", async () => {
        const d = await demo();

        const done = await d.install(OTHER, { replaces: V1 });

        expect(done.failed).toBeUndefined();
        expect(d.catalog()).toBeUndefined();
        expect([...d.store.products.keys()].sort()).toEqual(['cycle-helmet', 'sc-lamp']);
        expect(done.scLines).toContain(TOOK);
        expect(await d.record(V1)).toBeUndefined();
    });

    // A Save As makes a datapack of its own, with the SC's product and its place in the catalog as rows.
    it("loses no assignment going to the SC's saved copy, back, and to it again", async () => {
        const d = await demo();

        await d.install(SAVED, { replaces: V1 });
        expect(d.held()?.products.sort()).toEqual(['cycle-jersey', 'sc-lamp']);

        await d.install(V1, { replaces: SAVED });
        expect(d.held()?.products).toEqual(['cycle-jersey']);
        expect([...d.store.products.keys()]).toContain('sc-lamp');

        const again = await d.install(SAVED, { replaces: V1 });
        expect(again.skipped).toBeUndefined();
        expect(d.held()?.products.sort()).toEqual(['cycle-jersey', 'sc-lamp']);
        expect(d.held()?.companies).toHaveLength(1);
        expect(d.held()?.categories).toHaveLength(1);
    });
});

// DI-39 with DI-25: the catalog stays for a company, then goes once the SC has taken that company out.
describe("an uninstall that kept the catalog for the SC's company", () => {
    it("asks nothing the second time, takes the SC's product out, and the catalog goes", async () => {
        const d = await demo();
        const theirs = {
            ...COMPANY_21,
            id: 900,
            company_name: 'Theirs',
            company_email: 'office@theirs.example.com',
            super_user_id: 901,
            customer_group_id: d.catalog()?.customer_group_id,
        };
        d.store.companies.set(900, theirs);
        d.held()?.companies.push(900);

        const first = await d.uninstall(V1);
        expect(first.leftInStore).toBe(true);
        expect(first.detached).toBeUndefined();
        expect(d.held()).toEqual({ companies: [900], products: ['sc-lamp'], categories: [] });

        d.held()?.companies.pop();
        d.store.companies.set(900, { ...theirs, customer_group_id: 1 });
        expect(changesFromPreview(await d.preview(V1))).toEqual({ count: 0, kinds: [] });

        const second = await d.uninstall(V1);
        expect(second.leftInStore).toBeUndefined();
        expect(second.detached).toBe(TOOK);
        expect(d.catalog()).toBeUndefined();
        expect([...d.store.products.keys()]).toEqual(['sc-lamp']);
        expect(await d.record(V1)).toBeUndefined();
    });
});
