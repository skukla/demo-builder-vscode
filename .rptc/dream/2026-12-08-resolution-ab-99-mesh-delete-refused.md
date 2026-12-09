# Resolution of review ab-99-mesh-delete-refused

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/appBuilderComponentTeardown.ts, src/features/app-builder/services/appBuilderRemoveRun.ts, src/features/app-builder/services/meshRemoval.ts, src/features/dashboard/ui/components/integrations/FlaggedCardDialogs.tsx, src/features/dashboard/ui/components/integrations/IntegrationsGrid.tsx, src/features/dashboard/ui/components/integrations/integrationCardModel.ts, tests/features/app-builder/services/appBuilderComponentRunner-meshDeleteRefused.test.ts, tests/features/dashboard/ui/components/integrations/IntegrationsGrid-reinstall.test.tsx, tests/features/dashboard/ui/components/integrations/integrationCardModel-mesh.test.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the request asked to test a delete that exits 1, but every refused or no-mesh fake in the new test uses exit code 2. | PROPOSE FIX | teardownRemote test now runs exit 1 and exit 2 (it.each). |
| F2 | medium | Correctness: the dashboard Integrations tile's removal-stopped warning ignores a mesh entry, so a mesh whose removal now stops is flagged on its card but not on the tile. | PROPOSE FIX | Tile now reads removalStopped off every keyed entry, the mesh included; new tile test for a stopped mesh removal. |
| F3 | low | Correctness: the workspace phrase falls back to project.adobe.workspace, which is the workspace ID, so the SC can read a raw ID instead of a workspace name. | PROPOSE FIX | Dropped the project.adobe.workspace fallback; with no title the phrase is 'its Adobe workspace'. |
| F4 | low | Correctness: every error from the teardown, including a timeout or a local failure in withOrgContext, is described to the SC as 'Adobe refused the delete'. | PROPOSE FIX | Wording is now 'the delete did not go through'; Adobe's raw words stay in agentDetail and the log. |
| F5 | low | Correctness: the remove tool's agent description names api-mesh:delete but lists only clean-ups and Runtime leftovers as causes of COMPONENT_REMOVAL_STOPPED, not a refused mesh delete. | PROPOSE FIX | remove_integration description gains one sentence: a mesh delete that does not go through stops the same way; force:true finishes with a warning naming the workspace. |
| F6 | low | Fit: the 'no mesh found' predicate is now written a third time instead of shared, past the repo's rule of three. | PROPOSE FIX | Exported saysNoMeshFound from core/shell/meshDeleteCommand.ts and used it in teardown, meshDeployment.meshNotFound and both meshCheckHelpers checks (behaviour unchanged; mesh suites green). |
