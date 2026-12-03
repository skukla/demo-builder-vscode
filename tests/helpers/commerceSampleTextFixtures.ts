/**
 * Attribute rows holding an API reference's sample text, "string", copied from the packs Demo Builder's
 * library held until 2026-12-03 (DI-32): Carvello's `winter_tire`, Grocery's `grocery_gluten_free` and
 * Health and Beauty's `giftcard_amounts`, field for field. The library's copies are corrected; saved
 * packs, zip files and installed stores can still hold these.
 */

import type { AttributeRow } from '@/features/data-installer/services/demoBuilderEngine/attributesKind';

const SAMPLE_OPTIONS = [
    {
        label: 'string',
        value: 'string',
        sort_order: 0,
        is_default: true,
        store_labels: [{ store_id: 0, label: 'string' }],
    },
];

/** Carvello's yes/no attribute: one option, "string", and `is_unique` "string". */
export const WINTER_TIRE: AttributeRow = {
    attribute: {
        is_html_allowed_on_front: true,
        used_for_sort_by: '0',
        is_filterable: true,
        is_filterable_in_search: true,
        position: 0,
        is_searchable: '1',
        is_visible_in_advanced_search: '0',
        is_comparable: true,
        is_used_for_promo_rules: true,
        is_visible_on_front: false,
        used_in_product_listing: '0',
        attribute_code: 'winter_tire',
        frontend_input: 'boolean',
        is_required: false,
        options: SAMPLE_OPTIONS,
        default_frontend_label: 'Winter Tire?',
        is_unique: 'string',
    },
};

/** The same attribute as the library holds it since 2026-12-03, and as the Data Installer always did. */
export const WINTER_TIRE_CORRECTED: AttributeRow = {
    attribute: {
        ...WINTER_TIRE.attribute,
        options: [
            { label: 'Yes', value: 'Yes' },
            { label: 'No', value: 'No' },
        ],
        is_unique: '0',
    },
};

/** Grocery's yes/no attribute: seven of its flags say "string". */
export const GLUTEN_FREE: AttributeRow = {
    attribute: {
        is_html_allowed_on_front: true,
        used_for_sort_by: true,
        is_filterable: true,
        is_filterable_in_search: true,
        position: 1,
        is_searchable: 'string',
        is_visible_in_advanced_search: 'string',
        is_comparable: 'string',
        is_used_for_promo_rules: 'string',
        is_visible_on_front: 'string',
        used_in_product_listing: 'string',
        attribute_code: 'grocery_gluten_free',
        frontend_input: 'boolean',
        is_required: false,
        options: SAMPLE_OPTIONS,
        default_frontend_label: 'Gluten Free',
        is_unique: 'string',
    },
};

/** Health and Beauty's row for Commerce's own gift card attribute: its input type is "string" too. */
export const GIFTCARD_AMOUNTS_ROW: AttributeRow = {
    attribute: {
        ...GLUTEN_FREE.attribute,
        position: 0,
        attribute_code: 'giftcard_amounts',
        frontend_input: 'string',
        default_frontend_label: 'string',
    },
};
