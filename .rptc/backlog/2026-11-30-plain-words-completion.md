---
id: PL-124
kind: feature
area: platform
needs: []
value: high
status: shipped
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

- 2026-11-30  docs(backlog): PL-124 files the plain-words completion plan; no Show Details control (`eb6cd6f90`)
- 2026-11-30  feat(plain-words): a tool and a ledger for Demo Builder's own failure sentences (PL-124 slice 1) (`c7e239815`)
- 2026-11-30  feat(plain-words): the scan reads pop-ups and wording returns; figures labelled honestly (PL-124 slice 1) (`4b5daf40b`)
- 2026-11-30  feat(plain-words): mark the data installer's own sentences plain at their source (PL-124 slice 2a) (`6692105f7`)
- 2026-11-30  Slice 2b committed ac0280623 on feature/pl-124-slice-2b, pushed. Follow-up agreed with the owner (2026-11-30): delete the unused ToolManager (class, ToolManagerError, its 3 test files, mentions in 5 tests and ADR-016/ADR-023/handbook) as a separate small change after 2b.
- 2026-11-30  ToolManager deletion: owner decided 2026-11-30 NOT to do it on develop. PL-60's ACO commit 74ec3ec2a (on aco/aco-loader-and-config and both loop/2026-10-31-aco-* branches) already deletes it and more; it lands with the ACO work. Only the six unused EDS types (EdsProjectConfig, EdsProjectSetupResult, EdsProgressCallback, HelixConfigResult, CodeSyncStatus, EdsPartialState) go on develop, branch refactor/eds-unused-types.
- 2026-11-30  refactor(eds): delete six storefront types nothing uses (`9a4bac27a`)
- 2026-11-30  Slice 2c committed 358ed638c on feature/pl-124-slice-2c, merged to develop eed02e61b and pushed (gate green). App Builder 59 of 113 and mesh 12 of 28 sentences left unmarked for stated reasons; apiLabel shared by the API picker and the refusals (owner 2026-11-30); creation logs the raw text behind a plain sentence. Next: 2d (project creation, updates, prerequisites).
- 2026-11-30  Slice 2d committed 680105247 on feature/pl-124-slice-2d, merged to develop 35d132ec2 and pushed (gate green). Updates 75 of 116, project creation 32 of 66, prerequisites 4 of 8 left unmarked for stated reasons; updates list reads PlainError sentences through failureWords; TemplateSyncStepError's raw message is git's output. Next: 2e (dashboard, projects list, authentication, AI tools, core).
- 2026-11-30  Slice 2e part 1 (dashboard, projects list) committed 2aae81999 on feature/pl-124-slice-2e, merged to develop 570b881d1, pushed (gate green). Dashboard 115 of 206, projects list 21 of 59 left unmarked for stated reasons; failedInWords keeps a sentence of ours after the stem; agent-only answers keep raw reasons. Next: 2e part 2 (authentication, AI tools, core, lifecycle, mcp, components, commands).
- 2026-12-01  Slice 2e part 2 shipped: 98843bc22, merged to develop as 2ebaa3dbc, pushed with the gate passing. Every area now holds an unmarked-sentence pin. Sign-in, commands, lifecycle, components, extension.ts and types go from 169 unmarked to 82; core marks 34 of 92. The AI tools and MCP code wait for slice 3. Found on the way: the dashboard reads stacks.json from project-creation/config (moved to components/config), so the stack name never shows; fixing it as its own commit.
- 2026-12-01  Loop 2026-11-30: slice 3 part 1 on loop/2026-11-30-plain-words (05c67db26, pushed, gate passed): detail field on HandlerResponse, SimpleResult, OperationOutcome; rule agent-detail-off-screen with controls; couldNotCheck keeps its plain reason and moves the agent instruction to detail; Activity tab's shownOf typed PlainText. Three opus reviews, 14 points: 11 fixed, 3 declined or deferred (detail/details naming to the owner; reset path instruction and DI-27 to part 2). Not merged to develop.
- 2026-12-01  Loop 2026-11-30 closed: slice 3 part 1 shipped on the loop branch (05c67db26), report and slice 4 measurement 380184e14 (.rptc/handoff/2026-11-30-loop-report.md). Slices 3 part 2, 4, 6, 5 remain. Four owner questions in the report: merge, when to move the 139 raw sites, rename detail to agentDetail, slice 4 order.
- 2026-12-01  Loop: agentDetail rename ee5aecef6 merged to develop (8f4c21c59, with slice 3 part 1). DI-27 ab2fd2273 on loop/2026-11-30-plain-words (pushed, gate passed, not merged): stored install failure gains shown (plain) beside raw reason; screens draw shown; agents, Fix with AI and the log get the raw words; old records translated on read. Three opus reviews, 16 points, all fixed.
- 2026-12-01  Slice 4 part 2 on loop/2026-11-30-plain-words (a67c1d5ea): HandlerResponse.error and the progress window's error/warning/note/details typed PlainText; ~290 sites marked, reviewed twice by area on Opus; debt ceiling 27 -> 243 by area. The rest of slice 4 (RunnerResult.error and the runners' warnings list, then screen props and the notifications wrapper) followed in parts 3 to 5 below.
- 2026-12-01  Slice 4 part 3 on loop/2026-11-30-plain-words (b76209964): RunnerResult.error and warnings typed PlainText at the source; guardableOf deleted; plainClause added to the toolkit; debt ceiling 243 -> 268 by area. Reviewed twice on Opus.
- 2026-12-01  Slice 4 part 4 on loop/2026-11-30-plain-words (873889df2): ResultBody outcome, StatusDisplay message/details and InlineNotice title typed PlainText; 54 sites marked; type test proves each refuses raw text; debt 268 -> 287 by area. Reviewed twice on Opus. The typed wrapper over VS Code pop-ups (about 104 sites) followed in part 5.
- 2026-12-01  Slice 4 done on loop/2026-11-30-plain-words. Part 5 (addc1d405): VS Code error and warning pop-ups go through src/core/vscode/plainNotice.ts; tests/sop/plain-notices.test.ts refuses direct calls; the own-sentences scan reads the door. Debt 287 -> 355 by area. Next: slice 6 (old records), then slice 5, which needs the owner's call on per-site conversion.
- 2026-12-01  Slice 6 on loop/2026-11-30-plain-words (9468a4e8e): old failed-install records with no sentence already read through the translator; a case now pins the exact plain sentence. Unknown raw text (a file path) still shows until slice 5. Slice 5 waits on the owner.
- 2026-12-01  Loop closed (faf503546): slices 4 and 6 done on loop/2026-11-30-plain-words, waiting for merge. Slice 5 waits on the owner: blanket vs per-site, and whether old sentences of ours are kept. Report: .rptc/handoff/2026-12-01-loop-report.md
- 2026-12-01  feat(plain-words): gaps --debt and split --debt list the notYetPlain uses (`ad8783b27`)
- 2026-12-01  feat(plain-words): plain_words jobs, and a hook that sends scripts to their tools (`e65695f07`)
- 2026-12-01  docs(plain-words): record the owner's slice 5 decisions (PL-124) (`5d961ceca`)
- 2026-11-30  feat(plain-words): type SimpleResult.error as PlainText (PL-124 slice 4) (`619a609f6`)
- 2026-12-02  Slice 5 step 3 (storefront) committed 25d6580b5 on feature/pl-124-slice-5-storefront. notYetPlain uses 173 to 117, the storefront's own 39 to 0. Step 4 (App Builder and mesh, 36 uses in 23 files) is split into 4a, 4b and 4c in the plan, with the traps step 3 met. Step 5 (everything else) also takes repairSiteConfiguration.ts. EDS-86 filed.
- 2026-12-02  Slice 5 step 4 (App Builder and mesh) done on feature/pl-124-slice-5-app-builder, each part merged to develop on its own: 4a mesh 03a03d3bf, 4b integrations 53c38cf03, 4c the app installer, demo setup, ERP and Runtime (the commit that adds this line). notYetPlain uses 117 to 80; App Builder, mesh and the dashboard hold none. Next: step 5, everything else, 38 files in two parts (5a and 5b in the plan, with the traps step 4 met), then step 6, the ban.
- 2026-12-03  Slice 5 step 5 done, all on develop: 5a 398f77207 (signing in, Adobe projects, starting a demo), 5b in three commits for the review limit: 7dd3670b7 (the shared windows, DI-28), 490919742 (creating a project, the projects list, the agent notices), and the updates (the commit that adds this line). notYetPlain uses 80 to 0. DI-27 and DI-28 are built, DI-29 is open on its own. Filed: PL-128, AI-88. Next: step 6, the ban; the plan says what it needs.
- 2026-12-03  Step 6, the ban, done in four commits for the review limit: a691454bc (what a screen is sent), 997b21c53 (the screens), cf445fcd5 (the last screens and the leftovers), and the ban itself (the commit that adds this line). Every step is built. Open on their own: DI-29, PL-128, AI-88, PL-129.
- 2026-12-09  Released in v1.0.0-beta.154
