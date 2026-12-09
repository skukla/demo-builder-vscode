# Resolution of review aem-outage-blamed

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/handlers/storefrontSetup/storefrontSetupPhaseHelpers.ts, src/features/eds/services/appInstallationResolver.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhaseHelpers.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: a 403 (or 401) that AEM gives inside its answer now tells the SC AEM couldn't answer and to wait a minute, though it is a refusal, and the item keeps the sign-in sentence for 401 and 403. | PROPOSE FIX | The rule for 401 and 403 now reads the status AEM gives inside its answer too, with a test row. |
| F2 | low | Correctness: when AEM answers 200 with no code.status, the SC is still told there was no response from AEM and to check their connection. | DECLINE | There before this change; filed as its own item, and the note on EDS-87 corrected. |
