---
id: PL-128
kind: fix
area: platform
needs: []
value: low
status: shipped
---

# A failed Adobe project delete says too much, and names a workspace by its id

Filed 2026-12-02, from a review during PL-124 slice 5 step 5a. Both are in
`src/features/authentication/handlers/deleteAdobeProjectHandler.ts`.

- **It always says "The project was NOT deleted."** (`FAILURE_ADVICE`). When the delete itself got no
  answer, Adobe can still finish it, so the sentence may be untrue. Drop it: the line already starts
  "Could not delete Adobe project".
- **A workspace that failed is named by its id** (`item.label ?? item.id`). The item carries its name in
  `workspaceName`, so name a workspace item by that.

Both fixes were written with their tests and taken back out (old minor bugs go to the backlog).

## Shipped so far

- 2026-12-03  Built. The warning no longer says "The project was NOT deleted.", and a workspace is named by its name, with its id only when Adobe gave no name. The agent tool delete_adobe_project names its failed steps the same way and no longer claims the project is still there. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
