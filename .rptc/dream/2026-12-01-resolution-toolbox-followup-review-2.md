# Resolution of review toolbox-followup-review-2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh, tests/sop/toolboxTools.ts, .pipeline.yaml, tests/sop/toolingRegistry.ts, tests/sop/toolbox-tools.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: a quoted path inside a double-quoted bash -c (`bash -c "node 'scripts/plainWords.mjs' gaps"`) is still missed, and the header names only the `bash -c '…'` form while no proof case pins this one. | PROPOSE FIX | Unquoting now runs first and the bash -c command is read from the unquoted text, so both bash -c quote forms are refused; two proof cases, and the header no longer lists it as a miss. |
| F2 | low | Correctness: a quoted npm script name (`npm run "plain:words" -- gaps`, `npm run 'ledger'`) gets past the rule and is neither listed nor pinned, though the header says every miss is pinned; this was there before the change. | PROPOSE FIX | Unquoting also covers a quoted plain:words or ledger word; router.sh's quick filter admits `npm run '` and `npm run \"` so the payload reaches the rule. Proof cases for both, plus a control that grepping for the bare word ledger still passes (37 cases, all OK). |
