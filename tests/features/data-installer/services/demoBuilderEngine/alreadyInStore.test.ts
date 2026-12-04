/**
 * The preview before an install tells the store's own rows from new ones, every kind matched as its
 * install matches it (DI-36). Live, 2026-12-04: a pack previewed over a store holding its companies,
 * groups and shared catalogs counted each as one to add.
 *
 * The store is `memoryStore`, filled by the engine's own install, so "the store has it" means what an
 * install would find. Each case that tells rows apart also installs, and the writes agree.
 */

import { PACK, PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { type MemoryStore, memoryStore } from './memoryStore.testUtils';
import {
    B2B_ROWS,
    CLUB_ADMIN,
    PACK_ROWS,
    TARGET,
    commerce,
    companyRow,
    opened,
} from './packCycle.testUtils';
import { GRID, configStore } from './storeConfig.testUtils';
import {
    type PackItems,
    installPack,
} from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { previewChanges } from '@/features/data-installer/services/demoBuilderEngine/storeChanges';
import { ROOT_KEY } from '@/features/data-installer/services/demoBuilderEngine/packForm';
import { placeInStore } from '@/features/data-installer/services/demoBuilderEngine/urlKeyClashes';
import { updateChanges } from '@/features/data-installer/updateChanges';
import type { DatapackId } from '@/types/datapack';

type Files = ReturnType<typeof memoryFiles>;

/** A store an install of `rows` filled, and the record that install left. */
async function filled(rows: PackItems) {
    const store = memoryStore();
    const access = commerce(store, configStore({ default: { [GRID]: '24' } }));
    const files = memoryFiles();
    await installPack(await opened(access, files, []), rows);
    store.sent.length = 0;
    return { store, access, files };
}

/** What a pack with these rows would add, and what the store has, by kind. */
async function told(
    access: ReturnType<typeof commerce>,
    rows: PackItems,
    files: Files = memoryFiles(),
    pack: DatapackId = PACK,
    replaces?: DatapackId
) {
    const deps = {
        commerce: async () => access,
        readPack: async () => rows,
        describe: async () => ({ displayName: 'Cycle' }),
        projectPath: PROJECT,
        target: TARGET,
        files,
        log: () => undefined,
    };
    const { kinds } = await previewChanges(deps, pack, 'library', undefined, {
        allNames: true,
        ...(replaces ? { replaces } : {}),
    });
    return Object.fromEntries(
        kinds.map((k) => [k.kind, { add: k.add.names, inStore: k.inStore.names }])
    );
}
const addedIn = (kinds: Awaited<ReturnType<typeof told>>) =>
    Object.entries(kinds).filter(([, k]) => k.add.length > 0);
const posts = (store: MemoryStore) =>
    store.sent.filter((c) => c.method === 'POST').map((c) => c.path);

describe('a store that holds all of a pack Demo Builder did not install', () => {
    it.each([
        ['every REST data type', PACK_ROWS],
        ['customers, companies and shared catalogs', B2B_ROWS],
    ])('counts nothing as new for %s, and its install makes nothing', async (_what, rows) => {
        const { store, access } = await filled(rows);

        const kinds = await told(access, rows);
        await installPack(await opened(access, memoryFiles(), []), rows);

        expect(addedIn(kinds)).toStrictEqual([]);
        expect(posts(store)).toStrictEqual([]);
        // The control: something was there to tell apart, of each kind the preview lists.
        expect(Object.values(kinds).every((k) => k.inStore.length > 0)).toBe(true);
    });

    it('counts every row as new on an empty store', async () => {
        const kinds = await told(commerce(memoryStore(), configStore({ default: {} })), B2B_ROWS);

        expect(Object.values(kinds).flatMap((k) => k.inStore)).toStrictEqual([]);
        expect(addedIn(kinds)).toHaveLength(Object.keys(B2B_ROWS).length);
    });
});

describe('the rows told apart one by one, as the install finds them', () => {
    it('a company by its email when the name differs', async () => {
        const { store, access } = await filled(B2B_ROWS);
        for (const [id, company] of store.companies)
            if (company.company_name === 'Cycle Shop')
                store.companies.set(id, { ...company, company_name: 'Renamed Shop' });

        const { b2b_companies: companies } = await told(access, B2B_ROWS);

        expect(companies).toEqual({ add: [], inStore: ['Cycle Club', 'Cycle Shop'] });
    });

    it("a shared catalog of another name that the pack's customer group already has, with what it holds", async () => {
        const { store, access } = await filled(B2B_ROWS);
        for (const [id, catalog] of store.catalogs)
            if (catalog.name === 'Cycle Club')
                store.catalogs.set(id, { ...catalog, name: 'Their Club' });

        const kinds = await told(access, B2B_ROWS);
        await installPack(await opened(access, memoryFiles(), []), B2B_ROWS);

        expect(kinds.b2b_shared_catalogs).toEqual({ add: [], inStore: ['Cycle Club'] });
        expect(kinds.b2b_shared_catalog_products).toEqual({
            add: [],
            inStore: ['Cycle Club/cycle-jersey'],
        });
        expect(posts(store)).toStrictEqual([]);
    });

    it('what a catalog the store has does not hold yet, as new', async () => {
        const { store, access } = await filled(B2B_ROWS);
        for (const held of store.catalogHoldings.values()) held.products = [];

        const kinds = await told(access, B2B_ROWS);

        expect(kinds.b2b_shared_catalog_products).toEqual({
            add: ['Cycle Club/cycle-jersey'],
            inStore: [],
        });
        expect(kinds.b2b_shared_catalog_categories.add).toStrictEqual([]);
    });

    it('a customer on another website only, as new', async () => {
        const store = memoryStore();
        const member = { email: 'member@example.com', firstname: 'Mem', lastname: 'Ber' };
        const access = commerce(store, configStore({ default: {} }));
        const customers = { customers: B2B_ROWS.customers };
        store.customers.set(50, { id: 50, ...member, website_id: 9 });
        expect((await told(access, customers)).customers.add).toEqual([member.email]);

        store.customers.set(51, { id: 51, ...member, website_id: 1 });

        expect((await told(access, customers)).customers.inStore).toEqual([member.email]);
    });

    it('a category of the same name under another parent, as new', async () => {
        const { store, access } = await filled({ categories: PACK_ROWS.categories });
        for (const [id, category] of store.categories)
            if (category.name === 'Cycle Racks')
                store.categories.set(id, { ...category, parent_id: 77 });

        expect((await told(access, { categories: PACK_ROWS.categories })).categories).toEqual({
            add: ['Cycle Racks'],
            inStore: [],
        });
    });

    it("a pack's own root and what is under it, when the store has that root", async () => {
        const categories = {
            root_category: { name: 'Cycle Root' },
            categories: [
                { category: { name: 'Parts', path: 'Cycle Root' } },
                { category: { name: 'Bells', path: 'Cycle Root/Parts' } },
            ],
        };
        const { store, access } = await filled({ categories });
        const scope = { storeRootId: 2, created: [], owned: new Map() };
        const found = async () => [...(await placeInStore(access.get, categories, scope)).found];
        expect(await found()).toEqual([ROOT_KEY, 'Parts', 'Parts/Bells']);

        for (const [id, category] of store.categories)
            if (category.name === 'Bells') store.categories.delete(id);
        expect(await found()).toEqual([ROOT_KEY, 'Parts']);

        for (const [id, category] of store.categories)
            if (category.name === 'Cycle Root') store.categories.delete(id);
        expect(await found()).toStrictEqual([]);
    });
});

// DI-36 review: these rows are installed and were never counted, so the window said "Adds nothing new".
describe('customers in the import form', () => {
    const exported = (email: string) => ({ email, firstname: 'Cy', lastname: 'Coach' });
    const rows = {
        customers_export: {
            source: {
                entity: 'customer_composite',
                items: [exported('coach@example.com'), exported('new@example.com')],
            },
        },
    };

    it('are counted: new, or already on the website, or the pack\'s own', async () => {
        const store = memoryStore();
        const access = commerce(store, configStore({ default: {} }));
        store.customers.set(50, { id: 50, ...exported('coach@example.com'), website_id: 1 });
        const files = memoryFiles();

        const before = await told(access, rows, files);
        await installPack(await opened(access, files, []), rows);
        const after = await told(access, rows, files);

        expect(before.customers_export).toEqual({
            add: ['new@example.com'],
            inStore: ['coach@example.com'],
        });
        expect(after.customers_export).toEqual({ add: [], inStore: [] });
    });
});

// Update asks for the types the preview names, and refuses one the pack does not hold (DI-37 review).
describe("a company's admin in a pack with no customers", () => {
    it('is counted with the companies, so an update asks for a type the pack holds', async () => {
        const { customers: _customers, ...rows } = B2B_ROWS;
        const { access, files } = await filled(rows);
        const deps = {
            commerce: async () => access,
            readPack: async () => ({
                ...rows,
                b2b_companies: [companyRow('Cycle Club', CLUB_ADMIN)],
            }),
            describe: async () => ({ displayName: 'Cycle' }),
            projectPath: PROJECT,
            target: TARGET,
            files,
            log: () => undefined,
        };

        const changes = updateChanges(await previewChanges(deps, PACK, 'library'));

        expect(changes.map((c) => [c.type, c.removed])).toEqual([['b2b_companies', 2]]);
    });
});

describe('a pack that replaces the one the demo uses', () => {
    const NEXT: DatapackId = { name: PACK.name, version: 'next' };

    // The install removes the old pack first (walk F97), so what it made is not the store's own.
    it("counts as new what the old one made, and as the store's own what it did not", async () => {
        const { store, access, files } = await filled(B2B_ROWS);
        const theirs = {
            customer: { email: 'theirs@example.com', firstname: 'Th', lastname: 'Eirs' },
        };
        await access.send('POST', 'customers', theirs);
        const next = { ...B2B_ROWS, customers: [...(B2B_ROWS.customers as unknown[]), theirs] };

        const replacing = await told(access, next, files, NEXT, PACK);

        expect(replacing.customers).toEqual({
            add: ['member@example.com'],
            inStore: ['theirs@example.com'],
        });
        expect(replacing.b2b_companies).toEqual({ add: ['Cycle Club', 'Cycle Shop'], inStore: [] });
        expect(store.companies.size).toBe(2);
    });

    it('counts as new a company and a shared catalog the old one made under another name', async () => {
        const { access, files } = await filled(B2B_ROWS);
        const renamed = (companyRow('Cycle Club Ltd', CLUB_ADMIN));
        const next: PackItems = {
            ...B2B_ROWS,
            b2b_companies: [renamed],
            b2b_shared_catalogs: [
                {
                    sharedCatalog: {
                        name: 'Club Prices',
                        customer_group_id: 'Cycle Club',
                        type: 0,
                    },
                },
            ],
        };

        const replacing = await told(access, next, files, NEXT, PACK);

        // The control: without the replacement, both are found by the email and the group.
        expect((await told(access, next)).b2b_companies.inStore).toEqual(['Cycle Club Ltd']);
        expect((await told(access, next)).b2b_shared_catalogs.inStore).toEqual(['Club Prices']);
        expect(replacing.b2b_companies.add).toEqual(['Cycle Club Ltd']);
        expect(replacing.b2b_shared_catalogs.add).toEqual(['Club Prices']);
    });

    it("counts an attribute's options with the attribute the old one made", async () => {
        const { access, files } = await filled(PACK_ROWS);

        const replacing = await told(access, PACK_ROWS, files, NEXT, PACK);

        expect(replacing.attribute_options.add).toEqual([
            'cycle_material/Cotton',
            'cycle_material/Wool',
            'color/Blue',
        ]);
        expect(replacing.attribute_options.inStore).toEqual(['color/Red']);
    });
});
