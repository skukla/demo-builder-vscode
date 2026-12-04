# Resolution of review periodic-checks-and-walk-fixes

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: .gitignore, .pipeline.yaml, .rptc/plans/evaluation-mode/battery/run.mjs, .rptc/plans/pattern-conformance-audit/harness/craft-census.mjs, scripts/dataInstallerDrift.d.ts, scripts/dataInstallerDrift.js, scripts/edsDrift.js, scripts/mutationSweep.mjs, src/core/state/stateManager.ts, src/features/project-creation/ui/styles/build-areas.css, src/features/projects-dashboard/handlers/projectsListBrowse.ts, tests/core/state/stateManager-loadProjectFromPath.test.ts, tests/features/projects-dashboard/handlers/dashboardHandlers-projectList.test.ts, tests/features/projects-dashboard/handlers/dashboardHandlers.test.ts, tests/scripts/dataInstallerDrift.test.ts, tests/scripts/edsDrift.test.ts, tests/sop/toolboxTools.ts, tests/sop/toolingRegistry.ts, scripts/lib/localSettings.d.ts, scripts/lib/localSettings.js, tests/features/project-creation/ui/steps/buildAreaStripWidth.test.ts, tests/scripts/localSettings.test.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: every project now keeps the mesh status the projects list worked out, so a project opened as 'stale' and then reset still reads as out of date after its mesh was redeployed. | PROPOSE FIX | updateMeshState sets meshStatusSummary to deployed, with a test. |
| F2 | medium | Correctness: saveProjectConfigOnly cannot clear a remembered mesh status and nothing removes entries, so a project an agent creates can keep 'not-deployed', or a deleted namesake's status, after its mesh deployed. | PROPOSE FIX | The same fix: every mesh deploy goes through updateMeshState. Without a deploy record the status reads not deployed whatever the list kept. |
| F3 | low | Request: the mutation re-measure records its date after a short run that measured one module, so a release does not really wait for it. | PROPOSE FIX | The date needs the whole list, or a night of 480 minutes. |
| F4 | low | Correctness: the EDS drift check now picks the storefront itself but never prints which one, so a drifted or failed line, or a captured fixture, cannot be traced to a site. | PROPOSE FIX | The check prints owner/repo first, on the console only. |
| F5 | low | Correctness: running program-metrics also records test-strategy-scan as done, although that run throws the census output away. | PROPOSE FIX | program-metrics passes --no-date. |
| F6 | low | Fit: the tool registry still says the drift checks need variables typed in, which this change made untrue for the data installer check. | PROPOSE FIX | Both reasons name the sign-in each check needs. |
