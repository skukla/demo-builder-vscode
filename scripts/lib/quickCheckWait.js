/**
 * What `scripts/quickCheck.mjs` does when another jest run is going: wait for it to end, up to a
 * limit (reflect proposal R-123).
 *
 * Plain CommonJS so a jest suite and a `.mjs` script can both load it. Declarations:
 * `quickCheckWait.d.ts`.
 */

const { CouldNotRun } = require('./quickCheck');

/**
 * How long a run waits for another jest run, at most. The toolbox stops a repo tool at 15 minutes,
 * and an install may take 5 first (`NPM_CI_TIMEOUT_MS`), so this leaves 5 for the jest runs and the
 * message naming what held jest is printed before the toolbox stops the tool. `mutate` waits once.
 */
const JEST_WAIT_LIMIT_MS = 5 * 60 * 1000;
/** How often it asks again whether that run has ended. */
const JEST_WAIT_POLL_MS = 5 * 1000;

const seconds = (ms) => `${Math.ceil(ms / 1000)} s`;

/**
 * Return once no other jest run is in flight. Asks again every `pollMs` until `limitMs` has passed.
 *
 * @param ask answers undefined when jest is free, else the message naming what holds it
 * @param options.say told once, when the wait starts
 * @throws CouldNotRun past the limit, with the last message naming the run that held jest
 */
async function waitForJest(ask, { limitMs, pollMs, now, sleep, say }) {
    const start = now();
    let held = ask();
    if (held === undefined) return;
    say(`Waiting up to ${seconds(limitMs)} for another jest run to end.\n${held}`);
    for (;;) {
        const left = limitMs - (now() - start);
        if (left <= 0) {
            throw new CouldNotRun(`Waited ${seconds(limitMs)} for another jest run to end, and it is still in flight.\n${held}`);
        }
        await sleep(Math.min(pollMs, left));
        held = ask();
        if (held === undefined) return;
    }
}

module.exports = { JEST_WAIT_LIMIT_MS, JEST_WAIT_POLL_MS, waitForJest };
