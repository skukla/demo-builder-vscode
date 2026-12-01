# Resolution of review pl124-slice4-rr-c

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/core/utils/githubUrlParser.ts, src/features/eds/handlers/checkRepoReadinessHandler.ts, src/features/eds/handlers/daLive/edsDaLiveAuthHandlers.ts, src/features/eds/handlers/edsGitHubHandlers.ts, src/features/eds/handlers/edsHandlers.ts, src/features/eds/handlers/importStorefrontZipHandler.ts, src/features/eds/handlers/probeSharedDemoHandler.ts, src/features/eds/handlers/refreshBlockLibraryHandler.ts, src/features/eds/handlers/siteAccessHandlers.ts, src/features/eds/handlers/storeStructureHandler.ts, src/features/eds/handlers/storefrontSetup/storefrontSetupHandlers.ts, src/features/eds/services/reset/edsResetFinalize.ts, src/features/eds/services/reset/edsResetMeshHelper.ts, src/features/eds/services/reset/edsResetPreflight.ts, src/features/eds/services/reset/edsResetRun.ts, src/features/eds/services/reset/edsResetService.ts, tests/features/eds/services/reset/edsResetUI-answered.test.ts, tests/features/eds/services/reset/removalOwnRefusals.test.ts, tests/features/eds/services/reset/sampleDataRemovalChanges.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: gitHubSourceProblem wraps the whole sentence of ours in notYetPlain, which the request forbids, so a refused name containing a network phrase (e.g. 'fetch failed') turns the answer into 'No answer came in time.' and hides which name was refused. | PROPOSE FIX | Done: gitHubSourceProblem checks the names directly and returns plainLine`Invalid GitHub owner: "${notYetPlain(owner)}"` (and repo); assertGitHubName shares the same predicate. |
| F2 | low | Correctness: each 'not removed' line is a name plus a raw reason wrapped whole in notYetPlain, so a network word in the reason drops the name of the resource left behind from the answer's error. | PROPOSE FIX | Done: removeWhatSetupMade returns shown lines built per row (notYetPlain on the id and on the reason only) beside the raw left lines, which still go to the log and data.left. |
| F3 | low | Request: the list is joined with a hand-written reduce over plainLine rather than plainJoin, as the request says; the deviation keeps the '; ' wording but is not explained, and the toolkit has no helper for it. | PROPOSE FIX | Done: a comment says the '; ' join is kept because plainJoin and plainList would change the words. |
| F4 | low | Fit: the return object opens on one line and closes with a lone `};` on the next, matching neither single-line nor multi-line object layout used elsewhere in the file. | PROPOSE FIX | Done: the return object is laid out on separate lines. |
