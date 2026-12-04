# Resolution of review aem-answer-without-a-status

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/github/githubAppService.ts, tests/features/eds/handlers/storefrontSetup/storefrontSetupPhaseHelpers.test.ts, tests/features/eds/services/github/githubAppService.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the same bug sits on the diagnostics path, where a 200 answer from AEM that is not JSON is reported as AEM being unreachable. | DECLINE | There before this change; filed. |
| F2 | low | Correctness: the parse error is dropped without being logged, so the log can no longer tell a non-JSON answer from valid JSON with no code status. | PROPOSE FIX | The parse error is written to the debug log. |
| F3 | low | Fit: the comment on the catch in `isAppInstalled` still says it handles JSON parse failures, which this change moved elsewhere. | PROPOSE FIX | The comment no longer lists JSON parse failures. |
