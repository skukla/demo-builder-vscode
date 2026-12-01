# Resolution of review toolbox-followup-review-3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/router.sh, .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh, tests/sop/toolboxTools.ts, .pipeline.yaml, tests/sop/toolingRegistry.ts, tests/sop/toolbox-tools.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the new unquoting turns any quoted bare 'ledger' word into a bare one, so with the line-41 arm `"npm run "*" ledger"` a quoted jest filter such as `npm run test -- -t "ledger"` is now refused as a hand-typed ledger run (the unquoted form was already refused before the change). | PROPOSE FIX | An npm command now counts only when ledger or plain:words is the script name (first non-flag word after npm run, a bash regex), and quotes are taken off only in that place. This also fixes the older over-match on the unquoted form. Proof cases: quoted and unquoted test filters named ledger, a test filter named plain:words, and a quoted argument to another script all pass (41 cases, all OK). |
| F2 | low | Fit: the rewritten header line is 106 characters, over the 100-character line limit. | PROPOSE FIX | Header re-wrapped; no line in the rule is over 100 characters (awk check). |
