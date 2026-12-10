---
id: AI-97
kind: fix
area: ai
needs: []
value: low
status: built
rechecked: 2026-12-09 pass
---

# create_project names one missing input at a time

An agent creating a project learns what is missing one refusal at a time: first
`projectName, package (or link), and stack are all required`, then (for Edge Delivery)
`repoName, daLiveOrg, and daLiveSite`, then `accsEndpoint`, then `An Adobe organization is required
... select_org` (`src/features/ai/server/createProjectTool.ts`, `createProjectPackage.ts`). Seen
2026-12-08 in the beta.154 walk: four calls to learn four requirements, each of which the first call
could have named, since all of them follow from the package and stack.

Fix: validate everything the package and stack need before refusing, and answer with the whole list
(`missing: [...]`) in one refusal. The schema descriptions could also say which inputs an
Edge Delivery + ACCS stack needs.

Filed 2026-12-09.

## Shipped so far

- 2026-12-09  fix(updates): an ERP and integration update keeps the ERP's own reason (`80dfa02ef`)
- 2026-12-09  fix(ai): create_project names every missing input in one refusal (`cd0c37ce4`)
