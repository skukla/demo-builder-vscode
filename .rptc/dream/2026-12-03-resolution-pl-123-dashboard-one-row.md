# Resolution of review pl-123-dashboard-one-row

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/ui/components/DashboardTile.tsx, src/features/dashboard/ui/components/DashboardZone.tsx, src/features/dashboard/ui/components/DataInstallerTile.tsx, src/features/dashboard/ui/components/OpenZone.tsx, src/features/dashboard/ui/styles/dashboard.css, tests/features/dashboard/ui/components/ActionGrid.test.tsx, tests/features/dashboard/ui/components/DashboardTile.test.tsx, tests/features/dashboard/ui/components/DataInstallerTile.test.tsx, tests/features/dashboard/ui/components/IntegrationsSummaryTile.test.tsx, tests/features/dashboard/ui/components/openRowLayout.test.ts, tests/helpers/cssRules.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: On a stopped local demo between 900 and about 940 pixels, the Start tile's second line is cut with dots and the hover text does not say it. | PROPOSE FIX | Measured: the line is 109.5px in 111px at 900, and cut by half a pixel with a page scrollbar. The side padding went from 9px to 7px, so it has 114px to 116px. |
| F2 | medium | Request: The Open row still wraps to a second row at 1108-1115 pixels (five tiles) and 1320-1327 (six tiles, line 296) when the page scrolls, against 'One row always'. | PROPOSE FIX | The ranges end at 1115 and 1327. Measured: one row from 680 up, with and without a page scrollbar. |
| F3 | low | Request: Between 680 and 899 pixels a disabled tile's second line is hidden and is not available as hover text, for example Open in Browser on every stopped local demo. | DECLINE | True, and accepted: a tile that cannot be pressed has never had hover text here, the title stays on it, and the line is back on hover once the demo runs. Named to the coordinator for the owner. |
