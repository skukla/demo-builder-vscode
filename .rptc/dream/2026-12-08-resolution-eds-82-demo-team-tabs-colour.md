# Resolution of review eds-82-demo-team-tabs-colour

Date: 2026-12-08
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/eds/services/patches/patchTargetPolicy.ts, src/features/components/config/demo-packages.json, tests/features/eds/services/patches/patchTargetPolicy.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: the EDS-82 commit already justifies and tests the EDS-83 table stylesheet, although the request put EDS-83 in its own commit. | DECLINE | The rule change serves both items and lands once; the patches-repo commit that widens its validator copy does the same. The EDS-83 commit adds the table patch id to the catalog, which is the part that is EDS-83's alone. Splitting one rule across two commits would leave the first commit's rule half-justified. |
| F2 | low | Fit: the refusal for other files still reads 'is not a .js file' and omits the newly allowed .css under blocks/, while the patches-repo validator copy was updated to name both. | PROPOSE FIX | Refusal now reads 'is not a .js file (or a .css file under blocks/)', matching the validator copy. Readers checked: codePatchRegistry.test.ts:626 and patchTargetPolicy.test.ts match /not a \.js/, still true. |
| F3 | low | Fit: the comment says a stylesheet is allowed 'only as a block's own', but the code accepts any .css file at any depth under blocks/. | PROPOSE FIX | Comment now says 'only under blocks/ (where each block keeps its own)', which is what the code enforces. |
| F4 | low | Fit: REAL_TARGETS and the header claim to list every live ledger target, but the new real target blocks/tabs/tabs.css was not added. | DECLINE | The list was already stale before this change (it names a patch removed 2026-10-17 and lacks several newer targets). Filed as EDS-127; the new stylesheet targets have their own test here. |
