---
id: EDS-117
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# A cancelled creation can leave the AEM site entry, and nothing can remove it after

Filed 2026-12-07, seen in the beta.154 live tests (an empty AEM Configuration Service entry for a
throwaway project was left behind). For beta.155.

Cancelling a project creation removed the repository, the DA.live site and its permissions, but the
site's entry in AEM's Configuration Service stayed. Once the repository is gone, no tool removes it.

## What the code shows

**The first half is a lead, not a confirmed cause.** Cancel is built to remove the entry:
`removeWhatSetupMade` (`src/features/eds/handlers/storefrontSetup/storefrontSetupStop.ts:83-111`) →
`performEdsCleanup` (`src/features/projects-dashboard/services/edsExternalCleanup.ts:405-423`) →
`deleteStorefrontRepository`, which after the repository delete calls `removeRecord` →
`removeSiteRegistration` → `deleteSiteConfig`
(`src/features/eds/services/storefront/storefrontCodeRemoval.ts:283-309`,
`configService/configurationService.ts:196-201`). It skips that step when:

- the repository listing has no `scripts/aem.js`: it returns before `removeRecord`
  (`storefrontCodeRemoval.ts:285-288`). A creation cancelled before its code landed, but after the
  site was registered, fits this;
- the delete itself fails (for example no admin role); it is reported, not retried;
- setup had already finished, or the repository was not this run's to delete
  (`storefrontSetupStop.ts:48-52`, `cancelProjectCreationTool.ts:14`).

Falsify first: read the debug log of the cancelled run for the `[Code Removal] ... has no
scripts/aem.js` line.

**The second half holds.** `delete_github_repo` and `delete_project` both go through
`deleteStorefrontRepository`, and a 404 on the repository delete is rethrown
(`src/features/eds/services/github/githubRepoLifecycle.ts:290-303`), so nothing after it runs.
`cleanup_dalive_site` touches only DA.live; `repair_site_configuration` needs a project and only
re-registers. `deleteSiteConfig` has no other caller.

## Fix direction

Remove the entry whenever this run registered it, whatever the repository holds. Give the agent a way
to remove an orphaned entry by owner/repo (with consent, property 5): every create needs its undo
(property 1).

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
