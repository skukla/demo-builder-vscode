---
id: EDS-71
kind: feature
area: eds
needs: []
value: high
status: active
plan: block-library-without-universal-editor
---

# The DA.live block library without Universal Editor's `component-definition.json`

Filed 2026-11-08 from the release walk's F67. Adobe retired Universal Editor with DA and deleted
`component-definition.json` from its Commerce templates; Demo Builder builds the DA.live block palette
from that file. Until this ships, the B2B patch pointer is held on a template that still has it
(`eds-demo-patches` `b2b/last-known-good.hold`).

Plan, owner sign-off pending: `.rptc/plans/block-library-without-universal-editor/overview.md`.
Research: `.rptc/research/ue-retirement-component-definition/research.md`.

## Shipped so far

- 2026-11-08  docs(rptc): walk findings F62 to F68, release tests 1.10 and 1.11, and the block library plan (`85f44f49c`)
- 2026-11-21  Reconciled 2026-11-21: planned; waits on the owner's sign-off of .rptc/plans/block-library-without-universal-editor/overview.md. The palette is still built from component-definition.json.
- 2026-11-23  fix(updates): a template update keeps the three Universal Editor files when the template deletes them, stops by name on another deleted file the storefront changed, and quotes names safely in bash and cmd.exe (6f8737de1, merged to develop 0163f55ae). Checked reset the same day: both resets rebuild B2B storefronts from the held f8eb94d, which still has the files (read live: present at f8eb94d, 404 at Adobe's HEAD), so they keep them while the hold stands; nothing in either reset keeps them once it lifts, which this plan covers. The palette is built from the storefront's own copy at creation and reset, because every storefront gets Demo Builder Blocks (`0da6649cc`, beta.152), so no storefront reads Adobe's HEAD for it today.
- 2026-11-23  feat(eds): steps 2-4 built on feature/eds-71-block-library-content (9159077cb, pushed): the DA.live block list comes from Adobe's content library and the storefront's code, examples by the convention (Adobe's page, library page, real use, code-shaped placeholder; ported from DA.live Import Blocks), all callers moved, old build deleted, handbook convention + enforcer. Three reviews, all findings fixed or routed. Open for step 5: remove_block_from_library no longer sticks (the next rebuild lists the block's folder again).
- 2026-11-24  feat(eds): step 5 (e72935c68, pushed on feature/eds-71-block-library-content): agent block tools follow the code with no hide list (owner): promote sets a block's example and title; remove takes out page and row, deletes the block's code and pushes; Adobe blocks listed only when their code exists (except metadata, section-metadata); authoring shape reads the example page, else the code. AI_CONTEXT_VERSION 67. Reviewed twice, findings fixed.
- 2026-11-24  feat(eds): steps 5b and 6 (df19e6781, pushed): Classic opens DA.live's own editor (no Universal Editor editor.path row; every Configure save, reset and republish clears an old row; IMSOrgId kept for AEM Assets and Commerce Admin). Block library install/update copy only block folders; removal still takes out older recorded entries and takes removed blocks off DA.live. Reviewed twice.
- 2026-11-24  feat(updates): step 7 (247fedd62, pushed): a template update takes Adobe's deletion of the three Universal Editor files when only Demo Builder's recorded entries differ (JSON content compared with the template's base); anything else stops by name and pushes nothing; same for Fix with AI; merge, reset and finished clash forget the record; library update checks count only blocks/. All code steps 2-7 built; owner steps left: 4b, 8, 9.
- 2026-11-24  feat(eds): step 4c (ff613f8bd, pushed): Draft Examples tile (amber dot while blocks have only a placeholder; opens the SC's AI with the seeded prompt), draft-block-examples skill to Adobe's standard (neutral content, one named example per variant, storefront's own images, description; SC sees each page before saving), list_blocks_needing_examples tool, promote takes a whole page plus description. AI_CONTEXT_VERSION 68. Reviewed twice. Open owner question: count real uses copied from another brand's library site as needing an example.
- 2026-11-29  feat(eds): leave blocks an author never places out of the palette (`f26547508`)
- 2026-11-24  feat(eds): ship a tested example for every library block (`5bc084fc9`)
- 2026-11-23  docs(backlog): EDS-71 records the update fix and what a reset keeps (`2576a154d`)
- 2026-11-29  docs(rptc): beta.154 release tests start with the EDS-71 live cycle (`348037a01`)
