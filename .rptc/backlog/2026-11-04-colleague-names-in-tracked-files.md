---
id: PL-93
kind: chore
area: platform
needs: []
value: low
status: built
rechecked: 2026-12-10 fail (gone dataInstallerWriteClient.test.ts (last seen in c3d501358))
---

# Colleague first names in tracked files

Filed 2026-11-04 from the PL-91 audit (§7 aside). Owner: defer.

`.rptc/CLAUDE.md` says never name a colleague in a tracked file; write the role. The repo is
public. `grep -rn "Morgan" .rptc docs tests` finds 14 files: plans (`datapack-store/overview.md`,
`step-02b.md`), completed records (`data-installer-plan`, `bodea-template`,
`datapack-import-targeting`, `datapack-import-dependencies`), one backlog item
(`2026-08-23-datapack-authoring-loop.md`), one research file (`adobe-project-ownership`), and two
test comments (`importHandlers.test.ts:163`, `dataInstallerWriteClient.test.ts:144`).

Fix: replace with "the service author" or "the service owner". Quoted owner sentences keep the
quote and lose the name. One doc example that used a colleague's personal GitHub namespace as an
`org` value was replaced with a placeholder on 2026-11-04 (`docs/systems/sharing-a-demo.md:97`);
the same value remains as a fixture in four EDS reset tests, which is a public GitHub owner name
and can stay or follow this sweep.

## Shipped so far

- 2026-12-11  2026-12-10 loop e: done by the 2026-12-03 history clean-up. Every first name this item lists is now the agreed stand-in the clean-up chose (checked against its names table, which is kept privately); none of the names on the private list appears in a tracked text file (git grep against the list: only two screenshots match, on three random bytes inside compressed image data). One surname that sat beside a stand-in and is on no list was removed (data-installer-plan overview). The GitHub namespace fixture in the reset tests is also a stand-in from the same clean-up.
- 2026-12-10  docs(backlog): close PL-93, the history clean-up already replaced the names (`e67c3a557`)
