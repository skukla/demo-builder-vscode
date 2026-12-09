# Resolution of review di-19-20-21-third-review

Date: 2026-11-29
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/demoBuilderEngine/verifyInstall.ts, src/features/data-installer/importSteps.ts, src/features/data-installer/services/demoBuilderEngine/adoptedObjects.ts, src/features/data-installer/services/demoDataWipe/wipePlanCompare.ts, src/features/data-installer/services/demoDataWipe/wipeRun.ts, src/features/data-installer/services/demoDataWipe/wipeRecorded.ts, src/features/data-installer/services/demoBuilderEngine/productsKind.ts, src/features/ai/server/dataInstallerDescriptors.ts, src/features/project-creation/templates/skills/datapacks.md, tests/features/data-installer/services/demoBuilderEngine/verifyInstall.test.ts, tests/features/data-installer/importSteps.test.ts, tests/features/data-installer/services/demoBuilderEngine/engine.test.ts, tests/features/data-installer/handlers/demoDataHandlers-uninstallFirst.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: when every pack product was already in the store, Verify still shows a green "0 products match the datapack. N already in your store weren't checked". | PROPOSE FIX | Fixed: with nothing checked the row says only '56 products already in your store weren't checked'; tested. |
| F2 | low | Correctness: the instance-wide Clear answers a refusal with only error.message after uninstallEach may already have uninstalled datapacks (there before this change). | PROPOSE FIX | Fixed: the refusal appends the datapacks already uninstalled and that each can be installed again; tested through the real removal (demoDataHandlers-removal.test.ts). |
| F3 | low | Correctness: the websites-changed branch (no parenthesis) has no test. | PROPOSE FIX | Fixed: wipeRun.test.ts runs clearShown with the websites changed and pins the message without the parenthesis. |
| F4 | medium | Fit: the MCP server doc still describes the old check and never mentions alreadyThere. | PROPOSE FIX | Fixed: the mcp-server.md section describes alreadyThere, the later check keeping to the record, and the end-of-install check counting skipped rows as missing. |
