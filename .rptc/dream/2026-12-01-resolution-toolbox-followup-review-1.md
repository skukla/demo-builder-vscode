# Resolution of review toolbox-followup-review-1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh, tests/sop/toolboxTools.ts, .pipeline.yaml

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: a quoted script path inside `bash -c` and a quoted path containing a space are still missed, yet the header no longer lists any quoted-path miss and no proof case pins them. | PROPOSE FIX | Both shapes are listed as misses in the rule header and pinned by two proof cases (33 cases, all OK). |
| F2 | low | Fit: the header still says quoted text is dropped with only the `bash -c` exception, and does not mention the new unwrapping of a quoted script-path word. | PROPOSE FIX | Header now names both exceptions: a quoted word that is just the script path keeps its text, and the quoted command of bash -c is read. |
| F3 | low | Correctness: the hand-listed `ledger` tool writes tracked files (`writes: true`) but has no `copy: false`, and the new derivation never reaches it, so a `job_start ledger` would lose its writes; this was there before the change. | PROPOSE FIX | ledger line gains copy: false; toolbox-tools.test.ts gains a test that every hand-listed tool whose registry entry writes declares copy: false (positive control: removing it turns the test red). |
| F4 | low | Fit: the reason given for keeping WRITES_TRACKED_UNFLAGGED (that `writes: true` would pull them out of the sweep) applies to only 2 of its 7 ids; the other 5 are not periodic and could carry `writes: true` with no effect on the sweep. | PROPOSE FIX | The five non-periodic writers are flagged writes: true in the registry; the hand list shrinks to the two periodic ones (health, validate:convention-proofs) with the reason stated for them. Generated yaml unchanged for them (they already had copy: false). |
