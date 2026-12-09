# Resolution of review ab-99-mesh-delete-refused-review2

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/shell/meshDeleteCommand.ts, src/features/ai/server/actionDescriptors.ts, src/features/dashboard/ui/components/IntegrationsSummaryTile.tsx, src/features/mesh/services/meshCheckHelpers.ts, src/features/mesh/services/meshDeployment.ts, tests/features/dashboard/ui/components/IntegrationsSummaryTile.test.tsx

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the tile shows 'Removal stopped' for a mesh record in cases where the mesh card does not (an action running, deploying, no mesh component id, no mesh status), breaking the file's promise that the dot never disagrees with the card. | PROPOSE FIX | The tile counts the mesh's flag only when hasMesh (the mesh has a card); new test for a mesh record with no card. The in-flight gap (a retry running) is the same the tile already has for integration cards, which also hide the flag while deploying: the tile has no in-flight input, so it is left as it is for both. |
| F2 | low | Fit: the shared check for every 'aio api-mesh' answer (delete, update, get) lives in a module named for the delete command, so it is hard to find under that name. | PROPOSE FIX | Module header now says it also holds saysNoMeshFound and that deploy and status check use it. |
