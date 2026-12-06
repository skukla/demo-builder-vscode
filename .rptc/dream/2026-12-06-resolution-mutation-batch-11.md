# Resolution of review mutation-batch-11

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/projects-dashboard/services/edsExternalCleanup-progress.test.ts, tests/features/projects-dashboard/services/projectDeletionService-datapackOutcome.test.ts, tests/features/eds/services/catalogEnumeration.test.ts, tests/features/eds/services/storeViewProducts.test.ts, tests/features/eds/services/storefrontConfigParams.test.ts, tests/features/eds/services/blockCollectionHelpers.test.ts, tests/features/eds/services/blockCollectionHelpers.testUtils.ts, tests/features/eds/services/blockCollectionHelpers-multiLibrary-dedup.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the size-check exemption for blockCollectionHelpers.test.ts does nothing, since the file is 248 lines against a 500-line warning and 750-line error, and it would let the file grow past the CI limit unchecked. | DECLINE | Right, and there before this change. Filed as PL-135 and fixed in its own commit straight after this one: delete .testfilesizerc.json (the size script treats a missing file as no exemptions; checked). |
