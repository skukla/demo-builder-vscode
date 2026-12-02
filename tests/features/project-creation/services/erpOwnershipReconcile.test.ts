/**
 * erpOwnershipReconcile — the pass that runs after anything changes who owns what (AB-70).
 * The store read, the rule save, the fills and the ERP's product routes are their own
 * services' (each has its suite); here they are handed in as mocks and the assertions are on
 * what the pass HANDS them, in what order, and on what it says.
 */

import type { ErpOwnershipOptions } from '@/types/erpOwnership';

const mockRead = jest.fn();
const mockSave = jest.fn();
jest.mock('@/features/project-creation/services/erpOwnershipSync', () => ({
    readErpOwnershipOptionsForProject: (...a: unknown[]) => mockRead(...a),
    saveErpOwnership: (...a: unknown[]) => mockSave(...a),
}));
const mockFillEvery = jest.fn();
jest.mock('@/features/project-creation/services/erpFillForProject', () => ({
    fillEveryErp: (...a: unknown[]) => mockFillEvery(...a),
}));
const mockList = jest.fn();
const mockSetStatus = jest.fn();
jest.mock('@/features/app-builder/services/erpProducts', () => ({
    DISCONTINUED: 'discontinued',
    SELLABLE: 'sellable',
    listErpProducts: (...a: unknown[]) => mockList(...a),
    setErpProductStatus: (...a: unknown[]) => mockSetStatus(...a),
}));
jest.mock('@/features/app-builder/services/erpIntegrationClient', () => ({
    ErpIntegrationClient: jest.fn(function (this: { urls: unknown }, urls: unknown) {
        this.urls = urls;
    }),
}));

import { applyErpOwnership } from '@/features/project-creation/services/erpOwnershipReconcile';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import type { Project } from '@/types/base';
import { createMockProject } from '../../../helpers/projectFake';

const AUTH = { accessToken: 'fake-test-pw-not-a-secret', imsOrgId: 'ABC@AdobeOrg' };
const authManager = {} as AuthenticationService;

/** Two ERPs, both demo-erp systems of the integration; the catalog's `listedAs` names their list ids. */
function project(systems: string[] = ['demo-erp', 'demo-erp-2']): Project {
    return createMockProject({
        name: 'bodea',
        appBuilderComponents: {
            'erp-integration': {
                kind: 'integration',
                status: 'deployed',
                name: 'ERP Integration',
                systems,
                source: { owner: 'skukla', repo: 'commerce-erp-integration' },
                deployedUrls: { 'runtime/erp/erps': 'https://ns.adobeioruntime.net/api/v1/web/erp/erps' },
            },
            'demo-erp': {
                kind: 'system',
                status: 'deployed',
                name: 'Tailspin ERP',
                usedBy: 'erp-integration',
                catalogId: 'demo-erp',
                listId: 'tailspin',
                source: { owner: 'skukla', repo: 'demo-erp' },
                deployedUrls: { 'runtime/demo-erp/products': 'https://a.adobeioruntime.net/api/v1/web/demo-erp/products' },
            },
            'demo-erp-2': {
                kind: 'system',
                status: 'deployed',
                name: 'Harbor ERP',
                usedBy: 'erp-integration',
                catalogId: 'demo-erp',
                listId: 'harbor',
                source: { owner: 'skukla', repo: 'demo-erp' },
                deployedUrls: { 'runtime/demo-erp/products': 'https://b.adobeioruntime.net/api/v1/web/demo-erp/products' },
            },
        },
    });
}

const OPTIONS: ErpOwnershipOptions = {
    websites: [{ code: 'tailspin', name: 'Tailspin' }],
    products: [
        { sku: 'J1', websiteCodes: ['tailspin'], attributes: { erp_owner: 'tailspin' } },
        { sku: 'J2', websiteCodes: ['tailspin'], attributes: { erp_owner: 'tailspin' } },
        { sku: 'N1', websiteCodes: ['tailspin'], attributes: {} },
    ],
    erps: [
        { erp: 'tailspin', name: 'Tailspin ERP', owns: { mode: 'attribute', attribute: 'erp_owner=tailspin' } },
        { erp: 'harbor', name: 'Harbor ERP', owns: { mode: 'attribute', attribute: 'erp_owner=harbor' } },
    ],
    takenListIds: ['tailspin', 'harbor'],
};

