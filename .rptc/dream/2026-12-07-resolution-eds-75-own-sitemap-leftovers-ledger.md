# Resolution of review eds-75-own-sitemap-leftovers-ledger

Date: 2026-12-07
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/mutation-equivalents.ledger.json

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: removing the whole second helixPageDiscovery entry also dropped its still-valid half, the equivalent mutant on `return webPath || '/';`, which remains in the new code and is now unrecorded. | PROPOSE FIX | Re-added a one-anchor entry for `return webPath || '/';` (1 mutant, the prefix-only reason) with the ledger tool; the ledger enforcer passes. |
| F2 | low | Correctness: the moved entry's reason cites 'the final guard on line 119', but that guard is at line 104 in the staged module (99 before the change), so the reference was already wrong and now drifts further. | DECLINE | There before the change. This one entry was rewritten here to name the guard by its text; the general problem (reasons that cite line numbers, unchecked by the enforcer) is filed. |
