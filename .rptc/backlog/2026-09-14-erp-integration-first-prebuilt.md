---
id: AB-9
kind: feature
area: app-builder
parent: AB-1
needs: []
value: high
status: gated
plan: erp-integration
waiting-on: the owner's live acceptance (step-06-acceptance.md), or the owner's word that the Tailspin release-walk rows count
---

# ERP integration: the first pre-built integration in the catalog

Filed 2026-09-14 by the owner. The integrations gallery is empty today (the two catalog
entries are the starter-kit seed and the blank shell); this is its first tile.

## The ask, in the owner's words

Use the Commerce integration starter kit to create an integration with an ERP modeled on
SAP. It ships two things: the ERP clone and the App Builder integration to it, so the SC can
demonstrate both the SAP side and the Commerce integration. Bidirectional. Works whatever
data the Commerce instance holds. Every ERP record resettable. Person A's private
`client-a-erp-mock` is the reference.

## The shape (plan: `.rptc/plans/erp-integration/`, thirteen-plus decisions in its ledger)

Two public repositories (`skukla/demo-erp`, `skukla/commerce-erp-integration`), two catalog
entries, one gallery tile "ERP integration" named by the SE at pick time. The ERP is a new
kind of component, `system`: a plain App Builder app in the demo's own project and
workspace, App Builder Database for its records, its own screen, provides `ERP_BASE_URL`,
knows nothing of Commerce, and is a UNIT with its integration (added before it, removed
with it, shown as the second section of its card, never a card of its own). The integration
is the workspace's one App Management app, built on the kit: the order and pricing webhooks,
syncs both ways, company write-back with a ledger, the mirror and reset, an Admin UI SDK
screen inside Commerce Admin. Reset: Commerce is master of what it owns; the ERP is
transitory; only the company blocks and credit limits the ERP set are reverted.

## Steps

01 spike the four unknowns on a scratch workspace · 02 the ERP repository · 03 the
integration repository · 04 catalog entries, the unit's add/remove, naming · 05 the card,
the flyout, the agent tools · 06 live acceptance on Bodea and docs.

## Rules the owner set

- Build both apps with our tooling to Adobe's standards (the starter-kit skills, the App
  Builder patterns); Person A's code is used where it meets that bar, assessed rather than trusted.
- The scratch workspace for the spike is created and deleted by the agent through the
  proven SDK path; no owner action needed.
- The ERP's display name is an input of the integration's configuration, default "Acme ERP".
- An instance without B2B companies gets one default business partner named for the project.

## Shipped so far

- 2026-09-14  docs(rptc): plan the ERP integration, the first pre-built catalog entry (`2396dc57f`)
- 2026-09-14  docs(rptc): record the ERP integration build and what its deploys taught (`e9d8616ba`)
- 2026-09-14  docs(rptc): decisions 19 to 21 and the integration step as rebuilt (`123b38a65`)
- 2026-09-14  docs(rptc): step 07, how the ERP and the integration are updated (`842eca35d`)
- 2026-09-14  feat(wizard): the ERP integration's card says what comes with it; docs for the pair (`cdaa98396`)
- 2026-09-14  feat(dashboard): the ERP rides its integration's card, with two verbs for people and agents (`75b50e8c6`)
- 2026-09-14  feat(app-builder): the ERP pair in the catalog — a system kind, bound to its integration (`85a4fd3e9`)
- 2026-09-15  fix(app-builder): an app whose actions ask for the project credentials deploys (`ecbf418da`)
- 2026-09-15  Merge develop into feature/erp-integration (`b5dbe3e1e`)
- 2026-09-15  fix(app-builder): a project subscribes only the APIs of what it has (`4494b2b40`)
- 2026-09-15  chore(backlog): record the commits that reached AB-9 and PL-55 (`4f6334018`)
- 2026-09-16  feat(app-builder): Open ERP opens the ERP's own screen, with a key only the extension holds (`cc0b686d6`)
- 2026-09-16  fix(app-builder): an extension app's URLs come from its own config, so its Commerce install runs (`4572a505c`)
- 2026-09-16  fix(dashboard): the ERP flyout no longer blanks the integrations surface (`797832703`)
- 2026-09-15  chore(backlog): record the scoping commit on AB-9 (`382646f71`)
- 2026-09-16  test(app-builder): the declared-actions tests join their subject's suite; the ERP doc gains Sync records (`b94575274`)
- 2026-09-16  fix(app-builder): the ERP integration's credential gets Adobe Commerce as a Cloud Service, and a skipped API is never reported as added (`1b4517faf`)
- 2026-09-17  docs(plans): systems get their own linked card; AB-15 and AB-16 for several ERPs (`c8fe99e68`)
- 2026-09-17  fix(app-builder): removing the ERP integration undoes what it changed in Commerce (`5951ec082`)
- 2026-09-17  feat(integrations): the ERP is a card of its own, and removal cleans up before it undeploys (`25373e892`)
- 2026-09-17  docs(plan): decision 24 — the ERP's offline switch is removed, not kept (`e54258c82`)
- 2026-09-24  docs(plan): the ERP programme — every piece of ERP research and planning in one order of work (`ab2d3668a`)
- 2026-11-21  Reconciled 2026-11-21: steps 01-05 built and the ERP pair in use. Left: step 06, the live acceptance (step-06-acceptance.md), or the owner decides the Tailspin release-walk rows count instead.
