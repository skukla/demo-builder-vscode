# Resolution of review pl-124-slice-3-review-1

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/vscode/withOperationProgress.ts, src/features/data-installer/handlers/removalChanges.ts, src/types/handlers.ts, src/types/results.ts, tests/features/ai/server/agentOutcome.test.ts, tests/features/ai/server/toolDescriptors.test.ts, tests/features/data-installer/handlers/removalChanges.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/agent-detail-off-screen.test.ts

8 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: adding a 76th suite to tests/sop/ leaves the pinned '75 enforcer suites' count stale in CLAUDE.md and the handbook, so tooling-registry.test.ts fails twice. | PROPOSE FIX | Both counts set to 76 (CLAUDE.md, handbook). |
| F2 | high | Correctness: removing the ownTemplateRaw couldNotCheck site most likely drops the data-installer unmarked count from 78 to 77, and the exact pin then fails with LOWER_THE_PIN (inferred, not run). | PROPOSE FIX | Confirmed by the full checks (LOWER_THE_PIN); data-installer pin set to 77. |
| F3 | medium | Correctness: couldNotCheck moves already-plain, actionable reasons (org mismatch, write-access gate) into detail, which no screen may draw, so the SC sees only 'Couldn't check what changed' with no next step. | PROPOSE FIX | Every response readChanges answers is plain (failure(), the org guard, the write-access gate), so the reason stays in error after the stem; only the agent instruction moves to detail. Test asserts the full sentence and detail. |
| F4 | medium | Correctness: the rule's positive controls run only on an in-memory file, so the real bundle scan would pass silently if the three types stopped resolving (for example a broken path alias). | PROPOSE FIX | Added a real-scope control: the bundle program resolves HandlerResponse to src/types/handlers.ts. |
| F5 | low | Correctness: the rule checks less than the type comments promise ('Never drawn on a screen'): host-side screens (notifications, status bar), element access res['detail'] and JSX spreads are unchecked. | PROPOSE FIX | Type comments narrowed to what is checked: no webview reads it, and the agent warning shows error only (tested in agentOutcome.test.ts). |
| F6 | medium | Fit: OperationOutcome now has agent-only `detail?: string` next to screen-drawn `details?: string[]`, one letter apart with opposite visibility, and the rule cannot catch a swap. | DECLINE | The name detail is owner decision 2 in the plan, approved 2026-11-30. The clash with OperationOutcome.details is real and goes to the owner as an open question at the end of the loop, with a rename recommendation. |
| F7 | low | Fit: webviewEntries() and the bundle program setup are a word-for-word copy of ui-label-case.test.ts, while webviewBundleClasses.ts already requires WEBVIEW_ENTRIES directly. | PROPOSE FIX | webviewEntries now requires WEBVIEW_ENTRIES from esbuild.config.js as webviewBundleClasses.ts does; the regex copy is gone. |
| F8 | low | Fit: the new enforced rule (agent detail never drawn on a screen) has no handbook entry, though the handbook is where every convention and its enforcer is stated. | PROPOSE FIX | Handbook convention paragraph added beside the own-sentences enforcer, and the convention index regenerated. |
