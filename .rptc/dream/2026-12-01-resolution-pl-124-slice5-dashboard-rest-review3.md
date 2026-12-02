# Resolution of review pl-124-slice5-dashboard-rest-review3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/commands/configureBlockLibraryExecutor.ts, tests/features/dashboard/commands/configureBlockLibraryExecutor.test.ts, tests/features/dashboard/commands/configure-envFiles.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the catch reads only plainOf(error), so a thrown raw error whose meaning knownPlain already knows (e.g. 'fetch failed' -> 'No answer came in time.') loses its cause, while the same text returned as result.error keeps it via notYetPlain at line 95. | PROPOSE FIX | The catch now reads plainOf(error) ?? knownPlain(error), failureSentence's rule; a test throws 'fetch failed' and expects 'No answer came in time'. Done. |
| F2 | low | Correctness: no test covers a failed refresh that gives no error, the branch whose shown text this change altered from '(unknown error)' to no bracket. | PROPOSE FIX | New test: a failed refresh with no reason shows the line with no brackets. Done. |
| F3 | low | Fit: the log line is now written twice with the same text, and the result branch still logs 'not refreshed: undefined' when the service gives no reason (that part was there before the change). | PROPOSE FIX | One raw string per branch ('no reason given' when the service gives none), logged once after the try/catch. Done. |
