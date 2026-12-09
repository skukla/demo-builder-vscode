/**
 * A demo for the suites that ask what an uninstall leaves (DI-40): datapacks installed and uninstalled by the
 * engine's own jobs over `memoryStore`, the SC's own things put in beside them, and the question's finding run
 * on the same store and records.
 */

import { PROJECT, memoryFiles } from './demoBuilderEngine.testUtils';
import { type MemoryStore, memoryStore } from './memoryStore.testUtils';
import { TARGET, commerce } from './packCycle.testUtils';
import { configStore } from './storeConfig.testUtils';
import { CommerceReadError } from '@/features/app-builder/services/erpFillReaders';
import { changesFromPreview } from '@/features/data-installer/removalChanges';
import type { DatapackEngine } from '@/features/data-installer/services/datapackEngine';
import { demoBuilderEngine } from '@/features/data-installer/services/demoBuilderEngine/engine';
import {
    type InstallRecord,
    readInstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { readRemovalRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecordUpdate';
import type { PackItems } from '@/features/data-installer/services/demoBuilderEngine/runPack';
import { previewChanges } from '@/features/data-installer/services/demoBuilderEngine/storeChanges';
import { saveStoreChanges } from '@/features/data-installer/services/demoBuilderEngine/saveStore';
import type { StoreChangesDeps } from '@/features/data-installer/services/demoBuilderEngine/storeAccess';
import {
    findHolders,
    membersOf,
} from '@/features/data-installer/services/demoDataWipe/removalHolders';
import type { ImportRequest } from '@/features/data-installer/services/importRequest';
import type { DatapackId } from '@/types/datapack';
import type { CommerceCustomer } from '@/types/commerceWire';

/** Run one job to its end, and what it came to. */
export async function runJob(
    engine: DatapackEngine,
    job: 'startImport' | 'startDelete',
    request: ImportRequest
) {
    const { activationId } = await engine[job](request);
    for (let i = 0; i < 2000; i += 1) {
        const status = await engine.getJobStatus(activationId);
        if (status.processingTimeMs !== undefined)
            return { ...status, failed: (await engine.getJobFailureReason(activationId))?.error };
        await new Promise((resolve) => setImmediate(resolve));
    }
    throw new Error('the job never finished');
}

/** What the store holds, by what an SC would look for: equal before a datapack and after its uninstall. */
export const holdings = (store: MemoryStore) => ({
    products: [...store.products.keys()].sort(),
    categories: [...store.categories.values()].map((c) => c.name).sort(),
    customers: [...store.customers.values()].map((c) => c.email).sort(),
    groups: [...store.groups.values()].map((g) => g.code).sort(),
    companies: [...store.companies.values()].map((c) => c.company_name).sort(),
    catalogs: [...store.catalogs.values()].map((c) => c.name).sort(),
    rules: [...store.rules.values()].map((r) => r.name).sort(),
    coupons: [...store.coupons.values()].map((c) => c.code).sort(),
});

/** An empty store, and these datapacks to install in it: by name, or `name@version` for a version other than v1. */
export function engineDemo(packs: Record<string, PackItems>) {
    const store = memoryStore();
    const real = commerce(store, configStore({ default: {} }));
    /** The writes Commerce refuses, by how each starts ("DELETE company/104"). */
    const refusing: string[] = [];
    const access: typeof real = {
        get: real.get,
        send: async (method, path, ...rest) => {
            if (refusing.some((write) => `${method} ${path}`.startsWith(write)))
                throw new CommerceReadError('Commerce answered 400: in use', 400);
            return real.send(method, path, ...rest);
        },
    };
    const files = memoryFiles();
    /** The datapack the project names, where a test says. */
    const project: { names?: DatapackId } = {};
    const engine = demoBuilderEngine({
        commerce: async () => access,
        readPack: async (id) => packs[`${id.name}@${id.version}`] ?? packs[id.name] ?? {},
        projectPath: PROJECT,
        log: () => undefined,
        files,
        instance: 'tenant-here',
        named: () => project.names,
    });
    const id = (name: string): DatapackId => ({ name, version: 'v1' });
    const request = (name: string, more: Partial<ImportRequest>): ImportRequest => ({
        id: id(name),
        commerceInstance: 'unused',
        dataTypes: Object.keys(packs[name] ?? {}),
        target: TARGET,
        ...more,
    });
    /** Put a thing of the SC's in the store, as the Admin would; answers its id. */
    const make = async (path: string, body: unknown): Promise<number> =>
        Number(((await access.send('POST', path, body)) as { id?: number }).id);
    const customer = (customerId: number): CommerceCustomer => {
        const found = store.customers.get(customerId);
        if (!found) throw new Error(`no customer ${customerId}`);
        return found;
    };
    const person = async (email: string, more: Partial<CommerceCustomer> = {}): Promise<number> => {
        const made = await make('customers', {
            customer: { email, firstname: 'A', lastname: 'B' },
        });
        store.customers.set(made, { ...customer(made), ...more });
        return made;
    };
    /** What a save or preview of `name` is handed: this store, this project's records. */
    const storeDeps = (name: string): StoreChangesDeps => ({
        commerce: async () => access,
        readPack: async () => packs[name] ?? {},
        describe: async () => ({ displayName: name }),
        projectPath: PROJECT,
        target: TARGET,
        files,
        log: () => undefined,
    });
    return {
        store,
        files,
        packs,
        refusing,
        project,
        person,
        make,
        install: (name: string, more: Partial<ImportRequest> = {}) =>
            runJob(engine, 'startImport', request(name, more)),
        uninstall: (name: string, more: Partial<ImportRequest> = {}) =>
            runJob(engine, 'startDelete', request(name, more)),
        /** What the next uninstall would ask about as changed since the install. */
        changes: async (name: string) =>
            changesFromPreview(await previewChanges(storeDeps(name), id(name), 'library')),
        /** Save the store's copy of `name` as the datapack `as`, which then installs like any other (DI-43). */
        save: async (name: string, as: string): Promise<void> => {
            await saveStoreChanges(
                storeDeps(name),
                { pack: id(name), saveAs: { id: id(as), displayName: as } },
                async (file) => {
                    packs[as] = Object.fromEntries(file.items.map((i) => [i.dataType, i.records]));
                    return { pack: 'created', stored: file.items.map((i) => i.dataType), failed: [] };
                }
            );
        },
        /** Create from nothing: the datapack `as` made of these picks from the store (DI-43). */
        create: async (as: string, picks: Record<string, string[]>): Promise<void> => {
            await saveStoreChanges(
                storeDeps(as),
                { saveAs: { id: id(as), displayName: as }, picks },
                async (file) => {
                    packs[as] = Object.fromEntries(file.items.map((i) => [i.dataType, i.records]));
                    return { pack: 'created', stored: file.items.map((i) => i.dataType), failed: [] };
                }
            );
        },
        record: (name: string) => readInstallRecord(files, PROJECT, id(name)),
        /** The question's list, and what Remove Everything agrees to. */
        ask: async (name: string, others: InstallRecord[] = []) => {
            const record = await readRemovalRecord(files, PROJECT, id(name), {
                instance: 'tenant-here',
            });
            if (!record) throw new Error(`no record of ${name}`);
            const found = await findHolders(access.get, {
                record,
                websites: ['base'],
                others,
                log: () => undefined,
            });
            return { shown: found.shown, agreed: membersOf(found.families) };
        },
        /** A company of the SC's with these customers, the first its admin, in this shared catalog. */
        company: async (name: string, emails: string[], catalogId: number): Promise<number> => {
            const people: number[] = [];
            for (const email of emails) people.push(await person(email));
            const companyId = await make('company', {
                company: { company_name: name, super_user_id: people[0] },
            });
            await access.send('POST', `sharedCatalog/${catalogId}/assignCompanies`, {
                companies: [{ id: companyId }],
            });
            // Commerce moves everyone in it to the catalog's group (live, 2026-10-30).
            const group = store.catalogs.get(catalogId)?.customer_group_id;
            for (const each of people)
                store.customers.set(each, {
                    ...customer(each),
                    group_id: group,
                    extension_attributes: { company_attributes: { company_id: companyId } },
                });
            return companyId;
        },
        catalogId: (name: string): number =>
            Number([...store.catalogs.values()].find((c) => c.name === name)?.id),
        categoryId: (name: string): number =>
            Number([...store.categories.values()].find((c) => c.name === name)?.id),
        groupId: (code: string): number =>
            Number([...store.groups.values()].find((g) => g.code === code)?.id),
        companyId: (name: string): number =>
            Number([...store.companies.values()].find((c) => c.company_name === name)?.id),
        sent: () => store.sent.map((c) => `${c.method} ${c.path}`),
    };
}
