# Resolution of review eds-95-96-lost-admins-di-34

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/backlog/2026-12-03-installer-off-reads-as-empty-datapack.md, .rptc/backlog/2026-12-03-reset-says-lost-admins-only-in-passing.md, .rptc/backlog/2026-12-03-site-config-retry-forgets-lost-admins.md, .rptc/backlog/README.md, src/features/ai/server/edsResetTool.ts, src/features/data-installer/services/projectDatapackInstall.ts, src/features/data-installer/services/projectDatapackInstallDeps.ts, src/features/eds/handlers/configServiceRegistration.ts, src/features/eds/services/configService/siteConfigRegistrar.ts, src/features/eds/services/reset/edsResetConfigStep.ts, src/features/eds/services/reset/edsResetParams.ts, src/features/eds/services/reset/edsResetService.ts, src/features/eds/services/reset/resetCaveats.ts, src/features/project-creation/handlers/executorEditPackage.ts, src/features/projects-dashboard/handlers/projectsBatchHandlers.ts, tests/features/ai/server/edsResetTool.test.ts, tests/features/data-installer/services/projectDatapackInstall.test.ts, tests/features/data-installer/services/projectDatapackInstallDeps-wiring.test.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases-configService.test.ts, tests/features/eds/services/configService/siteConfigRegistrar.test.ts, tests/features/eds/services/reset/edsResetConfigStep.test.ts, tests/features/eds/services/reset/edsResetDatapack-removalReporting.test.ts, tests/features/eds/services/reset/edsResetService-orchestration.test.ts, tests/features/eds/services/reset/edsResetUI-addedDemo.test.ts, tests/features/project-creation/handlers/executorEditPackage.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: a reset that works says "The old site configuration was removed", which Repair Site Configuration says only when it fails, so a good reset reads as if the configuration is gone. | PROPOSE FIX | The line opens as Repair Site Configuration's does, by whether the configuration was written. Tested for both. |
| F2 | low | Correctness: lost admins are collected in a Set of already masked addresses, so two different people whose masks match are reported as one; the reset's own Set in edsResetService.ts:133 does the same. | PROPOSE FIX | Lost admins are kept in a list everywhere: the registrar, the reset, and the repair's own set from EDS-86. |
| F3 | low | Correctness: the wizard's lost-admins warning says "The site configuration was written" even when the write was refused, and this change adds another way to reach it (admins lost on the first try, every retry refused). | DECLINE | There before, and fixed under this item: the wizard says the old configuration was removed when the write was refused. |
