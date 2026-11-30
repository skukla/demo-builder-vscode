# Resolution of review di-19-20-21-fourth-review

Date: 2026-11-29
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/demoDataInstanceClear.ts, tests/features/data-installer/handlers/demoDataHandlers-removal.test.ts, src/features/data-installer/importSteps.ts, tests/features/data-installer/importSteps.test.ts, tests/features/data-installer/services/demoDataWipe/wipeRun.test.ts, docs/systems/mcp-server.md, docs/systems/mcp-tools.md

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the test for a refusal with no reason (websites changed) never goes through clearShown, so the line that passes newSince's empty string into WipeChangedError is not covered. | PROPOSE FIX | Fixed: the test calls clearShown with a shown list whose websites differ, pins the message without the parenthesis, and that nothing was written. |
| F2 | low | Fit: when nothing was checked, the Verify row reads "56 already in your store weren't checked" with no noun. | PROPOSE FIX | Fixed: '56 products already in your store weren't checked' (and 'product ... wasn't' for one). |
| F3 | low | Fit: the refusal after uninstalling datapacks does not say they can be installed again, which the success sentence says as its property 1 line. | PROPOSE FIX | Fixed: the refusal appends INSTANCE_REINSTALL after the uninstall sentence; the test pins it. |
