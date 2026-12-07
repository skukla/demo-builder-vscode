# Resolution of review headless-create-store-and-libraries-fixes

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/handlers/storefrontSetup/storefrontSetupPhase2-blockLibraries.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the test saves, overwrites and restores projectBlockLibraries by hand in try/finally, where jest.spyOn(...).mockImplementation(actual) would be undone automatically by the repo's restoreMocks setting and would not need the Record<string, unknown> cast. | PROPOSE FIX | Replaced the hand restore with jest.spyOn(...).mockImplementation(actual), undone by restoreMocks; the cast and try/finally are gone. The test still fails with the native-library rule removed. |
