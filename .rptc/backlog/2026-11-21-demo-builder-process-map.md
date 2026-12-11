---
id: PL-122
kind: feature
area: platform
needs: []
value: med
status: built
rechecked: 2026-12-11 pass (look at docs/map/pieces.json; docs/map/README.md; process_map)
---

# Demo Builder has a process map the pipeline checks

Filed 2026-11-21. The owner said yes (through the dev-pipeline thread) to giving Demo Builder a
process map: one file listing every piece of Demo Builder's development process (hooks, rule
suites, scans, release steps, periodic checks) by the moment it runs, what it reads and writes, and
who it tells. The pipeline's `process_map: <path>.json` setting points at it, and the pipeline's
checks then fail when the map and the files disagree, and report gaps (something written and never
read, a piece nothing reaches, two pieces doing one job).

The working example is the dev-pipeline repo's `docs/map/pieces.json` (rendered as
`docs/map/README.md`). Demo Builder's tooling registry (`tests/sop/toolingRegistry.ts`) and its 22
hook rules are the obvious first sources.

Start by asking the dev-pipeline thread for the map's shape; it offered to give it. Done when
`.pipeline.yaml` names the map, the `process_map` tool reports it current, and every gap it finds is
fixed or accepted with a reason.

## Shipped so far

- 2026-12-11  docs(map): Demo Builder's process map, checked by the pipeline (`59bf6522e`)
- 2026-12-11  Owner 2026-12-11: yes to the map check blocking commits. Merged to develop (ee45e2bd4). The Dev Pipeline Coordinator is adding it in the pipeline's check_commands (branch feature/process-map-in-checks), so every repo that names a map gets it.
- 2026-12-11  docs(map): the links the pipeline's fixed checker asks for (`e6f169638`)
- 2026-12-11  docs(backlog): record the owner's answers on the loop f decisions (`9e0454559`)
- 2026-12-11  docs(loop): loop f's report, its commits logged, AI-100 and PL-122 built (`9b7a3dbdb`)
