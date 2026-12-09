# Resolution of review ab-95-recreated-repository

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/ai/server/actionDescriptors.ts, src/features/app-builder/services/appBuilderComponentRunner.ts, src/features/app-builder/services/integrationReleaseSource.ts, src/features/app-builder/services/integrationSourceUpdate.ts, src/features/project-creation/services/appBuilderComponentRunnerDeps.ts, tests/features/app-builder/services/appBuilderComponentRunner-update.test.ts, tests/features/app-builder/services/integrationSourceUpdate-recreatedRepository.test.ts, tests/features/app-builder/services/integrationSourceUpdate.test.ts, tests/features/app-builder/services/integrationSourceUpdate.testUtils.ts, tests/features/updates/services/componentUpdater-rollback.test.ts, src/features/updates/services/componentUpdater.ts, src/features/app-builder/services/appBuilderRedeployRun.ts, src/features/app-builder/services/integrationUpdateCheck.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: a clone last brought up to date by hand (git pull, or git merge --ff-only origin/main), with no commits by the SC, is still never offered an update after its repo is recreated, and an update started anyway is refused as having 'commits of its own'. | PROPOSE FIX | Fixed: fast-forward lines of a pull from origin and of a merge of origin/<branch> count too, with a real-git test for three forms. |
| F2 | low | Request: when an SC's untracked file has the same name as a file in the new release, the update stops on every try and the SC is not told which file blocks it or what to do. | PROPOSE FIX | Fixed: the update is refused, names the files, and says to move or rename them. |
| F3 | low | Correctness: a move blocked by an SC's untracked file whose name contains 'network' or 'timeout' is now reported as a lost connection or a GitHub timeout, with a retry that cannot work. | PROPOSE FIX | Fixed with F2: that refusal carries no text of git's, and a test pins it. |
