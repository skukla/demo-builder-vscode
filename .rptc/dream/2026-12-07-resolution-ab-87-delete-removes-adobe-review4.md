# Resolution of review ab-87-delete-removes-adobe-review4

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/deleteProjectTool.ts, src/features/app-builder/services/appBuilderRemoveRun.ts, src/features/dashboard/handlers/appBuilderComponentRemove.ts, src/features/dashboard/handlers/projectDeleteAdobeDoor.ts, src/features/projects-dashboard/services/adobeDeploymentRemoval.ts, src/features/projects-dashboard/services/projectDeletionService.ts, src/features/projects-dashboard/services/projectsBatch.ts, tests/features/ai/server/deleteProjectTool-adobe.test.ts, tests/features/app-builder/services/appBuilderComponentRunner-storefrontGoing.test.ts, tests/features/dashboard/handlers/appBuilderComponentHandlers-remove.test.ts, tests/features/dashboard/handlers/projectDeleteAdobeDoor.test.ts, tests/features/projects-dashboard/services/projectDeletionService-adobe.test.ts, tests/features/projects-dashboard/services/projectsBatch-adobe.test.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: storefrontWent counts only github/daLive rows, so deleting a headless project whose package needs the mesh ends a completed delete with 'Without it, the storefront won't work' about a storefront that was deleted with the project folder, and attempts a republish. | PROPOSE FIX | Fixed: a project with no Edge Delivery storefront counts as storefront going (its frontend is in the project folder the delete removes), so no republish and no needed-mesh note. Test: headless project in projectDeletionService-adobe; the agent test now expects storefrontGoing true for its storefront-less project. |
| F2 | medium | Correctness: with the new partial keep, the result says 'API Mesh and integrations kept' while an integration was removed, and the kept mesh is in neither removed nor left. | PROPOSE FIX | Fixed: a partial keep names what stayed ('API Mesh kept: Other Demo also uses its Adobe workspace.') and lists it in left; a whole keep keeps the window's sentence. Tests updated in projectDeletionService-adobe. |
| F3 | low | Correctness: no test pins storefrontGoing true for a DA.live site deletion, so removing 'daLive' from storefrontWent would pass the suite. | PROPOSE FIX | Fixed: a test deletes the DA.live site with the repository kept and expects storefrontGoing true. |
| F4 | low | Fit: the firstOnlineRow comment claims a caller may hand in a list with other rows, which no caller does. | PROPOSE FIX | Fixed: the slice and its comment are gone; storefrontWent reads cleanupResults, which each caller hands in empty. |
| F5 | low | Request: the delete_project description still says the mesh and integrations are kept when another project uses the same Adobe workspace, but since the F2 fix that is decided per mesh or integration by its own workspace. | PROPOSE FIX | Fixed: the description says each one in a workspace another local project uses is kept, adobe.kept says why and adobe.left lists it; docs/systems/mcp-server.md and the changelog say the same. |
