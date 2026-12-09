# Resolution of review ai-92-eds-117-workspaces-and-cancel

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/adobeTools.ts, src/features/ai/server/cloudResourceTools.ts, src/features/eds/services/storefront/siteRegistrationRemoval.ts, src/features/eds/services/storefront/storefrontCodeRemoval.ts, tests/features/ai/server/adobeTools.test.ts, tests/features/ai/server/cloudResourceTools-siteCode.test.ts, tests/features/eds/services/storefront/storefrontCodeRemoval.test.ts, docs/systems/mcp-server.md, src/features/projects-dashboard/services/edsExternalCleanup.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: after select_org alone, list_workspaces passes {orgId: new org, projectId: undefined}, so readWorkspaces pairs the newly selected org with the auth cache's project, which may belong to another org. | PROPOSE FIX | list_workspaces now answers 'No project selected, call select_project first' when a target is stored without a project, as select_workspace does; test added. |
| F2 | medium | Request: on the cancel path (repo with no scripts/aem.js) the site entry is still left behind, with no message, when the entry read fails or there is no DA.live token, so cancel does not always remove the entry as asked. | PROPOSE FIX | New StorefrontRepoDeletionDeps.siteRegisteredHere, set by performEdsCleanup (the cancel and project-delete path): a repo with no scripts/aem.js then tries the record delete even when the read fails, and reports what the service says; unit and integration tests added. |
| F3 | medium | Correctness: the Delete window and delete_project now report an already-gone repository as successfully deleted and say nothing about its site code on aem.live, which can no longer be listed or removed; before, the 404 showed a failure row. | PROPOSE FIX | The already-gone answer now carries code: stillServing from the aem.live probe, with a summary saying the code could not be listed whenever aem.live may still serve it, so the Delete window shows a site-code row; the log line says 'already gone'; delete_github_repo returns siteCode too. Integration test added. |
| F4 | low | Fit: the doc says siteConfiguration is returned 'when a record was found', but the already-gone path also returns it when nothing was found: no DA.live sign-in, or an unreadable entry where the delete was tried anyway. | PROPOSE FIX | Doc paragraph and tool description now say siteConfiguration is also set when the record could not be checked, and describe siteCode. |
