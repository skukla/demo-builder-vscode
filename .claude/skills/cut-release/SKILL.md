---
name: cut-release
description: Cut a Demo Builder VSIX beta release — bump version, merge develop→master, tag, package the VSIX, and publish a GitHub pre-release (which auto-updates all beta users). Use when the user asks to "cut a release", "ship beta.N", or publish a new build.
---

# Cut a Demo Builder beta release

Publishes a new `1.0.0-beta.<N>` VSIX of `adobe-demo-builder` as a GitHub
**pre-release**. Verified against the actual shipping process (see the project's
`docs/CLAUDE.md` checklist — the concrete mechanics below are NOT spelled out there).

## ⚠️ Before anything: this IS user-facing distribution

The GitHub Release is the distribution channel — the in-extension auto-update
system pulls prereleases and pushes them to **all beta users**. CI does **not**
publish on tag; release creation is fully manual via `gh`. Never run this without
the user's explicit intent to ship.

Also expect, on direct pushes to `develop`/`master`:
`Bypassed rule violations ... 2 of 2 required status checks expected` — that's the
branch-protection notice, **not** a failure.

## Periodic passes gate (develop cuts only)

First thing on a develop cut, before the preconditions below: run the `/dev-pipeline:freshness` skill's release-cut check and do what it says. Hotfix cuts skip this.

