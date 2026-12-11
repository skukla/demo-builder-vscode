# Resolution of review pl42-read-descriptor-row-repeats

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/ai/server/readDescriptors.test.ts, tests/features/ai/server/readDescriptors-catalog.test.ts, tests/features/ai/server/readDescriptors-shaping-guards.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the rewritten header says this file holds only what the map/type/arguments table cannot state, but the check_mesh test still re-asserts map and type that the catalog table pins. | PROPOSE FIX | Reworded the header to 'defaults, optionality, shaping and named regressions', so it no longer claims the file holds nothing the catalog table states; the check_mesh regression test keeps its own map/type lines. |
