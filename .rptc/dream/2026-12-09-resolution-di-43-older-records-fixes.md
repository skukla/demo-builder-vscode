# Resolution of review di-43-older-records-fixes

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/demoBuilderEngine/installRecord.ts, tests/features/data-installer/services/demoBuilderEngine/engine-saveThenUninstall.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Fit: the line-limit fix puts two members on one line (also at :308), so the file meets the 400-line ratchet's wording without getting any smaller, against the rule's decompose-by-responsibility purpose and the file's one-member-per-line style. | DECLINE | A deliberate stopgap: installRecord.ts was at 399 of its 400 lines before this change, and the field it needs is one property. Splitting the file by responsibility is real work outside DI-43; reported to the owner with the hand-back. |
| F2 | low | Fit: the merged doc comment is 103 characters, over the 100-character limit, and reads awkwardly. | PROPOSE FIX | Comment shortened to 95 characters: 'Where the pack was installed, and when its record was started (DI-43), when it says.' |
