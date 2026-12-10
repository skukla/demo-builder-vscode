---
id: AI-96
kind: fix
area: ai
needs: []
value: low
status: built
rechecked: 2026-12-09 pass (look at a691c75 already in v1.0.0-beta.154)
---

# Tool catalog cuts long descriptions

Filed 2026-12-08, from the review of `read_page_history` (EDS-126).

`scripts/generate-tool-catalog.mjs` writes `docs/systems/mcp-tools.md`, and some rows in it
stop mid-sentence. The `list_content` row ends at "(defaults to". A description written as
several joined strings loses everything after the first one. A long single string is cut at
a length too: after `read_page_history`'s description was made one string, its row still
ended at "that demo package's shared".

The catalog is what a person reads to learn what an agent can do, so a cut row hides part
of what the tool is for. The agent itself is unaffected: it reads the description from the
server, not from this file.

Fix: make the generator join the whole description and drop the length cut, or cut at the
end of a sentence. Then regenerate with the `docs_tools` tool and check that no row ends
mid-sentence.

## Shipped so far

- 2026-12-08  feat(ai): read a page's saved versions in DA.live (`a691c758f`)
- 2026-12-09  fix(docs): the tool catalog keeps each description whole (`416bd038b`)
