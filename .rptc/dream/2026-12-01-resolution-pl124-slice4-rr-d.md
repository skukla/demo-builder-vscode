# Resolution of review pl124-slice4-rr-d

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/handlers/projectCommandHelper.ts, src/core/vscode/operationProgress.ts, src/core/vscode/operationPrompt.ts, src/features/authentication/handlers/consoleCreateGate.ts, src/features/authentication/handlers/deleteAdobeProjectHandler.ts, src/features/authentication/handlers/projectHandlers.ts, src/features/authentication/handlers/renameAdobeProjectHandler.ts, src/features/authentication/handlers/workspaceHandlers.ts, src/features/authentication/services/projectOrgGuard.ts, src/features/components/handlers/componentHandlers.ts, src/features/lifecycle/services/projectResetMesh.ts, src/features/mesh/handlers/deployHandler.ts, src/features/mesh/services/deployMeshWithFeedback.ts, src/features/mesh/services/meshDeployLock.ts, src/features/mesh/services/meshDeployWording.ts, src/features/project-creation/handlers/checkGitHubAppHandler.ts, src/features/project-creation/handlers/executorEditApply.ts, src/features/projects-dashboard/handlers/projectFromPath.ts, src/features/projects-dashboard/handlers/projectsBatchHandlers.ts, src/features/projects-dashboard/handlers/projectsListBrowse.ts, src/features/projects-dashboard/handlers/projectsListLifecycle.ts, src/features/projects-dashboard/handlers/projectsListOpen.ts, src/features/projects-dashboard/handlers/projectsListTransfer.ts, src/features/projects-dashboard/services/projectRenameService.ts, src/features/updates/handlers/updatesModalHandlers.ts, tests/features/mesh/commands/deployMesh-outcomes.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the agent-only sign-in refusal that names the tool sign_in is marked plain(...) instead of going through notYetPlain. | PROPOSE FIX | Done: auth: notYetPlain('Adobe sign-in required. Sign in (sign_in), then retry.'). |
| F2 | medium | Request: refusals that name payload fields (projectId, orgId, projectPath, pinned) are marked plain(...) instead of notYetPlain, here and at renameAdobeProjectHandler.ts:38 and projectsListLifecycle.ts:166. | PROPOSE FIX | Done: the three field-name refusals go through notYetPlain. |
| F3 | medium | Request: a sentence of ours with a raw catalog id in it is wrapped whole in notYetPlain instead of plainLine with notYetPlain on the id only. | PROPOSE FIX | Done: plainLine with notYetPlain on the id only. |
| F4 | medium | Request: the 'Rename failed and could not be undone' sentence is wrapped whole in notYetPlain instead of plainLine with notYetPlain on newPath and plainName on oldName. | PROPOSE FIX | Done: plainLine with notYetPlain on newPath and plainName on oldName. |
