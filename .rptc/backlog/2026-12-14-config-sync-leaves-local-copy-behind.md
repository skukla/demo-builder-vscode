---
id: EDS-133
kind: fix
area: eds
needs: []
value: high
status: built
---

# Config sync leaves the local copy behind GitHub

Filed 2026-12-14, found walking beta.155 test 1.3 on a fresh Starter storefront.

`syncConfigToRemote` (`src/features/eds/services/configSyncService.ts`, step 2) writes
`config.json` straight to GitHub through the contents API ("chore: sync config.json with mesh
endpoint"). The local storefront copy has the same file, written but untracked, and never pulls
that commit. Callers: creation (`executorEdsPhase.ts`) and republish
(`storefrontRepublishService.ts`).

Measured: the project's copy stood at `main...origin/main [behind 1]` with `config.json` untracked
and byte-identical to GitHub's. From then on every push from the copy is refused as behind, and a
plain `git pull` would refuse too (an untracked file would be overwritten). The agent's
remove_block_from_library hit it (EDS-134). Moving the untracked file aside and `git pull --ff-only`
fixed it with nothing lost.

Proposal: after the API write, bring the local copy level (fetch, then fast-forward when the only
difference is this file), or commit and push config.json through the local copy instead of the API.
Whichever: one test that runs a config sync and then a local push.

**A reset does the same (2026-12-14, test 1.5):** after `reset_project` the same local copy stood
`[behind 12]`: the reset writes to GitHub through the API and the copy never pulls. The next local push
(block tools, Sync Storefront) starts from a stale copy. Bring the copy level at the end of a reset too.
