# Resolution of review pl-124-slice5-dashboard-rest-review6

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/datapackZipHandlers.ts, src/features/data-installer/handlers/dataInstallerHandlers.ts, tests/core/utils/failureSentence.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: plainFailure still spells out the knownCause rule by hand (there before this change); it cannot call knownCause as placed, because failureSentence.ts imports plainText.ts, so the fix is to move knownCause into plainText.ts and use it here. | DECLINE | plainFailure is the one place that always answers (it falls back to COULDNT_TELL) and sits in the toolkit file below failureSentence.ts; moving knownCause and its KnownCause type into plainText.ts to save one expression would move the area-translator seam into the base toolkit. Recorded in review 4 already; the five callers that shape a sentence from a cause now share knownCause. |
