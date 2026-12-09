# Resolution of review beta-154-release-check-fixes

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: .vscodeignore, media/help/catalog-api-key-step-1.png, media/help/catalog-api-key-step-2.png, media/help/catalog-api-key-step-3.png, .rptc/plans/beta-154-release-tests/overview.md

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the re-encoded catalog-api-key-step-1/2/3 PNGs dropped the embedded colour profile the originals carried, so pixel values are identical but the webview may now show slightly different colours. | PROPOSE FIX | Re-encoded again from the HEAD originals with png:preserve-iCCP=true: the 524-byte profile is kept, pixel signatures equal the originals, and name_audit finds no names in any of the three. |
| F2 | low | Correctness: the summary rows for 14.5 (line 81) and 14.6 (line 86) say plain 'passed' while the plan body records untested steps for both. | PROPOSE FIX | The 14.5 and 14.6 rows now say which step was untested or skipped, pointing to the body. |
