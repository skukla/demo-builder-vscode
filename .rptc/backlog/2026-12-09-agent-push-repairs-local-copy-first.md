---
id: EDS-131
kind: fix
area: eds
needs: [EDS-130]
value: high
status: built
---

# An agent's push brings the local copy up to GitHub first

Filed 2026-12-09, found while explaining EDS-130 to the owner.

## The gap

An agent editing storefront code on the SC's Mac pushes through the generated
PostToolUse hook and `sync_storefront`, both of which run
`git add -A && git commit && git push` in the local storefront copy (stated in
`src/features/project-creation/templates/skills/sync-changes.md`). Neither brings the copy
up to GitHub first. So:

- When the copy is behind GitHub (every update commits through a throwaway clone or the
  API, and the local refresh can be left undone, EDS-130), the push is refused and the
  agent's change never reaches the site.
- `git add -A` sweeps in every local change. When `npm install` has run in the copy, the
  storefront's `postinstall` copies Adobe's unpatched dropin files over Demo Builder's code
  patches (seen: `scripts/__dropins__/tools/lib/aem/assets.js`, the
  `aem-assets-sku-sanitization` patch). A push that got through would put the unpatched
  file back on GitHub and undo the patch on the live site.

## Owner decision (2026-12-09)

"Guard the agent push": before an agent's commit and push, Demo Builder brings the copy up
to GitHub. When the only difference is that a Demo Builder code patch was undone (the
local file is exactly the unpatched original that patch rewrites), it puts the patch back
on its own: the SC never wrote that change. Any other local change: stop and ask, never
discard.

## Surfaces

Both push doors: the generated hook and `sync_storefront`. Check whether they share one
entry point (call-path-audit); if not, they should, so the guard lives once. Hook changes
are AI-bundle changes: follow ai-context-authoring (creation and regenerate agree,
AI_CONTEXT_VERSION).

Builds on EDS-130 (the local-copy refresh and its replace button), so it starts after
that branch lands.

## Shipped so far

- 2026-12-09  docs(plans): beta.155 tests for EDS-131; EDS-131 built (`f2b135d87`)
- 2026-12-09  Merge branch 'fix/eds-131-agent-push-repairs-local-copy' into develop (`e28d04c31`)
- 2026-12-09  test(eds): real-git suites keep the pre-push GIT_DIR out of production git calls (`d1704e03c`)
- 2026-12-09  fix(eds): agent pushes bring the local copy up to GitHub and put back undone fixes (`fcf57e622`)
- 2026-12-09  docs(backlog): EDS-131 agent push brings the local copy up to GitHub first (`447a346c3`)
- 2026-12-09  docs(backlog): file EDS-131 (an agent's push repairs the local copy first) (`90200a3c0`)
