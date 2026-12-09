/**
 * What a clearing tells a datapack's removal is leaving (DI-24): every id its plan deletes, less what
 * another listed pack's record lists, since that pack's own removal may keep it (review 3 F1).
 */

import { CATALOG_KIND, COMPANY_KIND, CUSTOMER_GROUP_KIND, CUSTOMER_KIND } from '@/features/data-installer/services/demoBuilderEngine/b2bKeys';
import { CART_RULE_KIND } from '@/features/data-installer/services/demoBuilderEngine/cartRulesKind';
import { CATEGORY_KIND } from '@/features/data-installer/services/demoBuilderEngine/categoriesKind';
import type { InstallRecord } from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { type WipePlan, alsoLeavingOf } from '@/features/data-installer/services/demoDataWipe/wipePlan';
import { PROJECT_RECORDS } from './wipe.testUtils';

const PLAN: Pick<WipePlan, 'deleteSkus' | 'customerIds' | 'companyIds' | 'groups' | 'categoryIds' | 'ruleIds'> = {
    deleteSkus: ['ZZ-1', 'ZZ-2'],
    customerIds: ['64', '65'],
    companyIds: ['28', '29'],
    groups: [
        { groupId: 25, groupName: 'Gold', catalog: { id: 20, name: 'Gold' }, needs: [] },
        { groupId: 26, groupName: 'Plain', needs: [] },
    ],
    categoryIds: ['41', '42'],
    ruleIds: ['7', '8'],
};

it('lists every id the plan deletes, by kind, when no other pack is listed', () => {
    expect(alsoLeavingOf(PLAN)).toStrictEqual({
        skus: ['ZZ-1', 'ZZ-2'],
        customers: ['64', '65'],
        companies: ['28', '29'],
        sharedCatalogs: ['20'],
        customerGroups: ['25', '26'],
        categories: ['41', '42'],
        cartRules: ['7', '8'],
    });
});

it("leaves out what another listed pack's record lists, but never its products", () => {
    const other: InstallRecord = {
        ...PROJECT_RECORDS[0],
        created: [
            { kind: 'products', id: 'ZZ-2' },
            { kind: CUSTOMER_KIND, id: '65' },
            { kind: COMPANY_KIND, id: '29' },
            { kind: CATALOG_KIND, id: '20' },
            { kind: CUSTOMER_GROUP_KIND, id: '25' },
            { kind: CATEGORY_KIND, id: '42' },
            { kind: CART_RULE_KIND, id: '8' },
        ],
    };

    expect(alsoLeavingOf(PLAN, [other])).toStrictEqual({
        skus: ['ZZ-1', 'ZZ-2'],
        customers: ['64'],
        companies: ['28'],
        sharedCatalogs: [],
        customerGroups: ['26'],
        categories: ['41'],
        cartRules: ['7'],
    });
});
