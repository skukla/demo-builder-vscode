/**
 * `guardableOf` marks a runner's raw `error` as text not yet plain (PL-124 slice 4) and passes
 * everything else through, so the answer a person reads changes only where the rule says.
 */

import { guardableOf } from '@/features/dashboard/handlers/appBuilderComponentOperation';
import type { RunnerResult } from '@/features/app-builder/services/appBuilderComponentRunner';

describe('guardableOf', () => {
    it('drops the error key when the runner gave none, and keeps the rest', () => {
        const result: RunnerResult = { success: true, warnings: ['Prices are still publishing.'] };

        const guarded = guardableOf(result);

        expect(guarded).toEqual({ success: true, warnings: ['Prices are still publishing.'] });
        expect('error' in guarded).toBe(false);
    });

    it('passes a raw error through as it was, with the other fields', () => {
        const result: RunnerResult = { success: false, error: 'Deploy refused by Runtime', detail: 'step 3' };

        expect(guardableOf(result)).toEqual({
            success: false,
            error: 'Deploy refused by Runtime',
            detail: 'step 3',
        });
    });

    it('says a network error as no answer came, the way notYetPlain does', () => {
        const result: RunnerResult = { success: false, error: 'request to Runtime failed: ECONNRESET' };

        expect(guardableOf(result).error).toBe('No answer came in time.');
    });
});
