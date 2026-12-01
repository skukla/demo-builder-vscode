# Resolution of review r276-r277-review-1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/ownSentences.js, scripts/lib/ownSentences.d.ts, scripts/plainWords.mjs, .claude/hooks/router.sh, tests/hooks/router.test.ts, tests/sop/toolingRegistry.ts, tests/sop/toolboxTools.ts, .pipeline.yaml, scripts/lib/plainWordsCommands.js, scripts/lib/plainWordsMarks.js, scripts/lib/plainWordsWork.js, scripts/lib/plainWordsWork.d.ts, scripts/lib/plainWordsMarks.d.ts, tests/scripts/plainWords.test.ts, .claude/hooks/rules/22-toolbox-scripts.rule, .claude/hooks/rules/22-toolbox-scripts.proof.sh

8 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the subcommands themselves are not tested with a must-find and a must-find-nothing case; only the helper functions underneath are, so ledger-sync's file write and --dry-run, split --out, the mark/unmark file editing and scan passing its arguments through are all unexercised. | PROPOSE FIX | Added tests/scripts/plainWordsCommands.test.ts: each job run against a throwaway git folder, a planted case and a control for ledger-sync (incl. --dry-run writes nothing), gaps, split --out, mark/unmark; plus a scan pass-through test in plainWords.test.ts. |
| F2 | medium | Correctness: gaps treats only ownLiteral and ownTemplateRaw as unmarked, while the test that pins each area's limit also counts customClass, so gaps --area reports fewer sentences than the test holds the area to. | PROPOSE FIX | gaps now counts customClass too; the kind list is one exported UNMARKED set that own-sentences.test.ts imports. Checked live: gaps --area eds prints 89, the test's eds ceiling is 89. |
| F3 | low | Correctness: unmark is not always the reverse of mark, because mark works on the line where the call starts while unmark only finds a mark that starts on the given line, so on a call split over two lines unmark refuses the line mark accepted. | PROPOSE FIX | unmark also answers to the line of the nearest site-shaped node around a mark (linesOfMark); planted two-line test unmarks on the call's line. |
| F4 | low | Correctness: split with nothing to split and --out prints 'Wrote group-1.md to group-0.md' plus the groups-share-no-file line, though no file was written. | PROPOSE FIX | Empty split prints 'Nothing to split: no sentence is waiting.' and writes no group file; tested. |
| F5 | low | Correctness: split --out never removes group files from an earlier run with more groups, so a helper can pick up a stale group-N.md. | PROPOSE FIX | writeGroups removes every group-N.md in the folder before writing; tested with a stale group-5.md. |
| F6 | low | Correctness: test comments and a skill still tell agents to run `npm run plain:words` and `npm run ledger` by hand, which the new hook now refuses. | PROPOSE FIX | All listed comments, the skill line and the ledger's _what now name the plain_words / ledger tools. |
| F7 | low | Fit: the new commands module repeats LEDGER_PATH and the same list-files, read-ledger, scan steps that plainWords.mjs read() already does. | PROPOSE FIX | plainWords.mjs read() now calls the commands module's exported scan(); LEDGER_PATH lives in one place. |
| F8 | low | Fit: ledger-sync adds new rows at the end of the own map, which will break up the ledger's existing grouping of rows by file. | PROPOSE FIX | New rows are inserted after the last row of the same file (withRowsAdded); tested with a ledger where appending would split the file. |
