---
id: AI-92
kind: fix
area: ai
needs: []
value: high
status: shipped
---

# list_workspaces lists another Adobe project's workspaces, not the one just selected

Filed 2026-12-07, seen in the beta.154 live tests. For beta.155.

After `select_project`, the `list_workspaces` MCP tool listed the workspaces of a different Adobe
project. An agent that then creates or picks a workspace acts in the wrong project.

## Why, checked in the code

- `select_project` only sets an in-memory target: `setAdobeTarget({ ..., projectId: project.id })`
  (`src/features/ai/server/adobeTools.ts:306-312`, `adobeTargetStore.ts`).
- `list_workspaces` calls `getWorkspaces()` with no arguments inside `runWithAdobeTarget`
  (`adobeTools.ts:217-219`), which wraps the call in `withOrgContext(target)`
  (`adobeTargetStore.ts:42-45`).
- `readWorkspaces` takes `target?.projectId ?? cachedProject?.id`
  (`src/features/authentication/services/adobeWorkspaceReads.ts:78`). No target was passed, so it is
  the auth cache's project, filled from `aio console where`. It then runs its own inner
  `withOrgContext({ ..., projectId })` (`:83-92`), which wins over the outer selection, and hands the
  cached id to `fetchWorkspaces`.
- `select_workspace` reads the same list (`adobeTools.ts:335-337`), so it validates against the wrong
  project too.

## Fix direction

Pass the stored target into `getWorkspaces({ orgId, projectId })` from both tools (and check the other
Adobe tools that read the cache the same way). Assert the argument in the test, not the outcome.

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
