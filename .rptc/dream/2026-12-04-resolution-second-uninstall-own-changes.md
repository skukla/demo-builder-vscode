# Resolution of review second-uninstall-own-changes

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/plainFailure.ts, src/features/data-installer/removalChanges.ts, src/features/data-installer/services/demoBuilderEngine/askedKinds.ts, src/features/data-installer/services/demoBuilderEngine/b2bContainers.ts, src/features/data-installer/services/demoBuilderEngine/engineRemoval.ts, src/features/data-installer/services/demoBuilderEngine/impliedRemovals.ts, src/features/data-installer/services/demoBuilderEngine/recordFingerprints.ts, src/features/data-installer/services/demoBuilderEngine/refusedRows.ts, src/features/data-installer/services/demoBuilderEngine/removalRuns.ts, src/features/data-installer/services/demoBuilderEngine/removers.ts, src/features/data-installer/services/demoBuilderEngine/repeatInstall.ts, src/features/data-installer/ui/dataTypeLabel.ts, tests/features/data-installer/removalChanges.test.ts, tests/features/data-installer/services/demoBuilderEngine/b2bContainers.test.ts, tests/features/data-installer/services/demoBuilderEngine/memoryStore.b2b.testUtils.ts, tests/features/data-installer/services/demoBuilderEngine/memoryStore.testUtils.ts, tests/features/data-installer/services/demoBuilderEngine/removalTwice.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: when a company and its shared catalog are both being removed and the catalog delete is refused or the run stops before it, the company's link stays on the record after the company is deleted, so the next uninstall still asks about a change the uninstall made. | PROPOSE FIX | Fixed: a company or category link is listed under its catalog and its member, and leaves the record with whichever goes first. Tested with the catalog delete refused, and with a removal that stops on it. |
| F2 | low | Request: a record an earlier version already left with links to deleted companies or categories keeps asking at every uninstall while the catalog stays, because nothing drops those links, even after the SC answers 'drop'. | PROPOSE FIX | Fixed: after a removal that kept part, a link its catalog was read not to hold any more leaves the record. An unread catalog keeps its links. Tested with a record an earlier version left; the backlog note is corrected. |
| F3 | low | Fit: the change turns MEMBER_KIND into a second copy of the MEMBER_KINDS table that sharedCatalogKinds.ts already has, against the request's 'Reuse what is there; no second way of doing a job'. | PROPOSE FIX | Fixed: removers.ts uses the table sharedCatalogKinds.ts already had, now exported; the copy is gone. |
