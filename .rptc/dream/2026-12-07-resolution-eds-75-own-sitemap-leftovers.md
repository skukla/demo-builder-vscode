# Resolution of review eds-75-own-sitemap-leftovers

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/daLive/daLiveContentReferences.ts, src/features/eds/services/daLive/daLiveOwnSitemap.ts, src/features/eds/services/helix/helixPageDiscovery.ts, src/features/eds/services/storefront/leftoverPages.ts, src/features/eds/services/storefront/missingPages.ts, tests/features/eds/services/daLive/daLiveContentCopy-extractReferencedPaths.test.ts, tests/features/eds/services/daLive/daLiveContentCopy-ownSitemap.test.ts, tests/features/eds/services/helix/helixPageDiscovery.test.ts, tests/features/eds/services/helix/helixService-preview-publish.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: storefronts created before this fix that already hold /fr/index in DA.live will now publish a live French page at /fr/ on Republish or a keep-content reset, because the slash fix makes a folder index publishable that the old /fr path never matched. | DECLINE | Out of scope, and the behaviour is right: Republish publishes every page the storefront's own DA.live content holds, and a storefront that holds /fr/index has that page. Before this fix the same page was silently never published, which is the bug being fixed. A full reset clears the stray copy, and new storefronts no longer copy it (the #nolocal change). Noted for the owner in the report. |
| F2 | low | Fit: the comparable() comment now states a false claim about another module: the republish no longer names folder pages without the slash, and 'Helix serves both as one page' contradicts this change's finding that the slash-less form 404s. | PROPOSE FIX | Rewrote the comparable() comment: Helix and the republish can spell one page differently (the 2026-10-16 case, a document listed with a slash), and a folder index is the other way round, named /x/ by helixPageDiscovery. Dropped 'serves both as one page'. |
