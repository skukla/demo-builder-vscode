# Resolution of review ab-87-delete-removes-adobe-fixes

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/projects-dashboard/deleteWords.ts, src/features/projects-dashboard/services/deleteSignInRefusals.ts, src/features/projects-dashboard/services/adobeDeploymentRemoval.ts, src/features/projects-dashboard/services/projectDeletionService.ts, src/features/projects-dashboard/services/projectsBatch.ts, src/features/projects-dashboard/ui/components/BatchDeleteQuestions.tsx, tests/features/projects-dashboard/services/projectDeletionService-adobe.test.ts, tests/features/projects-dashboard/services/projectsBatch-adobe.test.ts, tests/features/ai/server/deleteProjectTool-adobe.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the F1 fix stops counting later batch projects as users of the shared workspace before they have run, so when a later project's delete stops (or its Adobe box is unticked) the earlier project has already removed the shared API Mesh and integrations, and the kept project's records name deployments that no longer exist. | PROPOSE FIX | Fixed: an earlier project now removes only the meshes and integrations no later batch project on the same workspace also records (laterOnWorkspace + KeptForLater in adobeDeploymentRemoval.ts, planAdobe in projectDeletionService.ts); the ones a later project records stay for it to remove, with the kept sentence on the row. So a later project that stops still records real deployments, and nothing is removed twice. Tests: 'removes what only this one has, leaves it what it records too' and 'removes nothing, and asks no sign-in, when a later project in the batch records all of them'. |
| F2 | low | Fit: the module header still says it holds the batch window question's words, but adobeKeptSentence is now also the run's note imported by the extension-host delete service. | PROPOSE FIX | Fixed: deleteWords.ts header now names both readers, the window and the delete's row note. |
| F3 | low | Fit: the module header says a refused sign-in only skips the step that needed it, but the newly moved ADOBE_NOT_SIGNED_IN refuses the whole delete, so the header misdescribes the module. | PROPOSE FIX | Fixed: deleteSignInRefusals.ts header now says the Adobe refusal is the exception that stops the whole delete, pointing to adobeRefusalBeforeDelete for why. |
