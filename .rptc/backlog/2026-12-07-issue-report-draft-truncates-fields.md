---
id: AI-93
kind: fix
area: ai
needs: []
value: med
status: shipped
---

# The issue report tool cuts off multi-paragraph fields

Filed 2026-12-07 from GitHub issue #4 (part 6).

The draft that `report_demo_builder_issue` opens keeps only the first paragraph (or a list's
lead-in line) of its long fields: what failed, what the SC's AI found, and the error. Issue
#3 arrived cut off this way and had to be filed again by hand as #4.

Fix: the draft carries every paragraph and list of each field. If the draft travels as a URL
with a length limit, say so in the draft and keep the full text available to paste, rather
than dropping it silently.

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
