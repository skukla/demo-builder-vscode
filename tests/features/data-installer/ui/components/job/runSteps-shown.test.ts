/**
 * The run window's stop line (PL-124 slice 2a): a stop the engine wrote in its own plain words is
 * shown as they are; a raw reason is translated, and reads the fixed sentence when unknown (slice 5).
 */

import { plain } from '@/core/utils/plainText';
import { endedSteps } from '@/features/data-installer/ui/components/job/runSteps';
import type { ImportJobRecord } from '@/features/data-installer/types';

const ENDED: ImportJobRecord = {
    activationId: 'a-1',
    datapackName: 'tailspin',
    version: '1',
    commerceInstance: 'inst',
    dataTypes: ['products'],
    startedAt: '2026-11-30T00:00:00.000Z',
    outcome: 'error',
    perType: { products: 'error' },
    stoppedAt: 'products',
    reason: 'raw: ENOENT /x/y.json',
};

const said = (record: ImportJobRecord): string => JSON.stringify(endedSteps(record, 'Tailspin'));

describe('endedSteps: why an install stopped', () => {
    it("shows the engine's own plain words for a stop, not the raw reason", () => {
        const shown = plain('Choose the website and store view to install into first.');

        const steps = said({ ...ENDED, shown });

        expect(steps).toContain(shown);
        expect(steps).not.toContain('ENOENT');
    });

    // PL-124 slice 5 (DI-26's second half): the translator no longer passes text it does not know
    // through, so a raw reason with no plain words of its own reads the fixed sentence.
    it('CONTROL: with no plain words of its own, a raw reason reads the fixed sentence, never the raw text', () => {
        expect(said(ENDED)).toContain("Demo Builder couldn't tell what went wrong.");
        expect(said(ENDED)).not.toContain('ENOENT');
    });
});
