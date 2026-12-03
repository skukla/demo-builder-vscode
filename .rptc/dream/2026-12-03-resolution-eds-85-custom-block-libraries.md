# Resolution of review eds-85-custom-block-libraries

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/evaluation-mode/battery/prompts.json, docs/systems/agent-alerts.md, docs/systems/custom-block-libraries.md, docs/systems/mcp-tools.md, src/features/ai/server/agentAlertCopy.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/ai/server/blockLibraryTools.ts, src/features/ai/server/storefrontTools.ts, src/features/ai/server/toolNarration.ts, src/features/dashboard/commands/configureBlockLibraryExecutor.ts, src/features/dashboard/services/configureBlockLibraries.ts, src/features/dashboard/services/configureBlockLibraryWork.ts, src/features/eds/handlers/storefrontSetup/storefrontSetupPhase2.ts, src/features/eds/services/blockCollectionHelpers.ts, src/features/updates/services/blockLibraryUninstall.ts, src/features/updates/services/updateCore.ts, tests/features/ai/server/blockLibraryTools.test.ts, tests/features/ai/server/responseCeilings.ts, tests/features/dashboard/services/configureBlockLibraries.test.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases-tracking.test.ts, tests/features/eds/services/blockCollectionHelpers-multiLibrary-dedup.test.ts, tests/features/updates/services/blockLibraryInstall.test.ts, tests/sop/tool-auth-declarations.test.ts, tests/templates/action-doors.entry-points.json

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: after a reset that leaves out an unreadable library installed earlier, Check for Updates does not offer it, though the change's doc and backlog note say it does. | PROPOSE FIX | A reset forgets the record of a library it could not read, so Check for Updates offers it. |
| F2 | medium | Request: for an installed library whose repository is gone, the tool description and consent dialog promise its blocks leave the storefront, but they are left in place and the tool still answers success: true. | PROPOSE FIX | The description and the consent text say blocks stay when the library can no longer be read, and the answer tells the agent what stayed. |
| F3 | medium | Correctness: a library whose repository exists but has no 'main' branch is reported as 'Its GitHub repository ... can't be found', with advice to get access the SC already has. | PROPOSE FIX | The sentence says the repository can not be found, or has no such branch. |
| F4 | low | Correctness: remove_custom_block_library also accepts Demo Builder's own unticked libraries, removes their blocks under a 'custom block library' consent, and returns wrong instructions for adding them back. | PROPOSE FIX | A library from the catalog is not the tool's to remove. |
| F5 | low | Correctness: when the setting and the project spell a repository with different capitals, Configure hides the project's entry and shows the setting's one unticked, so the library still cannot be unticked. | PROPOSE FIX | Configure offers the project's own entry where both name the repository. |
| F6 | low | Fit: the destructive new tool is registered from inside registerStorefrontReportTool, the function documented as registering only the read-only get_storefront_report. | PROPOSE FIX | Registered beside the report tool, not inside it. |
