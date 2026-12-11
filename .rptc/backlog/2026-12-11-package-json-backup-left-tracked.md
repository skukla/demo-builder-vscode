---
id: PL-137
kind: fix
area: platform
needs: []
value: low
status: built
rechecked: 2026-12-11 pass
---

# A tracked package.json.backup still lists removed scripts

Filed 2026-12-11 by loop f, from the review of the process map (PL-122), finding F4.

`package.json.backup` is tracked in git. It still lists the npm scripts `encrypt-keys`, `hooks`
and `docs:check`, which PL-122 removed from `package.json` because the files they run no longer
exist. Nothing builds or ships from the backup (`.vscodeignore` leaves it out of the VSIX), so it
is clutter the "nothing is soft-deprecated" rule says to delete.

Not deleted in the same change because one suite reads it:
`tests/sop/no-owner-surname.test.ts` names it in `AUTHOR_FILES`. Deleting the file means removing
it from that list and from `.vscodeignore` too, and checking nothing else expects it.

Done when the file is gone, the test and `.vscodeignore` no longer name it, and the gate passes.

## Shipped so far

- 2026-12-11  docs(map): Demo Builder's process map, checked by the pipeline (`59bf6522e`)
- 2026-12-11  docs(loop): loop f's report, its commits logged, AI-100 and PL-122 built (`9b7a3dbdb`)
- 2026-12-11  chore: delete the tracked package.json.backup (`e3604fbd9`)
