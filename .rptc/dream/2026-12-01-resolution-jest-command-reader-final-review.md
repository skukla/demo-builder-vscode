# Resolution of review jest-command-reader-final-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/router.sh, .claude/hooks/jestCommand.py, .claude/hooks/rules/10-jest-pipe.rule, .claude/hooks/rules/10-jest-pipe.proof.sh, .claude/hooks/rules/11-jest-redirect.rule, .claude/hooks/rules/11-jest-redirect.proof.sh, .claude/hooks/rules/15-jest-concurrent.rule, .claude/hooks/rules/15-jest-concurrent.proof.sh, .claude/hooks/rules/22-toolbox-scripts.rule, scripts/datapackCheck.mjs, scripts/lib/plainWordsCommands.js, tests/scripts/plainWordsCommands.test.ts, tests/scripts/datapackCheck.test.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: an orphan started through npx or npm from an agent's shell is not recognised as a stray, because _jc_starter_of stops at the surviving `/bin/zsh -c` (or `bash -c`) wrapper that pid 1 adopted, so the refusal says never to kill it and to wait. | PROPOSE FIX | Fixed: _jc_starter_of also climbs past bash -c and zsh -c. The proof's npm orphan now sits under an adopted bash -c, and reads as a stray. |
| F2 | low | Correctness: a jest run in a one-line shell function body, or started with `npm exec jest`, is not seen at all, so rules 10, 11 and 15 stay silent, although the rule 10 regex from before R-281 blocked both when piped to tail. | PROPOSE FIX | Fixed: `name()` and `function name` end before the body, and npm exec / npm x with jest counts as a run. Two proof cases added. |
| F3 | low | Correctness: the 'Known misses' note says a pager on a group is missed only when jest is not the last statement, but groups where jest is last are missed too. | PROPOSE FIX | The note is corrected: a pager on a whole group, if or loop is missed wherever a ; or newline stands between jest and the pipe. The original pattern missed these too. |
| F4 | low | Correctness: `gaps FILE --area A` still prints a clean-looking zero when the named file belongs to another area; this was there before the change. | PROPOSE FIX | Fixed: gaps refuses a named file outside --area. Test added. |
| F5 | low | Correctness: `--website` with no value sets the website to undefined, so a pack or settings layer with a website setting is reported as refused (exit 1) instead of a usage error (exit 2); the argument bug was there before the change. | PROPOSE FIX | Fixed: --website with no value prints the usage and exits 2. Test added. |
