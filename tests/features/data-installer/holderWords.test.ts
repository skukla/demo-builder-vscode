/**
 * The words of the question about what keeps part of a datapack in the store (DI-40): each thing by kind and
 * name, with what goes with it and where it is.
 */

import { holderLine, holdersLead } from '@/features/data-installer/holderWords';
import type { RemovalHolder } from '@/features/data-installer/removalChanges';

it.each<[RemovalHolder, string]>([
    [
        { kind: 'b2b_companies', name: 'Acme Industrial', others: 3 },
        'Company: Acme Industrial (3 customers)',
    ],
    [{ kind: 'b2b_companies', name: 'Solo', others: 1 }, 'Company: Solo (1 customer)'],
    [
        { kind: 'products', name: 'Acme Test Rack', where: { kind: 'category', name: 'Racks' } },
        'Product: Acme Test Rack, in the category Racks',
    ],
    [
        { kind: 'products', name: 'Tee', others: 2, where: { kind: 'set', name: 'Top' } },
        'Product: Tee (2 variants), in the attribute set Top',
    ],
    [
        { kind: 'products', name: 'Cap', where: { kind: 'attribute', name: 'material' } },
        'Product: Cap, using the attribute material',
    ],
    [
        {
            kind: 'customers',
            name: 'jo@acme.example',
            where: { kind: 'customer group', name: 'Gold' },
        },
        'Customer: jo@acme.example, in the customer group Gold',
    ],
    [
        {
            kind: 'cart_rules',
            name: 'Spring Sale',
            where: { kind: 'customer group', name: 'Gold' },
        },
        'Cart Rule: Spring Sale, for the customer group Gold',
    ],
    [
        { kind: 'coupons', name: 'SAVE10', where: { kind: 'cart rule', name: 'Ten Off' } },
        'Coupon: SAVE10, in the cart rule Ten Off',
    ],
    [
        { kind: 'categories', name: 'Corner', where: { kind: 'category', name: 'Racks' } },
        'Category: Corner, in the category Racks',
    ],
])('%j', (holder, line) => {
    expect(holderLine(holder)).toBe(line);
});

it('says what they do, and that Remove Everything deletes them, for one and for several', () => {
    expect(holdersLead('Bodea', 1)).toBe(
        'This keeps part of Bodea in Commerce. Remove Everything deletes it too, for good.'
    );
    expect(holdersLead('Bodea', 2)).toBe(
        'These keep part of Bodea in Commerce. Remove Everything deletes them too, for good.'
    );
});
