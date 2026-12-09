---
id: EDS-115
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# A removed block stays in the DA.live palette for about a minute

Filed 2026-12-07, seen in the beta.154 live tests. For beta.155.

After a block was removed, the DA.live block palette still showed it for about a minute.

## What the code shows

The claim holds for the agent tool `remove_block_from_library`. It does not hold for the Configure
screen's Save.

- `remove_block_from_library` (`src/mcp/blockToolHandlers.ts:351-387`) rewrites the DA.live source
  sheet (`daLiveBlockLibrarySheet.ts:212-245`), then `unpublishStorefrontAndDaLive`
  (`src/mcp/blockLibraryPublish.ts:99-131`) publishes `/` and unpublishes the block's doc page.
  Nothing previews or publishes `/.da/library/blocks.json`.
- The add side has the same gap: `publishStorefrontAndDaLive` publishes only
  `/.da/library/blocks/${blockId}` (`src/mcp/blockLibraryPublish.ts:73-79`), though its comment at
  `:65` says "doc page + sheet".
- Configure's Save does republish: after a removal, `refreshDaLiveBlockList`
  (`src/features/dashboard/commands/configureBlockLibraryExecutor.ts:152-153`) runs the refresh, whose
  publish includes `/.da/library/blocks.json` (`src/features/eds/services/edsPipeline.ts:870-875`).

## Lead, not yet a cause

The palette is registered against the DA.live source address
(`content.da.live/{org}/{site}/.da/library/blocks.json`, `daLiveBlockLibrarySheet.ts:306-313`), not
the aem.page copy. So the minute may be caching of the source sheet rather than the missing publish.
Falsify first: remove a block with the tool, then read both addresses at once and see which one is
stale.

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
