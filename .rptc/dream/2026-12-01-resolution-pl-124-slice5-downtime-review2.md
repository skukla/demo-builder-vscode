# Resolution of review pl-124-slice5-downtime-review2

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/app-builder/services/erpDowntime.ts, src/features/project-creation/services/erpFillForProject.ts, tests/features/app-builder/services/erpDowntime.test.ts, tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the doc comment on erpImport still says it throws in the ERP's words, but after this change it throws our sentence (downtime line or "The ERP didn't take the import.") and keeps the ERP's words only as the raw message. | PROPOSE FIX | Comment now says it throws our sentence and keeps the ERP's words as the message. Done. |
| F2 | low | Fit: new lines exceed the 100-character limit (global CLAUDE.md line max and prettier printWidth 100): erpFillForProject.ts:184 (111), erpDowntime.ts:51 (109), erpDowntime.test.ts:47 (101). | PROPOSE FIX | Wrapped all three lines (erpRefusal's signature, the import throw, the test title). The wrap in erpFillForProject.ts cost a line at its 399-line limit, so the redundant `const target = resolved;` alias in fillErpForProject went in the same change. Done. |
| F3 | low | Fit: the formatted clock time is wrapped in plainName, whose documented purpose is a name the SC knows (a project, a website, a datapack), not a time. | PROPOSE FIX | Kept plainName: the suggested `translated` is reserved for translator modules and eslint refuses its import elsewhere (src/core/utils/plainText.ts:40-42). Added a comment at the call saying why a time goes through the name builder. Done. |
