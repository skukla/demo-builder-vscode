---
id: EDS-40
kind: fix
area: eds
parent: EDS-13
needs: []
value: med
status: built
---

# A storefront copied from a colleague's demo loses the demo's label sheets

Filed 2026-10-12, from a project built on `org-j/org-k`.

## What was measured

The source demo authors its UI labels as DA.live sheets under `/placeholders/`. On its live
site `cart.json` has 160 rows, `global.json` 29, and `company-switcher.json` one.

The copy (`skukla/bodea-storefront`) serves Demo Builder's one-row STUB for the same paths
(`{"Key":"_stub", ...}`), so every label the demo's author wrote is gone and the dropins'
English defaults show instead. The stubs make this silent: nothing 404s.

The create's log says why:

```
[DA.live] List API unavailable, falling back to content index
[DA.live] Copied spreadsheet /metadata
[DA.live] Copied spreadsheet /redirects
[DA.live] Copied spreadsheet /sitemap
```

The SC cannot list a colleague's DA.live org, so the copy takes the published-only route. That
route copies the four spreadsheet paths in `RUNTIME_SURFACES.spreadsheets`
(`runtimeSurfaceInventory.ts`): `/placeholders`, `/redirects`, `/metadata`, `/sitemap`.
`/placeholders` is not a sheet on this source (`/placeholders.json` answers 404); the sheets
are `/placeholders/<area>`, one per dropin area, and no path under that folder is ever asked
for.

`placeholderStubs.ts` says the opposite will happen: "a brand authors `/placeholders/*` sheets
in its source and the content copy carries them". That holds for the full-tree walk (an org
the SC can list) and not for this route.

## What to do

In the published-only route, ask the source for each known area's sheet
(`PLACEHOLDER_STUB_PATHS`, as `/placeholders/<area>.json`) and copy the ones that answer,
the way the three sheets above are copied. Content then shadows the stub, which is the design.

## Not checked

- Whether the multi-sheet shape the source serves (`{"data": {...}}` at the top, seen on
  `cart.json`) copies through the existing spreadsheet writer unchanged.
- The broken content links reported in the same session: some were confirmed absent from
  the source itself, and that part was not looked at again here.

## Fixed the same day

`/placeholders/company-switcher.json` was requested and stubbed nowhere, so it 404ed. It is
in the stub list now (`d3026cf2b`).

## Shipped so far

- 2026-10-12  docs(backlog): file EDS-40, the added-demo copy drops the label sheets; AI-15 gains the 2026-10-12 incident (`137798659`)
- 2026-10-12  docs(eds): say where the company-switcher sheet request comes from (`54a412c1d`)
- 2026-10-12  fix(eds): a storefront copied from a published site keeps the source's label sheets (`cfb3ba667`)
- 2026-10-12  docs(research): what a storefront copied from a colleague's demo is missing (`d40e2610e`)
- 2026-10-12  Merge branch 'fix/eds-40-sheets-that-work' into loop/2026-10-05-release-candidate (`24c9fee3e`)
- 2026-10-12  fix(eds): sheets are copied as sheets, published, and the label stubs answer (`45321201e`)
- 2026-10-12  feat(eds): a storefront copy carries what its code loads, and says what is missing (`f5cd14853`)
- 2026-10-12  docs(research): the live test on bodea; a stub blocks the copied sheet at its path (`9b759c3c6`)
- 2026-10-12  fix(eds): the page check covers everything the copy carried; enrichment pages are published (`626f3c7ed`)
- 2026-10-12  docs(research): the complete copy, proven on bodea; two enrichment pages still unpublished (`caa3adfc3`)
- 2026-10-19  fix(eds): creation's own content copy reads the storefront's code paths (`97a9d8870`)
- 2026-10-23  feat(eds): every known fix reaches every storefront; the report is a window (`9a83d0c7e`)
- 2026-11-21  Reconciled 2026-11-21: the title goal is done and in v1.0.0-beta.153 (cfb3ba667, 45321201e, f5cd14853, 97a9d8870). Left: stub areas chosen from the storefront's own code rather than PLACEHOLDER_STUB_PATHS, and keep-current-content resets with the source unreachable (placeholderStubs.ts still stubs every area).
- 2026-11-22  Paused 2026-11-22: back to backlog, last work 2026-10-23. Where it stopped is the 2026-11-21 reconcile line above.
- 2026-12-09  Re-checked 2026-12-09 against v1.0.0-beta.154: two 'What is left' bullets are already done. ensureEdsContent reads the code paths (97a9d8870), and the enrichment pages are published (626f3c7ed). Still true: the stub candidates are the fixed PLACEHOLDER_STUB_PATHS (placeholderStubs.ts:59); a keep-content reset still asks the unreachable source (edsResetFileOverrides.ts:65 -> placeholderStubPathsFor), so it stubs every area; the CDN-404-after-publish question is not measured; no live run. Stopped on a design question, written into the item.
- 2026-12-09  Keep-content reset fixed on branch fix/eds-40-label-sheet-stubs (3efebcde5), not merged. A reset that keeps the content because its source cannot be reached now reads the project's own DA.live placeholders folder and stubs only areas with no sheet there. The candidate list stays fixed (the listing shows which sheets exist, not which the code asks for). Reviewed (Opus, one round), full checks passed. Owed live: a keep-content reset of a real project (no stubs where its content has sheets, those sheets serve their rows); whether a sheet an old stub kept from publishing is served without a republish; whether a check right after a publish sees the CDN's old 404.
- 2026-12-09  chore(backlog): mark the 9 December fixes built, and the two released ERP fixes shipped (`5d883a95b`)

