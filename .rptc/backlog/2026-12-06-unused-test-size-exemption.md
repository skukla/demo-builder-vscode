---
id: PL-135
kind: fix
area: platform
needs: []
value: low
status: backlog
---

# The test size check exempts a file that no longer needs it

Filed 2026-12-06 by the mutation loop (PL-107), from a code review of its eleventh batch.

`.testfilesizerc.json` has one entry: it exempts `blockCollectionHelpers.test.ts` from
`scripts/check-test-file-sizes.js`. That file was 248 lines when this was filed, well under the
500-line warning and the 750-line limit. So the exemption does nothing today, and it would let
the file grow past the limit CI enforces without anything stopping it.

**Fix:** delete `.testfilesizerc.json`. The script treats a missing file as no exemptions
(`loadExclusions` returns `[]`). Checked before filing: with the file removed, the size check
passes on every test file. Its own test builds a config in a temp folder, so it does not depend
on the real one.
