---
id: AI-85
kind: fix
area: ai
needs: []
value: high
status: shipped
---

# The prompt library opens without a project, and prompts are not tied to one

## The field report (2026-11-30, beta.153)

With no project open, Prompt Library shows "No project found. Open a Demo Builder project to use
AI." and stops. The SC wanted to add a global prompt and couldn't.

The owner's position: "A project should not be required to open the prompt library and add or
edit global prompts. In fact, I would argue that prompts should not be tied to specific projects.
They should be usable in any project."

## Checked in the code (2026-11-30)

- The message and the early return are in `src/features/dashboard/commands/openAi.ts`
  (`execute`, around 53). `getInitialData` also throws when there is no current project.
- Prompts are kept in two places (`src/features/dashboard/handlers/aiPromptHandlers.ts`, header):
  - pinned prompts in VS Code's `globalState`, which follow the SC to every project;
  - unpinned prompts in each project's `.demo-builder.json` under `aiPrompts`.

  So today "pinned" means "global". Seeded defaults go to the global store
  (`defaultPromptsSeeder.ts`).
- Storefront-only seeded prompts are hidden on projects without a storefront (`visibleFor`). That
  filter is the only thing the library needs a project for.

## What to build

1. Open the library with no project. Show and edit the global prompts, and say no project is
   open instead of showing a per-project list.
2. The owner's direction: one store, with every prompt usable in every project. That means moving
   `project.aiPrompts` into the global store, and either removing "pinned" or making it mean only
   "show first". Settle first:
   - **Prompts already saved in project files.** Recommendation: on activation, move them into
     the global store, skip any that duplicate a global prompt, and remove the field (no soft
     deprecation; existing projects keep working).
   - **Copied projects and Export Project Settings.** Do they still carry prompts?
   - **Storefront-only prompts.** Keep hiding them where they can't apply? Recommendation: yes.
3. Make the other routes follow the same rule: `showPromptsPicker`, and the agent tools
   `list_ai_prompts`, `save_ai_prompt` and `delete_ai_prompt`.

Filed 2026-11-30 from a colleague's bug report.

## Shipped so far

- 2026-11-30  docs(backlog): file the 2026-11-30 field reports (EDS-85, AI-85 to AI-87) (`ebb7e4e16`)
- 2026-12-03  Built as the owner answered on 2026-12-03: one list for every project, pinned only means shown first, and exported files hold no prompts. Not seen live: release walk 14.5. Prompts in project files move at start-up, and when an older project is loaded later; what the SC deletes or changes is remembered, so that does not come back from a file that could not be written. An older exported file's prompts stay out of an import, as before. Fixed on the way: editing a pinned prompt unpinned it.
- 2026-12-09  Released in v1.0.0-beta.154
