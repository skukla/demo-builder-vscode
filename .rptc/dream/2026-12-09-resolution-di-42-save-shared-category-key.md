# Resolution of review di-42-save-shared-category-key

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/exportPack/exportCategories.ts, tests/features/data-installer/services/exportPack/exportCategories.test.ts, tests/features/data-installer/services/demoBuilderEngine/saveStore-sharedUrlKey.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new save test pins only the product's category keys, not the shared-catalog category entries the backlog item also expects as paths. | DECLINE | The shared-catalog category path is already pinned by DI-9's own test (tests/features/data-installer/services/demoBuilderEngine/captureB2b.test.ts:101, 'keeps a catalog category saved by its url path'); this change does not touch that code, and the new save test is a guard for the product path the live run reported. |
| F2 | low | Fit: the module comment still says a pack links products to categories by url key alone, which this change made untrue for a shared key. | PROPOSE FIX | Reworded the module comment: keys made here are unique, and a base pack's shared key links by url path (categoryUrlKeys, DI-42). Done. |
