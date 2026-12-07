# Resolution of review eds-75-sitemap-images

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/daLive/daLiveOwnSitemapImages.ts, src/features/eds/services/daLive/daLiveSpreadsheetCopy.ts, src/features/eds/services/daLive/daLiveOwnSitemap.ts, src/features/eds/services/daLive/daLiveContentOperations.ts, src/features/eds/services/edsPipeline.ts, tests/features/eds/services/daLive/daLiveOwnSitemapImages.test.ts, tests/features/eds/services/edsPipeline-stepGating.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new read-side 401 path that throws DaLiveAuthError has no test, and inside the pipeline it is swallowed by onError 'continue', so the documented re-auth prompt never happens on this path. | PROPOSE FIX | Added a test that a 401 on the sitemap read throws DaLiveAuthError, and the @throws doc now says the pipeline step logs it and goes on (the sitemap is still published as written), as sheet-publish does. |
| F2 | low | Correctness: readOgImage is exported but has no caller outside its file and no direct test, so its single-quote branch and its &amp;/&#38; decoding are never exercised. | PROPOSE FIX | readOgImage is no longer exported; a test now reads an og:image written with single quotes, content before property, and &amp; in the address. |
| F3 | low | Fit: DaLiveContentOperations now exposes its internal DaLiveApiClient as a public field for a single pipeline caller; it matches the local { apiClient, logger } dependency pattern but widens the class's surface. | CONTEST (source src/features/eds/services/daLive/daLiveContentOperations.ts:4, VERIFIED) | The class is the DA.live composition root and its header says it hands the wired services back as public fields; the client is one of them. A forwarder on DaLiveContentCopy instead would push that file over the 400-line limit the god-file ratchet enforces (it was 399). |
