# Resolution of review pl124-slice4-rr-a2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/commands/configureRepublishRun.ts, src/features/dashboard/commands/configureStorefrontRepublish.ts, src/features/dashboard/handlers/aiPromptHandlers.ts, src/features/dashboard/handlers/appManagementInstallHandlers.ts, src/features/dashboard/handlers/componentSettingsHandlers.ts, src/features/dashboard/handlers/consoleApiHandlers.ts, src/features/dashboard/handlers/dashboardHandlers.ts, src/features/dashboard/handlers/destinationHandlers.ts, src/features/dashboard/handlers/edsContentHandlers.ts, src/features/dashboard/handlers/exportDemoBundleHandler.ts, src/features/dashboard/handlers/finishSetupHandlers.ts, src/features/dashboard/handlers/openUrlHandlers.ts, src/features/dashboard/handlers/projectManagementHandlers.ts, src/features/dashboard/handlers/runtimeActivationHandlers.ts, src/features/dashboard/handlers/runtimePackageHandlers.ts, src/features/dashboard/handlers/setupChecklistHandlers.ts, src/features/dashboard/handlers/statusHandlers.ts, src/features/dashboard/handlers/storePreparationHandlers.ts, tests/features/dashboard/handlers/runtimePackageHandlers-deleteUndeclared.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: 22 sentences of ours with a raw id or value inside are wrapped whole in notYetPlain instead of plainLine with notYetPlain on the raw piece only, which the request forbids because a network word in the raw piece replaces the whole sentence. | PROPOSE FIX | Done: all listed sites are plainLine with notYetPlain on the id or value only (String(...) where the value can be undefined, so the words are unchanged). storePreparationHandlers.ts:265 stays whole: the step refusal is reached only by an agent. |
| F2 | medium | Request: sentences carrying words only an agent reads (tool names, field names) are marked plain/plainLine instead of going through notYetPlain, so they are marked fit for a screen and drop out of the debt count slice 5 works from. | PROPOSE FIX | Done: the tool and field-name sentences go through notYetPlain (dashboardHandlers:211 whole, as agent guidance). |
| F3 | low | Request: integration ids typed string from another module are marked plainName, which plainText.ts reserves for a name the SC sees, while the same change sends ids through notYetPlain elsewhere. | PROPOSE FIX | Done: notYetPlain(f.id) and move.moved.map(notYetPlain). |
| F4 | low | Request: a fixed fallback sentence of ours is wrapped in notYetPlain together with the raw message instead of being marked plain on its own branch. | PROPOSE FIX | Done: error instanceof Error ? notYetPlain(error.message) : plain('Failed to export project settings'). |
