---
id: PL-138
kind: fix
area: platform
needs: []
value: low
status: backlog
---

# The ledger tool turns a progress row's key into a bare number

Filed 2026-12-11 while fixing stale rows for PL-106 (branch `feature/pl-106-every-screen`).

`scripts/ledger.py` (the toolbox's `ledger`) moves a mutation row by line number:
`["move","mutation",IDX,LINE]`. For the progress ledger (`tests/sop/progress-surface.ledger.json`)
`move` takes the whole new key, but it accepts a bare number without complaint:

`["move","progress","blockingDialogs:src/.../storefrontSetupHandlers.ts:79","80"]` printed
`... :79 -> 80` and wrote the row as `"80": "Gates: ..."`. Then `["check","progress"]` said
"no duplicates, no stale rows", while `tests/sop/progress-surface.test.ts` failed on the stale
key "80". A second move to the full `path:80` fixed it.

Two faults, one each in `move` and `check`:

1. `move` on a progress key: read a bare number as a new line on the same path (the mutation
   ledger's behaviour), or refuse it.
2. `check progress`: flag a key that is not `path:line`, and a line that does not hold what the
   row describes, as the suite does.

Done when both are fixed, with a test that plants each fault. Not the pipeline's: the Dev Pipeline
Coordinator confirmed `ledger` is Demo Builder's own script (`.pipeline.yaml` tools).
