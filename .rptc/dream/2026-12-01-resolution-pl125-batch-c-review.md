# Resolution of review pl125-batch-c-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/development/handbook.md, docs/development/conventions.md, tests/sop/hand-counts.ledger.json, tests/sop/naming-conventions.test.ts

10 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | medium | Request: present-tense hand-typed counts remain outside section 6 that the scan misses, several of them now false. | PROPOSE FIX | Each count is now dated from git blame of the line (127, 147, 795, 1895, 1900, 1927 on 2026-08-31; 1551, 1993 on 2026-09-01; 1414 on 2026-09-11), put in past tense (81), or dropped (1814, 2438). The reviewer's second pass checked each date against the commit that wrote it. |
| C1 | medium | Correctness: 'The irreversible tools go further and require the resource's name echoed back' claims all irreversible tools need a name echo, which is false. | PROPOSE FIX | Now 'The most destructive tools go further'. |
| C2 | medium | Correctness: 'The rules below were counted as conventions until 2026-09-01' is false history for two of the section 11 rules. | PROPOSE FIX | Now 'Nine of the rules below were counted as conventions until 2026-09-01'. |
| C3 | medium | Correctness: the rewritten style-block sentence has no verb, and 'They are layered now' is false. | PROPOSE FIX | Rewritten with a verb, and it now says the rules moved into sheets on 2026-09-09 and the blocks were deleted (confirmed in stylesheet-bundles.test.ts:272-274). |
| C4 | low | Correctness: 'each measured at ZERO moved elements' is false for siteAccess, which was never measured. | PROPOSE FIX | Now 'every entry now; each one layered after the fact moved ZERO elements'. |
| C5 | low | Correctness: edited sentences sit beside stale counts that now read as current fact. | PROPOSE FIX | Dated 2026-08-31, and the logger ledger is described as grandfathered then emptied. |
| C6 | low | Correctness: 'Every tool that creates something' overstates the check, which covers only create-verb names. | PROPOSE FIX | Now 'Every tool named with a create verb'. |
| C7 | low | Correctness: 'it lists the crossings that predate the rule' implies debt, but the one row is a ratified permanent exception. | PROPOSE FIX | Now 'each exception in it carries its reason'. |
| C8 | low | Correctness: 'No hand count of the surface was ever right' contradicts quoting 114 as the count. | PROPOSE FIX | Now 'Hand counts of the surface disagreed: the review counted 114 tools on 2026-08-31'. |
| N1 | low | Correctness: 'Some files built CSS that way' puts in the past a practice that still exists. | PROPOSE FIX | Back to 'Some files build CSS that way'. |
