# Resolution of review pl-124-slice-2e-2-review-3

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, tests/sop/own-sentences.ledger.json, tests/sop/progress-surface.ledger.json, tests/features/lifecycle/services/projectResetService-meshContext.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the normalizeIdentifierName entry's reason cites 'line 83' for its sibling row, which this change moved to line 85, so the prose reference is now stale. | PROPOSE FIX | Fixed: the reason names the sibling step (normalizeRepositoryName) instead of a line number, so it cannot go stale again. |
| F2 | low | Fit: the migrateStorefrontNames throw-path entry's reason cites 'line 197'; it was already wrong before this change (the row was at 198) and the change moved it to 203 without fixing it. | PROPOSE FIX | Fixed (it was there before): the reason says 'the outcome record above it' instead of a line number. |
| F3 | low | Fit: the test checks the text passed to logger.error, which the handbook forbids, written through mock.calls so the enforcer's toHaveBeenCalledWith pattern does not catch it (other suites already do the same). | CONTEST (source docs/development/handbook.md:1663, VERIFIED) | The convention's reason is that such an assertion 'pins log wording, not behaviour'. This check asserts no wording of ours: it asserts that the raw words the test fed in ('aio exploded') survive into the log, which is the behaviour PL-124 requires of every door that answers with a sentence of ours (the raw text must still reach the log, or the reason is lost). Changing our log wording cannot break it. |
