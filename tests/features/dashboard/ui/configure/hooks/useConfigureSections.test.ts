/**
 * useConfigureSections — the sections, global validation, the rail and canSave.
 *
 * No mocks: `validateServiceGroups`, `buildConfigureSections` and
 * `toStepRailTabs` are pure, and the invariants this hook carries (an error in a
 * HIDDEN section still blocks Save and marks its tab) are only proven by running
 * the real ones.
 */

import { act, renderHook } from '@testing-library/react';
import type { ServiceGroup, UniqueField } from '@/features/dashboard/ui/configure/configureTypes';
import {
    useConfigureSections,
    type UseConfigureSectionsProps,
} from '@/features/dashboard/ui/configure/hooks/useConfigureSections';

const catalogKey: UniqueField = {
    key: 'ADOBE_CATALOG_API_KEY',
    label: 'Catalog API Key',
    type: 'text',
    required: true,
    componentIds: ['catalog-service'],
};

const GROUPS: ServiceGroup[] = [
    { id: 'api-mesh', label: 'API Mesh', fields: [] },
    { id: 'catalog-service', label: 'Catalog Service', fields: [catalogKey] },
];

const filled = (): string => 'key-123';
const empty = (): undefined => undefined;
const complete = (): boolean => true;
const noneStored = (): boolean => false;
const allStored = (): boolean => true;

function render(overrides: Partial<UseConfigureSectionsProps> = {}) {
    const props: UseConfigureSectionsProps = {
        serviceGroups: GROUPS,
        getValueFromConfigs: filled,
        isStoredSecret: noneStored,
        isFieldComplete: complete,
        isEds: false,
        ...overrides,
    };
    return renderHook(() => useConfigureSections(props));
}

describe('useConfigureSections', () => {
    it('opens on the first section', () => {
        const { result } = render();

        expect(result.current.activeSection?.id).toBe('api-mesh');
        expect(result.current.railTabs).toStrictEqual([
            { id: 'api-mesh', title: 'API Mesh', status: 'current', hasError: false },
            { id: 'catalog-service', title: 'Catalog Service', status: 'done', hasError: false },
        ]);
    });

    it('allows Save when nothing anywhere is invalid', () => {
        const { result } = render();

        expect(result.current.validationErrors).toStrictEqual({});
        expect(result.current.canSave).toBe(true);
    });

    it('blocks Save for an error in a section that is not on screen, and marks its tab', () => {
        const { result } = render({ getValueFromConfigs: empty });

        expect(result.current.activeSection?.id).toBe('api-mesh');
        expect(result.current.validationErrors).toStrictEqual({
            ADOBE_CATALOG_API_KEY: 'Catalog API Key is required',
        });
        expect(result.current.canSave).toBe(false);
        expect(result.current.railTabs[1]).toMatchObject({ id: 'catalog-service', hasError: true });
    });

    it('allows Save when the empty required field is a secret the project already holds (PL-76)', () => {
        // The field shows "Saved — type to replace" and no error; Save used to stay
        // disabled anyway, with nothing on screen to say why.
        const { result } = render({ getValueFromConfigs: empty, isStoredSecret: allStored });

        expect(result.current.validationErrors).toStrictEqual({});
        expect(result.current.canSave).toBe(true);
    });

    it('has no section, and nothing to save, for a project with nothing to configure', () => {
        const { result } = render({ serviceGroups: [] });

        expect(result.current.activeSection).toBeUndefined();
        expect(result.current.railTabs).toStrictEqual([]);
        expect(result.current.canSave).toBe(false);
    });

    it('switches the active section and the rail together', () => {
        const { result } = render();

        act(() => result.current.setActiveSectionId('catalog-service'));

        expect(result.current.activeSection?.id).toBe('catalog-service');
        expect(result.current.railTabs.map((tab) => tab.status)).toStrictEqual(['done', 'current']);
    });

    it('falls back to the first section when the stored id no longer exists', () => {
        const { result } = render();

        act(() => result.current.setActiveSectionId('gone'));

        expect(result.current.activeSection?.id).toBe('api-mesh');
    });

    it('opens on the section it is handed, as a redraw after an outside save does (AI-101)', () => {
        const { result } = render({ initialSectionId: 'catalog-service' });

        expect(result.current.activeSection?.id).toBe('catalog-service');
    });

    it('opens on the first section when the section it is handed no longer exists', () => {
        const { result } = render({ initialSectionId: 'gone' });

        expect(result.current.activeSection?.id).toBe('api-mesh');
    });

    it('reports each section the SC chooses, so a redraw can reopen it', () => {
        const onSectionChange = jest.fn();
        const { result } = render({ onSectionChange });

        act(() => result.current.setActiveSectionId('catalog-service'));

        expect(onSectionChange).toHaveBeenCalledTimes(1);
        expect(onSectionChange).toHaveBeenCalledWith('catalog-service');
    });

    it('adds the Storefront section for an EDS project', () => {
        const { result } = render({ isEds: true });

        expect(result.current.railTabs.map((tab) => tab.id)).toStrictEqual([
            'api-mesh',
            'catalog-service',
            'storefront',
        ]);
    });
});
