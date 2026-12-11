# Resolution of review pl94-min-release-age

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: .npmrc

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the comment's list of commands the setting affects leaves out `npm audit fix`, which the setting makes keep a vulnerable version and exit non-zero when the fix is under 3 days old. | PROPOSE FIX | Fixed: the comment now says the setting also holds back npm audit fix (refused, non-zero exit) and names min-release-age-exclude. Checked against the installed npm 11.19.1's docs/content/using-npm/config.md lines 1240-1242. |