function deps(onProgress = jest.fn()) {
    return { authManager, credentials: undefined, getAuth: async () => AUTH, onProgress, fetchImpl: jest.fn() as unknown as typeof fetch };
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRead.mockResolvedValue(OPTIONS);
    mockSave.mockResolvedValue(undefined);
    mockFillEvery.mockResolvedValue([]);
    mockList.mockResolvedValue([]);
    mockSetStatus.mockResolvedValue(undefined);
});

// Products that moved between ERPs (an assignment, its undo) go only to the ERPs that own them
// now, and only they are sent (owner, 2026-10-19: moving one product re-sent every ERP's every
// product). Harbor ERP owns nothing, which the SC just chose: no "use Assign products".
describe('applyErpOwnership after products moved', () => {
    it('fills only the ERPs owning the moved products, with those products alone', async () => {
        const result = await applyErpOwnership(project(), 'erp-integration', { ...deps(), onlySkus: ['J1'] }, 'assign');

        expect(mockFillEvery).toHaveBeenCalledWith(
            expect.anything(),
            'erp-integration',
            expect.objectContaining({ onlySkus: ['J1'], fillOnly: ['demo-erp'] }),
        );
        expect(result).toMatchObject({ status: 'applied' });
        if (result.status !== 'applied') return;
        expect(result.notes).not.toContain('Harbor ERP owns no products yet: use Assign Products on its card to give it some.');
    });

    it('CONTROL: with nothing moved, every ERP is filled and an empty ERP is told what next', async () => {
        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'add');

        expect(mockFillEvery).toHaveBeenCalledWith(expect.anything(), 'erp-integration', expect.not.objectContaining({ fillOnly: expect.anything() }));
        if (result.status !== 'applied') throw new Error('not applied');
        expect(result.notes).toContain('Harbor ERP owns no products yet: use Assign Products on its card to give it some.');
    });
});

