# Resolution of review pl125-step2-review-1

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/handCounts.js, scripts/lib/handCounts.d.ts, tests/scripts/handCounts.test.ts

8 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | medium | Request: some count rows do not read the source of truth: `handlers` counts feature directories, `seams` counts doc mentions (5, not 4), and `scripted checks`/`guided reviews` return the count of every instrument. | PROPOSE FIX | handlers row is now 'handler maps', counted as defineHandlers( call sites in src (git grep); seams count the gate functions that exist in src (4, a Set, not doc mentions); the scripted checks / guided reviews nouns are dropped from the instruments row. |
| R2 | medium | Request: the ledger-key shape matches only numbers with two or more digits anywhere in the sentence, so a single-digit or word cardinal beside a ledger key is missed. | PROPOSE FIX | The ledger shape uses the shared CARDINAL with atLeastTwo, within 40 characters after the backticked key; planted cases for 'at 7.' and 'at seven.'. That case also exposed a general bug: a number at the end of a sentence never matched (the lookahead refused any '.'); it now refuses only '.' before a digit. |
| R3 | low | Request: the 'N of them' shape runs on comments too, though the design limits it to markdown and titles. | PROPOSE FIX | 'N of them' returns nothing in the comments scope; planted case reads it in Markdown and not in a comment. |
| C1 | medium | Correctness: list items without a closing period merge into one sentence, so a past marker or ISO date in one bullet hides live counts in sibling bullets, and context leaks between them. | PROPOSE FIX | Each list item, empty quote line and table row now starts its own block, judged on its own; planted cases for a past-tense bullet, a dated bullet and a quote. Fixing it also exposed quote lines hiding sentence breaks ('400.\n> Enforced'), which hid the real '`godFileCandidates` at 68' in the handbook; quote markers are now blanked before splitting, with that callout planted as a case. |
| C2 | low | Correctness: ledgerKeys returns generic top-level keys (entries, logger, own, titles, messages), which produce false ledger-count hits. | PROPOSE FIX | ledgerKeys keeps only top-level keys whose value is a number (the ceilings); planted: 'entries' is not a key and '`entries` holds 12 rows' is no hit. |
| C3 | low | Correctness: scanTitles skips titles written as it.each(...)('title'), because the callee is a call expression. | PROPOSE FIX | isTestCall unwraps it.each([...])(...) and it.only/.skip; planted case. |
| C4 | low | Correctness: the dated-paragraph test does not test that rule, because its second sentence is already history via the past marker 'were'. | PROPOSE FIX | The second sentence is now present tense ('There are 29 skills.'), with a control that the same sentence alone is a hit. |
| F1 | low | Fit: 21 lines exceed 120 characters, against the repo's printWidth of 100 and the sibling scripts/lib files. | PROPOSE FIX | Prettier run and comments rewrapped; no line over 100 characters. |
