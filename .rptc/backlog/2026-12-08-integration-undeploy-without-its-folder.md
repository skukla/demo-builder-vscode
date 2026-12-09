---
id: AB-97
kind: fix
area: app-builder
needs: []
value: high
status: shipped
---

# An integration's undeploy runs without its folder

Filed 2026-12-08, found in the beta.154 walk (test 14.7) when an agent's `delete_project`
removed a throwaway project whose integration folder was already gone.

`teardownRemote` (`src/features/app-builder/services/appBuilderComponentTeardown.ts`) ran
`aio app undeploy` with `cwd: componentPath`, and `componentPath` was undefined: the
component's instance record and folder were missing. So the command ran from whatever folder
the extension host happened to be in, inside the project's Runtime namespace. That day it
failed harmlessly (`ENOENT … package.json`). Had that folder held another App Builder app,
the command would have undeployed THAT app from this project's namespace, which here was the
same namespace as another project's ERP.

Fix: the undeploy never runs without the component's own folder. With no folder, nothing is
run, and the removal says the integration's code could not be removed from here and may be
left in Adobe, naming the namespace, so it can be cleaned with
`delete_undeclared_runtime_code`. The reporting half is AB-98.

## Shipped so far

- 2026-12-08  fix(mesh): delete a mesh from an empty folder, never the project's (`265bbd09b`)
- 2026-12-08  fix(app-builder): never undeploy an integration without its folder (`9e9937c05`)
- 2026-12-09  Shipped in v1.0.0-beta.154. Its live test (14.8) moved to the beta.155 plan, untested, by the owner's decision of 2026-12-08.
