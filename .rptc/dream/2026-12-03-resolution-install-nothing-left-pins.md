# Resolution of review install-nothing-left-pins

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json, tests/sop/architecture-rules.exemptions.json, tests/features/prerequisites/handlers/installHandler-decisions-node.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the ledger row for the old Node guard was deleted, but the guard that replaced it (installHandler.ts:123) now only logs, so its mutants cannot be killed and no row records them. | PROPOSE FIX | The log-only guard is gone: the line moved into the one ending every nothing-to-install path shares. |
