/**
 * datapackProgressLine — the one line an agent's chat and the background notification read.
 *
 * Walk F161 (owner, 2026-11-16): an uninstall says what it does now and how far, as its window does.
 * Its data types stay pending until it ends, so the line said only "Uninstalling the datapack".
 *
 * Named `importJobWatch-progressLine` (was `datapackProgressLine.test.ts`, 2026-12-05) so the
 * mutation run of `importJobWatch.ts` finds it by the mirror convention.
 */

import { datapackProgressLine } from '@/features/data-installer/handlers/importJobWatch';
import type { ImportJobRecord } from '@/features/data-installer/types';

const UNINSTALL: ImportJobRecord = {
    activationId: 'demo-builder-1',
    datapackName: 'luma',
    version: 'main',
    operation: 'reset',
    commerceInstance: 'instance',
    dataTypes: ['products', 'categories'],
    startedAt: '2026-11-16T17:00:00.000Z',
    outcome: 'watching',
    perType: { products: 'pending', categories: 'pending' },
};

describe('datapackProgressLine, for an uninstall', () => {
    it('says it is preparing to uninstall', () => {
        expect(datapackProgressLine({ ...UNINSTALL, detail: 'Preparing to uninstall' })).toBe(
            'Uninstalling the datapack: Preparing to uninstall'
        );
    });

    it('names the data type it takes out and that type’s count', () => {
        expect(datapackProgressLine({ ...UNINSTALL, detail: '1,200 of 2,046 products' })).toBe(
            'Uninstalling the datapack: Uninstalling Products, 1,200 of 2,046'
        );
    });
});

describe('datapackProgressLine, for an install', () => {
    it("says the step, then the step's own detail before any type is named", () => {
        expect(datapackProgressLine({ ...UNINSTALL, operation: 'import', perType: {} })).toBe(
            'Installing the datapack: Checking for conflicts'
        );
    });
});
