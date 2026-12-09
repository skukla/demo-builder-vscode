# Resolution of review ab-97-98-mesh-delete-empty-folder

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/shell/meshDeleteCommand.ts, src/features/app-builder/services/appBuilderComponentTeardown.ts, src/features/app-builder/services/appBuilderRemovalCleanup.ts, src/features/app-builder/services/appBuilderRemoveRun.ts, src/features/mesh/handlers/deleteHandler.ts, src/features/project-creation/handlers/creationFailureCleanup.ts, tests/features/app-builder/services/appBuilderComponentRunner-missingFolder.test.ts, tests/features/mesh/handlers/deleteHandler.test.ts, tests/features/project-creation/handlers/createHandler-cancellation.test.ts, tests/features/project-creation/handlers/createHandler-decisions.test.ts, tests/features/project-creation/handlers/createHandler-errors.test.ts, tests/core/shell/meshDeleteCommand.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the mesh branch of teardownRemote never reads the delete's exit code, so a mesh delete that Adobe refuses still lets Remove and delete_project report success and clear the mesh record, now also on the missing-folder path this change opens. | DECLINE | Right, and there before this change: the mesh delete's exit code was never read. Fixing it needs the removal to stop on a failed mesh delete (teardownRemote and undeployAndCheck both change) and needs 'no mesh found' told apart from a refusal, which is more than a small fix in the last review round. Filed as AB-99 with the fix described. |
