---
id: PL-141
kind: fix
area: platform
needs: []
value: low
status: backlog
---

# Two quick_check runs can start jest at the same moment

Filed 2026-12-16, from the review of reflect proposals R-123 to R-125 (finding F3, marked as there
before the change).

`quick_check` asks `.claude/hooks/rules/15-jest-concurrent.rule` whether another jest run is in
flight, and starts jest when none is. Nothing claims jest between that question and the start, so
two calls that ask at the same moment both see jest free and both start. That gap was there when
the tool refused at once. Since R-123 the tool waits instead, polling every few seconds
(`JEST_WAIT_POLL_MS` in `scripts/lib/quickCheckWait.js`), so two waiting calls now line up on the
moment the run they wait for ends, and the overlap becomes more likely.

An overlapping run is what the rule exists to stop: measured 2026-08-13, two full suites at once
failed 4 to 6 suites every time on timeouts.

Possible fix: a claim file (created with an exclusive open, holding the pid) taken before jest
starts and removed after, which the wait also checks; a stale claim whose pid is gone is cleared.
Small jitter on the poll would narrow the window but not close it.
