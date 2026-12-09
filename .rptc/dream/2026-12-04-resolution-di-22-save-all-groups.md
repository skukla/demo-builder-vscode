# Resolution of review di-22-save-all-groups

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/backlog/2026-11-24-bodea-install-skips-companies-groups-tier-prices.md, .rptc/backlog/2026-11-30-uninstall-asks-about-additions.md, .rptc/plans/beta-154-release-tests/overview.md, src/features/data-installer/services/demoBuilderEngine/b2bKeys.ts, src/features/data-installer/services/demoBuilderEngine/capture.ts, src/features/data-installer/services/demoBuilderEngine/fingerprint.ts, src/features/data-installer/services/demoBuilderEngine/packForm.ts, src/features/data-installer/services/demoBuilderEngine/productsKind.ts, tests/features/data-installer/services/demoBuilderEngine/fingerprint.test.ts, tests/features/data-installer/services/demoBuilderEngine/packForm.test.ts, tests/features/data-installer/services/demoBuilderEngine/roundTrip.test.ts

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: An install record whose `wrote` hash was made from a datapack row saying `ALL GROUPS` no longer matches that same row, so an unchanged datapack previews an update and the next install sends a PUT for the product, even one the store had before the datapack. | PROPOSE FIX | Fixed as proposed: wantedOf also accepts the row's hash as it was made before (isFingerprintOf), with a repeat-install test from an old record, and the module comment says which is which. |
