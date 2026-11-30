# Resolution of review pl-124-slice-2d-second

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, src/features/project-creation/handlers/executorEditApply.ts, src/features/project-creation/handlers/executorEdsPhase.ts, src/features/updates/services/adobeMcpUpdateCore.ts, src/features/updates/services/pendingClash.ts, src/features/updates/services/templateSyncMessages.ts, src/features/updates/services/templateSyncService.ts, src/features/updates/services/templateSyncStepError.ts, tests/features/updates/plainWordsSurvive.test.ts, tests/features/updates/services/adobeMcpUpdateCore.test.ts, tests/features/updates/services/pendingClash-ownPieces.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts, tests/sop/progress-surface.ledger.json, src/features/updates/services/templateCheckout.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: now that TemplateSyncStepError's message is git's output, withCheckout's log shows git's words twice and never the step sentence, and when stderr is empty it prints no Error line, so the log no longer says which git step failed. | PROPOSE FIX | Fixed: withCheckout logs "[TemplateSync] Merge failed (<the step's sentence>): <git's words>" and passes the error object only for errors that are not step errors, so git's words appear once and the step is named even when stderr is empty. The mutation ledger's anchor line is kept; its reason now says the value is read just below. |
| F2 | low | Fit: the new keepClash log line puts the raw error text straight into a warn line, skipping the sanitizer the nearby logger.error catches use, and the error argument it passes is ignored. | PROPOSE FIX | Fixed: keepClash logs through logger.error with the error, which runs the sanitizer; the test reads the error handed to logger.error. |
| F3 | low | Fit: the gitOutput field now holds the same text as message (which rawBehind already returns), so one value has two names, and templateCheckout.ts:92 is its only reader. | DECLINE | Optional tidying outside what this slice asks: gitOutput is the constructor's named input and its one reader (templateCheckout.ts) is clear. Folding it into rawBehind can come with slice 3, when the raw text gets its own field for agents. |
