/**
 * useConfigureFieldRow — the field row and the collaborators it is wired to.
 *
 * The hooks it composes each own a request to the extension and have their own
 * suites; here they are doubles, because what this hook decides is HOW they are
 * called (which org, which configs, which saved secrets) and what reaches the row. So the tests assert the ARGUMENTS each double
 * received and the props on the element `renderFieldRow` returns — the row is
 * inspected as an element, not rendered, so no Spectrum preamble is needed.
 */

import { plain } from '@/core/utils/plainText';
import { renderHook } from '@testing-library/react';
import type { ReactElement } from 'react';
import { StoreConfigFieldRow } from '@/features/components/ui/components/StoreConfigFieldRow';
import { useAutoStoreDetect } from '@/features/components/ui/hooks/useAutoStoreDetect';
import type { ServiceGroup, UniqueField } from '@/features/dashboard/ui/configure/configureTypes';
import {
    useConfigureFieldRow,
    type UseConfigureFieldRowProps,
} from '@/features/dashboard/ui/configure/hooks/useConfigureFieldRow';
import { createMockProject } from '../../../../../helpers/projectFake';

const mockFetchStores = jest.fn();
const mockForceFetch = jest.fn();
const mockIsStoreGroup = jest.fn(() => false);
const mockWebsiteItems = jest.fn(() => []);
const mockGroupItems = jest.fn(() => []);
const mockViewItems = jest.fn(() => []);

jest.mock('@/features/components/ui/hooks/useStoreDiscovery', () => ({
    useStoreDiscovery: () => ({
        isFetching: true,
        fetchError: 'unreachable',
        hasStoreData: false,
        fetchStores: mockFetchStores,
        getWebsiteItems: mockWebsiteItems,
        getStoreGroupItems: mockGroupItems,
        getStoreViewItems: mockViewItems,
        isStoreGroup: mockIsStoreGroup,
    }),
}));
jest.mock('@/features/components/ui/hooks/useAutoStoreDetect', () => ({
    useAutoStoreDetect: jest.fn(() => ({
        autoDetectKey: 'k-1',
        accsEndpoint: 'https://na1.api.commerce.adobe.com/tenant/graphql',
        forceFetch: mockForceFetch,
    })),
}));

const urlField: UniqueField = {
    key: 'ADOBE_COMMERCE_URL',
    label: 'Commerce URL',
    type: 'url',
    required: true,
    componentIds: ['headless'],
};

const plainGroup: ServiceGroup = { id: 'adobe-commerce', label: 'Commerce', fields: [urlField] };

const SECRET_FLAGS = { backend: { ADMIN_PASSWORD: true } };
const CONFIGS = { headless: { ADOBE_COMMERCE_URL: 'https://example.com' } };
const ERRORS = { ADOBE_COMMERCE_URL: plain('Please enter a valid URL') };
const TOUCHED = new Set<string>(['ADOBE_COMMERCE_URL']);
const getFieldValue = jest.fn(() => 'https://example.com');
const updateField = jest.fn();
const normalizeUrlField = jest.fn();

function propsWith(overrides: Partial<UseConfigureFieldRowProps> = {}): UseConfigureFieldRowProps {
    return {
        project: createMockProject({ adobe: { organization: 'org-1@AdobeOrg' } }),
        componentConfigs: CONFIGS,
        componentSecretFlags: SECRET_FLAGS,
        getFieldValue,
        updateField,
        validationErrors: ERRORS,
        touchedFields: TOUCHED,
        normalizeUrlField,
        ...overrides,
    };
}

function render(overrides: Partial<UseConfigureFieldRowProps> = {}) {
    return renderHook((p: UseConfigureFieldRowProps) => useConfigureFieldRow(p), {
        initialProps: propsWith(overrides),
    });
}

describe('useConfigureFieldRow', () => {
    beforeEach(() => jest.clearAllMocks());

    it('runs store detection against the saved configs, the project org and its saved secrets', () => {
        render();

        expect(useAutoStoreDetect).toHaveBeenCalledWith({
            configs: CONFIGS,
            orgId: 'org-1@AdobeOrg',
            fetchStores: mockFetchStores,
            hasStoreData: false,
            isFetching: true,
            secretFlags: SECRET_FLAGS,
        });
    });

    // ConfigureScreen-store-discovery pins the same thing, but this hook's own mutation run
    // counts only useConfigureFieldRow*.test.* suites.
    it('runs store detection with no org for a project not signed in to Adobe', () => {
        render({ project: createMockProject({ adobe: undefined }) });

        expect(useAutoStoreDetect).toHaveBeenCalledWith(
            expect.objectContaining({ orgId: undefined }),
        );
    });

    it('returns the detection key as the Business Structure signal', () => {
        const { result } = render();

        expect(result.current.autoDetectKey).toBe('k-1');
    });

    it('renders a store-config row carrying everything the row needs', () => {
        const { result } = render();

        const row = result.current.renderFieldRow(urlField, plainGroup) as ReactElement;

        expect(row.type).toBe(StoreConfigFieldRow);
        expect(row.props).toStrictEqual({
            field: urlField,
            group: plainGroup,
            secretFlags: SECRET_FLAGS,
            autoDetectKey: 'k-1',
            isFetching: true,
            hasStoreData: false,
            fetchError: 'unreachable',
            isStoreGroup: mockIsStoreGroup,
            getFieldValue,
            updateField,
            validationErrors: ERRORS,
            touchedFields: TOUCHED,
            normalizeUrlField,
            getWebsiteItems: mockWebsiteItems,
            getStoreGroupItems: mockGroupItems,
            getStoreViewItems: mockViewItems,
            onRefresh: mockForceFetch,
            // The store-view product check asks here (EDS-46).
            accsEndpoint: 'https://na1.api.commerce.adobe.com/tenant/graphql',
        });
    });

    it('renders the row from the latest validation errors, not the first', () => {
        const { result, rerender } = render();
        const fixed = { ADOBE_COMMERCE_URL: plain('Enter the store URL') };

        rerender(propsWith({ validationErrors: fixed }));

        const row = result.current.renderFieldRow(urlField, plainGroup) as ReactElement;
        expect(row.props).toHaveProperty('validationErrors', fixed);
    });
});
