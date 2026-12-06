/**
 * Has the stale re-measure finished, so the sweep may record the periodic check's date?
 *
 * Finished means every queued module was reached AND none of them failed or ran out of
 * time: a failed or timed-out module is still stale, so the date would say the floors are
 * current while some are not. A skipped module counts as reached: its row stays stale, but
 * this run cannot measure it (no suite, nothing to mutate, or its focused config could not
 * be built), so it does not hold back the date. The sweep's log names every skip.
 *
 * Owner, 2026-12-05: a night that stopped at its budget with 95 of 501 stale modules
 * measured recorded the date anyway; "a run is finished when every module is measured".
 *
 * Plain CommonJS like the rest of scripts/lib, so a test can call it without a build.
 *
 * @param {{ reached: number, queued: number, measured: number,
 *           failed: number, timedOut: number }} t
 * @returns {boolean}
 */
function staleSweepDone(t) {
    const reachedAll = t.reached === t.queued;
    const noneLeftStale = t.failed === 0 && t.timedOut === 0;
    // A run that measured nothing proves nothing, unless there was nothing to measure.
    const ranAtAll = t.measured > 0 || t.queued === 0;
    return reachedAll && noneLeftStale && ranAtAll;
}

module.exports = { staleSweepDone };
