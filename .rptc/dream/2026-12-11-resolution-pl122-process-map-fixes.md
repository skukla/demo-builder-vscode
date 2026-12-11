# Resolution of review pl122-process-map-fixes

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/map/pieces.json, docs/map/README.md, docs/README.md

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: the codemods piece says it is run by hand (runs: on-demand only), but its self-test runs in every jest run through tests/sop/codemod-harness.test.ts, so the map misreports when it runs and sop-enforcers does not link to it. | PROPOSE FIX | Fixed: codemods runs at pre-push, ci and on-demand, and its description names tests/sop/codemod-harness.test.ts. A calls link from sop-enforcers was tried and refused by the checker (it does not see the path in the test's argument list), so the link is in the description instead. |
| F2 | low | Correctness: the manifest-schema piece is marked on-demand only, but its generator is loaded on every jest run (including pre-push via gate:docs and CI) by the schema freshness test. | PROPOSE FIX | Fixed: manifest-schema runs at pre-push, ci and on-demand, and its description names the freshness test that loads it. |
