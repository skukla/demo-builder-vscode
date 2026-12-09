/**
 * Shared setup for the Clear Commerce Instance suites (`demoDataHandlers-instance.test.ts` and
 * `demoDataHandlers-instanceRounds.test.ts`): the projects on a fake disk behind the state manager,
 * the engine's removal faked per project, and the check and consent helpers. Split out when the suite
 * passed the 750-line limit (DI-24 follow-up). No assertions here: the specs assert.
 *
 * It owns the handlers' import and re-exports it, so a spec never reaches for the code under test
 * itself (webview-test-authoring §3).
 */

import {
    createDemoDataHandlers,
    type DemoDataDeps,
} from '@/features/data-installer/handlers/demoDataHandlers';
import type { DatapackRemovalChanges } from '@/features/data-installer/removalChanges';
import {
    type InstallRecord,
    installRecordPath,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import type { AlsoLeaving } from '@/features/data-installer/services/importRequest';
import {
    forgetRemovedPack,
    type SaveAsAnswer,
} from '@/features/eds/services/reset/edsResetDatapack';
import type { DatapackRemoval } from '@/features/eds/services/reset/resetDatapackStep';
import type { Project } from '@/types/base';
import type { ClearCheck, ClearInstanceRequest } from '@/types/demoDataWipe';
import type { HandlerContext } from '@/types/handlers';
import { type PlainText, plain } from '@/core/utils/plainText';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { PROJECT_RECORDS } from '../services/demoDataWipe/wipe.testUtils';
import { NEIGHBOUR, PROJECT, type Files, type Store, setUp } from './demoDataHandlers.testUtils';

export { createDemoDataHandlers, type DemoDataDeps };

export const TENANT = 'https://na1-sandbox.api.commerce.adobe.com/ZzTenantOne/graphql';
export const SITE = 'tailspin_test_website';

/** A project on this instance (or the tenant given), its install target on the website given. */
export function on(project: Project, websiteCode = SITE, endpoint = TENANT): Project {
    return {
        ...project,
        componentSelections: { backend: 'adobe-commerce-accs' },
        componentConfigs: {
            'adobe-commerce-accs': {
                ACCS_STORE_VIEW_CODE: `${websiteCode}_view`,
                ACCS_WEBSITE_CODE: websiteCode,
                ACCS_GRAPHQL_ENDPOINT: endpoint,
            },
        },
    };
}
export const named = (name: string, title: string, pack?: string): Project =>
    createMockProject({
        name,
        title,
        path: `/nonexistent/projects/${name}`,
        ...(pack ? { datapack: { name: pack, version: '1' } } : {}),
    });
export const recordOf = (pack: string, websiteCode: string, ids: string[]): InstallRecord => ({
    ...PROJECT_RECORDS[0],
    pack: { name: pack, version: '1' },
    target: { websiteCode, storeCode: `${websiteCode}_view` },
    created: ids.map((id) => ({ kind: 'products', id })),
});

export const OPEN = on({ ...PROJECT, title: 'Zz Tester' });
export const NB = on({ ...NEIGHBOUR, datapack: { name: 'nb-pack', version: '1' } });
export const NB_RECORD = recordOf('nb-pack', SITE, ['ZZ-ONLY-HERE']);
/** On this instance, on a website not chosen, with no datapack. */
export const ELSEWHERE = on(named('elsewhere', 'Elsewhere'), 'tailspin');
/** The same website code, on ANOTHER tenant: it may be this store's website or not. */
export const FAR = on(
    named('far', 'Far Away', 'far-pack'),
    SITE,
    'https://na1-sandbox.api.commerce.adobe.com/ZzTenantTwo/graphql'
);
export const FAR_RECORD = recordOf('far-pack', SITE, ['ZZ-JACKET']);

export interface Seen {
    paths: string[];
    given: SaveAsAnswer[];
    writesBefore: number[];
    leaving: AlsoLeaving[];
    objects: Project[];
    /** The websites whose leftovers of earlier datapacks each removal was told to finish (DI-40). */
    leftoversOn: Array<readonly string[] | undefined>;
}

export interface How {
    fails?: Record<string, DatapackRemoval>;
    /** Removals that leave their pack's record and data in place on purpose. */
    leaves?: string[];
    /**
     * Per project at `path`, a container on its record that holds the customer `member`, as a company
     * holds a buyer: its removal keeps the container, and only it, while that customer is in the store
     * and not said to be leaving.
     */
    holds?: Array<{ path: string; container: string; member: string }>;
    /**
     * Per project path, what its first removal takes out of its pack's shared catalog and says (DI-25):
     * a later one finds it gone and says nothing of it, as the engine's does.
     */
    detaches?: Record<string, PlainText>;
    /** What a project's removal answers from its second call on, instead of removing anything. */
    againFails?: Record<string, DatapackRemoval>;
    /**
     * A Save As answer saves first, as the real save does: the project names the new pack and its
     * install record moves to the new pack's name (`saveStore.ts`, `recordSave`).
     */
    savesAs?: true;
}

/** The real save's effect on a Save As: the record moves under the new pack's name, which the project names. */
function savedAs(files: Files, project: Project, given: SaveAsAnswer): void {
    const pack = project.datapack;
    if (!pack || given === undefined || given === 'drop') return;
    const moved = { name: given.saveAs.toLowerCase().replace(/\s+/g, '-'), version: '1' };
    const from = installRecordPath(project.path, pack);
    const record = JSON.parse(files.data.get(from) ?? '{"created":[]}') as InstallRecord;
    files.data.set(installRecordPath(project.path, moved), JSON.stringify({ ...record, pack: moved }));
    files.data.delete(from);
    project.datapack = { ...moved, store: 'library' };
}

export type Hold = NonNullable<How['holds']>[number];

/** The containers on `record` the removal of `project` keeps: each holds a customer still there and not leaving. */
export function holding(store: Store, how: How, project: Project, record: InstallRecord, leaving: AlsoLeaving): Hold[] {
    const there = (id: string): boolean => store.data.customers.some((c) => String(c.id) === id);
    return (how.holds ?? []).filter(
        (h) =>
            h.path === project.path &&
            record.created.some((o) => o.id === h.container) &&
            there(h.member) &&
            !leaving.customers?.includes(h.member)
    );
}

/** The engine's removal, per project: its pack's record lists leave the store, the record goes, and the real forget step saves the project. */
export function removal(store: Store, files: Files, seen: Seen, how: How) {
    return async (
        project: Project,
        context: HandlerContext,
        _report: unknown,
        given: SaveAsAnswer,
        leaving: AlsoLeaving,
        leftoversOn?: readonly string[]
    ): Promise<DatapackRemoval> => {
        seen.leftoversOn.push(leftoversOn);
        const again = seen.paths.includes(project.path) ? how.againFails?.[project.path] : undefined;
        const detached = seen.paths.includes(project.path) ? undefined : how.detaches?.[project.path];
        seen.paths.push(project.path);
        seen.objects.push(project);
        seen.given.push(given);
        seen.writesBefore.push(store.sent.length);
        seen.leaving.push(leaving);
        const failed = again ?? how.fails?.[project.path];
        if (failed) return failed;
        if (how.savesAs) savedAs(files, project, given);
        if (how.leaves?.includes(project.path)) {
            return { leftInStore: true, scLines: [plain('Kept the customer group Wholesale: another demo uses it.')] };
        }
        const pack = project.datapack;
        if (!pack) return { kept: plain('No datapack.') };
        const path = installRecordPath(project.path, pack);
        const record = JSON.parse(files.data.get(path) ?? '{"created":[]}') as InstallRecord;
        const kept = new Set(holding(store, how, project, record, leaving).map((h) => h.container));
        const ids = new Set(record.created.filter((o) => !kept.has(o.id)).map((o) => o.id));
        store.data.products = store.data.products.filter((p) => !ids.has(p.sku));
        store.data.customers = store.data.customers.filter((c) => !ids.has(String(c.id)));
        if (kept.size > 0) {
            files.data.set(path, JSON.stringify({ ...record, created: record.created.filter((o) => kept.has(o.id)) }));
            // The same words however many it keeps: whether a round took something is read off the record.
            const line = plain('Kept the company Acme: it holds 1 customer you added.');
            return { leftInStore: true, scLines: detached ? [detached, line] : [line], ...(detached ? { detached } : {}) };
        }
        files.data.delete(path);
        await forgetRemovedPack(project, context);
        return detached ? { detached } : {};
    };
}

export const NB_CHANGES: DatapackRemovalChanges = {
    count: 2,
    kinds: [],
    alwaysSave: false,
    sentence: plain('You changed 2 products.'),
};

export interface Options extends How {
    others?: Project[];
    records?: Array<[Project, InstallRecord]>;
    changes?: Record<string, DatapackRemovalChanges>;
    store?: Store;
}

export function instanceSetUp(options: Options = {}) {
    const made = setUp({}, options.store, OPEN);
    const others = options.others ?? [NB, ELSEWHERE, FAR];
    const records = options.records ?? [
        [NB, NB_RECORD],
        [FAR, FAR_RECORD],
    ];
    for (const [project, record] of records)
        made.files.data.set(installRecordPath(project.path, record.pack), JSON.stringify(record));
    // The manifests on disk: every load is a fresh copy, every save replaces it.
    const disk = new Map<string, Project>(others.map((p) => [p.path, structuredClone(p)]));
    const read = async (path: string): Promise<Project | null> =>
        disk.has(path) ? structuredClone(disk.get(path) as Project) : null;
    const write = async (project: Project): Promise<void> =>
        void disk.set(project.path, structuredClone(project));
    const stateManager = createMockStateManager({
        getCurrentProject: jest.fn().mockResolvedValue(made.current),
        loadProjectFromPath: jest.fn(read),
        saveProject: jest.fn(write),
        saveProjectConfigOnly: jest.fn(write),
    });
    const context = createMockHandlerContext({ stateManager }) as HandlerContext;
    const seen: Seen = { paths: [], given: [], writesBefore: [], leaving: [], objects: [], leftoversOn: [] };
    const deps: DemoDataDeps = {
        ...made.deps,
        others: async () => Promise.all(others.map(async (p) => (await read(p.path)) as Project)),
        changes: async (_context, project) => options.changes?.[project.path],
        ownNames: async () => ['My Luma'],
        remove: jest.fn(removal(made.store, made.files, seen, options)),
    };
    return {
        ...made,
        context,
        stateManager,
        disk,
        deps,
        seen,
        handlers: createDemoDataHandlers(deps),
    };
}
export type Made = ReturnType<typeof instanceSetUp>;

/** The instance check for the websites named; throws, failing the test that called it, when it refuses. */
export async function shown(made: Made, websites = [SITE]): Promise<ClearCheck> {
    const res = await made.handlers['check-demo-data'](made.context, { websites });
    if (!res.success) throw new Error(`check-demo-data refused: ${res.error ?? 'no reason given'}`);
    return res.data as ClearCheck;
}

export const consent = (
    token: string,
    more: Partial<ClearInstanceRequest> = {}
): ClearInstanceRequest => ({ token, confirm: true, understood: true, ...more });
export const writes = (made: Made): string[] => made.store.sent.map((w) => w.path);

/**
 * The open project's pack made the company Acme (28); the neighbour's pack made the shopper (70), a
 * buyer in Acme. The open project's removal runs first and keeps Acme for the shopper.
 */
export function acmeSetUp(more: Options = {}): Made {
    const nbRecord = { ...NB_RECORD, created: [...NB_RECORD.created, { kind: 'customers', id: '70' }] };
    const made = instanceSetUp({
        records: [[NB, nbRecord], [FAR, FAR_RECORD]],
        holds: [{ path: OPEN.path, container: '28', member: '70' }],
        ...more,
    });
    const openRecord = { ...PROJECT_RECORDS[0], created: [...PROJECT_RECORDS[0].created, { kind: 'companies', id: '28' }] };
    made.files.data.set(installRecordPath(OPEN.path, openRecord.pack), JSON.stringify(openRecord));
    return made;
}
