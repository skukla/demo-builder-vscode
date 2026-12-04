# Resolution of review di-23-turned-off-warning-fix

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/projectDatapackInstallDeps.ts, tests/features/data-installer/services/projectDatapackInstallDeps-wiring.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the new warning also fires when only the library's first try is refused, so the log says the pack could not be read although the Data Installer is asked next and can supply it; when signed out the same line prints twice. | PROPOSE FIX | Only the Data Installer refusing warns, once; the library is the first try and stays quiet here. |
