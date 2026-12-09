---
id: AB-98
kind: fix
area: app-builder
needs: []
value: high
status: shipped
---

# A removal reports success when the integration's code may be left in Adobe

Filed 2026-12-08, found with AB-97 in the beta.154 walk (test 14.7).

With the integration's folder missing, `undeployAndCheck`
(`src/features/app-builder/services/appBuilderRemoveRun.ts`) read an empty declared list,
swallowed the failed undeploy as a log warning, and the leftover check, having nothing
declared to look for, called the namespace clean. The removal, and so `delete_project`,
answered plain success; the agent and the screen both said done while the code was never
undeployed. That breaks AI-91's rule (a call that did not do the thing does not say done)
and the reversibility rule (a leftover is said, never silent).

Fix: with no folder, the check is not run as if clean. The removal stops like any other
unverified leftover (card, workspace and project kept; a project delete stops and keeps the
project), saying in plain words that the code could not be undeployed from here and may
still be in the named namespace. Remove anyway (the card, or `remove_integration` with
`force:true`) then finishes and its result says what may be left.

## Shipped so far

- 2026-12-08  fix(mesh): delete a mesh from an empty folder, never the project's (`265bbd09b`)
- 2026-12-08  fix(app-builder): never undeploy an integration without its folder (`9e9937c05`)
- 2026-12-09  Shipped in v1.0.0-beta.154. Its live test (14.8) moved to the beta.155 plan, untested, by the owner's decision of 2026-12-08.
