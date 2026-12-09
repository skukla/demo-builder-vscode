---
id: AI-94
kind: fix
area: ai
needs: []
value: high
status: shipped
---

# An agent's creation goes silent while it waits for the AEM Code Sync app

Filed 2026-12-07, seen in the beta.154 live run. For beta.154.

When an agent creates an Edge Delivery project on a new repository, storefront setup waits for the
SC to install the AEM Code Sync GitHub App. `create_project` answered nothing during that wait: the
agent's call timed out after about 30 minutes, while the run kept waiting up to about 108 minutes
(360 checks, each about 18 s apart once the check's own time is counted). The agent could not tell
the SC to install the app.

## Cause

`createEds` (`src/features/ai/server/createProjectTool.ts`) awaited storefront setup BEFORE it
started racing the run against a pause (`untilAgentHearsBack`). The app wait lives inside setup
(`pauseForGitHubApp`, `src/features/eds/handlers/storefrontSetup/storefrontSetupPhaseHelpers.ts`),
so no pause could reach the agent, and setup never announced one anyway: it only sent the wizard's
dialog message, which reaches the agent's window as a toast but not the tool's answer.

## Fix

Setup and creation become one run the agent waits on, so a pause during setup answers the call.
When an agent started the run (no panel, an agent pause listener), `pauseForGitHubApp` announces the
same pause other failed steps use (F307): `paused:true`, a reason saying the SC must install the AEM
Code Sync app on the named repository, the install page, and Check Again as the answer. The wait goes
on meanwhile, so the run still resumes by itself; Check Again checks once at once and pauses again
when the app is still missing. The wizard is unchanged.

## Shipped so far

- 2026-12-07  fix(ai): create_project answers paused while setup waits for AEM Code Sync (`10a3c645e`)
- 2026-12-09  Released in v1.0.0-beta.154
