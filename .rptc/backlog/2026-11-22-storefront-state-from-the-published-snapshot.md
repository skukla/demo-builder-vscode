---
id: EDS-76
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# Reset and creation record the storefront's state from what they published

Filed 2026-11-22. A code review found the two code comments below saying "Tracked in" a plan
that had finished (`.rptc/complete/pdp-prerender-validation/HANDOFF.md`, "Open items" 2), so
nothing tracked the defect. Checked against the code the same day.

## The defect

After an EDS reset and after project creation, the storefront's recorded state is taken from
the project's configs as they are now, not from the configs `config.json` was written from
earlier in the same run:

- `src/features/eds/services/reset/edsResetFinalize.ts:118`:
  `updateStorefrontState(project, project.componentConfigs || {})`
- `src/features/project-creation/handlers/executorEdsPhase.ts:310`: the same call

If the configs change between the `config.json` write and this call, the recorded state
describes a storefront that was never published, and the staleness check that reads it can miss
a real difference. The republish path had this exact bug, which broke on 2026-08-10; it now
passes what it published
(`src/features/eds/services/storefront/storefrontRepublishService.ts:198`, `publishedConfigs`). The window
here is narrower: the same run, between two steps.

## The fix

Keep the configs `config.json` was generated from, and hand that snapshot to
`updateStorefrontState` in both places, as the republish path does: through the reset's
parameters and through the creation pipeline. Then point both comments at this item's fix, or
remove them.

## Shipped so far

- 2026-11-22  docs: source comments point at plans where they live now (`ca252478e`)
- 2026-11-22  2026-11-22: set back to backlog. The ca252478e log made it active, but that commit only pointed a source comment at this item; no work has started.
- 2026-11-23  Loop 2026-11-23: checked true (edsResetFinalize.ts:118 and executorEdsPhase.ts:310 still pass project.componentConfigs). Not built: the fix is not a one-line snapshot. Design found: (1) Creation: config.json is generated in componentConfigFiles.ts generateEdsConfigJson from context.getComponentConfigs() (the wizard's answers) during finalization, and the state is recorded later in Phase 5, so the snapshot must be taken in generateEdsConfigJson and carried on the setup context to Phase 5. (2) Reset: finalizeReset may run redeployApiMesh, whose republish (deployMeshWithFeedback republishStorefront -> storefrontRepublishService.recordPublished) records its OWN published configs; replacing line 118's read with an earlier step-7 snapshot would then overwrite that newer record with an older one. So the reset must record only when no later publish recorded, or take the snapshot from whichever publish ran last. Next: build both with a test per path that changes componentConfigs between the config write and the record and asserts the recorded state matches what was written.
- 2026-12-03  Built. Both paths record the settings config.json was made from. Reset copies them when it makes the file, and records them before the mesh redeploy, so a mesh that fails no longer loses the record. (The reset's mesh step does not republish any more, so the 2026-11-23 worry about a newer record is gone.) Creation had a worse case: an agent's project was saved with the brand's store codes and other defaults, but its config.json was written without them (and its .env with the catalog's own defaults, another brand's store codes), and the saved ones were recorded as published. All of them now come from one set. A settings change saved while a reset or a republish runs leaves the storefront marked out of date. An address that differs only by its last slash no longer counts as a change. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