**The release check, before the tag.** Once the version is bumped and the notes are written
(steps 1 and 2 below), package the VSIX (`npm run package`, step 7's command) and run the toolbox
tool `release_check` with:

```
["--artifact", "adobe-demo-builder-1.0.0-beta.<N>.vsix",
 "--notes", "/tmp/release-notes-<N>.md",
 "--plan", ".rptc/plans/beta-<N>-release-tests/overview.md"]
```

`--plan` names THAT release's test plan. **Do not tag (step 5) while it says anything blocks, or
while it lists an overdue periodic pass:** it only asks about those, so run each one first. Skip one
only on the owner's word (owner, 2026-12-04: a release waits for all of them). It
reads the shipped bundle and the notes for private names, the plan's open and failed tests, and
the overdue periodic passes. Step 7 then publishes this same VSIX; rebuild only if anything changed
since the check.

## Preconditions (verify, don't assume)

1. On `develop`, working tree clean (`git status --short` empty).
2. Tests green and the user has done an F5 / manual sanity check. Ask if unsure.
3. `gh` is authenticated (as `skukla`). `gh auth status` if in doubt.
4. Determine `<N>`: current `package.json` version is `1.0.0-beta.<prev>`; the new
   one is `<prev>+1` unless the user says otherwise.
5. **The Node Demo Builder ships on is current:** `npm run node:resolve -- --check`. It
   re-reads every shipped component's own `engines.node` and fails if the generated
   `node-version.generated.json` no longer matches, or if the ranges stopped overlapping
   (it names the components that block). Out of date: run `npm run node:resolve`, review
   the changed Node and its sources, and commit it before cutting. A conflict is fixed in
   the component's own repo, never by editing the generated file (PR-1a).
6. **Storefronts build from a current boilerplate:** `npm run patches:released` (seconds, no
   credentials). The extension reads the patches repo at its latest RELEASE, and since
   2026-10-16 its daily drift gate publishes one after every green run. A FAIL means that
   stopped: open the gate's latest run in `skukla/eds-demo-patches` and fix what it names.
   Do not cut a release by hand to make this pass; that hides a broken gate. Until this
   step existed, no patches release was cut for seven weeks and nothing noticed (ADR-006,
   amended 2026-10-16).

## Out-of-band passes (offer BEFORE cutting, once the tree is clean)

A release cut is the natural periodic boundary — the only moment when "look at the
whole thing rather than the thing you just changed" is cheap. Both passes PROPOSE
and never apply, so neither blocks the cut; run them, show the user, and let them
decide what (if anything) to fix before tagging.

- **`npm run sweep`** — every scripted periodic check in one command (~15 min measured 2026-10-09,
  about 12 of them `validate:convention-proofs`), driven by
  `tests/sop/toolingRegistry.ts` so it cannot silently omit one. Read the labels: a
  `reported` row ALWAYS exits 0 and its output is the result; a failing `gate` row is a
  real failure; `COULD NOT RUN` is a broken instrument, not a finding. It closes by
  naming the guided reviews it did NOT run, so a skipped one is a stated decision, and
  the mutation runs it never starts (they are the `overnight` cadence, started by hand).
- **`codebase-sweep`** — the judgement half of the above: triage the sweep's hits against
  measured baselines and decide what to fix. The sweep gathers; this decides.
- **`/dev-pipeline:reflect`** — what recent sessions got wrong or did by hand, as proposals
  (replaced `dream` at the dev-pipeline rollout; its records stay in `.rptc/dream/`).
- **`bash .rptc/plans/evaluation-mode/battery/sweep.sh`** — the full-coverage
  battery (AI-1q): every unattended-safe prompt (tier 1 + skills read-only, then
  the tier-2 scratch writes), closing with the coverage gates. Needs a live dev
  host on the socket (mcp-live-probe has the relaunch recipe) and REAL agent
  sessions — minutes, not seconds. Tier 3 never runs here by design; the named
  floor in `unprompted-baseline.json` documents each exclusion.
- **`test-strategy-scan`** — the strategy read of the test suite (~1 min, offline): runs
  the craft census and interprets it. Invoke the SKILL, not the census script — its value
  is the verdict table saying which columns track defects.
  Two that did not (`logicInTests`, `throw-style`) were RETIRED 2026-08-30 rather than
  footnoted, so every flag the census still emits is worth acting on; the surviving
  caveat is jscpd's overlapping-range self-clones, which are not duplication at all.
  Working a worklist off a number that measures shape is the failure it exists to
  prevent.
- **The overnight mutation re-measure** — `npm run test:mutation:sweep -- --stale --minutes 480`:
  Stryker over every baseline row older than its module. Start it the night before the cut,
  with nothing else testing on the machine.
- **`node .claude/skills/test-divergence-scan/scan.mjs tests`** — how many
  DIFFERENT ways the suite builds the same fake (~2s, offline). Not duplication —
  divergence: on 2026-08-28, 26 distinct StateManager fakes across 48 uses was nobody
  knowing what the fake should look like. Baseline table lives in the skill; compare against it.
  Exit 2 means a probe matched nothing — BROKEN, not clean.
- **`bash .claude/skills/rptc-hygiene-scan/scan.sh`** — (also inside `npm run sweep`) rot in the RPTC record itself
  (~2s, offline): backlog links that do not resolve, items with no index entry, plans that
  shipped and never moved, citations naming a deleted file. Read the CONTROL line in each
  section — a "(none)" from a check that did not run looks identical to a clean one. Findings
  are for the record, never a blocker on the tag.
- **`npm run eds:drift`** — did the external contracts EDS builds on (Helix Admin status,
  Config Service site + roster, DA.live site config, the aem.live path-encoding rule) move
  since the last release? Takes the storefront published last on
  this machine and the GitHub CLI's token by itself; NEEDS the DA.live token in
  `EDS_DRIFT_DA_TOKEN`, which only a signed-in person has, which is exactly why it is a
  manual advisory here and can NEVER be a CI gate — wired into CI it fails on missing
  credentials and gets disabled. Same rules as `npm run data-installer:drift` (shared core);
  a FAILED row means the check could not run, a DRIFTED row means the contract moved.
  Advisory only — never a blocker on the tag.
Offer them; do not silently skip. If the user declines, say so in the release notes
so the next cut knows the interval. These were documented as "runs at release cuts"
long before anything invoked them — naming the step here is what makes that true.

All of those under `periodic:` in `.pipeline.yaml` but reflect and codebase-sweep date
themselves: each writes its own `last:` date when it ran (`scripts/lib/pipelineLast.js`,
PL-107), so the release check's freshness list names the ones past their budget. Never
write those dates by hand.

## Steps (run from `develop`)

Let `N` = new beta number, `PREV` = current one.

1. **Bump the version line — do NOT run `npm version`** (it reflows the
   `enum`/`enumItemLabels` JSON arrays in package.json as a side effect).
   Edit by hand:
   - `package.json` → `"version": "1.0.0-beta.<N>"`
   - `package-lock.json` → the two `"version"` fields (root + `packages[""]`).
   Commit: `chore(release): bump version to 1.0.0-beta.<N>` and push develop.

2. **Curate release notes** from the real delta — do not blind-promote the
   CHANGELOG. Source of truth:
   `git log v1.0.0-beta.<PREV>..develop --no-merges`
   - Group into `### Added` / `### Fixed` / `### Changed` / `### Removed` with
     **bold lead-ins** (see prior releases for tone).
   - Watch for add-then-remove arcs across the range (describe the *net* shipped
     behavior, not intermediate states).
   - Skip pure docs/research/test/chore churn; users care about features & fixes.
   - Write the body to a temp notes file (e.g. `/tmp/release-notes-<N>.md`),
     leading with `## v1.0.0-beta.<N>`.

3. **Update `docs/CHANGELOG.md`**: promote `## [Unreleased]` → `## [1.0.0-beta.<N>] - <YYYY-MM-DD>`
   (reconcile it against the curated notes — the `[Unreleased]` section often lags
   and can contain stale entries), and add a fresh empty `## [Unreleased]` on top.
   Commit on develop (can fold into the bump commit if done together) and push.

4. **Merge to master:**
   `git checkout master && git merge --no-ff develop -m "Merge branch 'develop' for v1.0.0-beta.<N>"`

   Then check which branch the patch canary builds the extension's update code from:
   `gh variable list --repo skukla/eds-demo-patches` (`EXTENSION_REF`). It should be
   `master`. If it names a branch this release just merged, set it back:
   `gh variable set EXTENSION_REF --repo skukla/eds-demo-patches --body master`
   (EDS-49; a deleted branch makes every canary run fail at checkout).

5. **Annotated tag:**
   `git tag -a v1.0.0-beta.<N> -m "v1.0.0-beta.<N>"`

6. **Push:**
   `git push origin master && git push origin v1.0.0-beta.<N>`

7. **Package the VSIX** (already done for the release check above; repeat only if anything
   changed since): `npm run package` (= `vsce package`; runs `vscode:prepublish` → compile).
   Produces `adobe-demo-builder-1.0.0-beta.<N>.vsix` in the repo root (`*.vsix` is
   gitignored). A "LICENSE not found" warning is pre-existing and harmless.

8. **Publish the GitHub pre-release** (single VSIX asset, always `--prerelease`):
   ```
   gh release create v1.0.0-beta.<N> --prerelease \
     --title "v1.0.0-beta.<N>" \
     --notes-file /tmp/release-notes-<N>.md \
     adobe-demo-builder-1.0.0-beta.<N>.vsix
   ```

9. **Close what shipped in the backlog.** Record any commit trailer not yet logged:
   the plugin's `backlog` tool with `["unlogged", "--write"]` (running `backlog.mjs` with node is
   refused). Then run the toolbox
   tool `backlog_ship` with `["--tag", "v1.0.0-beta.<N>"]` to see which items the tag contains, and
   again with `["--tag", "v1.0.0-beta.<N>", "--write"]` to mark them shipped. Reconcile what it
   reports as partial or without evidence: file the remainder as its own item, or reword it as
   history if it is done (PL-99's 54 items belong here).

10. **Return to develop:** `git checkout develop`. Report the release URL.

## Hotfix releases — the merge-back is NOT optional

A hotfix branches off the released tag, not off `develop`, so `develop` never receives
its commits. Steps 5–9 above are unchanged; the branch handling differs:

1. `git checkout -b hotfix/beta.<N>-<slug> v1.0.0-beta.<PREV>`
2. Fix, bump to `<N>`, gate, then `git checkout master && git merge --no-ff hotfix/...`
3. Tag, push, package, publish (steps 5–8).
4. **Merge master back into develop and push it.** This step is the one that gets
   skipped, and skipping it is what produced the 2026-08-06 reconciliation: three
   hotfixes (`.123`, `.124`, `.125`) were each *forward-ported* — reimplemented on
   develop — instead of merged, so git had no record that master's commits were
   accounted for. By `.125` the deferred merge had grown to **13 conflicts across
   10 commits**, several in files neither fix touched.

**Forward-porting is not a substitute for the merge.** It reproduces the content and
leaves the history diverged; only the merge tells git the two branches agree. Do both
when the file layouts differ (see below) — port the fix so develop is correct *now*,
then still merge so the divergence closes.

**When develop has restructured the files the hotfix touched**, expect conflicts and
resolve with one rule: **develop wins.** Develop is the branch that continues, and its
version is by definition the newer intent. Concretely, from the `.125` reconciliation:

- A file develop deleted (`GitHubRepoSelectionStep.tsx`, superseded by the v6 rail)
  arrives as a `DU` modify/delete — `git rm` it. Do not resurrect it.
- Both branches may have split the same oversized test file under *different* names.
  Keep develop's split; `git rm` master's. Verify no coverage is lost first by diffing
  the `it(...)` names between the two sets — do not assume.
- A master test can assert behaviour develop deliberately **removed**. One asserted
  `toContain('Product not available')` while develop asserted `not.toContain` for the
  same string. Taking both sides would have committed a contradiction. This is why the
  full suite, not the conflict count, is the gate.

## Verify

- `gh release view v1.0.0-beta.<N>` shows the pre-release with the `.vsix` asset.
- `git tag --contains` / `gh release list` shows the new tag/release at the top.

## Notes

- All releases are **pre-release**, single `.vsix` asset.
- Version naming: tag and release title are both `v1.0.0-beta.<N>`.
- Related memory: `reference_release_process`, `feedback_git_workflow`
  (commit to develop first; reach master only via this release merge).
