# Resolution of review pl122-process-map

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: .pipeline.yaml, package.json, docs/map/pieces.json, docs/map/README.md

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: the generated map page breaks three of the repo's SOP suites (no-hand-counts, cited-identifiers, doc-module-refs), so the gate, pre-push gate:docs and CI go red once it is tracked. | PROPOSE FIX | Fixed: descriptions reworded (no hand count, no script name followed by a colon), page re-rendered, and docs/README.md indexes docs/map/. The three suites pass (jest exit 0). |
| F2 | medium | Request: eight scripts are excluded from discovery with no recorded reason, bypassing the 'fixed or accepted with a reason' requirement; at least generate-manifest-schema.js and sync-reset-rule-orders.mjs are process steps. | PROPOSE FIX | Fixed: the exclude list keeps only .claude/settings.local.json; the eight scripts are mapped as four pieces (manifest-schema, reset-rule-sync, codemods, hand-run-scripts), each described from its own header. Check current, no gaps. |
| F3 | low | Correctness: sop-enforcers omits the pre-push moment although every push runs tests/sop, and the pre-push piece says the docs gate runs only for a docs push. | PROPOSE FIX | Fixed: sop-enforcers runs at pre-push too, and the pre-push piece says the rule suites run on every push, the whole-repo checks when code changed. |
| F4 | low | Fit: a tracked package.json.backup still lists the three removed scripts, which the no-soft-deprecation rule says should be deleted. | DECLINE | There before this change, low. Filed as PL-137: deleting the file also means editing tests/sop/no-owner-surname.test.ts (AUTHOR_FILES) and .vscodeignore. |
