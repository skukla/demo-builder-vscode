# Resolution of review eds-78-bodea-form

Date: 2026-11-24
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/components/config/demo-packages.json, tests/templates/demo-packages-bodea.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: Refresh Block Library does not pass brandAssets into executeEdsPipeline, so a Bodea storefront built before this change keeps a broken Form block unless the SC resets it, and a reset rewrites the site's content (this was there before the change). | DECLINE | Outside this change and there before it (refreshBlockLibraryHeadless.ts is not in scope); the owner said 'Fix the form. Move on.' Logged on EDS-78 as the remaining step: pass brandAssets through Refresh Block Library, or move submit-json.js into blocks/form/ in bodea-source. |
