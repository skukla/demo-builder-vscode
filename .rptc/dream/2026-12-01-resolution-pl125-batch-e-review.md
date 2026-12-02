# Resolution of review pl125-batch-e-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/architecture/adr/004-claude-code-harness.md, docs/architecture/adr/008-derive-runtime-surface-inventory.md, docs/architecture/adr/015-dependency-architecture.md, docs/architecture/adr/016-test-strategy.md, docs/architecture/adr/017-webview-architecture.md, docs/architecture/adr/018-css-architecture.md, docs/architecture/adr/022-barrel-files.md, docs/architecture/adr/023-error-handling.md, docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md, tests/sop/hand-counts.ledger.json

13 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the new history says barrel importers were converted as each file was touched, but the barrels were removed in a deliberate sweep on 2026-08-31. | PROPOSE FIX | Now 'All five were retired on 2026-08-31 (ae027582c, 72f7c0587)'; both commits confirmed with git log. |
| F2 | medium | Correctness: unchanged lines say the 43 re-export indexes are a shrink-only ledger, contradicting the current ban (there before the change). | PROPOSE FIX | Now 'The 43 that predated this were a shrink-only ledger (reExportIndex), emptied on 2026-08-31; it and featureBarrels are now outright bans.' Lines 67 and 85 are about the unenforced core-versus-feature split and the dead-barrel check, not about barrels existing, so they stay. |
| F3 | medium | Correctness: 'builds and registers every command' is false; other files register commands directly. | PROPOSE FIX | Now 'it builds and registers the commands that extend BaseCommand'. |
| F4 | medium | Request: '19 remain, seeded so the set cannot grow' is a false present-tense count. | PROPOSE FIX | Now 'It was seeded with 19 on 2026-08-29 so the set cannot grow'. |
| F5 | medium | Correctness: the status still says migrating existing CSS is not supported by the evidence and not authorised, but the ADR says the bar was met and the migration ran. | PROPOSE FIX | The status and the 'NOT authorised' line keep their decision as recorded on 2026-08-29 and each now notes that the bar was later met and the migration ran (2026-09-09 and 2026-09-10). Whether to restate the ADR's status is the owner's call; this only stops the record reading as current. |
| F6 | low | Request: 'Each of the 7 elements that moved needs adjudicating' is a stale open question; no !important declarations remain. | PROPOSE FIX | Now 'Settled on 2026-09-10, when it reached zero'; confirmed no !important declarations remain (the 28 matches are comments). |
| F7 | low | Correctness: past-tense 'interleaved' suggests utilities.css no longer interleaves layers, but it does. | PROPOSE FIX | Now says it was 6,217 lines when asked and still interleaves the layers. |
| F8 | low | Correctness: 'AuthenticationService has 44 public methods across 855 lines' is false today (there before the change). | PROPOSE FIX | Dated from git blame: 'had 44 public methods across 855 lines on 2026-08-31'. |
| F9 | low | Correctness: present-tense duplicate-builder counts contradict '(empty since)', and '43 became 43' is garbled (there before the change). | PROPOSE FIX | The 98-builders paragraph and the 163 casts are dated 2026-08-28 (git blame) in past tense; 'the 43 redundant definitions had arrived one forgivable duplicate at a time' replaces the garbled line. |
| F10 | low | Correctness: 'across 8 of the 13' was wrong when written (the table lists HelixService in 9 rows, also in ADR-015:179), and the table column reads as current. | PROPOSE FIX | Counted the table: nine rows name HelixService, so both ADR-015 and ADR-016 now say 9 of the 13; the table's column header is dated 2026-08-29. |
| F11 | low | Request: 'Several launch paths' overstates two engines. | PROPOSE FIX | Now 'A launch path per engine (the table above)'. |
| F12 | low | Fit: in 'one of the agents it supports' the nearest noun for 'it' is ADR-025. | PROPOSE FIX | Now 'one of the agents Demo Builder supports'. |
| F13 | low | Fit: edited lines were not re-wrapped in hard-wrapped ADRs (cosmetic). | DECLINE | Cosmetic and checked by nothing; ADR-004:19 was one unwrapped line before this change. The one line this change made long in ADR-016 was rewrapped. |
