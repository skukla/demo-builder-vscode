---
id: PL-94
kind: chore
area: platform
needs: []
value: high
status: backlog
rechecked: 2026-12-11 pass (look at ab2c287, e8619cd already in v1.0.0-beta.154; @types/uuid; @modelcontextprotocol/sdk; @azure/cosmos; @hono/node-server; @parcel/watcher; @scarf/scarf)
---

# Harden what we take from npm, and act on the advisories already in the tree

Filed 2026-11-06. The owner is wary of npm after the recent attacks on the registry, raised when a
CSV parser was proposed for the export-to-datapack tool (we wrote our own instead).

## Where we stand (measured 2026-11-05)

- 22 runtime packages declared in `package.json`; with what they pull in, 569 packages in the
  runtime tree (`package-lock.json`, entries not marked `dev`). 49 dev packages on top.
- **Already protecting us**: the lockfile pins every version; CI installs with
  `npm ci --ignore-scripts` (`.github/workflows/ci.yml`), so install scripts, the usual route for the
  recent attacks, never run there.
- **Gaps**: no `.npmrc`, so a local `npm install` runs install scripts; no automated scan (no
  `npm audit` step, no Dependabot); `^` ranges let an `npm install` that rewrites the lockfile take
  a version published minutes earlier.
- **Removed the same day**: `crypto-js` (nothing read it), `axios` (our code never imported it;
  Adobe's Console library brings its own), `@types/uuid` and `uuid` (Node's `crypto.randomUUID`).
  The lockfile change was deletions only.

## `npm audit --omit=dev`, 2026-11-05: 34 advisories (1 critical, 18 high)

The ones that touch what this extension does, from the audit's own titles:

| Package | Advisory | Fixed in | Why it matters here |
|---|---|---|---|
| `adm-zip` (direct) | "Crafted ZIP file triggers 4GB memory allocation"; "extraction follows destination symlinks" | 0.6.1 (outside `^0.5.16`) | It reads datapack zip files SCs load. `readDatapackZip` has its own unpacked-size guard; check whether that guard runs before adm-zip allocates. We read entries in memory and do not extract to disk, so the symlink one is a lead to confirm, not a finding. |
| `@modelcontextprotocol/sdk` (direct, pinned 1.29.0) | OAuth client credentials to a server-chosen authorization server; experimental tasks not tied to their session | 1.32.2 | Runs the in-extension agent server. The second also says this SDK version already has "tasks", which answers part of [[AI-78]]. |
| `zod` (direct) | memory exhaustion validating oversized constrained collections | 4.6.7 (a major) | Validates pack rows and tool inputs. |
| `proxy-addr` (critical, transitive) | IP spoofing via IPv4-mapped IPv6 trust subnet | in range | A server-side Express dependency; check whether anything we run trusts proxies at all before treating it as ours. |

Most of the rest come in through Adobe's libraries (`aio-lib-ims`, `aio-lib-state` via `@azure/cosmos`)
and the MCP SDK's server dependencies (`body-parser`, `@hono/node-server`).

## Proposed, each needing the owner's go (an upgrade is new code from npm)

1. `.npmrc` with `ignore-scripts=true`, so local installs match CI.
2. A CI step that fails on a new high or critical advisory in the runtime tree, with a ledger for the
   ones judged not to apply, the way the other SOP gates work.
3. A waiting period before taking a newly published version. Find out first which mechanism our
   npm supports. Not checked: whether npm has a minimum-release-age setting, or whether we pin exact
   versions and update deliberately.
4. Upgrade `adm-zip` to 0.6.x after reading its changelog, and the MCP SDK to 1.32.x. Both are
   direct, both have a fixed version, and both sit on paths that read input from outside.
5. Triage the rest: which advisories reach code this extension runs, and which sit in server code
   it never starts.

## What the 2026-12-10 loop measured for steps 1 and 3

Step 5 is done: `npm audit`, development tooling included, reads 0 (after the vsce 4
upgrade). Steps 1 and 3 are one file, a repo `.npmrc`, and both are measured:

