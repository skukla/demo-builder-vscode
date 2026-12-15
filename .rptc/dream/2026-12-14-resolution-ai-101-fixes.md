# Resolution of review ai-101-fixes

Date: 2026-12-14
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/ui/configure/hooks/useConfigureSections.ts, src/features/dashboard/ui/configure/hooks/useSettledReport.ts, tests/features/dashboard/ui/configure/hooks/useSettledReport.test.ts, tests/features/dashboard/ui/configure/hooks/useConfigureSave.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the hook half of the section-restore fix (opening on initialSectionId and reporting choices through onSectionChange) has no test, so a regression there leaves every test green. | PROPOSE FIX | Added three tests to useConfigureSections.test.ts: opens on the section handed in, falls back to the first when it is gone, reports a chosen section through onSectionChange. Dropping initialSectionId from the useState is CAUGHT (quick_check mutate). |
| F2 | low | Correctness: no test pins the individual busy causes fed to useSettledReport, so dropping one (for example the Republish window or connection question) would let a redraw close it with no failing test. | PROPOSE FIX | Added ConfigureScreen-settled.test.tsx: unsettled while a deploy runs, while the Republish window is open, and while the connection question is open with nothing edited. Removing the Republish term and the connection-question term are each CAUGHT (quick_check mutate). |
