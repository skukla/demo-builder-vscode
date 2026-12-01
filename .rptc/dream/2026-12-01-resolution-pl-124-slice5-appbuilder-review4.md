# Resolution of review pl-124-slice5-appbuilder-review4

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/handlers/appBuilderComponentRemove.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: runtimeDetail no longer reads cleanup.note, which also carries Demo Builder's own Commerce Admin registration sentence, so after Remove anyway with Runtime unverified or leftovers the SC is no longer told the registration is still published (when Runtime is clean it was never shown, which was there before the change). | PROPOSE FIX | runtimeDetail reads the note again and shows it as before (one notYetPlain, with a comment): the note mixes the check's words with our registration sentence, so it is typed at its source in the App Builder step, like the installer's detail and the refused lines. The Runtime-note log line (added only because the note was hidden) is removed, and the test is back to its committed assertion. The debt ceiling is 186, not 185. Done. |
| F2 | low | Correctness: no test checks the new log lines (Runtime note at line 124, stop reasons at line 145, logOwnershipReasons at line 180), so deleting any of them leaves the suite green. | DECLINE | The repo forbids tests that assert a logger call's wording (tests/sop/no-logger-wording-assertions.test.ts, a ceiling of zero per file); this change already tripped it once. What reaches an agent is asserted instead (the stop's agentDetail). The Runtime-note log line is gone with F1. |
