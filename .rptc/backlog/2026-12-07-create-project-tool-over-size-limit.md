---
id: AI-95
kind: chore
area: ai
needs: []
value: med
status: built
rechecked: 2026-12-10 pass (look at 14fbc99 already in v1.0.0-beta.154)
---

# create_project's tool file is twice the size limit

Filed 2026-12-07, from the review of the beta.154 live-run fixes (AI-94, EDS-123).

`src/features/ai/server/createProjectTool.ts` was 1050 lines before those fixes and 1093 after. The
limit for a handler file is 500. Every create_project fix lands in it, so each one makes it worse:
AI-94 split the Edge Delivery path into `createEds` and `setupThenCreate`, and EDS-123 added the
store list read (its logic went to `creationStoreList.ts` so the file grew only by the wiring).

## What is in it

Several jobs that each could be their own module:

- the tool's input schema and description
- the Adobe context a creation records (`adobeIfDeploying`)
- the creation config (`creationConfig`, `withSeed`, `mergedConfigs`)
- the headless path (`createHeadless`)
- the Edge Delivery path (`createEds`, `setupThenCreate`, `repoChoice`, `seededSetup`)
- the shared run (`runProjectCreation`, `resolveAndCreate`)

## Suggested split

Use the `decompose-god-file` skill. The Edge Delivery path and the creation config are the two
largest pieces and have the clearest edges. `createProjectFromFileTool.ts` imports
`runProjectCreation`, `NEW_PROJECT_NAME`, `parseStoreScope` and `CreationSeed` from this file, so those
must stay importable from where they are or move with their importers updated.

## Shipped so far

- 2026-12-07  docs(backlog): file the Bodea home page title and the create_project size items (`14fbc9960`)
- 2026-12-10  refactor(ai): split create_project's tool file by job (`01eb8aecc`)
- 2026-12-10  docs(handoff): the loop report counts its commits right (`d9b151af0`)
- 2026-12-10  docs(backlog): close the 2026-12-10 loop (`530d4c2da`)
