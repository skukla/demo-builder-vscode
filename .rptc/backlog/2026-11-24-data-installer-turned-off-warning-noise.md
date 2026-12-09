---
id: DI-23
kind: fix
area: data-installer
needs: []
value: med
status: shipped
---

# "Refused: the Data Installer is turned off" warns every time the Datapack Library opens

## The field report (2026-11-24, beta.153)

An SC's logs repeat `Refused: the Data Installer is turned off (demoBuilder.dataInstaller.enabled)`
at WARN every time the Datapack Library or Data Installer view opens. Demo Builder's own install
and uninstall worked fine, so the warning reads like a fault. It also buries real warnings when
someone triages the log.

## What the code does (read 2026-11-24)

- Logged with `logger.warn` in `src/features/data-installer/handlers/dataInstallerHandlers.ts`
  (about lines 84 and 137), once per call to `resolveDataInstallerAccess(context, 'installer')`.
- Opening the views makes several such calls: the catalog asks the service unless
  `includeInstaller === false` (`ui/hooks/useDatapackCatalog.ts`), and the installed list and the
  activity view each ask too.

## What done looks like

- When the service is turned off on purpose, the views do not ask it, or the refusal logs at debug.
  A WARN stays only for a call that was expected to reach the service.
- `debug-log-triage`'s benign-noise catalog no longer needs an entry for it.

Value is med, not high: nothing breaks, it misleads. Filed with the other reports from the same
session ([[DI-20]], [[DI-21]]).

Filed 2026-11-24 from a colleague's bug report.

## Shipped so far

- 2026-12-03  Built. With the Data Installer turned off, or never set up, the line that says so is now a [debug] line in Debug Logs instead of a warning. An address that can't be used still warns. The screens and the agent's answers are unchanged.
- 2026-12-09  Released in v1.0.0-beta.154
