---
id: PL-124
kind: feature
area: platform
needs: []
value: high
status: backlog
---

# Plain words everywhere: finish PL-102 in the safe order

The plan, with the owner's decisions of 2026-11-30, is
[`.rptc/plans/plain-words-completion/overview.md`](../plans/plain-words-completion/overview.md).

## Why (2026-11-30)

The plain-words door exists (`src/core/utils/plainText.ts`), but almost none of Demo Builder's own
sentences are marked plain at their source (zero `new PlainError(` in `src/` when measured). They reach
people only because the data installer's translator passes through any text that does not look like
Commerce's. Switching unknown text to "Demo Builder couldn't tell what went wrong." therefore hides our
own sentences: the DI-24 follow-ups tried it on the removal and engine paths and pulled it back after
five reviews kept finding more.

## The order

1. A tool for managing plain sentences (owner, 2026-11-30) and the inventory it keeps.
2. Every own sentence marked plain where it is written; ones carrying library text rewritten.
3. An agent-only `detail` field for raw text and instructions.
4. Every screen and field a failure is drawn from typed plain.
5. Stored failure text brought onto the convention on load (no one-off migration).
6. Only then: unknown text becomes the fixed sentence, enforced in both directions.

Folds in DI-26 (engine job errors) and DI-27 (creation install failure stored raw). No Show Details
control (owner, 2026-11-30).

## Shipped so far

- 2026-12-01  Slice 4 part 2 on loop/2026-11-30-plain-words (22ee3dd4f): HandlerResponse.error and the progress window's error/warning/note/details typed PlainText; ~290 sites marked, reviewed twice by area on Opus; debt ceiling 27 -> 243 by area. Left for the rest of slice 4: RunnerResult.error and the runners' warnings list, then screen props and the notifications wrapper.
- 2026-12-01  Slice 4 part 3 on loop/2026-11-30-plain-words (ecfb55d1b): RunnerResult.error and warnings typed PlainText at the source; guardableOf deleted; plainClause added to the toolkit; debt ceiling 243 -> 268 by area. Reviewed twice on Opus.
- 2026-12-01  Slice 4 part 4 on loop/2026-11-30-plain-words (1825e3032): ResultBody outcome, StatusDisplay message/details and InlineNotice title typed PlainText; 54 sites marked; type test proves each refuses raw text; debt 268 -> 287 by area. Reviewed twice on Opus. Left in slice 4: the typed wrapper over VS Code pop-ups (about 104 sites).
- 2026-12-01  Slice 4 done on loop/2026-11-30-plain-words. Part 5 (3a103e46d): VS Code error and warning pop-ups go through src/core/vscode/plainNotice.ts; tests/sop/plain-notices.test.ts refuses direct calls; the own-sentences scan reads the door. Debt 287 -> 355 by area. Next: slice 6 (old records), then slice 5, which needs the owner's call on per-site conversion.
- 2026-12-01  Slice 6 on loop/2026-11-30-plain-words (7c0a3dff6): old failed-install records with no sentence already read through the translator; a case now pins the exact plain sentence. Unknown raw text (a file path) still shows until slice 5. Slice 5 waits on the owner.
- 2026-12-01  Loop closed (e790405d1): slices 4 and 6 done on loop/2026-11-30-plain-words, waiting for merge. Slice 5 waits on the owner: blanket vs per-site, and whether old sentences of ours are kept. Report: .rptc/handoff/2026-12-01-loop-report.md
