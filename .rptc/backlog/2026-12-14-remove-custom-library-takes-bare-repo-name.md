---
id: AI-102
kind: fix
area: ai
needs: []
value: low
status: built
---

# The agent's custom library removal refuses the bare repository name

Filed 2026-12-14, from the beta.155 walk (test 14.2 step 4). The test's own wording is "Take the
no-such-blocks library off this project". `remove_custom_block_library` with `library: "no-such-blocks"`
answered "The project has no custom block library by that name." and listed the library as
`skukla/no-such-blocks`. A second call with `skukla/no-such-blocks` removed it.

Cause, read in `src/features/ai/server/blockLibraryTools.ts`: the match takes the owner/repo (or a URL
reduced to it) or the display name, case-insensitive, and nothing else.

Fix: also match the repository part alone when exactly one custom library has it; more than one stays a
refusal that names them. A test for each.

Owner's decision 2026-12-14: file it now, fix it after the walk.
