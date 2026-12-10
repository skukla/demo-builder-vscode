---
id: AB-99
kind: fix
area: app-builder
needs: []
value: med
status: built
---

# Mesh removal reports success when the mesh delete failed

Filed 2026-12-08, from the second review of the AB-97/AB-98 follow-up (the mesh delete that
runs from an empty folder). The defect was there before that change; the change sends meshes
with a missing folder down the same path.

The mesh branch of `teardownRemote`
(`src/features/app-builder/services/appBuilderComponentTeardown.ts`) runs
`MESH_DELETE_COMMAND` and returns without reading the exit code. The command executor runs
with `reject: false`, so a refused delete (wrong workspace, expired sign-in) does not throw.
Even if it did, `undeployAndCheck` (`appBuilderRemoveRun.ts`) only logs a failed teardown and
returns `undefined` for a mesh, with no check afterwards. `removeAppBuilderComponent` then
drops the mesh's record. So Remove and `delete_project` say done while the mesh may still be
in Adobe, with nothing in the project that points to it. That breaks AI-91's rule (a call
that did not do the thing does not say done) and the reversibility rule.

Fix: a non-zero mesh delete is a failure, except "no mesh found", which means already gone
(check the CLI's real wording first; `creationFailureCleanup.ts` quotes "No mesh found"). A failed mesh delete stops the removal the
way an unverified integration undeploy does (card, workspace and project kept), and Remove
Anyway finishes with a warning saying the mesh may still be in the named workspace. Test it
with a delete that exits 1.

## Shipped so far

- 2026-12-09  Re-checked 2026-12-08: still true. Only commit naming it (265bbd09b, in v1.0.0-beta.154) files it. teardownRemote still ignores the mesh delete's exit code and undeployAndCheck returns undefined for a mesh, so removal drops the record either way. Cited files and functions exist; nothing it waits on. CLI wording read from aio-cli-plugin-api-mesh 5.7.3 delete.js: 'Unable to delete mesh. No mesh found for Org(...)', exit non-zero.
- 2026-12-09  2026-12-09: a third review was refused by the pipeline's round limit ([review-limit rounds] This change has had 2 reviews; 2 is the limit). Only the owner can lift it, with the question: May fix/ab-99-mesh-delete-failure have another review? The change stays uncommitted in its worktree, full checks passed.
- 2026-12-09  chore(backlog): mark the 9 December fixes built, and the two released ERP fixes shipped (`5d883a95b`)
- 2026-12-09  docs(plans): beta.155 tests for the four fixes merged on 9 December (`f093a3566`)
- 2026-12-09  docs(backlog): re-check logs for the six bugs, and three stalled items back to backlog (`236fc7ccb`)
- 2026-12-09  fix(mesh): removing a mesh stops when the mesh delete fails (`eee027907`)
