# Resolution of review yes-no-attribute-options-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/demoBuilderEngine/attributesKind.ts, src/features/data-installer/services/demoBuilderEngine/productsKind.ts, src/features/data-installer/services/demoBuilderEngine/repeatInstall.ts, src/features/data-installer/services/demoBuilderEngine/ruleConditions.ts, tests/features/data-installer/services/demoBuilderEngine/attributesKind.test.ts, tests/features/data-installer/services/demoBuilderEngine/pendingCreates.test.ts, tests/features/data-installer/services/demoBuilderEngine/repeatInstall.test.ts, tests/features/data-installer/services/demoBuilderEngine/ruleConditions.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: keepTrying hashes a partly updated attribute before the same install takes dropped options off it, so the next install reads the engine's own removal as an SC edit and never retries the skipped option. | PROPOSE FIX | Fixed: applyRemovals hashes such an attribute again after taking its option out. A test drops one option and adds one that is not kept; a planted bug in the new line makes it fail. |
