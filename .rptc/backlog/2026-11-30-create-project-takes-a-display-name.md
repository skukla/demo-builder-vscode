---
id: AI-86
kind: fix
area: ai
needs: []
value: high
status: shipped
---

# Agents can name a project the way the wizard does, spaces included

## The field report (2026-11-30, beta.153)

An agent called `create_project` with a name containing spaces. It was refused: "Project name can
only contain letters, numbers, hyphens, and underscores". The agent switched to a hyphenated name
and told the SC that Demo Builder doesn't allow spaces. That isn't true of the product: the
wizard takes a display title with spaces and makes the folder name from it.

## Checked in the code (2026-11-30)

- `create_project` (`src/features/ai/server/createProjectTool.ts`) trims `projectName` (around
  948) and checks it with `projectNameProblem` (`creationNameCheck.ts`). The refusal text comes
  from `src/core/validation/validators/ProjectNameValidator.ts` (around 53) and
  `fieldValidation.ts` (around 57). The tool has no title input.
- The helper that turns a name into a folder name already exists: `normalizeProjectName` in
  `src/core/validation/normalizers.ts` (around 59).
- The colleague's agent read in the bundle that rename already does this right (folder name from
  the helper, original kept as the title). Check that in the source before relying on it.

## What to build (from the colleague's brief, trimmed)

1. `create_project`, `create_project_from_file` and `copy_project` accept a display name.
   - The folder name comes from the same helper the wizard and rename use. Don't write a new one.
   - The original is stored as the title, as the wizard does.
   - Check the folder name, not the raw input. Reuse rename's messages for empty, reserved and
     already exists.
2. Results return both: `name` (the folder) and `title`.
3. The tools that take a project accept either the folder name or the exact title, ignoring case.
   Look for an existing resolver first (`call-path-audit`: one door).
4. Tool descriptions say spaces are allowed. Update the `create-eds-project` skill and the
   generated home `AGENTS.md` to match (`ai-context-authoring`, with its `AI_CONTEXT_VERSION`
   bump).

Tests:
- A name with spaces gives the expected folder and title.
- Both forms resolve to the same project.
- "!!!" fails with the no-letters message.
- A name whose folder already exists fails with the existing message.
- Wizard create and rename behave as before.

Filed 2026-11-30 from a colleague's bug report.

## Shipped so far

- 2026-11-30  docs(backlog): file the 2026-11-30 field reports (EDS-85, AI-85 to AI-87) (`ebb7e4e16`)
- 2026-12-03  Built, not seen live: release walk 14.4. Every project tool that takes a name takes the folder name or the title, through one lookup (projectByName); the naming itself is shared with the rename (projectNaming). list_projects now answers titles.
- 2026-12-09  Released in v1.0.0-beta.154