## The stub list cannot know an added demo's code (owner, 2026-10-12)

`company-switcher` was not Robin's own addition and not missing from the list by oversight: it
is what Adobe's boilerplate asked for until template #1213 (2026-04-22), and her repository
was made on 4.0.1 in February. The list was measured on the template Demo Builder creates
from, which is 6.0.0 and asks for `quick-order` instead.

That is the general case for an added demo: it keeps whatever code it was made with, on any
boilerplate version, plus anything its author wrote. A list fixed in the extension describes
ONE version of ONE template.

Two things follow, in this order:

1. **Copy the demo's own sheets first** (the body of this item). A stub is a stand-in for a
   sheet nobody authored. Here the author did write them, and the stub hid that they were
   lost. For a copy of someone's demo, carrying their content matters more than a quiet console.
2. **Then stub what the demo's code asks for, not what a list says.** The storefront's code
   is already in hand when the stubs are committed, and every request is a literal
   `fetchPlaceholders('placeholders/<area>.json')` call. Reading those call sites gives the
   exact set for that repository, whatever its version, and for blocks its author added.
   The fixed list then stays only as the fallback when the code cannot be read.

## Built 2026-10-12, and what is still unproven

Two faults, one behind the other:

1. **The copy never asked.** `backfillEssentialPaths` now probes `/placeholders/<area>` on
   the source for every area in `PLACEHOLDER_STUB_PATHS` and adds the ones that answer.
   Creation and reset both go through it, so they agree.
2. **Had it asked, the sheets would have arrived empty.** These sheets are served as
   multi-sheet documents (`data` plus a `dnt` sheet) and a served sheet names no columns.
   `convertSpreadsheetJsonToHtml` took columns from the rows for a single sheet and used
   `[]` for a multi-sheet, so every multi-sheet upload was a table with no cells. It now
   takes them from the rows in both. The `dnt` sheet is still left out, as before.

**Not proven live.** No copy has been run with this build, so nothing has been read back
from a destination site. Unknown until one is: that DA.live turns the posted table into a
sheet at `placeholders/<area>`, that the publish step publishes it, and that the published
sheet then shadows the stub of the same path. The destination will serve a SINGLE sheet
(no `dnt`), where the source serves a multi-sheet; a storefront's `fetchPlaceholders` has
to read both, and that was not checked against the 4.0.1 code.

Superseded the same day by the two sections below: the table posted as HTML never became
a sheet (fixed in `45321201e`), and the stub turned out to block the copied sheet.

## Built 2026-10-12, second pass: the stub rule, and a copy that reads the code

Evidence: `.rptc/research/added-demo-content-completeness/research.md` (sections 4, 8, 9).

