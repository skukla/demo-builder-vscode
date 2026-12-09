# Resolution of review live-run-findings-review4

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json, scripts/mutation-equivalents.ledger.json, tests/features/ai/server/creationStoreList.test.ts, tests/features/project-creation/helpers/componentConfigFiles-storeAnalytics.test.ts, tests/features/eds/handlers/storefrontSetup/githubAppAgentPause.test.ts, tests/features/ai/server/createProjectTool-codeSyncPause.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Fit: the rename gets past the test-family check by its name alone: the suite is named for githubAppAgentPause.ts but imports and drives pauseForGitHubApp from storefrontSetupPhaseHelpers.ts, and copies that subject's existing suite's setup instead of sharing it. | PROPOSE FIX | githubAppAgentPause.test.ts now drives waitForAppTellingAgent from githubAppAgentPause.ts directly and imports nothing from the phase helpers. The one thing it lost, that the real gate tells a listening agent, is one test in the existing storefrontSetupPhaseHelpers.test.ts using that suite's own setup (checkGitHubAppForExistingRepo with onCreationPause set); a mutation making agentListening false is caught there. |
