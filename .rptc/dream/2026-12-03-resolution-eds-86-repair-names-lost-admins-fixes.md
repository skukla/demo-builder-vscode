# Resolution of review eds-86-repair-names-lost-admins-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/siteTools.ts, tests/features/ai/server/siteTools.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: The new repair test does not protect the sentence the SC reads (the `result.error` second argument to `asText`), nor the `invalid` half of the new condition. | PROPOSE FIX | The test reads the sentence the window shows, for failed and invalid both. |
| F2 | low | Fit: The new migration test repeats setup its describe block already does and does not use the block's `atDemo` constant. | PROPOSE FIX | It uses the block setup and atDemo. |
