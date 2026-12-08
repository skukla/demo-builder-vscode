# Resolution of review source-site-page-tools

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/packageSourceSite.ts, src/features/ai/server/contentAuthoringTools.ts, src/features/ai/server/storefrontPages.ts, src/features/ai/server/agentAlertCopy.ts, tests/features/ai/server/packageSourceSite.test.ts, tests/features/ai/server/contentAuthoringTools-sourceSite.test.ts, tests/features/ai/server/contentAuthoringTools-descriptors.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/own-sentences.test.ts, scripts/mutation-equivalents.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the consent line for a demoPackage that does not resolve says it 'names no content source' even when the id is not a package at all, and is shown in a dialog for a call the handler will then refuse. | PROPOSE FIX | Fixed: the dialog line now carries packageSourceSite's own refusal sentence (found.error), so it says which refusal it is; tests added for an unknown id and a package with no source. |
| F2 | low | Fit: the general URL-safety validator SAFE_COORDINATE moved into the package-source module, so storefrontTarget now imports a project-metadata guard from a module about demo-package sources. | PROPOSE FIX | Fixed with a variant: SAFE_COORDINATE and isSafeCoordinate moved to their own vscode-free module siteCoordinate.ts, imported by both storefrontPages.ts and packageSourceSite.ts. Moving it back into storefrontPages.ts would make the consent copy import a module that pulls in vscode-bound EDS helpers. |
| F3 | low | Fit: the 'content source new projects copy from' sentence is written separately in siteWords and in sourceSiteLine, with different wording. | PROPOSE FIX | Fixed: one function, sourceSiteWords in packageSourceSite.ts, writes the sentence; the tool refusals and the consent dialog both use it. |
