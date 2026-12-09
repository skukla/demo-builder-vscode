---
id: EDS-85
kind: fix
area: eds
needs: []
value: high
status: shipped
---

# An agent cannot remove a custom block library, so a dead one blocks Apply Updates for good

## The field report (2026-11-30, beta.153)

An SC asked Copilot to apply updates to a storefront project. Their agent found two causes, one
after the other:

1. Demo Builder's stored GitHub token was invalid ("Bad credentials"). `sign_in provider=github`
   fixed that.
2. `apply_updates` then failed with "Not Found": one of the project's **custom** block libraries
   (added by URL) points at a repository that no longer exists or that the SC can't read.

The SC said to remove that library. The agent couldn't: no tool removes a custom library. It
told the SC to remove it by hand and press Check Again. To find that out, it probed the socket
with a hand-written script and searched the bundled `extension.js` for `configure_project`.

## Checked in the code (2026-11-30)

- `configure_project` accepts `blockLibraries`, but writes only `project.selectedBlockLibraries`
  (`src/features/ai/server/configureProjectTool.ts`, around 150). Custom libraries live in
  `project.customBlockLibraries` (`src/types/base.ts`, around 165), and no tool reads or writes
  it.
- So the agent was right. Custom libraries can only be managed by hand. That breaks "whatever can
  be done can be undone" for agents: a library added by URL can't be taken back from chat.

## What to build

1. Let an agent list and remove custom libraries, by extending `configure_project` or with a
   small tool of its own. Follow `mcp-tool-authoring`: removal asks for consent, and the buttons
   and the tool call the same handler.
2. Apply Updates names the failing library and says what to do. For example: "The <library name>
   library's repository can't be found. Remove it from this project, or restore access." It
   should not stop at a bare "Not Found".
3. Decide whether a library that can't be reached should block the whole update or only its own
   blocks. Recommendation: only its own blocks, with the rest of the update going ahead.

Related: [[EDS-39]] (block libraries on Configure, the same gap in the buttons).

Filed 2026-11-30 from a colleague's bug report.

## Shipped so far

- 2026-11-30  docs(backlog): file the 2026-11-30 field reports (EDS-85, AI-85 to AI-87) (`ebb7e4e16`)
- 2026-12-03  Built. An agent takes a custom block library off a project with remove_custom_block_library, after asking; get_project lists them. Apply Updates names a library whose repository can't be found and says what to do, and the rest of the update goes ahead. The bigger half was elsewhere: at creation and at a reset, one unreachable library left every library out; now only its own blocks are missing, and Check for Updates offers it. Configure also shows a library the project has that Settings no longer lists, so it can be unticked. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
