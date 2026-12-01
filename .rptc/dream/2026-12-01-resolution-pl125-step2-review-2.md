# Resolution of review pl125-step2-review-2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/lib/handCounts.js, scripts/lib/handCounts.d.ts, tests/scripts/handCounts.test.ts

7 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | medium | Request: the seams, handlers and suites rows have a count() that does not read the source of the number their noun names, so the every-count-above-zero check proves only that files exist. | PROPOSE FIX | Seams: one exported AI_BUNDLE_SEAMS list, counted by which of them exist in src (the code is the truth for existence). Suites: split into 'enforcer suites' (tests/sop) and a 'test suites' row counting every tracked test file, which is what 'Two suites call activate()' names. Handlers: the row now says plainly it is a stand-in, since 'exactly 15 handlers' counts whichever map the sentence is about; its count only proves handler maps exist. |
| C1 | medium | Correctness: scanTitles merges titles on next-door lines (a describe and its first it) into one sentence, so a past-tense word in one title hides a live count in the other. | PROPOSE FIX | scanTitles scans each title's text on its own and maps the line back; planted: a past-tense describe above an it with a live count flags the it at line 2. |
| C2 | medium | Correctness: a 'Measured <date>:' opener no longer makes the list items under it history, against the plan's 'a Measured/On/As of <date> paragraph' rule; broad-noun context is lost the same way. | PROPOSE FIX | History checks the whole paragraph's opener again, so 'Measured <date>:' covers its list items; each item's broad-noun context is the item plus the paragraph's lead line. Planted case. |
| C3 | low | Correctness: grepCount throws when git grep finds nothing (exit 1), so the seams filter never sees 0 and the check test crashes with a git error, not an empty row. | PROPOSE FIX | grepCount uses git grep -l -F and returns 0 on exit status 1 (no match), rethrowing anything else. |
| C4 | low | Correctness: one switch serves both fences and generated spans, so a fence inside a generated span re-enables scanning, and ~~~ fences are not skipped. | PROPOSE FIX | Separate switches for fences and generated spans, and ~~~ recognised as a fence; planted cases for both. |
| C5 | low | Correctness: a bare year, a limit not glued to the number, and a 'shipped' history sentence are reported as live counts, though the plan says never a date. | PROPOSE FIX | A bare year (19xx/20xx) is never a count; a cardinal after 'at least/at most/up to/more than/fewer than/less than/over/under/no more than' is a limit; 'shipped', 'added', 'moved' join the past markers. Planted cases. |
| F1 | low | Fit: the AI-bundle seam names are now copied in a third place, meeting the repo's rule-of-three threshold for one shared list. | PROPOSE FIX | AI_BUNDLE_SEAMS lives in scripts/lib/handCounts.js and claude-md-handbook-agreement.test.ts imports it; CLAUDE.md keeps the prose names, which that test checks. |
