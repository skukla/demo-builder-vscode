---
id: PL-96
kind: chore
area: platform
needs: []
value: med
status: built
rechecked: 2026-12-10 pass (look at @modelcontextprotocol/sdk)
---

# Dependabot's open alerts on the lockfile

Filed 2026-11-09, on the owner's word, after a push printed GitHub's warning: 209 known
vulnerabilities on the default branch (5 critical, 78 high, 105 moderate, 21 low).

## What the alerts are (read 2026-11-09, `gh api repos/…/dependabot/alerts?state=open`)

207 open alerts, every one in `package-lock.json`.

| Severity | Count |
|---|---|
| Critical | 5 |
| High | 77 |
| Medium | 104 |
| Low | 21 |

Dependabot calls 142 of them runtime and 65 development. That is the lockfile's view: a package
counted runtime is in `dependencies`, not necessarily in the VSIX. esbuild bundles only what the
extension imports, so which alerts reach an SC's machine is the first thing to find out, not
something this count says.

The five critical:

- `handlebars`, three alerts, development.
- `shell-quote`, one alert, development.
- `proxy-addr`, one alert, runtime.

Most alerts by package: `axios` 31, `hono` 26, `undici` 21, `fast-uri` 12, `handlebars` 10,
`brace-expansion` 10, `js-yaml` 10, `adm-zip` 8, `joi` 6, `@modelcontextprotocol/sdk` 6.

## The work

1. For each package, say whether the VSIX ships it (the bundle and `vsix-contents.test.ts`), what
   pulls it in (`npm ls <name>`), and whether a patched version is in range.
2. Update what can be updated within range; for the rest, the direct dependency that holds the old
   version back, and whether moving it is a breaking change.
3. Anything the VSIX ships at critical or high goes before the next release; development-only
   tooling can follow in its own pass.
4. Run the full gate after each group of updates: a lockfile change can move behaviour that no
   type sees.

Not decided: whether this blocks beta.153. The owner asked for it to be filed, not scheduled.

## Shipped so far

- 2026-11-17  2026-11-17 release walk: npm audit on fix/release-walk-fixes found 0 vulnerabilities in shipped (production) dependencies and 60 high, 0 critical in development tooling. GitHub's 214 (5 critical) is master, which is older. Owner: post-release, not part of beta.153.
- 2026-12-10  2026-12-10 Re-measured: GitHub shows 1 open alert (was 207), npm audit finds 0 in shipped dependencies. npm audit fix (no --force) closes that alert: module-lookup-amd's newer version no longer uses glob, so its old glob 7.2.3 and three packages only it used are gone, leaving glob 14.0.6 alone; cheerio 1.2.0 and requirejs 2.3.8 came along in range, all development tooling. The import-loop scan still reads all 2026 files. Left: 5 moderate in @vscode/vsce's cheerio/css-what chain, development only; the fix is vsce 4.1.1, a major version of the packaging tool, so the owner decides.
- 2026-12-10  chore(deps): close the one open dependency alert, within range (`dae3df4bf`)
- 2026-12-10  Done on develop. npm audit with dev deps: 0 after vsce 4 (5a9b0f849). GitHub's only open alert, #24 glob (patched 14.0.6), is master's older lockfile; develop's tree has glob 14.0.6 only. Clears at the next release merge.
