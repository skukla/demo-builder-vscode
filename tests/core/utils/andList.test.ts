/**
 * andList — a list in words, shared by the twelve sentences that list names.
 */

import { andList } from '@/core/utils/andList';

describe('andList', () => {
    it.each([
        [[], ''],
        [['Tailspin ERP'], 'Tailspin ERP'],
        [['Tailspin ERP', 'Wingtip ERP'], 'Tailspin ERP and Wingtip ERP'],
        // The Reset ERPs confirm read "Tailspin ERP and Wingtip ERP and Test ERP" (2026-10-28).
        [['Tailspin ERP', 'Wingtip ERP', 'Test ERP'], 'Tailspin ERP, Wingtip ERP and Test ERP'],
    ])('lists %j as "%s"', (items, words) => {
        expect(andList(items)).toBe(words);
    });
});
