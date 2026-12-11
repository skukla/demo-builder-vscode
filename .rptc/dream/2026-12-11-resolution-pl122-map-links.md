# Resolution of review pl122-map-links

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/map/pieces.json, docs/map/README.md

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: css-cycle lists sop-enforcers under refers, but its code reads a sop-enforcers ledger, so the link should be watches. | PROPOSE FIX | Fixed: css-cycle's sop-enforcers link moved from refers to watches. |
| F2 | medium | Correctness: hand-counts lists sop-enforcers under refers, but its code reads the tests/sop ledgers and counts its suites, so the link should be watches. | PROPOSE FIX | Fixed: hand-counts's sop-enforcers link moved from refers to watches. |
| F3 | low | Correctness: mutation lists sop-enforcers under watches, but no mutation code reads a tests/sop file; the only mentions are prose, so the link should be refers. | PROPOSE FIX | Fixed: mutation's sop-enforcers link moved from watches to refers. |
| F4 | low | Correctness: convention-proofs lists codemods and mutation under watches, but it temporarily rewrites their files to plant a break rather than reading what they say. | PROPOSE FIX | Fixed: convention-proofs keeps watches, and its description now says it plants the break by rewriting the guarded file for the run, including the codemod self-test and the mutation ledger. |
| F5 | low | Correctness: clones-check and ledger are listed as watching files they also write, so the map does not show that they write another piece's ledgers. | PROPOSE FIX | Fixed: clones-check's description now says it rewrites the clone-pairs ledger in tests/sop; ledger's already says it reads and edits the ledgers. Declaring the ledgers as stores is a larger map change, not needed for the request. |
