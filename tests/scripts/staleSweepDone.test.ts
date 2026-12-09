/**
 * `scripts/lib/staleSweepDone.js`: when the stale re-measure may record its date.
 * The sweep calls it at the end of a `--stale` run (`scripts/mutationSweep.mjs`).
 */
import { staleSweepDone } from '../../scripts/lib/staleSweepDone';

const done = { reached: 406, queued: 406, measured: 400, failed: 0, timedOut: 0 };

describe('staleSweepDone', () => {
    it('is done when every queued module was reached and none was left stale', () => {
        expect(staleSweepDone(done)).toBe(true);
    });

    it('is not done when the run stopped at its budget before the end of the queue', () => {
        expect(staleSweepDone({ ...done, reached: 95, measured: 95 })).toBe(false);
    });

    it('is not done when a module failed, since it is still stale', () => {
        expect(staleSweepDone({ ...done, failed: 1 })).toBe(false);
    });

    it('is not done when a module ran out of time, since it is still stale', () => {
        expect(staleSweepDone({ ...done, timedOut: 1 })).toBe(false);
    });

    it('is not done when nothing was measured from a queue that had work', () => {
        expect(staleSweepDone({ ...done, measured: 0 })).toBe(false);
    });

    it('is done when the queue was already empty', () => {
        expect(staleSweepDone({ reached: 0, queued: 0, measured: 0, failed: 0, timedOut: 0 })).toBe(true);
    });
});
