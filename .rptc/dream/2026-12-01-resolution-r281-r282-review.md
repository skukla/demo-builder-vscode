# Resolution of review r281-r282-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/10-jest-pipe.rule, .claude/hooks/rules/10-jest-pipe.proof.sh, .claude/hooks/rules/11-jest-redirect.rule, .claude/hooks/rules/11-jest-redirect.proof.sh, .claude/hooks/rules/15-jest-concurrent.rule, .claude/hooks/rules/jest-command.sh, scripts/plainWords.mjs, scripts/lib/plainWordsCommands.js, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, tests/sop/toolingRegistry.ts, .pipeline.yaml

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: jest_segment_runs reads only each segment's first word after VAR=value prefixes, so rules 10 and 11 no longer block a jest run wrapped in time, timeout, env or a subshell, which the old regex blocked. | PROPOSE FIX | Fixed: _jest_strip also drops a leading ( or {, and the wrappers time, timeout, env, nice, nohup, command, exec, caffeinate with their options and numbers. Proof cases added: time, timeout 600, env CI=1 and (npx jest) piped to tail all BLOCK; time grep jest | head passes; rule 11 blocks time npx jest with the bad order. All three proofs: 0 WRONG. |
| F2 | low | Correctness: router.sh flattens newlines to spaces before the rules run, so the R-281 rule that a later statement is not a jest pipe holds only for ; && ||, and a redirected jest run followed on the next line by `grep FAIL out | head` (or a heredoc body naming jest) is still blocked; this was there before the change, but the new proof comment claims otherwise. | PROPOSE FIX | Comment narrowed, behaviour kept: jest-command.sh now says statements split only on ;, && and ||, that the router turns newlines into spaces so separate lines read as one, and to join with ; instead. The proof comment says 'joined by ;, && or ||'. Changing the router's newline handling would touch every rule, which is outside this proposal. |
| F3 | low | Correctness: `gaps DIR` passes repoFile's existence check and then matches no entry exactly, so it prints a clean-looking zero instead of refusing or matching files under the folder. | PROPOSE FIX | Fixed: repoFile refuses a folder with 'is a folder: name files, or use --area.' (UsageError, exit 2). Test added for gaps src/features. |
