# Resolution of review pl-124-slice5-dashboard-rest-review4

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/commands/configureBlockLibraryExecutor.ts, tests/features/dashboard/commands/configureBlockLibraryExecutor.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new 'raw throw stays off the line' tests pin a branch the real collaborator rarely takes, because refreshBlockLibraryHeadless catches its own errors and returns the raw message in result.error, which still reaches the SC's line through notYetPlain (configureBlockLibraryExecutor.ts:104). | DECLINE | The tests pin the executor's own catch, which is real code; the raw message the refresh returns through result.error is the storefront feature's string and is named for its step. The comment at the site now says so explicitly, including that the catch covers only a throw that escapes the refresh. Retyping refreshBlockLibraryHeadless is the storefront step. |
| F2 | low | Correctness: the result.error branch logs the collaborator's raw error text without sanitizeErrorForLogging, while the catch branch redacts it; there before this change. | PROPOSE FIX | Both branches now pass through sanitizeErrorForLogging before the one log line. Done. |
| F3 | low | Fit: `plainOf(error) ?? knownPlain(error)` is a fourth hand copy of the core's known-cause rule (failureSentence, thenKnownCause, plainFailure), past the rule-of-three point for a shared helper in plainText.ts. | PROPOSE FIX | New knownCause(error, known) in core/utils/failureSentence.ts; failureSentence, thenKnownCause and the executor use it. plainFailure in plainText.ts keeps its own line because failureSentence.ts imports plainText.ts (moving it would make a cycle). Done. |
