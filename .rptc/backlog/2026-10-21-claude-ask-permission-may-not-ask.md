---
id: AI-77
kind: fix
area: ai
needs: []
value: med
status: built
---

# The "ask" permission setting may not make Claude Code ask

Filed 2026-10-20, found while researching EDS-57. Unverified on a real launch.

`demoBuilder.ai.permissions: ask` adds no flag to the `claude` command
(`src/features/ai/engine/chatLaunch.ts:24`, `ask: ''`). Anthropic's permission-modes page
("Which mode a session starts in", https://code.claude.com/docs/en/permission-modes) says
that from v2.1.228 a session with no flag and no `defaultMode` setting starts in **auto**,
not the ask-every-time mode. This machine runs 2.1.305. If the page is right, an SC who
chose "ask" gets auto-approved edits.

## To verify first

Launch `claude` with no flag in a scratch folder with no settings and read the mode it
shows. If it is auto, the fix is `ask: ' --permission-mode default'`, with its test.

## Shipped so far

- 2026-12-09  Re-checked 2026-12-08: still true. No fix commit (132905e87 only names it). chatLaunch.ts still maps ask to no flag. Anthropic's permission-modes page now says a terminal session with no flag and no defaultMode starts in auto from v2.1.283 (another paragraph says v2.1.228); this machine runs 2.1.339. Separately, any user whose own Claude settings set defaultMode (this machine's does: auto) also gets that mode, since no flag overrides it. The live launch the item asked for was not run (no interactive terminal in this session); the docs plus the settings case are enough to fix: ask passes --permission-mode default, which the page lists as Manual mode.
- 2026-12-09  chore(backlog): mark the 9 December fixes built, and the two released ERP fixes shipped (`5d883a95b`)