describe('applyErpOwnership', () => {
    it('reads the store, fills every ERP, and says what each owns and what the SC still has to do', async () => {
        const d = deps();
        const result = await applyErpOwnership(project(), 'erp-integration', d, 'add');

        expect(mockRead).toHaveBeenCalledWith(expect.objectContaining({ name: 'bodea' }), 'erp-integration', AUTH, authManager, d.credentials, d.fetchImpl);
        expect(mockFillEvery).toHaveBeenCalledWith(expect.objectContaining({ name: 'bodea' }), 'erp-integration', d);
        expect(result).toStrictEqual({
            status: 'applied',
            fills: [],
            unowned: 1,
            erps: [
                { erp: 'demo-erp', listId: 'tailspin', name: 'Tailspin ERP', owns: OPTIONS.erps[0].owns, ownsNow: 2, discontinued: 0, restored: 0 },
                { erp: 'demo-erp-2', listId: 'harbor', name: 'Harbor ERP', owns: OPTIONS.erps[1].owns, ownsNow: 0, discontinued: 0, restored: 0 },
            ],
            notes: [
                'Harbor ERP owns no products yet: use Assign Products on its card to give it some.',
                '1 product belongs to no ERP.',
            ],
        });
        expect(mockSave).not.toHaveBeenCalled();
    });

    it('still says to tag products in Commerce for a rule on an attribute Assign products does not write (AB-74)', async () => {
        mockRead.mockResolvedValue({
            ...OPTIONS,
            erps: [OPTIONS.erps[0], { ...OPTIONS.erps[1], owns: { mode: 'attribute', attribute: 'brand=harbor' } }],
        });
        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'assign');
        expect(result).toMatchObject({
            notes: expect.arrayContaining(['Harbor ERP owns no products yet: tag products with brand=harbor in Commerce, then Fill ERPs from Commerce.']),
        });
    });

    it('an ERP on everything is the catch-all (AB-72): it owns what no product rule claims, so nothing belongs to nobody', async () => {
        mockRead.mockResolvedValue({
            ...OPTIONS,
            products: [
                { sku: 'J1', websiteCodes: ['tailspin'], attributes: { erp_owner: 'tailspin' } },
                { sku: 'K1', websiteCodes: ['tailspin'], attributes: { erp_owner: 'harbor' } },
                { sku: 'N1', websiteCodes: ['tailspin'], attributes: {} },
            ],
            erps: [
                { erp: 'tailspin', name: 'Tailspin ERP', owns: { mode: 'all' } },
                { erp: 'harbor', name: 'Harbor ERP', owns: { mode: 'attribute', attribute: 'erp_owner=harbor' } },
            ],
        });
        mockList.mockImplementation(async (urls: Record<string, string>) =>
            urls['runtime/demo-erp/products'].startsWith('https://a.')
                ? [{ sku: 'K1', type: 'simple', salesStatus: 'sellable' }, { sku: 'N1', type: 'simple', salesStatus: 'sellable' }]
                : [],
        );

        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'add');

        // The catch-all keeps J1 and N1; K1 is Harbor's, so Tailspin ERP discontinues it.
        expect(mockSetStatus.mock.calls.map((call) => [call[2], call[3]])).toStrictEqual([['K1', 'discontinued']]);
        expect(result).toMatchObject({
            status: 'applied',
            unowned: 0,
            erps: [
                { erp: 'demo-erp', ownsNow: 2, discontinued: 1 },
                { erp: 'demo-erp-2', ownsNow: 1, discontinued: 0 },
            ],
            notes: [],
        });
    });

    it('two specific rules claiming the same product are said by count and both names, with what it means for orders', async () => {
        mockRead.mockResolvedValue({
            ...OPTIONS,
            products: [
                { sku: 'BOTH', websiteCodes: ['tailspin'], attributes: { erp_owner: 'tailspin', brand: 'harbor' } },
                { sku: 'J2', websiteCodes: ['tailspin'], attributes: { erp_owner: 'tailspin' } },
            ],
            erps: [
                { erp: 'tailspin', name: 'Tailspin ERP', owns: { mode: 'attribute', attribute: 'erp_owner=tailspin' } },
                { erp: 'harbor', name: 'Harbor ERP', owns: { mode: 'attribute', attribute: 'brand=harbor' } },
            ],
        });

        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'settings');

        expect(result).toMatchObject({
            status: 'applied',
            unowned: 0,
            erps: [{ erp: 'demo-erp', ownsNow: 2 }, { erp: 'demo-erp-2', ownsNow: 1 }],
            notes: ['1 product is claimed by both Tailspin ERP and Harbor ERP; orders for it are refused until one rule changes.'],
        });
    });

    it('marks the products an ERP holds but no longer owns discontinued there, parents and already-marked rows left', async () => {
        mockList.mockImplementation(async (urls: Record<string, string>) =>
            urls['runtime/demo-erp/products'].startsWith('https://a.')
                ? [
                      { sku: 'J1', type: 'simple', salesStatus: 'sellable' },
                      { sku: 'N1', type: 'simple', salesStatus: 'sellable' },
                      { sku: 'OLD', type: 'simple', salesStatus: 'discontinued' },
                      { sku: 'P', type: 'configurable' },
                      { sku: 'GONE', type: 'simple', salesStatus: 'sellable' },
                  ]
                : [],
        );
        const d = deps();

        const result = await applyErpOwnership(project(), 'erp-integration', d, 'load');

        // N1 (nobody\'s) and GONE (not in Commerce) are marked; J1 is owned, OLD is marked already, P is a parent.
        const marked = mockSetStatus.mock.calls.map((call) => [call[2], call[3]]);
        expect(marked).toStrictEqual([['N1', 'discontinued'], ['GONE', 'discontinued']]);
        expect(mockSetStatus.mock.calls[0][0]).toStrictEqual({ 'runtime/demo-erp/products': 'https://a.adobeioruntime.net/api/v1/web/demo-erp/products' });
        expect(result).toMatchObject({ status: 'applied', erps: [{ erp: 'demo-erp', discontinued: 2, restored: 0 }, { erp: 'demo-erp-2', discontinued: 0, restored: 0 }] });
        expect(d.onProgress).toHaveBeenCalledWith('Tailspin ERP: Marking 1 of 2 products discontinued');
    });

    it('a refusal while marking stops that ERP\'s marking, is its note, and the pass stands', async () => {
        mockList.mockResolvedValue([
            { sku: 'N1', type: 'simple', salesStatus: 'sellable' },
            { sku: 'N2', type: 'simple', salesStatus: 'sellable' },
        ]);
        mockSetStatus.mockRejectedValueOnce(new Error('The ERP answered 400: salesStatus must be sellable or blocked'));

        const result = await applyErpOwnership(project(['demo-erp']), 'erp-integration', deps(), 'load');

        expect(mockSetStatus).toHaveBeenCalledTimes(1);
        expect(result).toMatchObject({
            status: 'applied',
            erps: [
                {
                    erp: 'demo-erp',
                    discontinued: 0,
                    note: 'Tailspin ERP: 2 products it no longer owns could not be marked discontinued.',
                },
            ],
            // The ERP's own words, by ERP, for an agent and the log; never in the note (PL-124 slice 5).
            reasons: ['Tailspin ERP: The ERP answered 400: salesStatus must be sellable or blocked'],
        });
    });

    it('a removal that leaves one ERP sets its rule back to everything first, and says so', async () => {
        mockRead.mockResolvedValue({ ...OPTIONS, erps: [OPTIONS.erps[0]] });
        mockList.mockResolvedValue([{ sku: 'N1', type: 'simple', salesStatus: 'sellable' }]);

        const result = await applyErpOwnership(project(['demo-erp']), 'erp-integration', deps(), 'remove');

        expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ urls: { 'runtime/erp/erps': 'https://ns.adobeioruntime.net/api/v1/web/erp/erps' } }), [
            { erp: 'tailspin', owns: { mode: 'all' } },
        ]);
        expect(mockSave.mock.invocationCallOrder[0]).toBeLessThan(mockFillEvery.mock.invocationCallOrder[0]);
        // Owning everything, nothing is marked and nothing is unowned.
        expect(mockSetStatus).not.toHaveBeenCalled();
        expect(result).toMatchObject({
            status: 'applied',
            unowned: 0,
            erps: [{ erp: 'demo-erp', owns: { mode: 'all' }, ownsNow: 3 }],
            notes: ['Tailspin ERP owns every product again.'],
        });
    });

    it('makes the products an ERP owns again sellable again, and says how many (blocked stays)', async () => {
        mockRead.mockResolvedValue({ ...OPTIONS, erps: [OPTIONS.erps[0]] });
        mockList.mockResolvedValue([
            { sku: 'J1', type: 'simple', salesStatus: 'discontinued' },
            { sku: 'J2', type: 'simple', salesStatus: 'blocked' },
            { sku: 'N1', type: 'simple', salesStatus: 'discontinued' },
            { sku: 'GONE', type: 'simple', salesStatus: 'sellable' },
        ]);

        const result = await applyErpOwnership(project(['demo-erp']), 'erp-integration', deps(), 'remove');

        // Owning everything: J1 and N1 come back; J2 is the ERP user's own decision; GONE is not in Commerce.
        const changes = mockSetStatus.mock.calls.map((call) => [call[2], call[3]]);
        expect(changes).toStrictEqual([['J1', 'sellable'], ['N1', 'sellable'], ['GONE', 'discontinued']]);
        expect(result).toMatchObject({
            status: 'applied',
            erps: [{ erp: 'demo-erp', discontinued: 1, restored: 2 }],
            notes: ['Tailspin ERP owns every product again.', 'Tailspin ERP: 2 products are sellable again.'],
        });
    });

    it('a refusal while restoring names what is left on both sides', async () => {
        mockRead.mockResolvedValue({ ...OPTIONS, erps: [OPTIONS.erps[0]] });
        mockList.mockResolvedValue([
            { sku: 'J1', type: 'simple', salesStatus: 'discontinued' },
            { sku: 'GONE', type: 'simple', salesStatus: 'sellable' },
        ]);
        mockSetStatus.mockRejectedValueOnce(new Error('The ERP answered 500'));

        const result = await applyErpOwnership(project(['demo-erp']), 'erp-integration', deps(), 'remove');

        expect(result).toMatchObject({
            erps: [{ erp: 'demo-erp', discontinued: 0, restored: 0, note: 'Tailspin ERP: 1 product it no longer owns could not be marked discontinued and 1 product it owns again could not be made sellable.' }],
        });
    });

    it('an ERP owning everything in an empty store is told nothing', async () => {
        mockRead.mockResolvedValue({ ...OPTIONS, products: [], erps: [{ erp: 'tailspin', name: 'Tailspin ERP', owns: { mode: 'all' } }] });

        const result = await applyErpOwnership(project(['demo-erp']), 'erp-integration', deps(), 'load');

        expect(result).toMatchObject({ status: 'applied', unowned: 0, notes: [] });
    });

    it('any other moment leaves a single ERP\'s rule alone', async () => {
        mockRead.mockResolvedValue({ ...OPTIONS, erps: [OPTIONS.erps[0]] });

        await applyErpOwnership(project(['demo-erp']), 'erp-integration', deps(), 'settings');

        expect(mockSave).not.toHaveBeenCalled();
    });

    it('a per-website rule naming a website Commerce no longer has is said by name', async () => {
        mockRead.mockResolvedValue({
            ...OPTIONS,
            erps: [
                { erp: 'tailspin', name: 'Tailspin ERP', owns: { mode: 'websites', websites: ['tailspin', 'old_site'] } },
                { erp: 'harbor', name: 'Harbor ERP', owns: { mode: 'websites', websites: ['gone'] } },
            ],
        });

        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'load');

        expect(result).toMatchObject({
            status: 'applied',
            notes: expect.arrayContaining([
                "Tailspin ERP's rule names website old_site, which Commerce no longer has.",
                "Harbor ERP's rule names website gone, which Commerce no longer has, so it owns nothing.",
                'Harbor ERP owns no products: no Commerce product is sold on gone.',
            ]),
        });
    });

    it('a store that could not be read is a failed outcome with the reason, and nothing runs', async () => {
        mockRead.mockResolvedValue({ refusal: 'No Commerce credential on this project.', shown: 'This project has no Commerce store address.' });

        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'add');

        expect(result).toStrictEqual({
            status: 'failed',
            detail: 'This project has no Commerce store address.',
            reason: 'No Commerce credential on this project.',
        });
        expect(mockFillEvery).not.toHaveBeenCalled();
    });
});

