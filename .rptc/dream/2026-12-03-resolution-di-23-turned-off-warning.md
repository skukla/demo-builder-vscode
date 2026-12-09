# Resolution of review di-23-turned-off-warning

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/dataInstallerHandlers.ts, tests/features/data-installer/handlers/dataInstallerHandlers.test.ts, tests/features/data-installer/handlers/dataInstallerHandlers.testUtils.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the refusal drops to debug for every caller, including a project's datapack install or removal that needs the Data Installer, where this warning was the only line naming the real cause. | PROPOSE FIX | inventory warns with the reason when the Data Installer refuses a project install or removal; the screens stay quiet. |
| F2 | low | Correctness: an install or removal whose pack is only in a Data Installer that is off or not set up says the service holds no data for the datapack, though the service was never asked. | DECLINE | There before the change: the screen sentence is filed. |
