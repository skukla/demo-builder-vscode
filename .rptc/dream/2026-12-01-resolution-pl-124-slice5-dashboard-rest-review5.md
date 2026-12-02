# Resolution of review pl-124-slice5-dashboard-rest-review5

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/utils/failureSentence.ts, src/features/dashboard/commands/configureBlockLibraryExecutor.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Fit: two more copies of the known-cause rule that knownCause was made to hold remain on this branch (here and dataInstallerHandlers.ts:228), both one import away, which the verified-duplication rule asks to fix in the same change. | PROPOSE FIX | Both now read knownCause(error) ?? fallback; their unused imports dropped. Done. |
| F2 | low | Correctness: the sanitizeErrorForLogging fix on the result.error branch (configureBlockLibraryExecutor.ts:94) has no test, so the defect the previous review raised could come back with the suite green. | DECLINE | A test of what the log line says is a test of the logger's wording, which this repo bans (tests/sop/no-logger-wording-assertions.test.ts, zero per file). sanitizeErrorForLogging has its own tests. |
| F3 | low | Fit: the new exported core helper knownCause has no direct test in tests/core/utils/ and is only covered through failureSentence and thenKnownCause. | PROPOSE FIX | tests/core/utils/failureSentence.test.ts gains a knownCause block: a PlainError's sentence, a known core meaning, nothing for unknown words, an area translator. Done. |