// Tailspin, 2026-10-22: adding Accuform left Tailspin ERP on a rule nobody set
// (erp_owner=tailspin), it owned 0, and the add's pass marked its products discontinued. An add
// never asks to take an existing ERP's whole catalogue away, so the pass refuses that and says so.
describe('applyErpOwnership — an add never empties an ERP it did not change', () => {
    const NOBODY_TAGGED: ErpOwnershipOptions = {
        ...OPTIONS,
        products: [
            { sku: 'J1', websiteCodes: ['tailspin'], attributes: {} },
            { sku: 'J2', websiteCodes: ['tailspin'], attributes: {} },
        ],
    };
    const HELD = [
        { sku: 'J1', type: 'simple', salesStatus: 'sellable' },
        { sku: 'J2', type: 'simple', salesStatus: 'sellable' },
    ];

    beforeEach(() => {
        mockRead.mockResolvedValue(NOBODY_TAGGED);
        mockList.mockImplementation(async (urls: Record<string, string>) =>
            urls['runtime/demo-erp/products'].startsWith('https://a.') ? HELD : [],
        );
    });

    it('marks nothing discontinued in an ERP that would lose every product it holds, and says why', async () => {
        const result = await applyErpOwnership(project(), 'erp-integration', deps(), 'add');

        expect(mockSetStatus).not.toHaveBeenCalled();
        if (result.status !== 'applied') throw new Error('not applied');
        expect(result.erps[0]).toMatchObject({ erp: 'demo-erp', ownsNow: 0, discontinued: 0 });
        expect(result.notes).toContain(
            "Tailspin ERP's rule now gives it none of the 2 products it holds, so none were marked discontinued: " +
                'an add does not take an existing ERP\'s products away. Check its rule in the ERP settings.',
        );
    });

    it('CONTROL: a rule the SC changed in Settings still marks them', async () => {
        await applyErpOwnership(project(), 'erp-integration', deps(), 'settings');

        expect(mockSetStatus.mock.calls.map((call) => call[2])).toStrictEqual(['J1', 'J2']);
    });
});
