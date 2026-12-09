---
id: AI-90
kind: fix
area: ai
needs: []
value: low
status: shipped
---

# Three more agent refusals still flash "done"

Filed 2026-12-03, from the review of AI-89. Read from the code, not seen live. Each answer carries an
`error` and does not say what was not done, so the status bar says "done" when nothing ran:

- `apply_updates` with `confirm: true` while the demo is running (`applyUpdatesTool.ts`).
- `delete_project` with no name (`deleteProjectTool.ts`).
- `delete_project` with `confirm: true` and a `confirmName` that is not the project's name. The same answer
  also serves the call that has not confirmed yet, and that one must stay a question.

What to do: add `success: false` to the first and `deleted: false` to the other two, with a plain sentence
for the SC as `asText`'s second argument.

## Shipped so far

- 2026-12-03  Built. Applying updates to a running demo, a delete with no name, and a delete confirmed under another name now read as failed in the window, with a sentence for the SC. So does applying updates with no project open. The delete that has not confirmed yet answers as before. Not seen live. The rest of the same kind is AI-91.
- 2026-12-09  Released in v1.0.0-beta.154
