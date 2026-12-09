/**
 * Clear Commerce Instance (datapack-simplification step 06 C4, with its review fixes):
 * `check-demo-data` with `websites: []` answers the instance's websites, each with the local projects
 * on THIS instance using it; with websites named, the list for clearing them; `clear-commerce-instance`
 * uninstalls each project's datapack first, only a pack every record of which is on a chosen website
 * of this instance, then wipes, behind `confirm` and `understood`.
 *
 * The projects live on a fake disk behind the state manager: the clearing reads each one right
 * before its step, and the removal's own forget step (`forgetRemovedPack`, real) writes it back, so
 * what reaches each manifest is asserted, not assumed. The engine's removal is faked per project.
 */

import { plain } from '@/core/utils/plainText';
import { instanceClearRequest } from '@/features/ai/server/datapackAnswerArgs';
import { shownClearFor } from '@/features/data-installer/services/demoDataWipe/shownClears';
import type {
    ClearCheck,
    ClearInstanceRequest,
    DemoDataRequest,
    InstanceChoices,
} from '@/types/demoDataWipe';
import { ErrorCode } from '@/types/errorCodes';
import { installRecordPath } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import type { OperationRow } from '@/types/webviewPayloads';
import { WIPER_1, attributeInstance } from '../../../helpers/commerceWipeInstanceFixtures';
import { sandbox } from '../services/demoDataWipe/wipe.testUtils';
import { cleanStore } from './demoDataHandlers.testUtils';
import {
    ELSEWHERE,
    FAR,
    FAR_RECORD,
    NB,
    NB_CHANGES,
    NB_RECORD,
    OPEN,
    SITE,
    consent,
    createDemoDataHandlers,
    instanceSetUp,
    named,
    on,
    recordOf,
    shown,
    writes,
    type DemoDataDeps,
} from './demoDataHandlers-instance.testUtils';

describe('check-demo-data, the instance (step 06 C4)', () => {
    it("lists the instance's websites, each with the projects on THIS instance using it; a website none uses has none", async () => {
        const made = instanceSetUp();

        const res = await made.handlers['check-demo-data'](made.context, { websites: [] });

        expect(res.data as InstanceChoices).toEqual({
            websites: [
                { code: 'base', name: 'Main Website', projects: [] },
                { code: 'tailspin', name: 'Tailspin', projects: ['Elsewhere'] },
                { code: 'bodea', name: 'Bodea', projects: [] },
                { code: SITE, name: 'Tailspin Test', projects: ['Zz Tester', 'Neighbour Demo'] },
            ],
        });
    });

    it('lists each project on the websites named: the datapacks it uninstalls first, and why another keeps its data', async () => {
        const made = instanceSetUp({ changes: { [NB.path]: NB_CHANGES } });

        const check = await shown(made);

        // The neighbour's record lists ZZ-ONLY-HERE: Clear Demo Data keeps it, the instance clearing takes it.
        expect(check.records.products.removed).toContain('ZZ-ONLY-HERE');
        expect(check.records.products.removed).not.toContain('ZZ-JACKET');
        expect(check.instance).toEqual({
            projects: [
                {
                    path: OPEN.path,
                    name: 'Zz Tester',
                    datapack: { name: 'zz-test', changes: 'unchecked' },
                },
                {
                    path: NB.path,
                    name: 'Neighbour Demo',
                    datapack: { name: 'nb-pack', changes: 'asks' },
                },
                {
                    path: FAR.path,
                    name: 'Far Away',
                    kept: 'Far Away keeps its data on these websites: it may be on another Commerce instance with a website of the same code.',
                },
            ],
            ownNames: ['My Luma'],
            alwaysSave: false,
        });
    });

    it('refuses a website list that is not a list of codes', async () => {
        const made = instanceSetUp();
        // As an agent might send it: parsed, so no cast stands between the test and the handler's own check.
        const malformed: DemoDataRequest = JSON.parse(`{ "websites": ["${SITE}", 7] }`);

        expect(await made.handlers['check-demo-data'](made.context, malformed)).toMatchObject({
            success: false,
            code: ErrorCode.INVALID_OPERATION,
        });
    });
});

