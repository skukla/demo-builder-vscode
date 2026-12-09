# Resolution of review pl125-batch-b-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: CLAUDE.md, CONTRIBUTING.md, docs/development/toolchain.md, tests/sop/hand-counts.ledger.json

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the plan says to fix a stale list in the same commit, but the gate paragraph still lists the wrong steps; it was wrong before this change. | PROPOSE FIX | The paragraph no longer copies the steps: it says they are the `gate` script in package.json and to read them there, so it cannot go stale again. |
| F2 | low | Correctness: 'the suites share one builder' reads as every suite in the repo, not the suites that build a HandlerContext. | PROPOSE FIX | Now 'every suite that builds one uses the shared builder and none hand-rolls it'. |
| F3 | low | Correctness: 'All three are ADVISORY' is a present-tense count that matches neither the four-row table above it nor the no-typed-counts rule; there before this change. | PROPOSE FIX | Now 'These scans are ADVISORY'. |
| F4 | low | Fit: changing 'sequence' to 'list' drops that the gate runs in order and stops at the first failure. | PROPOSE FIX | Now 'a string of commands run in order is a memory test'. |
