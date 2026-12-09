# Resolution of review eds-85-custom-block-libraries-fixes

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/beta-154-release-tests/overview.md, docs/systems/custom-block-libraries.md, docs/systems/mcp-tools.md, src/features/ai/server/agentAlertCopy.ts, src/features/ai/server/blockLibraryTools.ts, src/features/ai/server/storefrontTools.ts, src/features/components/services/blockLibraryLoader.ts, src/features/dashboard/services/configureBlockLibraries.ts, src/features/eds/services/reset/edsResetRepoHelper.ts, src/features/updates/services/updateCore.ts, tests/features/ai/server/blockLibraryTools.test.ts, tests/features/dashboard/services/configureBlockLibraries.test.ts, tests/features/eds/services/reset/edsResetRepoHelper-blockLibraries.test.ts, tests/features/updates/services/blockLibraryInstall.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Request: the generated tool catalog carries a get_auth_status description from another, set-aside change, so it no longer matches the source and the catalog check fails. | PROPOSE FIX | The catalog was generated again from this change alone. |
| F2 | low | Correctness: the reset drops records by library name only, so a readable library that shares its name with an unread one loses its record and its list of installed blocks. | PROPOSE FIX | A reset matches records by repository, as creation does. |
