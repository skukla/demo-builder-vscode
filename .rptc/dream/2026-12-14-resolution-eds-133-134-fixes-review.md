# Resolution of review eds-133-134-fixes-review

Date: 2026-12-14
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/configCdnCheck.ts, src/features/ai/server/storefrontTools.ts, src/features/eds/services/storefront/storefrontContentRepublishService.ts, src/features/eds/services/configSyncService.ts, src/features/eds/services/storefront/localCopyRefresh.ts, tests/features/eds/services/configCdnCheck.test.ts, tests/features/eds/services/configSyncService.test.ts, tests/features/eds/services/storefront/storefrontContentRepublishService.test.ts, tests/features/eds/services/storefront/storefrontContentRepublishService-storeChange.test.ts, tests/features/eds/services/storefront/storefrontRepublishService.test.ts, tests/features/eds/services/storefront/storefrontSyncService-localCopy.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the files that match GitHub are deleted before the second pull runs, and a second pull that fails for any reason filesInTheWay cannot parse (network, auth, a 'would be removed' section) returns [], so the files stay gone and the caller is told there was no clash. | PROPOSE FIX | Fixed: pullFastForward now answers {ok, inTheWay}; dropAndPull keeps the bytes of every held file and writes them back when a drop fails or the second pull fails for any reason. New real-git test makes GitHub vanish between the two pulls and asserts config.json is back; a mutation removing the restore is caught. |
| F2 | medium | Fit: holdsGitHubCopy and dropHeldUntracked copy the 'untracked file holds GitHub's copy' check and its removal, which already exist as verdictOf and drop in localStorefrontRefresh.ts, so the rule now has two implementations that can drift apart. | PROPOSE FIX | Fixed: parseStatus, verdictOf, drop and shellGitStep live once, exported, in the vscode-free localCopyRefresh.ts; localStorefrontRefresh.ts and localCopyLevel.ts import them. realGit.ts now wraps exec too, with a control. |
| F3 | low | Fit: the module header still says git touches no file when it refuses a fast-forward, but after this fix the module itself deletes files when git refuses. | PROPOSE FIX | Fixed: the module header describes the set-aside-and-restore rule and where the shared rule lives. |