describe('clear-commerce-instance (step 06 C4)', () => {
    // DI-35: the neighbour's uninstall takes the one product that leads to a set and attribute made by hand.
    it('removes a listed set and attribute whose last product an uninstall took', async () => {
        const store = sandbox({ products: [WIPER_1], customers: [], orders: [], instance: attributeInstance() });
        const made = instanceSetUp({ store, records: [[NB, recordOf('nb-pack', SITE, [WIPER_1.sku])], [FAR, FAR_RECORD]] });
        const check = await shown(made);
        expect(check.records.product_attributes.removed).toEqual(['wiper_size']);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(check.token));

        expect(writes(made)).toEqual(['products/attribute-sets/40', 'products/attributes/wiper_size']);
        expect(res.data).toMatchObject({ removed: { attributeSets: 1, attributes: 1 }, failed: [] });
    });

    it("uninstalls each project's datapack first, each read from disk at its step with its own answer, then wipes", async () => {
        const made = instanceSetUp({ changes: { [NB.path]: NB_CHANGES } });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            consent(token, { changes: { [NB.path]: { saveAs: 'My Neighbour' } } })
        );

        expect(res.success).toBe(true);
        expect(made.seen.objects[0]).toBe(made.current);
        expect(made.seen.paths).toEqual([OPEN.path, NB.path]);
        expect(made.seen.given).toEqual([undefined, { saveAs: 'My Neighbour' }]);
        // No wipe write before every removal went through.
        expect(made.seen.writesBefore).toEqual([0, 0]);
        expect(made.store.sent.length).toBeGreaterThan(0);
        // The neighbour's manifest names no datapack, written to disk only: the open project never moved.
        expect(made.disk.get(NB.path)?.datapack).toBeUndefined();
        expect(made.stateManager.saveProjectConfigOnly.mock.calls.map(([p]) => p.path)).toEqual([
            NB.path,
        ]);
        expect(made.stateManager.saveProject.mock.calls.map(([p]) => p.path)).toEqual([OPEN.path]);
        expect(res.note).toContain('Each datapack can be installed again from the library.');
    });

    // DI-24 review 4 F3: what another listed pack's record lists, its removal may keep, so this one is not told it goes.
    it("leaves out of each removal's list what another listed pack's record lists", async () => {
        const first = instanceSetUp();
        await first.handlers['clear-commerce-instance'](first.context, consent((await shown(first)).token));
        const customer = first.seen.leaving[1]?.customers?.[0];
        expect(customer).toBeDefined();
        const nbRecord = { ...NB_RECORD, created: [...NB_RECORD.created, { kind: 'customers', id: customer ?? '' }] };
        const made = instanceSetUp({ records: [[NB, nbRecord], [FAR, FAR_RECORD]] });

        await made.handlers['clear-commerce-instance'](made.context, consent((await shown(made)).token));

        expect(made.seen.leaving[0]?.customers).not.toContain(customer);
        expect(made.seen.leaving[1]?.customers).toContain(customer);
    });

    // Review 4 F1: a record that cannot be read never lets a removal take more. Here the clearing stops
    // before any removal runs; one that turns unreadable later stops it before the next removal
    // (`demoDataHandlers-instanceRounds.test.ts`).
    it('uninstalls nothing when another listed pack\'s record cannot be read', async () => {
        const made = instanceSetUp();
        const { token } = await shown(made);
        made.files.data.set(installRecordPath(NB.path, NB_RECORD.pack), '{not json');

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(false);
        expect(made.seen.leaving).toStrictEqual([]);
    });

    // DI-24: every kind the shown list deletes, not only its products.
    it('hands each removal everything the shown list deletes', async () => {
        const made = instanceSetUp();
        const { token } = await shown(made);

        await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(made.seen.leaving[0]).toEqual(made.seen.leaving[1]);
        const list = expect.any(Array);
        expect(made.seen.leaving[0]).toEqual({
            skus: expect.arrayContaining(['ZZ-ONLY-HERE']),
            customers: list,
            companies: list,
            sharedCatalogs: list,
            customerGroups: list,
            categories: list,
            cartRules: list,
        });
    });

    it('never uninstalls a pack also on a website not chosen, and keeps its data on the chosen one too (review 1)', async () => {
        const wide = recordOf('nb-pack', 'tailspin', ['ZZ-SHARED-WITH-TAILSPIN']);
        const onSite = recordOf('nb-older', SITE, ['ZZ-ONLY-HERE']);
        const made = instanceSetUp({
            records: [
                [NB, wide],
                [NB, onSite],
            ],
        });
        const check = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            consent(check.token)
        );

        const kept =
            'Neighbour Demo keeps its datapack nb-pack, which is also on the website Tailspin, and its data on these websites.';
        expect(check.instance?.projects.find((p) => p.path === NB.path)?.kept).toBe(kept);
        expect(made.seen.paths).toEqual([OPEN.path]);
        expect(writes(made)).not.toContain('products/ZZ-ONLY-HERE');
        expect(made.store.data.products.map((p) => p.sku)).toEqual(
            expect.arrayContaining(['ZZ-ONLY-HERE', 'ZZ-SHARED-WITH-TAILSPIN'])
        );
        expect(made.disk.get(NB.path)?.datapack).toEqual({ name: 'nb-pack', version: '1' });
        expect(res.note).toContain(kept);
    });

    it('keeps the data of a project on a website of the same code it cannot match to this instance (review 2)', async () => {
        const made = instanceSetUp();
        const { token } = await shown(made);

        await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(made.seen.paths).not.toContain(FAR.path);
        expect(writes(made)).not.toContain('products/ZZ-JACKET');
    });

    it('respects what a removal left in Commerce on purpose when it clears (review 3)', async () => {
        const made = instanceSetUp({ leaves: [NB.path] });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(true);
        // Kept part, so it ran once more after the others (DI-24 follow-up), and kept it again.
        expect(made.seen.paths).toEqual([OPEN.path, NB.path, NB.path]);
        expect(writes(made)).not.toContain('products/ZZ-ONLY-HERE');
        // Several packs uninstalled, so the line names its pack (review F2). The raw note cannot show (F1):
        // a removal's outcome no longer carries it (`DatapackRemoval`, DI-24 follow-up).
        expect(res.note).toContain('first. Of nb-pack (Neighbour Demo), kept the customer group Wholesale: another demo uses it.');
        // Its Uninstall row says the same plain line, and no other row carries it (review 2 F6).
        const rows = (res as { rows?: OperationRow[] }).rows ?? [];
        const kept = rows.filter((r) => r.problem?.text === 'Kept the customer group Wholesale: another demo uses it.');
        expect(kept.map((r) => r.label)).toEqual(['Uninstall nb-pack (Neighbour Demo)']);
    });

    it('has a project whose pack the service installed stop naming it after a full clearing (review 7)', async () => {
        const service = on(named('service', 'Service Demo', 'service-pack'));
        // A store where the clearing takes everything: nothing kept, nothing only taken off a website.
        const made = instanceSetUp({ others: [NB, service], records: [[NB, NB_RECORD]], store: cleanStore() });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(made.seen.paths).toEqual([OPEN.path, NB.path]);
        expect(made.disk.get(service.path)?.datapack).toBeUndefined();
        expect(res.note).toContain('Service Demo no longer names a datapack');
    });

    it('keeps the service pack named when the clearing only took a product off the website, as Clear Demo Data does (re-review 1)', async () => {
        const service = on(named('service', 'Service Demo', 'service-pack'));
        // ZZ-SHARED-WITH-TAILSPIN is also on Tailspin: it is taken off this website, not deleted.
        const made = instanceSetUp({ others: [NB, service], records: [[NB, NB_RECORD]] });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(true);
        expect(writes(made)).toContain('products/ZZ-SHARED-WITH-TAILSPIN/websites/5');
        expect(made.disk.get(service.path)?.datapack).toEqual({ name: 'service-pack', version: '1' });
        expect(res.note).not.toContain('no longer names a datapack');
    });

    // DI-40: an uninstall finishes what an earlier datapack left, so its record no longer keeps it for good.
    it("clears what an earlier datapack left on the chosen website, and tells the uninstall to finish those records and no others", async () => {
        const older = recordOf('nb-older', SITE, ['ZZ-JACKET']);
        const made = instanceSetUp({ records: [[NB, NB_RECORD], [NB, older]] });
        const check = await shown(made);

        await made.handlers['clear-commerce-instance'](made.context, consent(check.token));

        expect(made.seen.paths).toEqual([OPEN.path, NB.path]);
        expect(made.seen.leftoversOn).toEqual([[SITE], [SITE]]);
        expect(check.records.products?.removed).toContain('ZZ-JACKET');
        expect(check.records.products?.kept).not.toContain('ZZ-JACKET');
    });

    it('uninstalls what is left of a datapack the project no longer names, asking nothing about changes', async () => {
        const made = instanceSetUp({ others: [{ ...NB, datapack: undefined }], records: [[NB, NB_RECORD]] });
        const check = await shown(made);

        expect(check.instance?.projects.find((p) => p.path === NB.path)?.datapack).toEqual({ name: 'nb-pack' });
        await made.handlers['clear-commerce-instance'](made.context, consent(check.token));

        expect(made.seen.paths).toEqual([OPEN.path, NB.path]);
        expect(made.seen.given[1]).toBe('drop');
        expect(made.seen.objects[1]).toMatchObject({ path: NB.path });
    });

    it('stops before any write, and gives the token back, when a listed pack is no longer one to uninstall (re-review 6)', async () => {
        const made = instanceSetUp();
        const { token } = await shown(made);
        // Since the list was made, the neighbour's pack was installed to a website not chosen.
        made.files.data.set(installRecordPath(NB.path, NB_RECORD.pack), JSON.stringify(recordOf('nb-pack', 'tailspin', ['ZZ-ONLY-HERE'])));

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res).toMatchObject({ success: false });
        expect(res.error).toContain('nb-pack (Neighbour Demo)');
        expect(made.seen.paths).toStrictEqual([]);
        expect(made.store.sent).toStrictEqual([]);
        made.files.data.set(installRecordPath(NB.path, NB_RECORD.pack), JSON.stringify(NB_RECORD));
        expect((await made.handlers['clear-commerce-instance'](made.context, consent(token))).success).toBe(true);
    });

    it('gives the token back when the re-plan after the removals throws, and Retry skips the packs already out (re-review 5b)', async () => {
        const made = instanceSetUp();
        const { token } = await shown(made);
        const broken = installRecordPath(ELSEWHERE.path, { name: 'broken', version: '1' });
        const remove = made.deps.remove as jest.Mock;
        const real = remove.getMockImplementation();
        // The neighbour's removal goes through, then a record nobody can read makes the re-plan throw.
        remove.mockImplementation(async (...args: Parameters<DemoDataDeps['remove']>) => {
            const done = await real?.(...args);
            if (args[0].path === NB.path) made.files.data.set(broken, '{not json');
            return done;
        });

        const first = await made.handlers['clear-commerce-instance'](made.context, consent(token));
        expect(first.success).toBe(false);
        expect(made.store.sent).toStrictEqual([]);
        made.files.data.delete(broken);
        made.seen.paths.length = 0;

        const again = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(again.success).toBe(true);
        expect(made.seen.paths).toStrictEqual([]);
    });

    it.each<[string, Partial<ClearInstanceRequest>]>([
        ['without confirm', { confirm: false }],
        ['without "I understand"', { understood: undefined }],
    ])('refuses %s, and runs nothing', async (_what, missing) => {
        const made = instanceSetUp();
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            consent(token, missing)
        );

        expect(res).toMatchObject({ success: false, code: ErrorCode.INVALID_OPERATION });
        expect(res.error).toContain("can't be undone");
        expect(made.seen.paths).toStrictEqual([]);
        expect(made.store.sent).toStrictEqual([]);
    });

    it("asks before anything runs when a project's changes in a pack not the SC's have no answer", async () => {
        const made = instanceSetUp({ changes: { [NB.path]: NB_CHANGES } });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res).toMatchObject({ success: false, code: ErrorCode.CHANGES_NEED_ANSWER });
        expect(res.error).toContain('Neighbour Demo');
        expect(made.seen.paths).toStrictEqual([]);
    });

    it('stops with a clear error, before anything runs, when the changes cannot be read (review 5)', async () => {
        const made = instanceSetUp();
        made.deps.changes = async () => Promise.reject(new Error('library offline'));
        const handlers = createDemoDataHandlers(made.deps);
        const { token } = (await handlers['check-demo-data'](made.context, { websites: [SITE] }))
            .data as ClearCheck;

        const res = await handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res).toMatchObject({
            success: false,
            error: "The datapacks' changes could not be read, so nothing was cleared. Try again.",
        });
        expect(made.seen.paths).toStrictEqual([]);
    });

    it('stops before any wipe write when a removal fails, and names the project and its datapack', async () => {
        const made = instanceSetUp({
            fails: { [NB.path]: { kept: plain('Commerce refused the product delete.') } },
        });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.error).toBe(
            "The datapack nb-pack (Neighbour Demo) wasn't uninstalled, so nothing was cleared: Commerce refused the product delete."
        );
        expect(made.store.sent).toStrictEqual([]);
        const rows = (res as { rows?: OperationRow[] }).rows ?? [];
        expect(rows.slice(0, 2).map((r) => r.status)).toEqual(['success', 'error']);
        expect(rows.slice(2).every((r) => r.status === 'pending')).toBe(true);
    });

    it('lets Retry run with the same token after the third removal failed, reading from disk which packs are already out (review 8)', async () => {
        const third = on(named('third', 'Third Demo', 'third-pack'));
        const fails = { [third.path]: { kept: plain('Commerce refused the product delete.') } };
        const made = instanceSetUp({
            others: [NB, third],
            records: [
                [NB, NB_RECORD],
                [third, recordOf('third-pack', SITE, ['ZZ-LONE-VARIANT'])],
            ],
            fails,
        });
        const { token } = await shown(made);
        await made.handlers['clear-commerce-instance'](made.context, consent(token));
        expect(made.disk.get(NB.path)?.datapack).toBeUndefined();
        made.seen.paths.length = 0;
        delete fails[third.path];

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(true);
        expect(made.seen.paths).toEqual([third.path]);
    });

    it("refuses a token Clear Demo Data's check gave, and Clear Demo Data refuses this one", async () => {
        const made = instanceSetUp();
        const projectToken = (
            (await made.handlers['check-demo-data'](made.context)).data as ClearCheck
        ).token;
        const { token } = await shown(made);

        expect(
            (await made.handlers['clear-commerce-instance'](made.context, consent(projectToken)))
                .error
        ).toMatch(/no longer known/);
        expect(
            (await made.handlers['clear-demo-data'](made.context, { token, confirm: true })).error
        ).toMatch(/no longer known/);
    });
});

