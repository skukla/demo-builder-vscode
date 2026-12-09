---
id: AI-88
kind: fix
area: ai
needs: []
value: med
status: shipped
---

# A failed create, delete or reset by an agent flashes "done" in the window

Filed 2026-12-03, found while doing PL-124 slice 5 step 5b. Read from the code, not seen live.

`asText` marks an answer as failed only when its own `success` is `false`
(`src/features/ai/server/mcpToolResult.ts`, `isFailedAnswer`). Several tools answer a failure as
`{ created: false, error }`, `{ deleted: false, error }` or `{ reset: false, error }` with no `success`:
`createProjectTool.ts`, `deleteProjectTool.ts`, `edsResetTool.ts`, `resetProjectTool.ts`,
`cloudResourceTools.ts`, `adobeResourceTools.ts` and `contentAuthoringTools.ts`. So `outcomeOf` reads
them as finished, and the status bar says "Agent: Resetting the project — done" after a reset that failed.

What to do: mark those answers as failed and pass the sentence for the SC as `said` (`asText`'s second
argument). Leave out the ones that only ask the agent something (`CHANGES_NEED_ANSWER`, `confirm:true`)
and a creation that paused.

## Shipped so far

- 2026-12-03  Built. An answer saying created, deleted, published, renamed, reset or written is false beside an error is now a failed call (isFailedAnswer), so the window warns "Agent: X failed" with our sentence when the cause is known. A removal waiting on what to do about the user's changes is neither done nor failed there; a paused or stopped creation is as before. Covers delete_event_provider, rename_adobe_project, write_page and publish_page too, which answered the same way. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
