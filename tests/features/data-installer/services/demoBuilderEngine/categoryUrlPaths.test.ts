/**
 * DI-9: a record made before url paths were saved hashed each store copy with the category's url key.
 * `storeCopyFingerprint` takes such a copy as the record's, for every kind that names a category, and
 * still sees a real edit. The rows are the pack forms `ruleConditions.ts` and `b2bStoreCopies.ts`
 * write.
 */

import { CATALOG_CATEGORIES_KIND } from '@/features/data-installer/services/demoBuilderEngine/b2bKeys';
import { storeCopyFingerprint } from '@/features/data-installer/services/demoBuilderEngine/categoryUrlPaths';
import { fingerprintRow } from '@/features/data-installer/services/demoBuilderEngine/fingerprint';

const rule = (value: string) => ({
    rule: {
        name: 'Racks',
        condition: {
            condition_type: 'Magento\\SalesRule\\Model\\Rule\\Condition\\Combine',
            conditions: [{ condition_type: 'Magento\\SalesRule\\Model\\Rule\\Condition\\Product', attribute_name: 'category_ids', value }],
        },
    },
});

describe('storeCopyFingerprint', () => {
    it('takes a cart rule hashed with the url key as the record', () => {
        const recorded = fingerprintRow(rule('racks,cables'));

        expect(storeCopyFingerprint('cart_rules', recorded, rule('products/racks/racks,cables'))).toBe(recorded);
    });

    it("takes a shared catalog's category pair hashed with the url key as the record", () => {
        const recorded = fingerprintRow({ catalog: 'Partners', member: 'racks' });

        expect(storeCopyFingerprint(CATALOG_CATEGORIES_KIND, recorded, { catalog: 'Partners', member: '/racks' })).toBe(recorded);
    });

    it('CONTROL: still sees a copy edited since the record', () => {
        const recorded = fingerprintRow(rule('racks,cables'));
        const edited = rule('products/racks/racks,lights');

        expect(storeCopyFingerprint('cart_rules', recorded, edited)).toBe(fingerprintRow(edited));
    });

    it("leaves a SKU's slash alone: a kind that names no category is hashed as it is", () => {
        const recorded = fingerprintRow({ catalog: 'Partners', member: 'cable' });
        const copy = { catalog: 'Partners', member: 'OutdoorPatchCable/cable' };

        expect(storeCopyFingerprint('b2b_shared_catalog_products', recorded, copy)).toBe(fingerprintRow(copy));
    });
});
