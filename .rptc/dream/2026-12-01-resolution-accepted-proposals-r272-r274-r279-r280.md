# Resolution of review accepted-proposals-r272-r274-r279-r280

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/15-jest-concurrent.rule, .claude/hooks/rules/15-jest-concurrent.proof.sh, scripts/block-examples/tool.mjs, scripts/block-examples/githubCode.mjs, scripts/block-examples/sourceModules.mjs, scripts/datapackCheck.mjs, scripts/generate-convention-index.mjs, tests/sop/toolboxTools.ts, .pipeline.yaml

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the job match checks every job folder's pid file, including finished jobs, so a reused pid can make the refusal say a dead job owns a stray jest run. | PROPOSE FIX | Fixed: the job loop skips a folder that has result.json (a finished job). Hook proof re-run: every case OK, exit 0. |
| F2 | low | Correctness: staleLines compares sets of lines, so an index that is stale only by line order or a duplicated line fails the check with an empty +/- list. | PROPOSE FIX | Fixed: when no line is missing either way, staleLines names the first line that differs. Control: two index lines swapped gave '(same lines, different order or count; first difference at line 20)'; file restored. |
| F3 | low | Correctness: a missing or unreadable zip path is reported as a FAIL pack (exit 1) instead of a run that could not happen (exit 2). | PROPOSE FIX | Fixed: missing paths are found before anything loads and reported as COULD NOT RUN, exit 2. Verified with a missing path (exit 2). |
| F4 | low | Fit: the new block_examples render overlaps the existing generated block_examples_render tool, so two toolbox tools now run the same check with nothing saying which to use. | PROPOSE FIX | Fixed: RUN_FOR_TOOLBOX maps block-examples:render to null (the same pattern as ledger), so the generated block_examples_render line is gone from .pipeline.yaml and block_examples render is the one tool. toolbox-tools and tooling-registry tests pass. |
| F5 | low | Fit: the header says these are the dry run's own checks with nothing re-implemented, but the dry run also applies layerProblems, which this tool does not run. | PROPOSE FIX | Fixed: the header says the store-layer checks (layerProblems) need the store's websites and stores and are not run here. |
