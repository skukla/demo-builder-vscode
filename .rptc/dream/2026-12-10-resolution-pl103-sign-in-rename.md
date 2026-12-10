# Resolution of review pl103-sign-in-rename

Date: 2026-12-10
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/dashboard/ui/ProjectDashboardScreen.tsx, src/features/dashboard/ui/components/DashboardStatusHeader.tsx, src/features/dashboard/ui/components/integrations/IntegrationsGrid.tsx, src/features/dashboard/ui/hooks/useDashboardActions.ts, src/features/dashboard/ui/integrationsSurface/IntegrationsScreen.tsx, src/features/dashboard/ui/integrationsSurface/useIntegrationsScreenActions.ts, tests/features/dashboard/ui/components/DashboardStatusHeader.test.tsx, tests/features/dashboard/ui/components/integrations/IntegrationsGrid-actions.test.tsx, tests/features/dashboard/ui/components/integrations/IntegrationsGrid-wiring.test.tsx, tests/features/dashboard/ui/components/integrations/IntegrationsGrid.testUtils.tsx, tests/features/dashboard/ui/hooks/useDashboardActions.test.ts, tests/features/dashboard/ui/integrationsSurface/IntegrationsScreen.test.tsx, tests/features/dashboard/ui/integrationsSurface/IntegrationsScreen.testUtils.tsx, tests/features/dashboard/ui/integrationsSurface/useIntegrationsScreenActions.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the comments directly above the renamed onSignIn/handleSignIn members still describe the action as re-auth, keeping the old wording the rename set out to remove. | PROPOSE FIX | Fixed: all three comments now say 'The one Adobe Sign In' / 'Sign in to Adobe (the one `authenticate` request)'. |
| F2 | low | Fit: the file header names 're-authenticate messages', but the reAuthenticate message was deleted on 2026-11-18 and the screen now sends `authenticate`. | DECLINE | Older than this change, so recorded against PL-103 (the sign-in naming item this change works). The one-line header was reworded in this change anyway: it now reads 'the back and refresh messages, the one Sign In'. |
| F3 | low | Fit: ledger row 728's reason still lists handleReAuthenticate among the hook's handlers, a name that no longer exists after this rename. | PROPOSE FIX | Fixed through the ledger tool: entry 728's reason names handleSignIn and 'sign in', with a dated note on the rename. |
