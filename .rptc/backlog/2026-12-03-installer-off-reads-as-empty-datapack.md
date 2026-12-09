---
id: DI-34
kind: fix
area: data-installer
needs: []
value: low
status: shipped
---

# A project's datapack install says the service holds no data when the Data Installer was never asked

Filed 2026-12-03, from the review of DI-23. Read from the code, not seen live.

A project can record a datapack that only the Data Installer holds. When the Data Installer is turned
off, or has no address, the project's install or removal (creation, reset) reads what it holds through
`inventory` in `projectDatapackInstallDeps.ts`. That turns the refusal into an empty list, so
`projectDatapackInstall.ts` says "The service holds no data for this datapack." The true reason is the
refusal's own sentence, for example "The Data Installer is turned off. Turn it on in Settings." Since
DI-23 the log carries it as a warning; the screen still says the wrong thing.

What to do: have `inventory` hand the refusal's sentence on, and have the install and the removal show it.

## Shipped so far

- 2026-12-03  Built: the install at creation and the removal at a reset say why the Data Installer could not be asked. Creation still goes on past the step, as it did. Not seen live, and no release test: it needs a project that recorded a datapack only the Data Installer holds.
- 2026-12-09  Released in v1.0.0-beta.154
