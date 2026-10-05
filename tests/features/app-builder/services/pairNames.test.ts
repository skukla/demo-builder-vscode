import {
    pairNameInputs,
    pairNames,
    pairedSystemOf,
    systemWordOf,
    withSystemWord,
} from '@/features/app-builder/services/pairNames';
import { getAppBuilderComponentCatalog } from '@/features/components/services/appBuilderComponentCatalogLoader';

describe('pairNames — one typed name, two names', () => {
    it.each([
        ['Tailspin ERP Integration', 'Tailspin'],
        ['Tailspin Integration ERP', 'Tailspin'],
        ['Tailspin', 'Tailspin'],
        ['  Tailspin   erp  ', 'Tailspin'],
        ['Tailspin integration', 'Tailspin'],
        ['Multi-ERP Integration', 'Multi-ERP'],
    ])('%p → "%s Integration" and "%s ERP"', (typed, base) => {
        expect(pairNames(typed, 'ERP')).toEqual({ integration: `${base} Integration`, system: `${base} ERP` });
    });

    it.each([[undefined], [''], ['   '], ['ERP Integration'], ['Integration'], ['ERP']])(
        '%p gives the defaults',
        (typed) => {
            expect(pairNames(typed, 'ERP')).toEqual({ integration: 'Acme Integration', system: 'Acme ERP' });
        },
    );

    it('does not strip the system word from inside a word', () => {
        expect(pairNames('Enterprise', 'ERP').system).toBe('Enterprise ERP');
    });
});

describe('withSystemWord — a system added on its own', () => {
    it.each([
        ['Accuform', 'Accuform ERP'],
        ['Accuform erp', 'Accuform ERP'],
        ['Accuform ERP', 'Accuform ERP'],
        ['ERP', 'ERP'],
        ['', ''],
        ['  ', ''],
    ])('%p → %p', (typed, expected) => {
        expect(withSystemWord(typed, 'ERP')).toBe(expected);
    });
});

describe('pairNameInputs — against the real catalog', () => {
    const catalog = getAppBuilderComponentCatalog();
    const integration = catalog.find((entry) => entry.id === 'erp-integration');
    const system = catalog.find((entry) => entry.id === 'demo-erp');

    it('pairs the ERP integration with the demo ERP', () => {
        expect(integration && pairedSystemOf(integration, catalog)?.id).toBe('demo-erp');
        expect(system && systemWordOf(system)).toBe('ERP');
    });

    it('records both names under the inputs each side deploys from', () => {
        expect(pairNameInputs(integration!, catalog, 'Tailspin ERP Integration')).toEqual({
            INTEGRATION_DISPLAY_NAME: 'Tailspin Integration',
            ERP_DISPLAY_NAME: 'Tailspin ERP',
        });
    });

    it('is undefined for an entry that brings no named system', () => {
        expect(pairNameInputs(system!, catalog, 'x')).toBeUndefined();
    });
});
