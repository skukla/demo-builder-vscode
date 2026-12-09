---
id: AB-87
kind: fix
area: app-builder
needs: []
value: med
status: shipped
---

# Deleting a project leaves its mesh and App Builder integrations deployed

Filed 2026-11-18 from the beta.153 walk (U3.1, while choosing an Adobe project for an import).

## What happens

`runProjectDelete` (`src/features/projects-dashboard/services/projectDeletionService.ts`) removes
the datapack's data (`removeDataBeforeDelete`, line 73), the storefront's repository and DA.live
site (`performEdsCleanup`, line 90) and the local files (`deleteProjectFiles`, line 105). Nothing
in it, or in the other files under `services/`, touches Adobe: the API Mesh and every deployed
App Builder integration (runtime actions, event registrations) stay in the project's Adobe
workspace after the project is gone. Searched 2026-11-18: no `mesh`, `undeploy` or App Builder
call on the delete path.

## Why it matters

Whatever can be done can be undone (CLAUDE.md, property 1): an SC who creates and deletes demos
through the week leaves a mesh and integrations behind in each workspace, and the next demo
deployed there inherits them. EDS-73 is the same gap for the Configuration Service entry.

## Suggested fix

Delete offers the Adobe side as it offers the repository and the site: a ticked row, "Remove
the API Mesh and Integrations", that undeploys through the existing remove paths (the mesh
delete with `meshDeployLock`, `appBuilderRemoveRun` per integration). Kept, and said so, when
another local project uses the same workspace (the `sharedOnlineOf` pattern in
`sharedRepoProjects.ts`). The agent's `delete_project` gets it through `runProjectDelete`.

## Still true, and waiting on the owner (checked 2026-12-07)

Re-read on 2026-12-07 at f1603a7e1: `runProjectDelete` still makes no mesh, undeploy or App
Builder call. Not built, because three choices belong to the owner. The one removal door
for an integration is `removeWithCleanup` (`src/features/dashboard/handlers/appBuilderComponentRemove.ts`).
It is handler-layer, so it would be handed into `runProjectDelete` by its two callers,
`projectsBatchHandlers` and the agent's `delete_project`. It needs an Adobe sign-in. It may
undo an ERP store setup in Commerce. It can stop part way.

1. **If removing an integration stops, is the project kept?** Recommended: yes. Keep the
   project and its files, and list what was left, as a stopped datapack removal does today
   (EDS-65). Deleting the files would lose the only record of what is still deployed.
2. **The Adobe sign-in during a delete, and its order.** Recommended: ask for it the way the
   GitHub sign-in is asked for, and refuse the Adobe row when nobody can be asked (the agent
   with no window). Run the Adobe side AFTER the storefront side: a forced Adobe sign-in
   cancels the DA.live sign-in the storefront delete needs.
3. **The default.** Recommended: the new row, "Remove the API Mesh and Integrations", is
   ticked by default. It is kept, and the window says so, when another local project uses
   the same Adobe workspace.

## Shipped so far

- 2026-12-09  Shipped in v1.0.0-beta.154 (04aad2671, af3756e75; merge 2e1070aab). Live test 18.x moved to the beta.155 plan.