/**
 * The agent's call (step 06 C6): `clear_commerce_instance` sends the answers by project path as
 * `changes` and `saveAs`, read by `instanceClearRequest` (`datapackAnswerArgs`, as reset, delete and
 * Clear Demo Data read theirs); its consent reads the projects the instance check noted by its token.
 */
describe('clear_commerce_instance reaching clear-commerce-instance (step 06 C6)', () => {
    it("notes each project's fate by the instance check's token, for the consent", async () => {
        const made = instanceSetUp();

        const { token } = await shown(made);

        expect(shownClearFor(token)).toMatchObject({
            websites: ['Tailspin Test'],
            projects: [
                { path: OPEN.path, name: 'Zz Tester', datapack: 'zz-test' },
                { path: NB.path, name: 'Neighbour Demo', datapack: 'nb-pack' },
                { path: FAR.path, name: 'Far Away', kept: true },
            ],
        });
    });

    it('refuses keep with no name for a pack not the SC\'s, naming the project, before any removal or write', async () => {
        const made = instanceSetUp({ changes: { [NB.path]: NB_CHANGES } });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            instanceClearRequest({ token, confirm: true, understood: true, changes: { [NB.path]: 'keep' } })
        );

        expect(res).toMatchObject({ success: false, code: ErrorCode.CHANGES_NEED_ANSWER });
        expect(res.error).toContain('Neighbour Demo');
        expect(made.seen.paths).toStrictEqual([]);
        expect(made.store.sent).toStrictEqual([]);
    });

    it('hands each removal its answer: keep with a name saves under it, drop loses the changes', async () => {
        const made = instanceSetUp({ changes: { [NB.path]: NB_CHANGES } });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            instanceClearRequest({
                token,
                confirm: true,
                understood: true,
                changes: { [OPEN.path]: 'drop', [NB.path]: 'keep' },
                saveAs: { [NB.path]: 'My Neighbour' },
            })
        );

        expect(res.success).toBe(true);
        expect(made.seen.given).toEqual(['drop', { saveAs: 'My Neighbour' }]);
    });
});
