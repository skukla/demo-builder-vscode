---
id: AI-89
kind: fix
area: ai
needs: []
value: low
status: backlog
---

# A confirmed agent call refused before it starts still flashes "done"

Filed 2026-12-03, from the review of AI-88. Read from the code, not seen live.

AI-88 made an answer such as `{ reset: false, error }` read as failed in the window. A few answers after
`confirm: true` carry an `error` and nothing else, so the status bar still says "done" when nothing ran:

- `reset_project` on a demo that is running (`runHeadlessReset` in `resetProjectTool.ts`).
- `delete_project` for a name no project has, or a project that would not load (`deleteProjectTool.ts`).
- `create_project`'s refusals about missing arguments (`createEds` in `createProjectTool.ts`).

What to do: add the field that says what was not done (`reset: false`, `deleted: false`, `created: false`)
to these answers, with a plain sentence as `said`. The answers that only ask for `confirm: true` stay as
they are.
