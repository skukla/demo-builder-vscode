---
id: AI-100
kind: fix
area: ai
needs: []
value: med
status: built
---

# AGENTS.md writes a backslash into web addresses

Filed 2026-12-11.

The generated AGENTS.md lists a project's addresses (Commerce, API Mesh, live, preview,
DA.live). Each went through `sanitizeUrl` and then `escapeMarkdown`, which puts a backslash
before Markdown characters. So the DA.live address reads `https://da.live/canvas\#/org/site/index`
in the file an agent reads, and an address holding `_`, `*` or `~` would carry backslashes too.
An agent reads the raw text, not rendered Markdown, so to it these are broken addresses.

Seen in a real project's AGENTS.md on 2026-12-11. The seven call sites were in
`agentsMdSections.ts` (`buildEndpoints`) and `agentsMdStorefrontSections.ts`
(`buildStorefront`).

`sanitizeUrl` already removes what could start a link or a heading (newlines and `[]()`), and
refuses anything that is not `https://`. So the fix is to use it alone for addresses. Other
values (names, paths) keep `escapeMarkdown`.

Existing projects refresh on the next extension start: `AI_CONTEXT_VERSION` goes up, and the
activation sweep rewrites AGENTS.md unless the SC edited it.

The owner said yes to the fix on 2026-12-11, knowing existing projects regenerate.

## Shipped so far
- 2026-12-11  fix(ai): AGENTS.md writes web addresses without Markdown backslashes (`98cd925a9`)
- 2026-12-11  docs(loop): loop f's report, its commits logged, AI-100 and PL-122 built (`9b7a3dbdb`)
