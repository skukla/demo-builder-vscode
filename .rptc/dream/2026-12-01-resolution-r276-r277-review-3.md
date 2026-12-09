# Resolution of review r276-r277-review-3

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/ownSentences.js, scripts/lib/ownSentences.d.ts, scripts/plainWords.mjs, .claude/hooks/router.sh, tests/hooks/router.test.ts, tests/sop/toolingRegistry.ts, tests/sop/toolboxTools.ts, .pipeline.yaml, tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json, tests/sop/plain-text-debt.test.ts, tests/sop/progress-surface.test.ts, tests/sop/mutation-equivalents-ledger.test.ts, tests/sop/architectureScan.ts, scripts/lib/plainWordsCommands.js, scripts/lib/plainWordsCommands.d.ts, scripts/lib/plainWordsMarks.js, scripts/lib/plainWordsWork.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsMarks.d.ts, tests/scripts/plainWords.test.ts, tests/scripts/plainWordsCommands.test.ts, .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the active plain-words plan still names the tool as `npm run plain:words`, a command the new hook refuses. | PROPOSE FIX | overview.md now names the plain_words tool and its subcommands; no npm command left in .rptc/plans, docs or .claude/skills (grep). |
| F2 | low | Correctness: a heredoc file write whose text has |, ;, & or brackets before the script name is refused, though the rule header says heredoc text is not read as a command. | PROPOSE FIX | Rule header corrected: it states the heredoc false refusal and says to write such a file with the Write tool; a proof case pins it. |
| F3 | low | Correctness: common spellings of a hand-typed run pass the hook, and neither the rule header's known-miss note nor the proof records them. | PROPOSE FIX | Matching now allows flags between the program and the script (node --no-warnings, npm run --silent) and catches node plainWords.mjs from inside scripts/; router token for `npm run -` added. A quoted script path is stated as a miss in the header. Each shape is a proof case (29 cases, all OK). |
| F4 | low | Correctness: mark refuses an ownLiteral site written `cond ? 'words' : undefined` (or `: null`), giving the wrong reason "part of it is not written here (undefined)". | PROPOSE FIX | leafEdits skips null/undefined leaves (isEmptyValue); planted test marks `bad ? 'Upload failed.' : undefined`. |
| F5 | low | Correctness: `mark ./src/x.ts:N` passes the existence check and then matches no site, so every line is refused with a misleading reason. | PROPOSE FIX | spotsByFile normalises each path to repo-relative with forward slashes; command test marks a ./src spot. |
| F6 | low | Fit: the new proof script is mode 644, while 20 of the 21 tracked proof scripts are executable. | PROPOSE FIX | chmod +x on the proof script. |