**Step 3, the waiting period, exists.** npm 11.19.1 (this machine) has `min-release-age`
(days). The owner's machine already sets `min-release-age=3`, in a user `~/.npmrc` headed
"Managed by Adobe Package Policy". The repo sets nothing, so a contributor or a CI runner
without that policy takes a version published minutes ago. A repo `.npmrc` line gives
everyone the same three days.

**Step 1, blocking install scripts, works on macOS too.** CI has always installed with
`npm ci --ignore-scripts`, which proves Linux. On macOS, a fresh `npm ci --ignore-scripts`
in a scratch copy then gave: `npm run compile` exit 0, 513 suites and 7,884 tests passing
(`tests/core` and `tests/features/ai/server`), and both native modules loading
(`tree-sitter` from its shipped prebuilds, `@parcel/watcher`). Nine packages carry
install scripts; none of them was needed. One of them, `@scarf/scarf` (pulled in by
Adobe's Console library through `swagger-client`), is an install-time usage report, which
the setting also stops.

A packaging run in that scratch copy failed, but on the location, not the setting:
running every skipped script afterwards (`npm rebuild`) left the same failure, and the
real checkout packages 86 files.

**What the setting changes for the people who work here:**

- `npm install` no longer builds the extension afterwards (the root `postinstall` is
  `npm run compile`). Run `npm run compile` or `watch:all` after installing.
- `npm test` no longer compiles and lints first. npm skips pre- and post-scripts under
  `ignore-scripts`, so `pretest` would not run. Nothing in the gate or CI uses `npm test`.
  Folding the two steps into `test` itself keeps it as it is.

**The proposed file**, waiting on the owner's go:

```
ignore-scripts=true
min-release-age=3
```

Step 2, the CI audit gate, is still open: `npm audit` needs the network, so a gate fails
when the registry is unreachable, and it needs a ledger for advisories judged not to apply.

## Shipped so far

- 2026-11-05  chore(deps): drop crypto-js, axios, @types/uuid and uuid (`e8619cd0a`)
- 2026-11-21  Reconciled 2026-11-21: upgrades done, adm-zip and zod (5277b8b9f) and the MCP SDK (7953b8421). Left: .npmrc with ignore-scripts, a CI gate on high/critical advisories with a ledger, a waiting period for new versions, and the remaining advisories.
- 2026-11-22  Paused 2026-11-22: back to backlog, last work 2026-11-05. Where it stopped is the 2026-11-21 reconcile line above.
- 2026-12-02  2026-12-02: cross-spawn 7.1.2 (GHSA-ghv9-86vm-4v8m, critical, Windows only, a production dependency through execa and the MCP SDK) and terser 5.51.4 (GHSA-6jpm-p5cq-9q44, build only), lockfile only. tar went to 8.0.2 the same day (PL-127). npm audit then found 0 vulnerabilities. Nothing was run on Windows.
- 2026-12-10  Steps 1 and 3 measured (dc92071c5): npm 11.19 has min-release-age; a scripts-blocked install on macOS builds, passes 7,884 tests and loads both native modules. Proposed .npmrc (ignore-scripts=true, min-release-age=3) waits on the owner's go; side effects listed in the item.
- 2026-12-11  Owner 2026-12-11: yes to step 1, a .npmrc with ignore-scripts=true so local installs match CI.
- 2026-12-11  docs(backlog): record the owner's four answers of 2026-12-11 (`daa9f467b`)
- 2026-12-11  chore(deps): block install scripts on local installs, as CI does (`2238d0c5f`)
- 2026-12-11  2026-12-11: step 3 (min-release-age=3) explained to the owner; waiting on his yes or no.
- 2026-12-11  Owner 2026-12-11: yes to step 3, min-release-age=3 in the repo .npmrc. npm's own docs (npm 11.19.1, docs/content/using-npm/config.md): it applies when npm builds the tree (install, update, outdated), not to npm ci from the lockfile, so CI is unaffected.
- 2026-12-11  chore(deps): wait 3 days before installing a newly published version (`63a580d1e`)
- 2026-12-11  docs(backlog): record the owner's answers on the loop f decisions (`9e0454559`)
- 2026-12-11  docs(loop): loop f's report, its commits logged, AI-100 and PL-122 built (`9b7a3dbdb`)
