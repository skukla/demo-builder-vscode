# Resolution of review di-40-engine-fixes

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/demoDataClear.ts, src/features/data-installer/handlers/demoDataInstanceClear.ts, src/features/data-installer/handlers/demoDataStore.ts, src/features/data-installer/handlers/removalAdded.ts, src/features/data-installer/handlers/removalChanges.ts, src/features/data-installer/services/buildDatapackEngine.ts, src/features/data-installer/services/commerceReadWindow.ts, src/features/data-installer/services/demoBuilderEngine/adoptedObjects.ts, src/features/data-installer/services/demoBuilderEngine/engine.ts, src/features/data-installer/services/demoBuilderEngine/engineRemoval.ts, src/features/data-installer/services/demoBuilderEngine/installRecordUpdate.ts, src/features/data-installer/services/demoBuilderEngine/packRemoval.ts, src/features/data-installer/services/demoBuilderEngine/recordFingerprints.ts, src/features/data-installer/services/projectDatapackInstallDeps.ts, tests/features/data-installer/handlers/demoDataHandlers-instanceRounds.test.ts, tests/features/data-installer/handlers/removalAdded.test.ts, tests/features/data-installer/services/commerceReadWindow.test.ts, tests/features/data-installer/services/demoBuilderEngine/engine-removeEverything.test.ts, tests/features/data-installer/services/demoBuilderEngine/engineDemo.testUtils.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Request: after Remove Everything that still leaves part of the datapack, what the store had before is dropped from the record, so the next uninstall's question offers it as the SC's and can delete it. | PROPOSE FIX | Fixed: only a real clearing forgets what the store had first (an explicit clearing flag from what the caller handed over); another version takes those lines on too. Engine test: Remove Everything that leaves part, then nothing is offered. |
| F2 | medium | Correctness: store-owned (adopted) objects now stay on the record after a partial uninstall but are not rehashed, so what the uninstall itself changed in them is reported as the SC's changes next time. | PROPOSE FIX | Fixed: they are hashed again like the rest after an uninstall; only the made-from-its-row mark is left alone for them. Tested with a cart rule whose category went. |
| F3 | low | Correctness: an adopted line now surviving on a leftover record overrides a newer datapack's own line for the same SKU, so a product the newer datapack made is left in the store and said to have been there before. | PROPOSE FIX | Fixed: where the newer datapack made the thing itself, its own line wins over an older found-in-the-store line; engine test. |
| F4 | low | Fit: the comment above the showAdded call in get-datapack-removal-changes says the uninstall's decision is not read twice, which is no longer true. | PROPOSE FIX | Fixed: the comment says it reuses the changes reads and keeps none of its own. |
