/**
 * What a wipe of a project's websites must respect from every project on this machine
 * (datapack-engine step 10; datapack-simplification step 06): the websites are every one the project
 * uses; another project using one of them is a warning naming it, never a refusal (P6-Q2); what any
 * project's install records list on the chosen websites is left.
 */

import { type InstallRecord, installRecordPath } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { projectWebsites } from '@/features/data-installer/services/demoDataWipe/recordWebsites';
import { readWipeClaims } from '@/features/data-installer/services/demoDataWipe/wipeClaims';
import type { Project } from '@/types/base';
import type { CommerceStoreStructure } from '@/types/commerceStore';
import type { StorePreparationRecord } from '@/types/storePreparation';
import { SANDBOX_GROUPS, SANDBOX_VIEWS, SANDBOX_WEBSITES } from '../../../../helpers/commerceWipeFixtures';
import { createMockProject } from '../../../../helpers/projectFake';
import { memoryFiles } from '../demoBuilderEngine/demoBuilderEngine.testUtils';
import { PROJECT_RECORDS } from './wipe.testUtils';

const STRUCTURE: CommerceStoreStructure = { websites: SANDBOX_WEBSITES, storeGroups: SANDBOX_GROUPS, storeViews: SANDBOX_VIEWS };

function accsProject(name: string, websiteCode: string, viewCode: string, title?: string): Project {
    return createMockProject({
        name,
        ...(title ? { title } : {}),
        path: `/nonexistent/projects/${name}`,
        componentSelections: { backend: 'adobe-commerce-accs' },
        componentConfigs: { 'adobe-commerce-accs': { ACCS_WEBSITE_CODE: websiteCode, ACCS_STORE_VIEW_CODE: viewCode } },
    });
}

function record(name: string, websiteCode: string | undefined, productSku: string): InstallRecord {
    return {
        format: 1,
        pack: { name, version: '1' },
        engine: 'demo-builder',
        startedAt: '2026-10-30T10:00:00.000Z',
        ...(websiteCode ? { target: { websiteCode, storeCode: `${websiteCode}_view` } } : {}),
        created: [{ kind: 'products', id: productSku }],
    };
}

function filesWith(entries: Array<[Project, InstallRecord]>) {
    return memoryFiles(Object.fromEntries(entries.map(([p, r]) => [installRecordPath(p.path, r.pack), JSON.stringify(r)])));
}

const claims = (files: ReturnType<typeof memoryFiles>, project: Project, others: Project[]) => readWipeClaims(files, project, others, STRUCTURE);

/** A project on the test website, as PROJECT_RECORDS' target says. */
const TESTER = accsProject('tester', 'tailspin_test_website', 'tailspin_test_view', 'Tester');
const TAILSPIN = accsProject('Tailspin', 'tailspin', 'tailspin_us');

describe('projectWebsites', () => {
    it("names the project's own website and every website its records were installed to, each once, sorted", () => {
        const records = [record('a', 'bodea', 'A'), record('b', 'tailspin_test_website', 'B'), record('c', undefined, 'C')];

        expect(projectWebsites(TAILSPIN, records)).toEqual(['bodea', 'tailspin', 'tailspin_test_website']);
    });

    it('names none for a project with no website and no record', () => {
        expect(projectWebsites(createMockProject({ name: 'bare', componentConfigs: {} }), [])).toStrictEqual([]);
    });
});

