---
id: EDS-134
kind: fix
area: eds
needs: []
value: med
status: built
---

# Block tools hide a refused push

Filed 2026-12-14, found walking beta.155 test 1.3.

`unpublishStorefrontAndDaLive` and `publishStorefrontAndDaLive` (`src/mcp/blockLibraryPublish.ts`)
catch every error from `syncAndPublish` with a bare `catch {}` and answer `'failed'`. Nothing is
logged and the reason is lost. remove_block_from_library then answered:

`{"codeFolder":"deleted","docPage":"deleted","sheet":"removed","unpublish":"failed","details":"Block "video" removed from the storefront and skukla/walk-155-a"}`

The push had been refused (the local copy was behind, EDS-133), so GitHub still had the block and
the live block list still listed it. The answer names the wrong step ("unpublish") and its
`details` says the opposite of what happened. The storefront sync service already says the
recovery: `PushRejectedError` is meant for the MCP side to rebase and retry (`rebaseOntoRemote`),
and these two never do.

Proposal: rebase and retry once on a refused push as the sync service intends; otherwise answer
`push: failed` with the reason, log it, and leave `details` saying what is and is not done. Same
for promote.
