/**
 * Clear Commerce Instance's extra removals for packs that kept part (DI-24 follow-up, owner
 * 2026-11-30): a pack that kept a container for something another pack made is removed again once
 * that pack's removal took it, round by round while a round took something, re-running only packs
 * another pack's removal could have freed. Split from `demoDataHandlers-instance.test.ts`.
 */

import { plain } from '@/core/utils/plainText';
import { installRecordPath } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { readWipeUnfinished } from '@/features/data-installer/services/demoDataWipe/wipeUnfinished';
import type { OperationRow } from '@/types/webviewPayloads';
import { PROJECT_RECORDS } from '../services/demoDataWipe/wipe.testUtils';
import {
    NB,
    NB_RECORD,
    OPEN,
    SITE,
    acmeSetUp,
    consent,
    instanceSetUp,
    named,
    on,
    recordOf,
    shown,
    type DemoDataDeps,
} from './demoDataHandlers-instance.testUtils';

describe('clear-commerce-instance: the extra removals for packs that kept part (DI-24)', () => {
    // DI-24 follow-up (owner, 2026-11-30): the neighbour's removal then deletes the shopper, so one more
    // removal of the open project's pack, after them all, takes the now-empty company.
    it('runs one more removal for a pack that kept part, once the other packs are out, and says what it did', async () => {
        const made = acmeSetUp();
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            consent(token, { changes: { [OPEN.path]: { saveAs: 'My Zz' } } })
        );

        expect(res.success).toBe(true);
        expect(made.seen.paths).toEqual([OPEN.path, NB.path, OPEN.path]);
        // Its changes were settled the first time: the second removal saves nothing and asks nothing.
        expect(made.seen.given).toEqual([{ saveAs: 'My Zz' }, undefined, 'drop']);
        expect(made.files.data.has(installRecordPath(OPEN.path, PROJECT_RECORDS[0].pack))).toBe(false);
        expect(made.current.datapack).toBeUndefined();
        // The second removal's outcome is the one the result and the rows say.
        expect(res.note).not.toMatch(/kept the company Acme/i);
        const rows = (res as { rows?: OperationRow[] }).rows ?? [];
        expect(rows.some((r) => r.problem?.text.includes('Acme'))).toBe(false);
    });

    // DI-40: the project named none, so the further round, which loads it afresh, has to find the name on disk.
    it('tries again what is left of a datapack its project no longer named, and the project names it while part stays', async () => {
        const made = instanceSetUp({
            others: [{ ...NB, datapack: undefined }],
            records: [[NB, NB_RECORD]],
            leaves: [NB.path],
        });
        const { token } = await shown(made);

        await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(made.seen.paths).toEqual([OPEN.path, NB.path, NB.path]);
        expect(made.disk.get(NB.path)?.datapack).toEqual({ name: 'nb-pack', version: '1' });
    });

    // Review F4: a chain. The open project's container holds what the neighbour's kept, which holds what a
    // third pack made. Each round frees one link, so rounds repeat while one freed something.
    it('repeats the extra removals while a round freed something', async () => {
        const third = on(named('third', 'Third Demo', 'third-pack'));
        const nbRecord = { ...NB_RECORD, created: [...NB_RECORD.created, { kind: 'customers', id: '71' }] };
        const thirdRecord = { ...recordOf('third-pack', SITE, []), created: [{ kind: 'customers', id: '70' }] };
        const made = instanceSetUp({
            others: [NB, third],
            records: [[NB, nbRecord], [third, thirdRecord]],
            holds: [
                { path: OPEN.path, container: '155', member: '71' },
                { path: NB.path, container: '71', member: '70' },
            ],
        });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(true);
        expect(made.seen.paths).toEqual([OPEN.path, NB.path, third.path, OPEN.path, NB.path, OPEN.path]);
        expect(made.files.data.has(installRecordPath(OPEN.path, PROJECT_RECORDS[0].pack))).toBe(false);
        expect(made.files.data.has(installRecordPath(NB.path, nbRecord.pack))).toBe(false);
    });

    // Second review F2 and F3. The neighbour keeps two customers: 72 for what the third pack made, 71 for
    // Tailspin's buyer (80), whom nothing here deletes. Its first extra removal takes 72 and says the same
    // line, which frees the open project's category. A round that took something, however it is worded,
    // earns another; a pack is run again only after ANOTHER pack's removal took something.
    it('goes on after a round that took something under the same words, re-running only packs another freed', async () => {
        const third = on(named('third', 'Third Demo', 'third-pack'));
        const nbRecord = { ...NB_RECORD, created: [{ kind: 'customers', id: '72' }, { kind: 'customers', id: '71' }] };
        const thirdRecord = { ...recordOf('third-pack', SITE, []), created: [{ kind: 'customers', id: '70' }] };
        const made = instanceSetUp({
            others: [NB, third],
            records: [[NB, nbRecord], [third, thirdRecord]],
            holds: [
                { path: OPEN.path, container: '155', member: '72' },
                { path: NB.path, container: '72', member: '70' },
                { path: NB.path, container: '71', member: '80' },
            ],
        });
        const openRecord = { ...PROJECT_RECORDS[0], created: [{ kind: 'categories', id: '155' }] };
        made.files.data.set(installRecordPath(OPEN.path, openRecord.pack), JSON.stringify(openRecord));
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(true);
        // First pass; round 1 runs both that kept; round 2 the open project only (the neighbour took);
        // round 3 the neighbour (the open project took), which still keeps 71; then nothing more.
        expect(made.seen.paths).toEqual([OPEN.path, NB.path, third.path, OPEN.path, NB.path, OPEN.path, NB.path]);
        expect(made.files.data.has(installRecordPath(OPEN.path, openRecord.pack))).toBe(false);
    });

    // Review F5 and F8: an extra removal that stops changes nothing it cannot vouch for.
    it.each<[string, boolean, string]>([
        ['keeps what the first removal said when the second took nothing', false, 'Of zz-test (Zz Tester), kept the company Acme: it holds 1 customer you added.'],
        ['says only that part stayed when the second took part before it stopped', true, 'Part of zz-test (Zz Tester) stayed in Commerce.'],
    ])('%s, and logs why', async (_what, partly, said) => {
        const made = acmeSetUp({ againFails: { [OPEN.path]: { kept: plain('Commerce answered 503.'), ...(partly ? { partly: true } : {}) } } });
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(true);
        expect(made.seen.paths).toEqual([OPEN.path, NB.path, OPEN.path]);
        expect(res.note).toContain(said);
        expect(res.note).not.toContain('503');
        const warned = (made.context.logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(warned.some((line) => line.includes('Commerce answered 503.'))).toBe(true);
    });

    // DI-25: what a removal took out of its pack's shared catalog, in a clearing's words. The result says it
    // however the pack's own removal ended, and a further removal, which finds it gone, does not lose it.
    describe('what a removal took out of a shared catalog', () => {
        const GOLD = plain('Took 1 product out of the shared catalog Gold.');
        const OF_OPEN = 'Of zz-test (Zz Tester), took 1 product out of the shared catalog Gold.';

        it('is said after a removal that took everything out, and its row is plain done', async () => {
            const made = instanceSetUp({ detaches: { [NB.path]: GOLD } });
            const { token } = await shown(made);

            const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

            expect(res.success).toBe(true);
            expect(res.note).toContain('first. Of nb-pack (Neighbour Demo), took 1 product out of the shared catalog Gold.');
            const rows = (res as { rows?: OperationRow[] }).rows ?? [];
            expect(rows.filter((r) => r.label.startsWith('Uninstall')).map((r) => r.status)).toEqual(['success', 'success']);
        });

        it('is still said when a further removal then takes the rest', async () => {
            const made = acmeSetUp({ detaches: { [OPEN.path]: GOLD } });
            const { token } = await shown(made);

            const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

            expect(made.seen.paths).toEqual([OPEN.path, NB.path, OPEN.path]);
            expect(res.note).toContain(OF_OPEN);
            expect(res.note).not.toMatch(/kept the company Acme/i);
        });

        it('is still said when a further removal takes part and stops', async () => {
            const made = acmeSetUp({ detaches: { [OPEN.path]: GOLD }, againFails: { [OPEN.path]: { kept: plain('Commerce answered 503.'), partly: true } } });
            const { token } = await shown(made);

            const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

            expect(res.note).toContain(`${OF_OPEN} Part of zz-test (Zz Tester) stayed in Commerce.`);
        });
    });

    // Third review: a Save As moves the open project's record to the new pack's name. Its removal keeps
    // the shopper (70) it made, for Tailspin's buyer (80). The neighbour's removal must still be told
    // the shopper stays, read from the record where it is now, not under the name the list showed.
    it("reads another pack's record where it is now, after a Save As moved it", async () => {
        const made = instanceSetUp({ savesAs: true, holds: [{ path: OPEN.path, container: '70', member: '80' }] });
        const openRecord = { ...PROJECT_RECORDS[0], created: [...PROJECT_RECORDS[0].created, { kind: 'customers', id: '70' }] };
        made.files.data.set(installRecordPath(OPEN.path, openRecord.pack), JSON.stringify(openRecord));
        const { token } = await shown(made);

        const res = await made.handlers['clear-commerce-instance'](
            made.context,
            consent(token, { changes: { [OPEN.path]: { saveAs: 'My Zz' } } })
        );

        expect(res.success).toBe(true);
        expect(made.current.datapack?.name).toBe('my-zz');
        expect(made.seen.leaving[1]?.customers).not.toContain('70');
    });

    // Fourth review F4: a record another Commerce instance's install left lists that instance's ids, so
    // it says nothing about what stays in this store (as the up-front check reads it, `instanceClaims`).
    it("does not count another Commerce instance's record when telling a removal what stays", async () => {
        const made = instanceSetUp();
        const elsewhere = { ...recordOf('nb-elsewhere', SITE, []), instance: 'ZzTenantTwo', created: [{ kind: 'customers', id: '70' }] };
        made.files.data.set(installRecordPath(NB.path, elsewhere.pack), JSON.stringify(elsewhere));
        const { token } = await shown(made);

        await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(made.seen.leaving[0]?.customers).toContain('70');
    });

    // Fourth review F4: a record that cannot be read once the removals began stops the clearing there,
    // as the up-front check does, rather than telling the next removal nothing is leaving.
    it('stops before the next removal, writing nothing, when another pack\'s record turns unreadable', async () => {
        const made = instanceSetUp();
        const { token } = await shown(made);
        const remove = made.deps.remove as jest.Mock;
        const real = remove.getMockImplementation();
        // The neighbour's removal reads the open project's records (the other listed project's).
        remove.mockImplementation(async (...args: Parameters<DemoDataDeps['remove']>) => {
            const done = await real?.(...args);
            const broken = installRecordPath(OPEN.path, { name: 'broken', version: '1' });
            if (args[0].path === OPEN.path) made.files.data.set(broken, '{not json');
            return done;
        });

        const res = await made.handlers['clear-commerce-instance'](made.context, consent(token));

        expect(res.success).toBe(false);
        expect(made.seen.paths).toEqual([OPEN.path]);
        expect(made.store.sent).toStrictEqual([]);
        // Fifth review F7: stopped as a changed store stops it, naming what came out, with Clear Again,
        // and the stop noted so the next clearing finishes the job.
        expect(res.error).toBe("zz-test (Zz Tester) was uninstalled, but the rest of the demo data wasn't cleared. Clear it again to finish.");
        expect(res.offer).toEqual({ action: 'clear-again', window: 'instance' });
        expect(await readWipeUnfinished(made.files, OPEN.path)).toBeDefined();
    });
});
