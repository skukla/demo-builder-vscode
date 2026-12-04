# Resolution of review pl124-slice4-popups-recheck

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/updates/services/blockLibraryUninstall.ts, src/features/updates/services/blockLibraryInstall.ts, src/features/dashboard/services/configureBlockLibraryWork.ts, src/features/data-installer/services/demoBuilderEngine/packRootStep.ts, tests/sop/plain-notices.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | low | Request: plainClause is applied to the DA.live error even when it was not translated, so a raw error ending in a full stop loses it ('(... failed).' instead of '(... failed.).'), a change to words the SC reads. | DECLINE | Accepted change, recorded: a raw DA.live error that already ends in a full stop no longer prints two inside the brackets; the extension's own reasons carry none. The words read better and nothing else moves. |
| R2 | medium | Correctness: no test drives a network-word error through describeUninstallOutcome or checkPackRoot, so the F1 and F2 fixes (raw piece wrapped, not the whole sentence) are unprotected and a revert would stay green. | PROPOSE FIX | Done: one network-error case per file, asserting the whole line keeps its own words around No answer came in time. |
