---
id: PL-108
kind: feature
area: platform
needs: []
value: med
status: shipped
---

# Build the nine accepted reflect proposals that are Demo Builder's

Filed 2026-11-20. The owner accepted 15 reflect proposals on 2026-11-16 or earlier; none is built.
The dev-pipeline thread sorted them: six belong to the pipeline (R-2, R-22, R-61, R-75, R-93,
R-229), nine to this repo:

| Id | Kind | What |
|---|---|---|
| R-17 | tool | live-probe mode that waits until the server is serving |
| R-45 | tool | `checks quick`: tsc, test typecheck and eslint on changed files |
| R-46 | tool | `checks test`: run jest files, print the summary and the failing blocks |
| R-47 | tool | `checks mutate`: apply a mutation, run the test, always restore |
| R-52 | hook | tell delegated sub-agents which skill gates their files will hit |
| R-54 | guard | a SOP test that fails on UI wording the owner has rejected |
| R-64 | tool | a file-limits tool reusing the god-file ratchet |
| R-81 | rule | present each redone mockup next to the item it illustrates |
| R-118 | rule | when the owner says think, discuss or asks a question, answer before building |

The proposals tool (`proposals list`) is the record; each closes from a commit carrying
`Reflect: R-N`. R-118 may already be met by the memory rule "Think About It Means Discuss";
check, and close it with a commit that says so if it is.

## Audit, 2026-12-02

Each was checked against the code and the sessions since it was accepted. The owner agreed:

- **Built:** R-45, R-46 and R-47 as one toolbox tool, `quick_check` (`check`, `test`, `mutate`); R-54
  as `tests/sop/rejected-words.test.ts`.
- **Closed, not built:** R-64 (`quick_check check` shows the sizes), R-52 (about three stops in two
  weeks), R-118 and R-81 (kept as agent notes; no repeat found).
- **Built 2026-12-04:** R-17, `probe.mjs wait [commit]`. It waits until a server answers and stays up
  for 4 seconds, because the window about to reload still answers.

## Shipped so far

- 2026-11-20  docs(backlog): file the pipeline review's Demo Builder items (`6337dc622`)
- 2026-12-09  Released in v1.0.0-beta.154
