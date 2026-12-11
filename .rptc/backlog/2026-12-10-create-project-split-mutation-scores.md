---
id: AI-98
kind: chore
area: ai
needs: []
value: low
status: backlog
---

# The three files split out of create_project have no mutation score yet

Filed 2026-12-10, from the review of AI-95's split (finding F1).

AI-95 split `src/features/ai/server/createProjectTool.ts` (1,119 lines) by job into
`createProjectConfig.ts` (the creation config), `createProjectAdobe.ts` (the Adobe context it
records) and `createProjectEds.ts` (the Edge Delivery path). Every moved function was proved a
move (`proveMove.py`, control live) and the suites passed unchanged.

What the `decompose-god-file` routine's step 4 asks and the split did not do: measure each piece
on its own. `reports/mutation/baseline.json` still holds the old file's row, measured on the
unsplit file, and the three new files have none.

Not done in the 2026-12-10 loop because the owner paused mutation work on 2026-12-07 (thread plan
pivot "Mutation work paused; back to bugs and the beta.154 cut"). Do it when that work resumes:

1. Give each new file a suite named for it under `tests/features/ai/server/` (step 4 warns that
   a piece with no named suite makes the focus run fall back to the import graph).
2. `node scripts/focusModule.mjs` over the four files, `npm run test:mutation:focus`, then read
   the survivors before writing rows with `checkMutationBaseline.mjs --write`.

## Shipped so far

- 2026-12-10  refactor(ai): split create_project's tool file by job (`01eb8aecc`)
- 2026-12-11  Owner 2026-12-11: the mutation pause still covers this item; resume after beta.155 ships.
- 2026-12-11  docs(backlog): record the owner's four answers of 2026-12-11 (`daa9f467b`)
