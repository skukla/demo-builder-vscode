/**
 * The Activity tab's line for one of Demo Builder's runs, read back from the log (PL-124 slice 5,
 * review F2/F3): the plain words the log stored are kept as they were written, entries from before
 * slice 5 included, so the translator never turns its own earlier sentences into the fixed one.
 */

import { engineActivityRows } from '@/features/data-installer/services/engineHistory';
import type { EngineActivityEntry } from '@/features/data-installer/services/engineActivityLog';

function entry(overrides: Partial<EngineActivityEntry>): EngineActivityEntry {
    return {
        format: 1,
        activationId: 'demo-builder-1',
        pack: { name: 'tailspin', version: '1' },
        operation: 'import',
        dataTypes: ['products'],
        outcome: 'failed',
        startedAt: '2026-11-30T10:00:00.000Z',
        finishedAt: '2026-11-30T10:05:00.000Z',
        ...overrides,
    };
}

describe('engineActivityRows: the Activity line', () => {
    it('keeps a stored line the translator wrote before slice 5, word for word', () => {
        const [row] = engineActivityRows(
            [
                entry({
                    detail: 'Commerce answered 400 for V1/products: {}',
                    shown: "Commerce didn't accept it.",
                }),
            ],
            undefined,
            {}
        );

        expect(row.shown).toBe("Commerce didn't accept it.");
        expect(row.detail).toBe('Commerce answered 400 for V1/products: {}');
    });

    it("keeps a run that worked's stored lines", () => {
        const [row] = engineActivityRows(
            [entry({ outcome: 'success', shown: 'Kept 1 item changed in the Admin.' })],
            undefined,
            {}
        );

        expect(row.shown).toBe('Kept 1 item changed in the Admin.');
    });

    it('CONTROL: an entry with no stored line has none, and its raw detail is left for the screen to translate', () => {
        const [row] = engineActivityRows(
            [entry({ detail: 'ENOENT: no such file, open /x/y.json' })],
            undefined,
            {}
        );

        expect(row.shown).toBeUndefined();
        expect(row.detail).toBe('ENOENT: no such file, open /x/y.json');
    });
});
