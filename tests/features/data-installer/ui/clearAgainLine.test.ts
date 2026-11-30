/**
 * The line a Clear the store refused ends on: what came out, what did not, and what to do, as the SC
 * reads it (owner, 2026-11-29). The handlers' suites hold it with one and with two datapacks.
 */

import { clearAgainLine } from '@/features/data-installer/ui/clearDemoDataWords';

describe('clearAgainLine', () => {
    it('says only that the demo data was not cleared when no datapack came out first', () => {
        expect(clearAgainLine([])).toBe("The demo data wasn't cleared. Clear it again to finish.");
    });

    it('names the one datapack that came out', () => {
        expect(clearAgainLine(['Bodea'])).toBe("Bodea was uninstalled, but the rest of the demo data wasn't cleared. Clear it again to finish.");
    });

    it('names every datapack that came out', () => {
        expect(clearAgainLine(['Bodea', 'Carvello', 'CitiSignal'])).toBe(
            "Bodea, Carvello and CitiSignal were uninstalled, but the rest of the demo data wasn't cleared. Clear it again to finish.",
        );
    });
});