describe('readWipeClaims, project scope', () => {
    it("covers every website the project uses: its own and its records'", async () => {
        const files = filesWith([[TAILSPIN, PROJECT_RECORDS[0]]]);

        const answer = await claims(files, TAILSPIN, []);

        expect(answer.scope.key).toBe('tailspin,tailspin_test_website');
    });

    it('warns, naming the project, when another project uses one of these websites, and still answers what to respect', async () => {
        const files = filesWith([[TESTER, PROJECT_RECORDS[0]]]);
        const read = jest.spyOn(files, 'read');

        const answer = await claims(files, TESTER, [accsProject('other', 'tailspin_test_website', 'tailspin_test_view', 'Other Demo'), TAILSPIN]);

        expect(answer.warning).toBe('The project Other Demo also uses the website Tailspin Test. Clearing it also removes what was added there by hand for that project.');
        expect(answer.respects.records).toEqual(PROJECT_RECORDS);
        expect(read).toHaveBeenCalled();
    });

    it("counts another project's record on these websites as using them, and names every project", async () => {
        const other = accsProject('bodea-demo', 'bodea', 'bodea_en', 'Bodea Demo');
        const files = filesWith([
            [TESTER, PROJECT_RECORDS[0]],
            [other, record('theirs', 'tailspin_test_website', 'THEIRS')],
        ]);

        const answer = await claims(files, TESTER, [other, accsProject('copy', 'tailspin_test_website', 'tailspin_test_view', 'Copy')]);

        expect(answer.warning).toBe(
            'The projects Bodea Demo and Copy also use the website Tailspin Test. Clearing it also removes what was added there by hand for those projects.',
        );
    });

    it('warns of nothing when no other project uses these websites, and skips the project itself if listed', async () => {
        const files = filesWith([[TESTER, PROJECT_RECORDS[0]]]);

        expect((await claims(files, TESTER, [TESTER, TAILSPIN])).warning).toBeUndefined();
    });

    it("respects this project's own records and the settings they wrote, as well as every other project's", async () => {
        const own = record('own-pack', 'tailspin_test_website', 'OWN');
        const other = accsProject('other-demo', 'bodea', 'bodea_en');
        const theirs = record('their-pack', 'tailspin_test_website', 'THEIRS-ON-TEST');
        const files = filesWith([
            [TESTER, own],
            [other, theirs],
        ]);

        const answer = await claims(files, TESTER, [other]);

        expect(answer.respects).toMatchObject({ records: [own, theirs], everyRecord: [own, theirs] });
    });

    it("drops the records the uninstall goes by, what an earlier datapack left included, and their website settings, keeping the rest (C3, DI-40)", async () => {
        const layer: InstallRecord = {
            ...record('own-pack', 'tailspin_test_website', 'OWN'),
            created: [
                { kind: 'products', id: 'OWN' },
                { kind: 'store_config', id: 'catalog/frontend/grid_per_page@website', key: 'catalog/frontend/grid_per_page@website' },
            ],
        };
        const leftover = record('old-pack', 'tailspin_test_website', 'OLD');
        const elsewhere: InstallRecord = { ...record('far-pack', 'tailspin_test_website', 'FAR'), instance: 'another-tenant' };
        const here = { ...TESTER, componentConfigs: { 'adobe-commerce-accs': { ...TESTER.componentConfigs?.['adobe-commerce-accs'], ACCS_GRAPHQL_ENDPOINT: 'https://na1-sandbox.api.commerce.adobe.com/this-tenant/graphql' } } };
        const other = accsProject('other-demo', 'bodea', 'bodea_en');
        const theirs = record('their-pack', 'tailspin_test_website', 'OWN');
        const files = filesWith([
            [TESTER, layer],
            [TESTER, leftover],
            [TESTER, elsewhere],
            [other, theirs],
        ]);

        const answer = await readWipeClaims(files, here, [other], STRUCTURE, { asIfRemoved: { name: 'own-pack', version: '1' } });

        // The uninstall leaves a record from another Commerce instance alone, so the clearing respects it.
        expect(answer.respects.records).toEqual([elsewhere, theirs]);
        expect(answer.respects.everyRecord).toEqual([elsewhere, theirs]);
        // CONTROL: a datapack with no record is not uninstalled, so what an earlier one left is respected.
        const service = await readWipeClaims(files, here, [other], STRUCTURE, { asIfRemoved: { name: 'service-pack', version: '1' } });
        expect(service.respects.records).toHaveLength(4);
        expect([...answer.respects.settingsKept]).toStrictEqual([]);
        expect(answer.removing).toEqual({ setBack: ['tailspin_test_website/catalog/frontend/grid_per_page'] });
    });

    // DI-21 (field report 2026-11-24): Clear uninstalled Bodea, then refused, "Commerce changed since the
    // list was made". Putting a store-wide setting back can leave each cleared website's own value
    // differing from the default again, so that website setting is one the removal may change too.
    it('counts a store-wide setting the datapack wrote as set back on every website the clearing covers', async () => {
        const path = 'btob/website_configuration/company_active';
        const layer: InstallRecord = {
            ...record('own-pack', 'tailspin_test_website', 'OWN'),
            created: [{ kind: 'store_config', id: `${path}@default`, key: `${path}@default` }],
        };
        const files = filesWith([[TESTER, layer]]);

        const answer = await readWipeClaims(files, TESTER, [], STRUCTURE, { asIfRemoved: { name: 'own-pack', version: '1' } });

        expect(answer.removing).toEqual({ setBack: [`tailspin_test_website/${path}`] });
    });

    it('drops nothing, and names no removal, when the datapack named has no record here (a pack the service installed)', async () => {
        const files = filesWith([[TESTER, PROJECT_RECORDS[0]]]);

        const answer = await readWipeClaims(files, TESTER, [], STRUCTURE, { asIfRemoved: { name: 'service-pack', version: '1' } });

        expect(answer.respects.records).toEqual([PROJECT_RECORDS[0]]);
        expect(answer.removing).toBeUndefined();
    });

    it('names what is true when the project records no website at all', async () => {
        const bare = createMockProject({ name: 'bare', path: '/nonexistent/projects/bare', componentConfigs: {} });

        await expect(claims(memoryFiles(), bare, [])).rejects.toThrow('This project records no website to clear.');
    });

    it("hands on another project's records for ANY website as the instance-wide list, without treating their products as on these websites", async () => {
        const other = accsProject('other-demo', 'bodea', 'bodea_en');
        const onBodea = record('their-bodea-pack', 'bodea', 'THEIRS-ON-BODEA');
        const files = filesWith([
            [TESTER, PROJECT_RECORDS[0]],
            [other, onBodea],
        ]);

        const answer = await claims(files, TESTER, [other]);

        expect(answer.respects).toMatchObject({ records: [PROJECT_RECORDS[0]], everyRecord: [PROJECT_RECORDS[0], onBodea] });
    });

    it('says which website settings a datapack, the setup guide or set_commerce_config wrote, on any project', async () => {
        const storePreparation: StorePreparationRecord = {
            at: '2026-10-30',
            steps: {
                pay: { kind: 'config', previous: [{ path: 'payment/companycredit/active', scope: 'website', scopeCode: 'tailspin_test_website', stored: null, effective: '0' }] },
                both: { kind: 'config', previous: [{ path: 'catalog/price/scope', scope: 'default', stored: '0', effective: '0' }] },
            },
        };
        const other: Project = {
            ...accsProject('other-demo', 'bodea', 'bodea_en'),
            appBuilderComponents: { erp: { kind: 'integration', status: 'deployed', source: { owner: 'zz', repo: 'zz' }, storePreparation } },
            commerceConfigChange: { at: '2026-10-30', previous: [{ path: 'sales/totals_sort/tax', scope: 'website', scopeCode: 'bodea', stored: null, effective: '40' }] },
        };
        const layer: InstallRecord = {
            ...PROJECT_RECORDS[0],
            created: [
                { kind: 'store_config', id: 'catalog/frontend/grid_per_page@website', key: 'catalog/frontend/grid_per_page@website' },
                { kind: 'store_config', id: 'catalog/x/y@default', key: 'catalog/x/y@default' },
            ],
        };
        const files = filesWith([[TESTER, layer]]);

        const answer = await claims(files, TESTER, [other]);

        expect([...answer.respects.settingsKept].sort()).toEqual([
            'bodea/sales/totals_sort/tax',
            'tailspin_test_website/catalog/frontend/grid_per_page',
            'tailspin_test_website/payment/companycredit/active',
        ]);
    });

    it("reads a record with no website at its project's own website, as every record reader does", async () => {
        const other = accsProject('other-demo', 'bodea', 'bodea_en');
        const files = filesWith([[other, record('old-pack', undefined, 'OLD-ON-BODEA')]]);

        expect((await claims(files, TESTER, [other])).respects.records).toStrictEqual([]);
    });

    it('keeps a record whose website nothing says: it may be on a chosen one', async () => {
        const nowhere = createMockProject({ name: 'no-website', path: '/nonexistent/projects/no-website', componentConfigs: {} });
        const old = record('old-pack', undefined, 'OLD-SOMEWHERE');

        expect((await claims(filesWith([[nowhere, old]]), TESTER, [nowhere])).respects.records).toEqual([old]);
    });

    it("refuses when another project's record cannot be read: what it lists could be taken", async () => {
        const other = accsProject('other-demo', 'bodea', 'bodea_en');
        const files = memoryFiles({ [installRecordPath(other.path, { name: 'broken', version: '1' })]: '{not json' });

        await expect(claims(files, TESTER, [other])).rejects.toThrow('The install record for broken@1 cannot be read.');
    });

    it('names a website the project uses that the store no longer has', async () => {
        await expect(claims(memoryFiles(), accsProject('gone', 'gone_website', 'gone_view'), [])).rejects.toThrow('Commerce has no website gone_website.');
    });
});
