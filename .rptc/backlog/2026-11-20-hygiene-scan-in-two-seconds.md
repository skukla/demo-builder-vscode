---
id: PL-109
kind: fix
area: platform
needs: []
value: low
status: shipped
---

# The record scan should take a second or two

Filed 2026-11-20, the dev-pipeline thread's item DP-11 (the change is in this repo).
`.claude/skills/rptc-hygiene-scan/scan.sh` took 18.8 s over about 700 files on a busy machine,
mostly starting processes per file. The pipeline's turn-end drift check runs it, now with its own
45 second limit, so a slow scan is stopped whole and reports nothing.

Fix: read the files in one process (one node or python pass over the backlog and plans) instead of
a process per file. Keep every section's CONTROL line, and prove the faster scan prints the same
findings as the old one on today's tree before replacing it.

## Shipped so far

- 2026-11-20  docs(backlog): file the pipeline review's Demo Builder items (`6337dc622`)
- 2026-11-23  Loop 2026-11-23: built (3e27716b9, on loop/2026-11-23-backlog). 16 s to 1.5 s; output identical to the old scan on today's tree, for planted finished files, and with the folder given as an absolute or ./ path. Reviewed (opus, 4 findings fixed).
- 2026-12-09  Released in v1.0.0-beta.154
