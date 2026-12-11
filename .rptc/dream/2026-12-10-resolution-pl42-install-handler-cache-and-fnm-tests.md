# Resolution of review pl42-install-handler-cache-and-fnm-tests

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/prerequisites/handlers/installHandler-happyPath.test.ts, tests/features/prerequisites/handlers/installHandler-fnmShell.test.ts, tests/features/prerequisites/handlers/installHandler-decisions-final.test.ts, tests/features/prerequisites/handlers/installHandler.test.ts, jest.pl22.config.js, .rptc/backlog/2026-09-04-redundant-test-read.md

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the comment explaining why the install path must clear the cache (a stale cache makes an SC see the old version after installing) was deleted with the happyPath block, and the kept decisions-final block has no equivalent. | PROPOSE FIX | Fixed: a four-line comment above the kept describe in decisions-final says why the check exists and what an SC would see without it. |
