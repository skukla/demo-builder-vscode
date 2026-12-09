---
name: sync-changes
description: Chooses the correct sync operation after editing a Demo Builder project. Use when files have changed and you need to pick between `republish` (the whole site: settings, code and pages), `sync_storefront` (block code), `deploy_mesh` (mesh config), `configure_project` (config values), `refresh_block_library` (this site's Insert Block list after blocks change), or `promote_block_to_library` (a block's example in that list).
---

# Sync Changes

Use this skill to decide which sync operation to run after making changes.

## Decision tree

| What changed? | Use this MCP tool |
|---|---|
| A DA.live page (pages are HTML documents in DA.live) | `write_page` to change it, `publish_page` to put it live — both ask the user first and need `confirm: true`. `republish` publishes the whole site, and asks first too |
| Block JS or CSS in `blocks/` | `sync_storefront` — git commit + push, then Helix preview+publish of the home page when credentials are available |
| `mesh.json` or API Mesh config | `deploy_mesh` — redeploys via `aio` CLI |
| A component setting | `configure_project`, then restart demo |
| A credential (secret) | the user enters it in Configure — `configure_project` refuses secrets |
| A block added to or deleted from `blocks/` (after it is pushed) | `refresh_block_library` — rebuilds this site's own DA.live block library from the code: every block folder is listed |
| A block in `blocks/` whose example or title authors see should be real | `promote_block_to_library`: writes its example page and title in this site's own DA.live block library. It does not save the block for other projects, and a reset removes it with the rest of the code |
| Remove a block | `remove_block_from_library` — deletes its code and takes it out of the block library |

## EDS projects

A PostToolUse hook commits and pushes for you, but its scope is narrower than it sounds —
read this before assuming a change is live.

**The hook fires when all of these hold:**

- the edit came from the Write or Edit tool (the hook's matcher), AND
- the edited file is anywhere under the storefront directory — not only `blocks/`, and not
  only `.js`/`.css`.

It then pushes through the same path as `sync_storefront`: it brings the local copy up to
GitHub first, then commits every change in the storefront as "AI: sync files" and pushes.

Before the push, two things can happen, and the hook tells you either way:

- **A Demo Builder fix put back.** An `npm install` in the storefront copies Adobe's
  original dropin files over files Demo Builder patched. When a file is exactly that
  original, the fix is put back before the push and you are told which file. Nothing to do.
- **Nothing pushed.** Nothing is pushed and nothing is discarded; your edit stays in the
  local copy. The message names the file and says why:
  - GitHub has newer changes to a file that is also changed locally. Tell the user; they
    choose which version to keep by running Sync Storefront on the Demo Builder dashboard,
    which opens the merge editor.
  - A patched file lost its fix and has other changes too. Tell the user which file and ask
    whether to add the fix back or undo the file's local changes. Do neither unasked.
  - Demo Builder could not read its list of fixes (GitHub unreachable). Sync again later.

**It does NOT:**

- publish. It only runs git. A pushed change is not yet a visible change: `sync_storefront`
  pushes and publishes the home page only, `publish_page` publishes one page, and
  `republish` publishes the whole site (both of those ask the user first).
- cover files edited outside the Write/Edit tools — a shell `sed`, a script, or the user
  editing by hand. Call `sync_storefront` explicitly for those.
- cover anything outside the storefront directory.

If you are unsure whether the hook fired, call `sync_storefront` anyway: it is idempotent
(a no-op commit when there is nothing staged).

## Headless (Next.js) projects

Headless projects do not use `republish` or `sync_storefront`. Changes to Next.js files
take effect after restarting the dev server or redeploying.

## Notes

- `republish` calls Helix preview first, then publish. Both steps are required.
- `sync_storefront` brings the storefront up to GitHub, commits every change and pushes,
  then runs Helix preview+publish of the home page (`/`) when both Helix tokens and the
  GitHub repo are known. It puts back a Demo Builder fix an `npm install` undid, and stops
  without pushing when a change needs the user's answer, exactly as the hook does. The
  commit step is skipped cleanly when there is nothing staged, so calling it again is safe.
- `deploy_mesh` spawns `aio api-mesh:update` (falling back to `api-mesh:create` when no mesh
  exists yet) — requires Adobe I/O CLI to be authenticated. Note the hyphen: the topic is
  `api-mesh`, not `api:mesh`.