**1. A stub is not written where the source has a sheet.** Proven live (research section 9):
a stub file in the repository stops the copied sheet at the same path from being served.
`placeholderStubPathsFor` (`placeholderStubs.ts`) asks the content source for each area's
sheet, one request each, and returns the areas it does NOT serve. Creation
(`storefrontSetupPhase2.ts`, from `edsConfig.contentSource`) and reset
(`edsResetFileOverrides.ts`, from `params.contentSource`) both take their list from it. An
unreachable source, or no source, stubs every area, as before.

**2. The copy carries what the storefront's code loads, and says what is missing.** One
mechanism, in the shared pipeline, so creation and reset agree:

- `storefrontCodeReader.ts` downloads the SC's own repository once, before the copy
  (pipeline step `storefront-code`). If that fails the copy runs on the fixed lists.
- `storefrontCodePaths.ts` reads every site path out of `blocks/` and `scripts/`: quoted
  paths, templates built from plain-string constants, and the sheets `fetchPlaceholders`
  names. No list of page names anywhere.
- `backfillCodePaths` (`daLiveCopyPaths.ts`) asks the source for each path not already
  listed (`sitePathProbe.ts`: at most 400 paths, 8 at a time, 5 s each, 30 s in all) and
  copies what answers. With code paths in hand, the fixed list of label-sheet areas is
  not asked for.
- `storefront/missingPages.ts` (pipeline step `page-check`) asks the published
  storefront for every path the source had. What is absent goes on the pipeline result,
  in the log, in the reset's warning dialog, on the wizard's completion card, and in the
  `caveats` of `reset_project` and `create_project`: "2 pages the source has are missing
  from this storefront: /cart, /checkout". It cannot fail a copy.

Measured against the real demo's clone and the two live sites (read-only): 75 paths
derived from 179 files; the source serves 57 of them (answered in 3.4 s); 16 of the 18
documents in research section 4 are derived, all but `/metadata.json` and
`/redirects.json`, which no code names and the static list already copies. The existing
copy lacks 17 of the 57, the research's 16 pages plus `/b2b/quote-checkout`.

The ADR-008 prototype (`scripts/runtime-surfaces/`) was deleted: its logic is
`storefrontCodePaths.ts`. The gate's script in the patches repository is unchanged.

## What is left

- **Not proven live.** No create or reset has run with this build. To check on a reset of
  the real project: no stub files under `placeholders/` for the 16 areas the source has;
  those sheets serve the source's rows; `/cart`, `/checkout` and the rest answer 200; and
  the result carries no missing-pages sentence.
- **The stub list is still the fixed list.** Which areas get a stub is decided per source
  now, but the candidate areas are `PLACEHOLDER_STUB_PATHS`. Deriving them from the
  storefront's code needs the code in hand when the stubs are committed, which on reset
  is before the archive is downloaded.
- **Keep-my-current-content resets.** With the source unreachable every area is stubbed,
  which would block label sheets copied earlier. Not handled. Re-checked 2026-12-09:
  still true. `buildResetFileOverrides` (`edsResetFileOverrides.ts`) asks
  `placeholderStubPathsFor` about the content source even when the reset keeps the
  content because that source is unreachable.

  **Question for the owner:** on a keep-content reset, what should decide which areas
  get a stub? The source cannot answer, and the storefront's own site cannot answer
  cleanly either: a file in the repository is what the site serves, so asking the site
  returns last run's stubs. **Recommendation:** read the project's own DA.live content
  for each `placeholders/<area>` sheet (a read, with the DA.live token the reset already
  holds), and stub only the areas with no sheet there. That answers from the content
  itself, which is what the reset keeps. The cheaper choice, asking the storefront's
  site and counting our stub's sentinel row as "no sheet", misses a sheet copied earlier
  that a stub is already hiding, which is the case this bullet is about.
- **`ensureEdsContent`** reads the code paths now (97a9d8870, in beta.154). Done.
- `/enrichment/category-banner` and `/enrichment/product-banner`: the cause was the
  publish skipping the enrichment folder, removed in 626f3c7ed (in beta.154). Done in
  code; not re-run live.
- A page check right after a publish can see the CDN's old 404 for a path that has just
  gone live. Not measured.

