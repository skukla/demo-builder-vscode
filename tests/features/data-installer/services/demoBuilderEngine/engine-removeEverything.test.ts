/**
 * DI-40 (owner, 2026-12-04): "the uninstallation process would offer to take care of everything for the end
 * user, and if the end user agrees, then everything is removed." The question's finding names what keeps part
 * of the datapack in the store; the engine then deletes exactly that, checked again against the store, and
 * the whole datapack goes. Nothing agreed to, the uninstall is what it was.
 *
 * The engine's own jobs over `memoryStore`.
 */

import { engineDemo, holdings } from './engineDemo.testUtils';
import { PROJECT } from './demoBuilderEngine.testUtils';
import { B2B_ROWS, PACK_ROWS } from './packCycle.testUtils';
import { adoptedRow } from '@/features/data-installer/services/demoBuilderEngine/adoptedObjects';
import {
    type CreatedObject,
    readProjectRecords,
    writeInstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';

/** Settings are another suite's: this store keeps none to put back. */
const { store_config: _settings, ...GEAR } = PACK_ROWS;
const PRODUCT = 'Magento\\SalesRule\\Model\\Rule\\Condition\\Product';
/** A cart rule on what is in the datapack's category. */
const RULE_ON_RACKS = {
    rule: {
        name: 'Cycle Ten',
        is_active: true,
        simple_action: 'by_percent',
        discount_amount: 10,
        action_condition: {
            condition_type: `${PRODUCT}\\Combine`,
            conditions: [
                {
                    condition_type: PRODUCT,
                    operator: '==',
                    attribute_name: 'category_ids',
                    value: 'cycle-racks',
                },
            ],
        },
    },
};
const PACKS = {
    ruled: { ...B2B_ROWS, cart_rules: [RULE_ON_RACKS] },
    club: B2B_ROWS,
    gear: GEAR,
    other: {
        products: [
            {
                product: {
                    sku: 'cycle-helmet',
                    name: 'Cycle Helmet',
                    type_id: 'simple',
                    attribute_set_id: 'Default',
                    price: 50,
                },
            },
        ],
    },
};

const rack = (sku: string, categoryId: number, more: object = {}) => ({
    product: {
        sku,
        name: `Name of ${sku}`,
        type_id: 'simple',
        attribute_set_id: 4,
        price: 9,
        extension_attributes: {
            category_links: [{ category_id: String(categoryId), position: 0 }],
        },
        ...more,
    },
});

/** A store with the B2B datapack in it, as it was before and the demo. */
async function club() {
    const d = engineDemo(PACKS);
    const before = holdings(d.store);
    expect((await d.install('club')).failed).toBeUndefined();
    return { d, before, catalog: d.catalogId('Cycle Club'), racks: d.categoryId('Cycle Racks') };
}

describe('nothing keeps part of the datapack', () => {
    it('names nothing, and the uninstall sends what it did', async () => {
        const { d, before } = await club();
        const { shown, agreed } = await d.ask('club');
        expect(shown).toStrictEqual([]);
        d.store.sent.length = 0;

        await d.uninstall('club', { agreed });

        const asked = d.sent();
        const plain = (await club()).d;
        plain.store.sent.length = 0;
        await plain.uninstall('club');
        expect(asked).toEqual(plain.sent());
        expect(asked.length).toBeGreaterThan(5);
        expect(holdings(d.store)).toEqual(before);
    });

    // DI-25, approved: they are taken out of the catalog and stay in the store, so nothing is asked.
    it("does not name the SC's products that are only in the shared catalog", async () => {
        const { d, catalog } = await club();
        await d.make('products', rack('sc-lamp', 2));
        await d.store.send('POST', `sharedCatalog/${catalog}/assignProducts`, {
            products: [{ sku: 'sc-lamp' }],
        });

        expect((await d.ask('club')).shown).toStrictEqual([]);
        await d.uninstall('club');
        expect([...d.store.products.keys()]).toEqual(['sc-lamp']);
    });
});

describe("the SC's company in the datapack's shared catalog, and their product in its category", () => {
    async function withBoth() {
        const all = await club();
        await all.d.company(
            'Acme Industrial',
            ['boss@acme.example', 'one@acme.example', 'two@acme.example'],
            all.catalog
        );
        await all.d.make('products', rack('sc-rack', all.racks));
        return all;
    }

    it('names each by kind and name, with what goes with it and where it is', async () => {
        const { d } = await withBoth();

        expect((await d.ask('club')).shown).toEqual([
            { kind: 'b2b_companies', name: 'Acme Industrial', others: 3 },
            {
                kind: 'products',
                name: 'Name of sc-rack',
                where: { kind: 'category', name: 'Cycle Racks' },
            },
        ]);
    });

    it('agreed to: both go, then the whole datapack, and the store is back at its start', async () => {
        const { d, before } = await withBoth();
        const { agreed } = await d.ask('club');

        const done = await d.uninstall('club', { agreed });

        expect(done).toMatchObject({ failed: undefined });
        expect(done.leftInStore).toBeUndefined();
        expect([...(done.scLines ?? []), done.note ?? '']).toEqual(['']);
        expect(holdings(d.store)).toEqual(before);
        expect(await d.record('club')).toBeUndefined();
        // The company first, then the people in it; the catalog only once nobody is in its group.
        const order = d
            .sent()
            .filter((c) => /^DELETE (company|customers|sharedCatalog)\//u.test(c))
            .map((c) => c.split('/')[0]);
        expect(order.indexOf('DELETE company')).toBe(0);
        expect(order.lastIndexOf('DELETE sharedCatalog')).toBeGreaterThan(3);
    });

    it('kept: sends what it did before there was a question, says what stayed, and can be uninstalled again', async () => {
        const { d, before } = await withBoth();
        d.store.sent.length = 0;

        const kept = await d.uninstall('club');

        // As develop at b916a556d sent it for the same store: the datapack's own, and nothing of theirs.
        expect(d.sent()).toEqual([
            `POST sharedCatalog/${d.catalogId('Cycle Club')}/unassignProducts`,
            expect.stringMatching(/^DELETE company\/\d+$/u),
            expect.stringMatching(/^DELETE customers\/\d+$/u),
            expect.stringMatching(/^DELETE company\/\d+$/u),
            expect.stringMatching(/^DELETE customers\/\d+$/u),
            expect.stringMatching(/^DELETE customers\/\d+$/u),
            'DELETE products/cycle-jersey',
        ]);
        expect(d.store.companies.size).toBe(1);
        expect(kept.leftInStore).toBe(true);
        expect((kept.scLines ?? []).join(' ')).toMatch(
            /Kept 2 items that hold what you added: .*Cycle Club.*Cycle Racks/u
        );

        const { agreed } = await d.ask('club');
        await d.uninstall('club', { agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it('checks again: all that was agreed to goes; what came after the answer is kept and said', async () => {
        const { d, before, catalog, racks } = await withBoth();
        const { agreed } = await d.ask('club');
        await d.company('Late Ltd', ['late@late.example'], catalog);
        await d.make('products', rack('late-rack', racks));

        const done = await d.uninstall('club', { agreed });

        // The catalog and the category stay for the late ones. The agreed ones go all the same (live, 2026-12-04).
        expect(holdings(d.store).companies).toEqual(['Late Ltd']);
        expect(holdings(d.store).products).toEqual(['late-rack']);
        expect(done.leftInStore).toBe(true);
        expect((done.scLines ?? []).join(' ')).toContain('Cycle Club');

        await d.uninstall('club', { agreed: (await d.ask('club')).agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it('a product agreed to goes too when what came after is in a category under its own', async () => {
        const { d, before, racks } = await withBoth();
        const { agreed } = await d.ask('club');
        await d.make('categories', {
            category: { name: 'Late Corner', parent_id: racks, is_active: true },
        });
        await d.make('products', rack('late-rack', d.categoryId('Late Corner')));

        await d.uninstall('club', { agreed });

        expect(holdings(d.store).companies).toStrictEqual([]);
        expect(holdings(d.store).products).toEqual(['late-rack']);
        await d.uninstall('club', { agreed: (await d.ask('club')).agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it('leaves a company someone joined since: they were not on the list', async () => {
        const { d } = await withBoth();
        const { agreed } = await d.ask('club');
        const acme = d.companyId('Acme Industrial');
        await d.person('new@acme.example', {
            group_id: d.groupId('Cycle Club'),
            extension_attributes: { company_attributes: { company_id: acme } },
        });

        await d.uninstall('club', { agreed });

        expect(holdings(d.store).companies).toEqual(['Acme Industrial']);
        expect(holdings(d.store).customers).toHaveLength(4);
        // The control: what was agreed to and still holds something goes.
        expect(holdings(d.store).products).toStrictEqual([]);
    });

    it('says what Commerce would not delete, and uninstalling again finishes the job', async () => {
        const { d, before } = await withBoth();
        d.refusing.push(`DELETE company/${d.companyId('Acme Industrial')}`);

        const stopped = await d.uninstall('club', { agreed: (await d.ask('club')).agreed });

        expect((stopped.scLines ?? [])[0]).toBe("Couldn't remove 1 of the companies.");
        expect(stopped.leftInStore).toBe(true);
        // Nobody was moved to General: the company's people were held back with it.
        expect([...d.store.customers.values()].every((c) => c.group_id !== 1)).toBe(true);

        d.refusing.length = 0;
        await d.uninstall('club', { agreed: (await d.ask('club')).agreed });
        expect(holdings(d.store)).toEqual(before);
    });
});

describe('what is never offered', () => {
    it('a company with someone on another website, or with an order there: its catalog stays and is said', async () => {
        for (const spoil of ['website', 'order'] as const) {
            const { d, catalog } = await club();
            const company = await d.company('Acme Industrial', ['boss@acme.example'], catalog);
            const boss = [...d.store.customers.values()].find(
                (c) => c.email === 'boss@acme.example'
            );
            if (!boss?.id) throw new Error('no admin');
            if (spoil === 'website') d.store.customers.set(boss.id, { ...boss, website_id: 2 });
            else d.store.orders.push({ entity_id: 1, customer_id: boss.id, store_id: 9 });

            const { shown, agreed } = await d.ask('club');
            expect([spoil, shown]).toEqual([spoil, []]);
            const done = await d.uninstall('club', { agreed });
            expect(d.store.companies.has(company)).toBe(true);
            expect((done.scLines ?? []).join(' ')).toContain('Kept the shared catalog Cycle Club');
        }
    });

    it('a company with an order on this website is offered: the order stays, as Commerce keeps it', async () => {
        const { d, catalog } = await club();
        await d.company('Acme Industrial', ['boss@acme.example'], catalog);
        const boss = [...d.store.customers.values()].find((c) => c.email === 'boss@acme.example');
        d.store.orders.push({ entity_id: 1, customer_id: boss?.id, store_id: 1 });

        expect((await d.ask('club')).shown).toHaveLength(1);
    });

    it("what another project's install record lists", async () => {
        const { d, catalog, racks } = await club();
        const company = await d.company('Acme Industrial', ['boss@acme.example'], catalog);
        await d.make('products', rack('sc-rack', racks));
        const record = await d.record('club');
        if (!record) throw new Error('no record');
        const theirs = {
            ...record,
            created: [
                { kind: 'b2b_companies', id: String(company) },
                { kind: 'products', id: 'SC-RACK' },
            ],
        };

        expect((await d.ask('club', [theirs])).shown).toStrictEqual([]);
        expect((await d.ask('club')).shown).toHaveLength(2);
    });

    it('what the store had before the datapack', async () => {
        const { d, racks } = await club();
        await d.make('products', rack('old-rack', racks));
        const record = await d.record('club');
        if (!record) throw new Error('no record');
        await writeInstallRecord(d.files, PROJECT, {
            ...record,
            created: [...record.created, { kind: 'products', id: 'old-rack', adopted: true }],
        });

        expect((await d.ask('club')).shown).toStrictEqual([]);
    });

    it('what would free nothing: the catalog stays for a customer of another website, so the company is left alone', async () => {
        const { d, catalog } = await club();
        await d.company('Acme Industrial', ['boss@acme.example'], catalog);
        await d.person('far@away.example', { website_id: 2, group_id: d.groupId('Cycle Club') });

        expect((await d.ask('club')).shown).toStrictEqual([]);
    });
});

describe('the other things that can hold part of a datapack', () => {
    it("a product with variants goes with them; a variant of the datapack's own product alone", async () => {
        const { d, before, racks } = await club();
        await d.make('products', rack('sc-red', 2, { visibility: 1 }));
        await d.make('products', rack('sc-blue', 2, { visibility: 1 }));
        const links = ['sc-red', 'sc-blue'].map((sku) => d.store.products.get(sku)?.id);
        await d.make(
            'products',
            rack('sc-parent', racks, {
                type_id: 'configurable',
                extension_attributes: {
                    category_links: [{ category_id: String(racks), position: 0 }],
                    configurable_product_links: links,
                },
            })
        );

        const { shown, agreed } = await d.ask('club');
        expect(shown).toEqual([
            {
                kind: 'products',
                name: 'Name of sc-parent',
                others: 2,
                where: { kind: 'category', name: 'Cycle Racks' },
            },
        ]);
        await d.uninstall('club', { agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it('a variant two products share goes with both', async () => {
        const { d, before, racks } = await club();
        await d.make('products', rack('sc-shared', racks, { visibility: 1 }));
        const links = [d.store.products.get('sc-shared')?.id];
        for (const sku of ['sc-one', 'sc-two'])
            await d.make(
                'products',
                rack(sku, racks, {
                    type_id: 'configurable',
                    extension_attributes: {
                        category_links: [{ category_id: String(racks), position: 0 }],
                        configurable_product_links: links,
                    },
                })
            );

        const { agreed } = await d.ask('club');
        expect(agreed.map((h) => h.id).sort()).toEqual(['sc-one', 'sc-shared', 'sc-two']);
        await d.uninstall('club', { agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it("a category under the datapack's, with the product in it, each named", async () => {
        const { d, before, racks } = await club();
        await d.make('categories', {
            category: { name: 'Their Corner', parent_id: racks, is_active: true },
        });
        await d.make('products', rack('sc-corner', d.categoryId('Their Corner')));

        const { shown, agreed } = await d.ask('club');
        expect(shown.map((s) => [s.kind, s.name, s.where?.name])).toEqual([
            ['products', 'Name of sc-corner', 'Their Corner'],
            ['categories', 'Their Corner', 'Cycle Racks'],
        ]);
        await d.uninstall('club', { agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it("a buyer of the SC's in the datapack's company, and one who was made its admin", async () => {
        const { d, before } = await club();
        const shop = d.companyId('Cycle Shop');
        const clubCompany = d.companyId('Cycle Club');
        const group = d.groupId('Cycle Club');
        await d.person('buyer@shop.example', {
            extension_attributes: { company_attributes: { company_id: shop } },
        });
        const admin = await d.person('chief@club.example', {
            group_id: group,
            extension_attributes: { company_attributes: { company_id: clubCompany } },
        });
        const company = d.store.companies.get(clubCompany);
        if (!company) throw new Error('the datapack made no company');
        d.store.companies.set(clubCompany, { ...company, super_user_id: admin });

        const { shown, agreed } = await d.ask('club');
        expect(shown).toEqual([
            {
                kind: 'customers',
                name: 'buyer@shop.example',
                where: { kind: 'company', name: 'Cycle Shop' },
            },
            {
                kind: 'customers',
                name: 'chief@club.example',
                where: { kind: 'shared catalog', name: 'Cycle Club' },
            },
        ]);
        const done = await d.uninstall('club', { agreed });
        expect(done.scLines ?? []).toStrictEqual([]);
        expect(holdings(d.store)).toEqual(before);
    });

    it("a cart rule for the datapack's customer group, and a coupon on the datapack's cart rule", async () => {
        const d = engineDemo(PACKS);
        const before = holdings(d.store);
        expect((await d.install('gear')).failed).toBeUndefined();
        await d.make('salesRules', {
            rule: {
                name: 'Spring Sale',
                website_ids: [1],
                customer_group_ids: [d.groupId('Cycle VIP')],
            },
        });
        const ten = [...d.store.rules.values()].find((r) => r.name === 'Cycle Ten');
        await d.make('coupons', { coupon: { code: 'MINE', rule_id: ten?.rule_id } });

        const { shown, agreed } = await d.ask('gear');
        expect(shown).toEqual([
            {
                kind: 'cart_rules',
                name: 'Spring Sale',
                where: { kind: 'customer group', name: 'Cycle VIP' },
            },
            { kind: 'coupons', name: 'MINE', where: { kind: 'cart rule', name: 'Cycle Ten' } },
        ]);
        const done = await d.uninstall('gear', { agreed });
        expect(done.scLines ?? []).toStrictEqual([]);
        expect(holdings(d.store)).toEqual(before);
    });

    it('a coupon agreed to waits with its rule for a later one, and both are counted', async () => {
        const d = engineDemo(PACKS);
        const before = holdings(d.store);
        await d.install('gear');
        const ten = [...d.store.rules.values()].find((r) => r.name === 'Cycle Ten');
        await d.make('coupons', { coupon: { code: 'MINE', rule_id: ten?.rule_id } });
        const { agreed } = await d.ask('gear');
        await d.make('coupons', { coupon: { code: 'LATE', rule_id: ten?.rule_id } });

        const done = await d.uninstall('gear', { agreed });

        expect((done.scLines ?? []).join(' ')).toContain('it holds 2 coupons you added');
        await d.uninstall('gear', { agreed: (await d.ask('gear')).agreed });
        expect(holdings(d.store)).toEqual(before);
    });

    it('leaves a cart rule other websites also use, and the group it names', async () => {
        const d = engineDemo(PACKS);
        await d.install('gear');
        await d.make('salesRules', {
            rule: {
                name: 'Everywhere',
                website_ids: [1, 2],
                customer_group_ids: [d.groupId('Cycle VIP')],
            },
        });

        expect((await d.ask('gear')).shown).toStrictEqual([]);
        await d.uninstall('gear');
        expect(holdings(d.store).rules).toEqual(['Everywhere']);
        expect(holdings(d.store).groups).toContain('Cycle VIP');
    });
});

describe('what the store had before the datapack', () => {
    it('stays known as the store’s own while part of the datapack stays, so a later question never offers it', async () => {
        const d = engineDemo(PACKS);
        await d.make('products', {
            product: { sku: 'cycle-jersey', name: 'Theirs', type_id: 'simple', attribute_set_id: 4, price: 1 },
        });
        await d.install('club');
        const had = (await d.record('club'))?.created.filter((o) => o.adopted) ?? [];
        expect(had.map((o) => o.id)).toContain('cycle-jersey');
        await d.company('Acme Industrial', ['boss@acme.example'], d.catalogId('Cycle Club'));

        const kept = await d.uninstall('club');

        expect(kept.leftInStore).toBe(true);
        expect((await d.record('club'))?.created.filter((o) => o.adopted)).toEqual(had);
        const { agreed } = await d.ask('club');
        await d.uninstall('club', { agreed });
        expect([...d.store.products.keys()]).toEqual(['cycle-jersey']);
        expect(await d.record('club')).toBeUndefined();
    });
});

describe('what the store had before, where Remove Everything could not take all of the datapack', () => {
    it('is still not offered the next time', async () => {
        const d = engineDemo(PACKS);
        await d.make('products', rack('cycle-jersey', 2));
        await d.install('club');
        // Theirs, in the datapack's category: it holds that category, and is never offered.
        await d.make('products', rack('cycle-jersey', d.categoryId('Cycle Racks')));
        await d.company('Acme Industrial', ['boss@acme.example'], d.catalogId('Cycle Club'));
        const { shown, agreed } = await d.ask('club');
        expect(shown.map((h) => h.name)).toEqual(['Acme Industrial']);

        const done = await d.uninstall('club', { agreed });

        expect(done.leftInStore).toBe(true);
        expect(holdings(d.store).categories).toContain('Cycle Racks');
        expect((await d.ask('club')).shown).toStrictEqual([]);
        expect([...d.store.products.keys()]).toEqual(['cycle-jersey']);
    });

    // Its category went with the uninstall, so Commerce has no name for what the rule is on.
    it("does not read as changed by the SC for the uninstall's own doing", async () => {
        const d = engineDemo(PACKS);
        await d.install('ruled');
        const record = await d.record('ruled');
        if (!record) throw new Error('no record');
        const had = (o: CreatedObject): CreatedObject =>
            o.kind === 'cart_rules' ? { ...o, adopted: true } : o;
        await writeInstallRecord(d.files, PROJECT, { ...record, created: record.created.map(had) });
        await d.company('Acme Industrial', ['boss@acme.example'], d.catalogId('Cycle Club'));

        await d.uninstall('ruled');

        const left = (await d.record('ruled'))?.created.map((o) => o.kind).sort();
        expect(left).toEqual(['b2b_shared_catalogs', 'cart_rules', 'customer_groups']);
        expect(await d.changes('ruled')).toEqual({ count: 0, kinds: [] });
    });

    it('is the next datapack’s to take once that one made it afresh', async () => {
        const { d } = await club();
        await d.company('Acme Industrial', ['boss@acme.example'], d.catalogId('Cycle Club'));
        await d.install('other', { replaces: { name: 'club', version: 'v1' } });
        const record = await d.record('club');
        if (!record) throw new Error('no record');
        const had = adoptedRow('products', 'cycle-helmet', 'cycle-helmet');
        await writeInstallRecord(d.files, PROJECT, { ...record, created: [...record.created, had] });

        await d.uninstall('other');

        expect([...d.store.products.keys()]).toStrictEqual([]);
    });
});

describe('what an earlier datapack left', () => {
    /** The B2B datapack replaced by another, its catalog kept for the SC's company. */
    async function switched() {
        const all = await club();
        await all.d.company('Acme Industrial', ['boss@acme.example'], all.catalog);
        const done = await all.d.install('other', { replaces: { name: 'club', version: 'v1' } });
        expect(done.failed).toBeUndefined();
        expect(holdings(all.d.store).catalogs).toContain('Cycle Club');
        return all;
    }

    it('is in the next uninstall’s question, and goes with it', async () => {
        const { d, before } = await switched();

        const { shown, agreed } = await d.ask('other');
        expect(shown).toEqual([{ kind: 'b2b_companies', name: 'Acme Industrial', others: 1 }]);
        await d.uninstall('other', { agreed });

        expect(holdings(d.store)).toEqual(before);
        expect(await readProjectRecords(d.files, PROJECT)).toStrictEqual([]);
    });

    it('goes without a question once nothing holds it', async () => {
        const { d, before } = await switched();
        for (const id of d.store.companies.keys()) await d.store.send('DELETE', `company/${id}`, undefined);
        for (const [id, c] of d.store.customers)
            if (c.email === 'boss@acme.example') d.store.customers.delete(id);

        expect((await d.ask('other')).shown).toStrictEqual([]);
        await d.uninstall('other');
        expect(holdings(d.store)).toEqual(before);
    });

    it('kept again: it is on the record of the datapack the project names, and said', async () => {
        const { d } = await switched();

        const done = await d.uninstall('other');

        expect(done.leftInStore).toBe(true);
        expect((done.scLines ?? []).join(' ')).toContain('Kept the shared catalog Cycle Club');
        expect((await d.record('other'))?.created.map((o) => o.kind)).toEqual(
            expect.arrayContaining(['b2b_shared_catalogs'])
        );
        expect(await d.record('club')).toBeUndefined();
    });

    it('is taken by the uninstall before a third datapack too, and that one’s own record is not', async () => {
        const { d } = await switched();
        const record = await d.record('other');
        if (!record) throw new Error('no record');
        // An install of the next datapack that stopped part way.
        await writeInstallRecord(d.files, PROJECT, {
            ...record,
            pack: { name: 'gear', version: 'v1' },
            created: [],
        });

        const { agreed } = await d.ask('other');
        const done = await d.install('gear', {
            replaces: { name: 'other', version: 'v1' },
            agreed,
        });

        expect(done.failed).toBeUndefined();
        expect(holdings(d.store).companies).toStrictEqual([]);
        expect(holdings(d.store).catalogs).toEqual(['Default (General)']);
        expect((await d.record('gear'))?.created.length).toBeGreaterThan(5);
    });

    it('does not take the datapack the project uses now, when what is left of an earlier one is uninstalled by name', async () => {
        const { d } = await switched();
        d.project.names = { name: 'other', version: 'v1' };

        await d.uninstall('club');

        expect([...d.store.products.keys()]).toEqual(['cycle-helmet']);
        expect((await d.record('other'))?.created).not.toHaveLength(0);
        expect(await d.record('club')).toBeDefined();
    });

    it('is left alone on a website a clearing does not cover, and taken on one it does', async () => {
        const { d } = await switched();
        const record = await d.record('club');
        if (!record) throw new Error('no record');
        const target = { websiteCode: 'elsewhere', storeCode: 'elsewhere_view' };
        await writeInstallRecord(d.files, PROJECT, { ...record, target });

        await d.uninstall('other', { leftoversOn: ['base'] });
        expect(await d.record('club')).toEqual({ ...record, target });

        await d.install('other');
        await d.uninstall('other', { leftoversOn: ['base', 'elsewhere'] });
        expect(await d.record('club')).toBeUndefined();
    });

    it('from another Commerce instance is left alone', async () => {
        const { d } = await switched();
        const record = await d.record('club');
        if (!record) throw new Error('no record');
        await writeInstallRecord(d.files, PROJECT, { ...record, instance: 'tenant-elsewhere' });

        expect((await d.ask('other')).shown).toStrictEqual([]);
        const done = await d.uninstall('other');
        expect(done.leftInStore).toBeUndefined();
        expect(await d.record('club')).toBeDefined();
    });

    it('is left alone before another version of the same datapack', async () => {
        const { d } = await switched();

        await d.install('other', { replaces: { name: 'other', version: 'v1' } });

        expect(await d.record('club')).toBeDefined();
        expect(holdings(d.store).companies).toEqual(['Acme Industrial']);
    });
});
