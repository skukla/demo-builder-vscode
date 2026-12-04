# Resolution of review pl-124-slice5-di-review5

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/datapackTransfer.ts, tests/features/data-installer/services/datapackTransfer.test.ts, tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: what a 413 means is now decided in two places (the writer's English reason and the transfer layer's plain sentence), so the two can drift. | DECLINE | Kept: the writer's words are the agent's and the log's; the plain sentence keys on the status code, not on those words, so editing the English reason cannot change what the SC reads. Moving the plain sentence into the writer's DataInstallerApiError means making that class carry one, a wider change than this step (it is on the scan's list of classes still to convert). |
| F2 | low | Correctness: the slice-2a test proves the sentence is marked plain in recordedPack.ts only by reading the file text, never asking the scan. | PROPOSE FIX | Fixed: the test also asks the scan about recordedPack.ts (readAt returns no site). |
| F3 | low | Fit: Copy to Data Installer still shows the store's raw reason to the SC; this was there before the change. | PROPOSE FIX | Fixed: the copy button carries `shown` and reads the shared storeRefusal; reviewed in the sixth review. |
