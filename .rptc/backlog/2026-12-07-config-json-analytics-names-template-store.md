---
id: EDS-123
kind: fix
area: eds
needs: []
value: med
status: shipped
---

# config.json's analytics section names the template store, not the project's

Filed 2026-12-07, seen on a Bodea storefront in the beta.154 live run. For beta.154.

A Bodea storefront's `config.json` had Bodea's store codes in its headers, but its `analytics`
section said `Main Website`, `Main Website Store`, `Default Store View`, ids 1. The owner's own
`bodea` project on disk shows the same (checked 2026-12-07): its saved store list has Bodea at
website 3, store 3, store view 3, and its config.json says 1.

## Cause

The analytics values are fixed text in `src/features/eds/config/config-template.json`, and
`generateConfigJson` (`src/features/eds/services/configGenerator.ts`) fills only the endpoints and
the repository there. The headers come from the store codes; nothing filled the analytics.

## Fix

`ConfigParamSources` (`storefrontConfigParams.ts`) gains the project's discovered store list
(`commerceStoreStructure`), supplied by both doors: creation (`componentConfigFiles.ts`) and a saved
project (republish and reset). The website, store and store view the codes name fill the analytics
ids and names. All three or none: with no saved store list, or a list missing any of the three
codes, the template values stay whole, so the section never names two different stores.

An agent's plain `create_project` had no saved store list, so its analytics kept the template. For an
ACCS backend it now reads the list once before creating (`creationStoreList.ts`, through
`readAccsStoreList` in `storeStructureReader.ts`, the same read `get_store_structure` makes), with the
IMS token already held, and saves it on the project. A failed read is logged and the creation goes
on. No Commerce write is added.

## Left open

An agent's create on a PaaS backend still reads no list: the read needs Commerce admin credentials a
creation does not hold yet. Its analytics keeps the template values until Configure's store
discovery saves a list, and the next republish or reset writes them.

## Shipped so far

- 2026-12-07  fix(eds): config.json analytics names the project's store (`801a074a9`)
- 2026-12-09  Released in v1.0.0-beta.154
