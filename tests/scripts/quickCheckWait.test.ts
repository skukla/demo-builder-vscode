/**
 * What `quick_check` does when another jest run is going (reflect proposal R-123): wait for it to
 * end, up to a limit. The clock and the sleep are handed in, so nothing here waits for real.
 */

import { CouldNotRun } from '../../scripts/lib/quickCheck';
import { waitForJest } from '../../scripts/lib/quickCheckWait';

/** A clock that moves only when the wait sleeps. */
function clock() {
    let time = 0;
    const slept: number[] = [];
    return {
        now: () => time,
        sleep: async (ms: number) => {
            slept.push(ms);
            time += ms;
        },
        slept,
    };
}

describe('waitForJest', () => {
    const HELD = 'Blocked: 1 jest run is already in flight.\npid 900001, started today.';

    it('goes on at once, and says nothing, when no run holds jest', async () => {
        const said: string[] = [];
        const time = clock();

        await waitForJest(() => undefined, {
            limitMs: 1000,
            pollMs: 100,
            ...time,
            say: (s) => said.push(s),
        });

        expect([said, time.slept]).toStrictEqual([[], []]);
    });

    it('waits while a run holds jest, names it once, and goes on when it ends', async () => {
        const answers = [HELD, HELD, HELD, undefined];
        const said: string[] = [];
        const time = clock();

        await waitForJest(() => answers.shift(), {
            limitMs: 1000,
            pollMs: 100,
            ...time,
            say: (s) => said.push(s),
        });

        expect(time.slept).toStrictEqual([100, 100, 100]);
        expect(said).toStrictEqual([
            expect.stringMatching(/^Waiting up to 1 s for another jest run[^]*pid 900001/),
        ]);
    });

    it('stops past the limit, never sleeping beyond it, and names the run that held jest', async () => {
        const time = clock();
        let error: unknown;

        await waitForJest(() => HELD, {
            limitMs: 2500,
            pollMs: 1000,
            ...time,
            say: () => undefined,
        }).catch((e) => {
            error = e;
        });

        expect(error).toBeInstanceOf(CouldNotRun);
        expect((error as Error).message).toMatch(
            /^Waited 3 s for another jest run to end[^]*pid 900001/
        );
        expect(time.slept).toStrictEqual([1000, 1000, 500]);
    });
});
