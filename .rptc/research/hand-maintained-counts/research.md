# Hand-typed count inventory

Measured 2026-12-01 in the `feature/plain-words-tool` worktree. No repo file was changed.
(The worktree had uncommitted edits from another session: `22-toolbox-scripts.rule`/`.proof.sh`,
`.pipeline.yaml`, `tests/sop/toolboxTools.ts`. None of them changes a count measured here.)

## How to read this

- **LIVE** = a present-tense claim about the repo now. These are the problem. Each row says what
  it counts, where the true number comes from, whether it is true today, and whether a test pins it.
- **true now?**: TRUE / **WRONG** = I ran a count. **WRONG (guessed)** / GUESSED = a rough grep
  or not checked; treat as a lead.
- **rec**: DROP (the number adds nothing), GENERATE (keep it, made by a tool or pinned to the
  source), KEEP-AS-HISTORY (rephrase as dated).
- HISTORY and measurement-as-evidence are listed only as counts per file.
- Section 1 (root CLAUDE.md, handbook, toolchain, CONTRIBUTING, README) I checked myself.
  Sections 2-4 were gathered by three helper agents working from the same brief. Their "VERIFIED"
  marks are their own runs. I re-checked a sample of theirs and they held: 9 webview bundles,
  `layerDirection` ledger = 1 row, six Modal layout components (`StepsDialog` is the sixth),
  189 MCP tools.

Ground truth used throughout:

| thing | true number | source |
|---|---|---|
| hook rules | 22 | `ls .claude/hooks/rules/*.rule` |
| enforcer suites | 77 | `ls tests/sop/*.test.ts` |
| project skills | 37 | `.claude/skills/*/` |
| instruments in the registry | 67 (periodic 26, on-demand 33, per-push 6, overnight 2) | `INSTRUMENTS` in `tests/sop/toolingRegistry.ts` (loaded with `node --experimental-strip-types`) |
| webview bundles | 9 (8 are `index.tsx`, dashboard is `main.tsx`) | `Object.keys(require('./esbuild.config.js').WEBVIEW_ENTRIES)` |
| `LAYERED_VENDOR_ENTRIES` | 9 | same file |
| stacks / demo packages | 4 / 5 | `stacks.json .stacks`, `demo-packages.json .packages` |
| MCP tools | 189 | `docs/systems/mcp-tools.md` (generated; `node scripts/generate-tool-catalog.mjs --check` says current) |
| feature directories | 14 | `src/features/*/` |
| test files | 2,571 tracked `tests/**/*.test.ts(x)` | `git ls-files` |

---

## 1. Root CLAUDE.md, handbook, toolchain, CONTRIBUTING, README

### Root `CLAUDE.md` (loaded into every session)

| line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| 29 | "Five properties a change must not break" | the numbered list below | the list | TRUE (adjacent list) | none | DROP or leave (list is defined here) |
| 80 | "The word appears in 37 files here" | files using "SC" | `git grep -lw SC` | **WRONG**: 727 in `src/` alone, 1,796 tracked | none | DROP |
| 87 | "(4 of them, a list in `stacks.json`)" | stacks | `stacks.json .stacks.length` | TRUE | claude-md-handbook-agreement | GENERATE (already pinned) or DROP |
| 88 | "(5 of them, `demo-packages.json`)" | demo packages | `.packages.length` | TRUE | claude-md-handbook-agreement | same |
| 90 | "One of the THREE sub-steps" | Build Your Project areas | `BUILD_AREA_DESCRIPTORS` ids | TRUE | claude-md-handbook-agreement ("three sub-steps") | same |
| 170 | "one registry, five cadences" | cadences | `Cadence` type in toolingRegistry.ts; rows of the table below | **WRONG**: the type has 6 values (incl. `on-demand`), the table has 6 rows | none | DROP ("one registry, one table") |
| 179 | "22 hook rules" | hook rules | `ls .claude/hooks/rules/*.rule` | TRUE | tooling-registry.test.ts | GENERATE (pinned) |
| 180 | "77 enforcer suites" | sop suites | `ls tests/sop/*.test.ts` | TRUE | tooling-registry.test.ts | GENERATE (pinned) |
| 181 | "lint, both typecheckers, 2 validators" | CI validators | `.github/workflows/*.yml` | TRUE for CI (tsc-blindspots, test-file-sizes). But the registry marks 3 validators `per-push` (`validate:source-duplication` too), and CI does not run that one | none | DROP the number; and the registry/CI disagreement is a separate finding |
| 183 | "16 scripted checks + 9 guided reviews" | periodic instruments | `sweepable()`, periodic with `runs === null` | TRUE | tooling-registry.test.ts | GENERATE (pinned) |
| 184 | "2 Stryker runs" | overnight instruments | cadence `overnight` | TRUE | tooling-registry.test.ts | GENERATE (pinned) |
| 220 | "the four gate seams" | AI-bundle gate seams | `SEAMS` list in the test | TRUE | not this copy (the pin matches "four seams" at :360) | DROP |
| 226 | "runs the four scans together" | codebase-sweep scans | codebase-sweep SKILL.md | **UNCLEAR**: its description names 4, its procedure runs 8 commands and says "all six" | none | DROP |
| 230 | "all nine surfaces" | visual-baseline surfaces | `WEBVIEW_ENTRIES` | TRUE | none | DROP ("every surface") |
| 240 | "269 suites share a builder" | suites using `createMockHandlerContext` | `node .claude/skills/test-divergence-scan/scan.mjs` | **WRONG**: 274 (skills agent ran the scan) | none | DROP |
| 264 | "151 of them, 148 with an enforcer" | conventions | generated `conventions.md` | TRUE | claude-md-handbook-agreement (x2) | GENERATE (pinned) |
| 280 | "the bundle entry (9 of them)" | bundles | `WEBVIEW_ENTRIES` | TRUE | none (pin reads "nine webview bundles" at :349) | DROP |
| 349 | "Nine webview bundles." | bundles | `WEBVIEW_ENTRIES` | TRUE | claude-md-handbook-agreement | GENERATE (pinned) |
| 353 | "which of the nine render it" | bundles | same | TRUE | none | DROP ("which of them") |
| 360 | "four seams" | gate seams | `SEAMS` | TRUE | claude-md-handbook-agreement | GENERATE (pinned) |

Excluded as definitions, not counts: :296 "three tiers" (what ADR-016 decides), :370 "a config
field lives in three places" (JSON, schema, type: a rule). History in this file: about 25
(e.g. :202 "~50 instruments" on 2026-08-29, :235 "wrong 29 times out of 36", :245-246 "79 mocks
were dead", :250 "78 of 107", :258 "93% ... 59%", :276 "291 browser-bundle ones", :518 the
dated dream-run comment, :565 "Three corrections on record").

### `docs/development/handbook.md`

| line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| 27 | "browser pages — eight of them" | webviews | `WEBVIEW_ENTRIES` | **WRONG** (9) | none | DROP |
| 73 | "`layerDirection` ledger ... seven predate the rule" | ledger rows | `layerDirection` in architecture-rules.exemptions.json | **WRONG** (1). Copied into generated conventions.md:36 and src/CLAUDE.md:55 | none | KEEP-AS-HISTORY ("seven when ratified, 2026-08-30") |
| 129 | "Eight of the nine webview bundle entries are `index.tsx`" | entries by filename | `WEBVIEW_ENTRIES` values | TRUE | none | DROP ("every entry but the dashboard") |
| 156 | "two files are exempt" | naming exemptions | `COMPONENT_NAME_EXEMPTIONS` in naming-conventions.test.ts | **WRONG** (1) | none | DROP |
| 178 | "roughly nine functions for every class" | ratio | `git grep '^export (async )?function'` vs `'^export class'` | **WRONG (guessed)**: about 3,770 to 185, near 20:1 | none | DROP |
| 211 | "around 1,350 exported functions here and 150 exported classes" | exports | same greps | **WRONG (guessed)**: about 3,770 and 185 | none | DROP |
| 212 | "the classes fall into four groups" | adjacent list | the list | TRUE | none | leave |
| 277, 282 | "Twelve schema-backed JSON files" / "Twelve JSON registries ... live in `src/features/*/config/`" | registries | `*.schema.json` under `src/features/*/config` | **WRONG**: 11 there, 14 across `src/` | none | DROP |
| 502 | "a per-provider formatter (three exist)" | formatters | `*errorFormatter*.ts` | TRUE (docs agent counted 3) | none | DROP |
| 517 | "67 sites predate the rule and are ledgered" | ledger rows | `rawMessageToUser` in user-facing-errors.ledger.json | **WRONG** (37) | none | KEEP-AS-HISTORY ("67 when it landed") |
| 584 | "16 titles and 40 messages predate the rule and are ledgered" | ledger rows | progress-wording.ledger.json | **WRONG** (1 title, 1 message) | none | KEEP-AS-HISTORY |
| 664 | "the three entries in its ledger" | ledger rows | derived-fields.ledger.json | TRUE (3) | none | DROP |
| 738 | "Five modules own the surfaces" (then names 5) | adjacent list | the names | TRUE | none | leave or DROP |
| 740 | "20 other sites predate the router and are ledgered" | ledger rows | `directProgress` in progress-surface.ledger.json | **WRONG** (14) | none | DROP |
| 742 | "Each of the 13 blocking dialogs" | ledger rows | `blockingDialogs` in the same ledger | **WRONG** (29) | none | DROP ("Each blocking dialog") |
| 753 | "Each of the nine webviews" | bundles | `WEBVIEW_ENTRIES` | TRUE | none | DROP |
| 757 | "about 65 hooks to 110 components" | hooks, components | `use*.ts(x)` files; `.tsx` files exporting a capitalised name | **WRONG (guessed)**: about 150 and 294 | none | DROP |
| 812 | "`LAYERED_VENDOR_ENTRIES` ... two so far" | layered entries | `LAYERED_VENDOR_ENTRIES` | **WRONG** (9, all of them) | none | DROP |
| 829 | "Five files build CSS that way" | `<style>` files | `git grep -l '<style' src` | GUESSED (6 files mention `<style`) | none | KEEP-AS-HISTORY |
| 1072, 1093 | "one of five layouts" / "the five layouts" | Modal layout components | `LAYOUTS` in tests/sop/modal-layouts.test.ts; `src/core/ui/components/ui/*Dialog.tsx` | **WRONG** (6: `StepsDialog` is missing from the list too) | modal-layouts pins the files, not the word | DROP the number, add the sixth |
| 1155 | "`toolingRegistry.ts` lists 39 instruments" | instruments | `INSTRUMENTS.length` | **WRONG** (67) | none | DROP |
| 1163 | "Nine bundles" | bundles | `WEBVIEW_ENTRIES` | TRUE | none | DROP |
| 1176 | "The AI-bundle gate has four seams" | seams | `SEAMS` | TRUE | not this copy | DROP or pin |
| 1200 | "`godFileCandidates` at 68 ... `godFileCoupled` at 31" | ratchet values | architecture-rules.exemptions.json | **WRONG** (16 and 2) | the ledger pins itself, not the prose | DROP (name the keys) |
| 1206 | "`appBuilderComponentRunner.ts` is 1,122 lines with 11 imports" | file size | `wc -l` | **WRONG** (398 lines, 21 imports) | none | KEEP-AS-HISTORY |
| 1403 | "Of 109 tools, 15 create something; 11 name a reversal and 4 carry a written reason" | tools, reversibility ledger | mcp-tools.md; reversibility.ledger.json | **WRONG** (189 tools; ledger has 25 entries, `openReasonCeiling` 3) | ledger pins itself | DROP |
| 1480 | "Three irreversible tools ... require the resource's name echoed back" | `confirmName` tools | `git grep 'confirmName:[[:space:]]*z' src` | **WRONG (guessed)**: 8 such schema fields; docs agent found at least 5 tools | none | DROP |
| 1516 | "The surface is 114 tools" | tools | mcp-tools.md | **WRONG** (189) | none | KEEP-AS-HISTORY or link the catalog |
| 1577 | "All 114 tools now satisfy this rule" | tools | same | **WRONG** number (189) | none | DROP the number |
| 1592 | "Around 15,400 tests across 1,200 files" | tests, test files | `git ls-files 'tests/**/*.test.ts*'` | **WRONG** files (2,571). Test count not measured | none | DROP |
| 1840 | "(7 constructions exist; not yet adjudicated)" | constructions | grep `componentRegistryFrom` callers | GUESSED (not checked) | none | KEEP-AS-HISTORY |
| 1884, 1892, 1900 | "`castCeilings` pins ... nine types" / "these nine" / "nine numbers" | pinned types | canonical-fakes.ledger.json | TRUE in total but stale in wording: `castCeilings` now has 2, `castBans` 7 | the ledger | DROP |
| 1934 | "98 builder functions; ... 14 of those NAMES are defined in more than one file" | builder duplicates | `KNOWN_DUPLICATES` in builder-uniqueness.test.ts | **WRONG** (0 duplicates, per docs agent). 98 not checked | none | KEEP-AS-HISTORY |
| 2013 | "five components use it correctly" (`React.memo`) | memo users | `git grep -l 'memo(' src` | **WRONG (guessed)**: 2 files | none | DROP |
| 2031 | "51 of the 61 `: any` in `src/`" | `any` annotations | `git grep -E 'args: any'` / `':[[:space:]]*any'` | **WRONG (guessed)**: 60 and 89 (rough, includes comments) | none | DROP |
| 2083 | "nine webview bundles" | bundles | `WEBVIEW_ENTRIES` | TRUE | none | DROP |
| 2137 | "Four layers do:" | adjacent list | the list | TRUE | none | leave |
| 2139 | "22 rules in `.claude/hooks/rules/`" | hook rules | `ls` | TRUE | tooling-registry.test.ts | GENERATE (pinned) |
| 2140 | "77 in `tests/sop/`" | sop suites | `ls` | TRUE | tooling-registry.test.ts | GENERATE (pinned) |
| 2144 | "states 151 conventions. 148 of them are enforced; 3 are not" | callouts | `> **Convention.**` blocks | TRUE | handbook-links.test.ts | GENERATE (pinned) |
| 2162 | "All nine prevent one ... so all nine stayed" | discipline rules | `> **Discipline.**` blocks in §11 | **WRONG** (11) | none | KEEP-AS-HISTORY ("all nine did, 2026-09-01") |
| 2368, 2370, 2384 | "The nine rules below" / "These nine" / "All nine pass" | discipline rules | same | **WRONG** (11) | none | DROP ("The rules below") |
| 2414, 2415 | "Obeyed at 7 sites today" / "14 sites assign the parent field" | call sites | grep | GUESSED (not checked) | none | DROP "today" or date it |

History in the handbook: roughly 70 more number lines, nearly all inside Convention callouts'
*Why* text (e.g. :104 "857 imports crossed features", :127 "1,935 imports", :483 "21 `Error`
subclasses", :609 "102 when it landed", :1220 "448 times in 11 sessions", :1894 "`Project` (198)
... 410 in total", :1908 "Measured 2026-08-31 ... 222 literals").

`docs/development/conventions.md` is generated (`npm run docs:conventions`, checked by
`docs:conventions:check`). Its header counts are fine. Its row at :36 copies the handbook's stale
"seven predate", so fixing the handbook fixes it.

### `docs/development/toolchain.md`

| line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| 7 | "lists the 114 MCP tools" | tools | mcp-tools.md | **WRONG** (189) | none | DROP |
| 20, 22 | "The three oracles" | adjacent table | the table | TRUE | none | leave |
| 90 | "a repo with 1,200 test files already listed in one tsconfig" | test files | `git ls-files` | **WRONG** (2,571) | none | DROP or date |
| 148 | "twelve checks plus a deliberately false one" | selftest checks | `grep -c '^\s*check(' scripts/codemod/selftest.mjs` | **WRONG**: 15 `check(` calls, not 13 | codemod-harness.test.ts runs it, not the prose | DROP |
| 258 | "extension + 9 webview bundles" | bundles | `WEBVIEW_ENTRIES` | TRUE | none | DROP |
| 264 | "list of the nine bundles" | bundles | same | TRUE | none | DROP |
| 337 | "Three hook rules now block the specific shapes" | hook rules | which rules match those shell shapes | GUESSED | none | DROP |

History: about 6 (e.g. :56 "115 were broken", :83 "It found 36", :200 "28 files ... 4 of those",
:301 "1,275 casts ... 253 files").

### `CONTRIBUTING.md` and `README.md`

| file:line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| CONTRIBUTING.md:41 | "a sequence of six commands" | commands in the gate | `"gate"` script in package.json | **WRONG** (8) | none | DROP |
| CONTRIBUTING.md:81 | "151 of them, 148 with an enforcer" | conventions | conventions.md | TRUE | claude-md-handbook-agreement | GENERATE (pinned) |
| README.md:87 | "an Open in Claude Code action in two places" | adjacent list | the list | TRUE | none | leave |
| README.md:174 | "two output channels" | adjacent list | the list | TRUE (not checked against code) | none | leave |

History: CONTRIBUTING.md:77 "hidden four real defects" (an incident count).

---

## 2. .claude/skills (helper agent)

Scope read: all 68 files under `.claude/skills/` (37 SKILL.md plus scripts and their comments). Found by grepping digits and spelled-out numbers next to a word (777 Markdown lines, 153 script-comment lines), then reading each one in context. Checks were run 2026-12-01 in this worktree. Nothing in the repo was changed.

Short version: **15 live counts are wrong today, checked by running the count**, and a 16th (147 interaction rules) is probably wrong. Only 3 numbers in the whole skills tree are pinned by a test, and all 3 are in ai-context-authoring.

### LIVE hits

| file:line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| ai-context-authoring/SKILL.md:78 | "**15** always-on" | skills in `DEMO_BUILDER_ALWAYS_ON_SKILLS` | `src/types/ai.ts` array length | TRUE (15), VERIFIED | tests/sop/claude-md-handbook-agreement.test.ts | GENERATE (already pinned; or drop and point at the array) |
| ai-context-authoring/SKILL.md:79 | "**12** without them" | always-on minus delivery-gated | same array minus `SKILL_MCP_TOOL_DEPENDENCIES` keys | TRUE (12), VERIFIED | same test | GENERATE (pinned) |
| ai-context-authoring/SKILL.md:79 | "3 of the 15 are delivery-gated" | keys of `SKILL_MCP_TOOL_DEPENDENCIES` | `src/types/ai.ts` | TRUE (3), VERIFIED | same test | GENERATE (pinned) |
| ai-context-authoring/SKILL.md:32 | "The three Playwright-driven skills" | same map's keys | `SKILL_MCP_TOOL_DEPENDENCIES` | TRUE (3), VERIFIED | none (only the :79 copy is pinned) | DROP the number ("the Playwright-driven skills") |
| ai-context-authoring/SKILL.md:36 | "the gate has FOUR seams" | call sites applying `aiDefaultsEntryApplies` | grep that predicate's callers; the numbered list below it | TRUE (4 listed), adjacent list, VERIFIED | none (root CLAUDE.md has its own copy, also unpinned) | DROP the number ("change every seam listed below") |
| ai-context-authoring/SKILL.md:68,72 | ".mcp.json is the one file all three read" / "the other two" | agent clients | `AgentEngine` union in `src/features/ai/engine/agentEngine.ts` | UNCLEAR: the union has 2 engines (claude-code, copilot-vscode), but the prose names 3 clients (Copilot CLI has no engine entry). GUESSED | none | DROP ("every supported agent") |
| webview-visual-baseline/SKILL.md:13 | "all nine webview surfaces" | surfaces captured | `SURFACES` in capture.js (= `WEBVIEW_ENTRIES`) | TRUE (9), VERIFIED | stylesheet-bundles.test.ts pins `SURFACES` against the build entries, not this prose | DROP ("every webview surface") |
| webview-visual-baseline/SKILL.md:18-19 | "two themes and three widths ... 9 x 2 x 3 = 54 loads" | THEMES, WIDTHS, product | `THEMES`, `WIDTHS`, `SURFACES` in capture.js | TRUE, VERIFIED | none | GENERATE or DROP the arithmetic (also in capture.js:366) |
| webview-visual-baseline/SKILL.md:14, :482-483; capture.js:14 | "23 computed properties" / "23 properties ... all 23" | entries in `PROPS` | `const PROPS` in capture.js | **FALSE: 26** (letter-spacing, text-transform and line-height were added). VERIFIED | stylesheet-bundles.test.ts pins `PROPS.length` to a ledger floor, not the prose | DROP ("every property in `PROPS`") |
| webview-visual-baseline/SKILL.md:37; capture.js:96 | "our CSS reads 13 of them" | distinct `--vscode-*` variables read by src CSS | `var(--vscode-…)` across `src/**/*.css` | **FALSE: 10 read through var() (11 named at all)**. VERIFIED | none | KEEP-AS-HISTORY (date it) or DROP |
| webview-visual-baseline/SKILL.md:68-69; capture-interactions.js:8 | "the **147 rules** ... 68 `:hover`, 45 `:focus`, 19 ..." | interaction-selector rules in src CSS | parse selectors in `src/**/*.css` | **Probably FALSE**: my selector parse finds about 84 (54 hover, 15 focus, 15 focus-visible, 9 disabled, 5 active). The counting method may differ. GUESSED | none | KEEP-AS-HISTORY ("on 2026-09-08 there were 147") |
| webview-visual-baseline/SKILL.md:435 | "`MOTION_PROPS` adds seven properties" | entries in `MOTION_PROPS` | capture.js | TRUE (7), adjacent list, VERIFIED | none | DROP (the list follows) |
| webview-visual-baseline/SKILL.md:472 | "Three WIDTHS, one height" | `WIDTHS` | capture.js | TRUE, VERIFIED | none | DROP the number (the widths are named right after) |
| mutation-test-pilot/SKILL.md:392 | "Over 1198 suites that is hours" | jest suites | `npx jest --listTests` | **FALSE: 2580**. VERIFIED | none | DROP ("over the whole suite") |
| test-strategy-scan/SKILL.md:89 | "craft-census — 1198 suites, all of them" | suites the census covers | craft-census.json rows (1198, a snapshot from 2026-08-30) against `jest --listTests` (2580) | **FALSE as "all of them"**: the census file is stale. VERIFIED | none | DROP the number |
| test-strategy-scan/SKILL.md:90 | "conversion queue (12 files). `WITNESS: 12`" | test-census rows | `.rptc/plans/pattern-conformance-audit/harness/test-census.json` | TRUE (12), VERIFIED | none | DROP (the script prints it) |
| test-strategy-scan/SKILL.md:93 | "1001 rows across four patterns" | ledger rows and universes | harness ledger.json (`rows`, `universes`) | TRUE (1001, 4), VERIFIED | none | DROP (`check-ledger.mjs` prints it) |
| test-strategy-scan/SKILL.md:10-11; cut-release/SKILL.md:89 | "runs three instruments ... All three are registered"; "the three scripts" | census scripts | the bash block in test-strategy-scan | TRUE (3), adjacent list, VERIFIED | none | DROP |
| test-divergence-scan/SKILL.md:65 | "269 suites import `createMockHandlerContext`" | suites using the builder | `node .claude/skills/test-divergence-scan/scan.mjs` | **FALSE: 274 now**. VERIFIED | none | DROP ("every suite but one imports it"; the dated table keeps the number) |
| test-divergence-scan/SKILL.md:70-72 | "Twenty-six shapes across forty-eight uses; thirty-two shapes across thirty-eight. Seventeen and twenty-five ... used exactly once" | StateManager and Project-fixture divergence | same scan | **FALSE**: StateManager is now 11 shapes over 13 uses (9 used once). Project is 31 over 30 (24 used once). These are the 2026-08-28 figures written in the present tense, and they contradict the dated table above them. VERIFIED | none | KEEP-AS-HISTORY (date them) or point at the table |
| cut-release/SKILL.md:98 | "26 distinct StateManager fakes across 48 uses is nobody knowing what" | same | same scan | **FALSE (11/13 now)**. VERIFIED | none | DROP the numbers |
| rptc-hygiene-scan/SKILL.md:16 | "Six sections, each ending in a CONTROL line" | scan.sh sections | `grep -c '== [0-9]' scan.sh` (scan.sh's own header says "Seven labelled sections") | **FALSE: 7**. VERIFIED | none | DROP ("every section") |
| rptc-hygiene-scan/SKILL.md:100 | "Runs all four sections" (cut-release block) | same | same | **FALSE: 7**. VERIFIED | none | DROP ("runs every section") |
| rptc-hygiene-scan/SKILL.md:8 | "`codebase-sweep` and its four scans" | scans codebase-sweep runs | codebase-sweep procedure block | **FALSE**: that block runs 8 commands and itself says "all six". VERIFIED | none | DROP ("and its scans") |
| codebase-sweep/SKILL.md:39 | "Run all six, then triage" | commands in the block below | the bash block | **FALSE: 8 commands**, adjacent list. VERIFIED | none | DROP ("run them all") |
| codebase-sweep/SKILL.md:44 | "all 17 metrics" | `npm run health` metrics | keys of `DIRECTION` in scripts/healthSnapshot.mjs | TRUE (17), VERIFIED | none | DROP |
| dead-code-scan/scan.sh:3 | "Two labelled sections:" | output sections | `echo "== ..."` lines in scan.sh (3; SKILL.md:26 correctly says three) | **FALSE: 3**. VERIFIED | none | DROP ("labelled sections:") and list all three |
| mcp-tool-authoring/SKILL.md:72 | "Four tools already are: select_org / select_project / select_workspace ... and set_setting" | entries in `RECORDED_DISAGREEMENTS` | tests/features/ai/server/inExtensionMcpServer-toolAnnotations.test.ts:33 | **FALSE: 5** (`validate_component_selection` is missing). VERIFIED | none | DROP the count and point at the map |
| mcp-tool-authoring/SKILL.md:86 | "four tests in `toolNarration.test.ts` make that loud" | tests | tests/features/ai/server/toolNarration.test.ts (19 `it`s; 3 in the "every tool has an authored phrase" block) | Unclear what is counted. GUESSED | none | DROP |
| mcp-tool-authoring/SKILL.md:220 | "**20 of 22 test files** write it this way" | stub-server suites | grep the stub shape under tests/features/ai/server | not checked, GUESSED | none | KEEP-AS-HISTORY (date it) or DROP |
| mcp-live-probe/SKILL.md:176 | "**8 tools take no required arguments**" | tools with no required input | the live tool schemas (mcp-live-probe `list`) | not checked (needs the live server), GUESSED. The surface has grown to 189 tools since this was written | none | DROP ("several tools") |
| tool-verdicts/SKILL.md:72 | "the 61 still unjudged" | tools with no verdict | `verdicts.mjs` output | GUESSED. Very likely stale: it was written against 107 tools and there are now 189 | none | DROP |
| mutation-test-pilot/SKILL.md:74 | "All three Stryker configs now set `maxTestRunnerReuse: 50`" | stryker*.json files | `grep -l maxTestRunnerReuse stryker*.json` | TRUE (3), VERIFIED | none | DROP ("every Stryker config") |
| mutation-test-pilot/SKILL.md:395 | "narrows the run to the four suites covering the four mutated modules" | `testMatch` entries | jest.stryker.config.js | TRUE (4), VERIFIED | none (the config comment says no test polices it) | DROP |
| mutation-test-pilot/SKILL.md:178 | "Only 15 modules are still refused" | modules with no attributable suite | `scripts/mutationSweep.mjs --dry` | GUESSED | none | KEEP-AS-HISTORY (date it) |
| mutation-test-pilot/SKILL.md:317-319 | "mutates seven modules ... across all 423 source files that have a test" | sample size, eligible files | stryker.pl22.config.json `mutate`; the stride script | under a dated heading (2026-08-30), but "mutates seven" reads as current config. GUESSED | none | the 423 is history; DROP "seven" |
| ai-coverage-scan/SKILL.md:64 | "(2 today: `github-oauth` via `sign_in`, `storefront-setup-start` via `create_project`)" | literal `dispatchHandler` keys inside MCP tools | grep `dispatchHandler(…, '<key>'` in src/features/ai/server | TRUE (2 in tools; a third is in a command), VERIFIED | none | DROP "2 today" and keep the names |
| agent-gap-scan/SKILL.md:200 | "FOUR MCP servers plus two skill families (verified against [a project's] bundle, 2026-08-28)" | servers in a generated .mcp.json | `buildMcpConfig` + ai-defaults.json entries | dated, but in the present tense; depends on the project's shape. GUESSED | none | KEEP-AS-HISTORY ("on 2026-08-28 a bundle had …") |
| adobe-docs-lookup/SKILL.md:8, :57 | "Five sources reach Adobe documentation" / "all five sources" | rows in its own routing table | the table right below it | **FALSE**: the table routes to about 8 (fetch, local CLI, Context7, adobe-exl, fluffyjaws, helix-mcp, Playwright, Perplexity). Adjacent list, VERIFIED | none | DROP |
| webview-test-authoring/SKILL.md:35 | "the three tiers and the four fixture rules" | ADR-016 tiers and rules | docs/architecture/adr/016-test-strategy.md (rules 1, 2, 3, 3b, 4) | TRUE-ish (4 numbered, plus 3b), VERIFIED | none | DROP ("its tiers and fixture rules") |
| ai-bundle-coherence/SKILL.md:14 | "the self-test plants three defects" | planted defects | scan.mjs self-test (prints "all three planted defects") | TRUE, VERIFIED | none (the script's own message carries the same number) | DROP |
| call-path-audit/SKILL.md:106 | "~15 flows" call `ensureAdobeIOAuth` | callers | `grep -rn "ensureAdobeIOAuth(" src` (11 call sites outside the guard) | **FALSE-ish: 11**. VERIFIED | none | DROP |
| call-path-audit/SKILL.md:127-144 | the "sites" column (1, 3, "4 files", "~5 real", …) | primitive call sites per action | tests/templates/spine-chokepoints.test.ts | not checked row by row, GUESSED. The test pins file allowlists, not these prose numbers | partly (the files, not the counts) | DROP the count column; the test is the record |
| spectrum-webview-ui/SKILL.md:23 | "written in three places (handbook §7, the root CLAUDE.md, and `src/core/ui/CLAUDE.md`)" | copies of a rule | the three files named | adjacent list, not checked. GUESSED | none | DROP the number |
| Adjacent lists, all TRUE (VERIFIED by counting the list): wizard-step-authoring:13 "three tiers"; eds-publish-and-config:14 "THREE config services"; gate:8 "the three checks"; gate:129 "those four places"; ask-the-tool:17 "three oracles"; mcp-live-probe:44 "Three things"; test-divergence-scan:27 "Three numbers"; agent-gap-scan:82 "three shapes", :222 "four buckets"; dead-code-scan:26 "three mechanical signals"; debug-log-triage:28 "Four places"; webview-command-handler:43,61 "Four precedents", "all four"; eds-dropin-vendoring:18 "all five steps"; cut-release:118 "Five of them now date themselves"; mcp-tool-authoring:3,43,289 "three declarations"; rptc-hygiene-scan:94 "Three layers"; rptc-hygiene-scan/scan.sh:4 "Seven labelled sections"; dead-code-scan/scan.sh:38,95 "Three sets", "Three checks"; agent-gap-scan/scan.mjs:19,375 "Three shapes", "four journey metrics" | — | list items | the list itself | TRUE | none | low priority. DROP when the file is next touched; they drift only when the list changes, and two of them already have (codebase-sweep, adobe-docs-lookup) |

### History counts per file (dated or past-tense measurements; left alone)

Rough counts, from reading each candidate line:

- webview-visual-baseline: SKILL.md about 30; capture.js about 6; capture-interactions.js about 8; serve.sh 2; css-reach.mjs 1 ("captured all nine surfaces", past tense); build-fixtures.mjs 1; harness.html 1
- mutation-test-pilot/SKILL.md: about 30
- agent-gap-scan: SKILL.md about 25; scan.mjs about 8
- codebase-sweep/SKILL.md: about 20 (the "Baselines measured 2026-08-27" table and its "Prior:" line)
- ai-coverage-scan: SKILL.md about 15; scan.sh 1; handler-keys.mjs 1
- mcp-live-probe: SKILL.md about 12 (including "68 of 148 callable, 2026-09-30"); probe.mjs 3
- test-divergence-scan: SKILL.md about 10 (the dated baseline table and the 2026-08-28 line); scan.mjs 2
- decompose-god-file/SKILL.md: about 10
- dead-mock-scan: SKILL.md about 10; detect.py 2
- rptc-hygiene-scan: SKILL.md about 10; scan.sh about 6
- mcp-tool-authoring/SKILL.md: about 10 (including "10 of the 23 registrar modules", which is past tense)
- ask-the-tool/SKILL.md: 6
- architecture-duplication-scan: SKILL.md 6; signals.sh 2
- dead-code-scan: SKILL.md 5; scan.sh 2
- gate/SKILL.md: 5 (including "This used to be the six commands")
- adobe-docs-lookup/SKILL.md: 4
- spectrum-webview-ui/SKILL.md: 4
- eds-publish-and-config/SKILL.md: 4
- call-path-audit/SKILL.md: 4 ("21 actions … (2026-11-18", "13 pin blocks")
- cut-release/SKILL.md: 4
- webview-test-authoring/SKILL.md: 4
- tool-verdicts: SKILL.md 3; verdicts.mjs 1
- test-strategy-scan/SKILL.md: 3
- circular-dependency-scan: SKILL.md 3; scan.sh 1
- debug-log-triage, webview-command-handler, code-duplication-scan: 2 each
- ai-context-authoring (the "Corrected 2026-08-30" note), reuse-first, component-extraction-scan, worktree-setup, ai-bundle-coherence: 1 each
- No counts at all: adobe-org-context, appbuilder-component-authoring, component-release (version strings only), eds-dropin-vendoring (outside its adjacent list)

### Tricky live-versus-history cases

1. **A dated table, then present-tense prose built from older numbers.** test-divergence-scan dates its table ("## Baseline (measured 2026-11-21, 2,922 files)"). Twenty lines later it says, in the present tense, "**StateManager and Project fixtures are the opposite.** Twenty-six shapes across forty-eight uses". Those are the 2026-08-28 figures. They contradict the table, and the scan now reads 11 over 13. cut-release:98 copies the same stale "26 distinct StateManager fakes across 48 uses". Rule of thumb: a date on a heading does not cover prose further down the page.

2. **A date in brackets on a present-tense claim.** "A real project's agent surface has FOUR MCP servers plus two skill families (verified against [a project's] bundle, 2026-08-28)". And "The 11 current survivors" sits under "## Baseline — 2026-08-30, first real run". The date makes each one evidence, but "has" and "current" make each read as a fact about today. I classed the first as LIVE (rec: rewrite as history) and the second as history.

3. **Counts that disagree inside one skill.** rptc-hygiene-scan says "Six sections" at line 16 and "all four sections" at line 100. Its own scan.sh header says "Seven labelled sections", and 7 is right. dead-code-scan's SKILL.md says three sections and its scan.sh header says "Two" (3 is right). Neither pair is pinned, so nothing flagged the disagreement. One more such case: the only numbers a test pins here (ai-context-authoring 15/12/3) are TRUE. The two that a test half-touches (`PROPS` and `SURFACES` in capture.js) are pinned in code, not in the prose, and the prose "23" for `PROPS` went stale while the test stayed green.

---

## 3. docs/ and .rptc (helper agent)

Scope: 84 files (docs/ minus handbook, toolchain, conventions, CHANGELOG, research/; plus
.rptc/CLAUDE.md, .rptc/loop-rules.md, .rptc/backlog/README.md, scripts/overnight/*.md).
Method: wide grep for digits and number words (1,053 lines that might be counts), then each
one read in place. Checks were run on 2026-12-01 in this worktree.

Short answer: **about 45 live hand-typed counts. At least 22 are already wrong. None of the
wrong ones is pinned by a test.** The worst are the webview bundle count ("eight" in 8 places,
true number 9), the tool count in ai-agents.md (158, true 189), and ADR-017/018 figures
that fell sharply after the ADRs were written (dynamic-class ceiling 123, now 20; classes
defined nowhere 19, now 5).

"Pinned by" means a test that would fail if the number drifted. Strings that matched by
coincidence in unrelated test files are not counted. doc-module-refs and cited-identifiers
read these docs for paths and identifiers. They do not check counts.

### Live hits

| file:line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| docs/architecture/overview.md:16 | "eight separate React bundles" | webview bundles | `Object.keys(require('./esbuild.config.js').WEBVIEW_ENTRIES).length` = 9 | **FALSE (9)**, VERIFIED | none | DROP ("one React bundle per webview entry, see `WEBVIEW_ENTRIES`") |
| docs/CLAUDE.md:67 | "across all eight surfaces" | visual-baseline surfaces | `WEBVIEW_ENTRIES` = 9; ledger `surfaceElementFloor`/`vendorLayerBundles` = 9 | **FALSE (9)**, VERIFIED | none | DROP ("every surface") |
| docs/development/styling-guide.md:88 | "across all eight surfaces" | same | same | **FALSE (9)**, VERIFIED | none | DROP |
| docs/development/styling-guide.md:17 | "There are nine bundles" | webview bundles | `WEBVIEW_ENTRIES` | TRUE, VERIFIED | none | DROP (name `WEBVIEW_ENTRIES`, not the number) |
| docs/architecture/adr/015-dependency-architecture.md:17 | "8 bundle entries (`WEBVIEW_ENTRIES`)" | bundles (scope table, a statement about now) | `WEBVIEW_ENTRIES` | **FALSE (9)**, VERIFIED | none | DROP ("one per `WEBVIEW_ENTRIES` entry") |
| docs/architecture/adr/017-webview-architecture.md:40 | "Each of the nine entries in `WEBVIEW_ENTRIES`" | bundles | `WEBVIEW_ENTRIES` | TRUE, VERIFIED | none | DROP ("each entry") |
| adr/017:45-46 | "there are eight of them because there are eight programs" | bundles | `WEBVIEW_ENTRIES` | **FALSE (9)**, and it contradicts line 40 of the same file | none | DROP |
| adr/017:117, :140, :181, :226 | "eight entries, eight graphs"; "~1.2s for all eight"; "which all eight entries load"; "seven of the eight entries load" | bundles | `WEBVIEW_ENTRIES` | **FALSE (9)**, VERIFIED. The "seven of" share was not re-measured | none | DROP |
| adr/017:145 | "`wizard.css` (which only 4 of 8 entries import)" | entries importing a sheet | esbuild graph (`stylesheet-bundles.test.ts` builds it) | denominator FALSE (9). Numerator GUESSED | none | KEEP-AS-HISTORY (it describes the first run; date it) |
| adr/017:59 | "imported directly by the code that needs it — 41 files today" | files importing `webviewClient` | `grep -rlE "import \{[^}]*\bwebviewClient\b[^}]*\} from '[^']*(WebviewClient\|vscode-api)'" src` = 90 | **FALSE (~90)**, VERIFIED | none | DROP |
| adr/017:77-78, :279 | "92 suites mock this module across two import paths — 66 mock …WebviewClient, 26 mock …vscode-api"; "92 test suites already fake it" | suites mocking the client | `grep -rlE "jest\.mock\([^,)]*(WebviewClient\|vscode-api)" tests` = 42 (2 and 40) | **FALSE (42; the split is reversed)**, VERIFIED | none | DROP, or KEEP-AS-HISTORY dated 2026-08-29 |
| adr/017:85 | "Seven entries reach the host through `webviewClient`" | entries using the client | 9 entries minus the sidebar (which still calls `acquireVsCodeApi()`) = 8 | **FALSE (8)**, VERIFIED | none | DROP ("every entry except the sidebar") |
| adr/017:151 | "**123 class lists cannot be read statically** (was 151)" | dynamic class sites | `dynamicClassSiteCeiling` in tests/sop/webview-architecture-rules.exemptions.json = 20 | **FALSE (20)**, VERIFIED | the ledger pins its own value. The doc copy is not pinned | DROP. Point at the ledger key, whose `_note` already keeps the history |
| adr/017:196 | "`modal.css` (5 entries), `integration-cards.css` (3) and `icon-label.css` (3)" | entries per sheet | esbuild graph | GUESSED (not re-measured) | none | DROP |
| adr/017:217, :226 | "nineteen families" in `shared-ui.css` | class families | the sheet | GUESSED | none | DROP |
| adr/017:262 | "ADR-015 no longer judges 291 webview files" | webview-side files | files reachable from `WEBVIEW_ENTRIES` | GUESSED (a 2026-08-29 figure) | none | KEEP-AS-HISTORY (date it) |
| docs/architecture/adr/018-css-architecture.md:6-7 | "Migrating the 8,044 existing lines" (status header) | CSS lines | `find src -name '*.css' -exec cat {} + \| wc -l` = 10,358 in 49 files | **FALSE**, VERIFIED | none | DROP from the header (Context keeps the dated figure) |
| adr/018:151 | "95 sites per bundle assemble them at runtime" | dynamic class sites | `dynamicClassSiteCeiling` = 20 | **FALSE (20)**, VERIFIED | none | DROP. Name the ledger key |
| adr/018:167 | "Enforced today as `classesDefinedNowhere`, with 19 known cases seeded" | ledger rows | `classesDefinedNowhere` in webview-architecture-rules.exemptions.json = 5 keys | **FALSE (5)**, VERIFIED | none | KEEP-AS-HISTORY ("seeded with 19 on 2026-08-29"). Read the ledger for the current number |
| adr/018:335 | "**The 19 classes defined nowhere** (PL-20)" | same | same | **FALSE (5)**, VERIFIED | none | DROP |
| adr/018:331 | "`utilities.css` … 6,217 lines is over the ceiling" (open question) | file size | `wc -l src/core/ui/styles/utilities.css` = 388 | **FALSE (388)**, VERIFIED. The open question is settled | none | DROP the bullet, or mark it resolved with a date |
| adr/018:69, :104, :134, :368, :456 | "six remaining entries", "the eight surfaces", "which of the eight entries", "all eight surfaces" | bundles | `WEBVIEW_ENTRIES` | **FALSE (9)** wherever it describes now (:134 and :368 do) | none | DROP. (:104 and :456 describe a dated measurement, so history) |
| adr/018:368 | "the fingerprint captures 26 properties" | captured CSS properties | ledger `capturedProperties` = 26 | TRUE, VERIFIED | the ledger pins it. The doc copy is not pinned | DROP. Name the ledger key |
| docs/systems/ai-agents.md:78 | "There are 158 tools." | MCP tools | `docs/systems/mcp-tools.md` line 5 (generated) = 189 | **FALSE (189)**, VERIFIED | none | DROP. Link mcp-tools.md for the number |
| docs/architecture/overview.md:42 | "Twelve schema-backed JSON registries" | config registries | `find src -name '*.schema.json'` = 14, minus `NO_SIBLING_DATA` in tests/templates/config-contracts.test.ts (4) = 10 | **FALSE (10)**, VERIFIED | none | DROP ("each JSON registry has a schema beside it") |
| docs/systems/mcp-server.md:548 | "Three tools require a `confirmName`" (then names 3) | extra-strict tools | `grep -n confirmName src/features/ai/server/*.ts` → also `delete_adobe_workspace`, `delete_adobe_project`, plus `create_datapack`'s name echo | **FALSE (at least 5)**, VERIFIED | none | DROP the number. Complete the list, or derive it from descriptors |
| mcp-server.md:147, :221, :390 | "the file-based tools (ten today)"; "ten as of EDS-71 step 4c"; "the ten file-based project tools" | `registerTool` calls in src/mcp-server.ts | `grep -c 'server.registerTool(' src/mcp-server.ts` = 10 | TRUE, VERIFIED | `inExtensionMcpServer.test.ts` pins the names, not this prose | DROP (:221 already names its pin) |
| docs/systems/data-installer.md:340 | "Six read tools." | data-installer read tools | `readOnly: true` descriptors in dataInstallerDescriptors.ts: 9 by a rough count, more across files | **FALSE (9 or more)**, VERIFIED (rough count) | none | DROP |
| data-installer.md:476 | "reads all ten kinds' `total_count`" | pickable kinds | `PICKABLE_KINDS.length` in src/features/data-installer/pickableKinds.ts = 10 | TRUE, VERIFIED | none | DROP ("every pickable kind") |
| docs/architecture/error-handling.md:19 | "`ErrorCode` … 201 uses across 47 files" | uses / files | `grep -rnw ErrorCode src` = 512 lines in 116 files | **FALSE**, VERIFIED | none | DROP |
| docs/architecture/adr/023-error-handling.md:43 | "67 sites predate this and are ledgered shrink-only" | ledger rows | `rawMessageToUser` in tests/sop/user-facing-errors.ledger.json = 37 | **FALSE (37)**, VERIFIED | the ledger records `_seeded … 67`. The doc copy is not pinned | KEEP-AS-HISTORY ("67 when seeded, 2026-09-11") |
| adr/023:72 | "`src/core/errors/` … is now 169 lines" | lines | `cat src/core/errors/*.ts \| wc -l` = 168 | FALSE by 1, VERIFIED | none | DROP |
| adr/023:38; error-handling.md:3, :45 | "(three exist)"; "three formatters" (table below) | per-provider formatters | `find src -iname '*errorFormatter*.ts'` = 3 | TRUE, VERIFIED (list just below) | none | DROP in the ADR. The table in error-handling.md is fine |
| adr/023:73 | "`FailureShape`: the four fields" (listed after it) | interface fields | `interface FailureShape` in src/core/errors/index.ts = 4 | TRUE, VERIFIED (list just below) | tsc, indirectly | DROP ("its fields") |
| docs/architecture/adr/022-barrel-files.md:59-62, :80 | "The five feature-level barrels that remain (… 17 importers)"; "`eds`'s two importers"; "The five surviving feature barrels" | feature barrels | `find src/features -maxdepth 2 -name index.ts` = 0 | **FALSE (0; all gone)**, VERIFIED | none | Rewrite as history ("five remained on 2026-08-30; the last went in …") |
| docs/architecture/adr/020-session-accessors.md:78-79 | "all six webview surfaces call the panel one PER INCOMING MESSAGE — 17 call sites" | call sites of `createPanelHandlerContext` | `grep -rn "createPanelHandlerContext(" src` → 1 caller (`bundledPanelCommand.ts`) | **FALSE (1 site; 9 entries)**, VERIFIED | none | KEEP-AS-HISTORY (it is the evidence for the rule; date it) |
| docs/architecture/adr/015-dependency-architecture.md:197 | "it builds and registers all 25 commands" | commands | `grep -c "registerCommand('" src/commands/commandManager.ts` = 43; package.json `contributes.commands` = 27 | **FALSE**, VERIFIED | none | DROP ("all the commands") |
| docs/architecture/adr/016-test-strategy.md:139 | "builder-uniqueness.test.ts, whose ledger of 14 duplicated names may only shrink" | ledger rows | `KNOWN_DUPLICATES` in tests/sop/builder-uniqueness.test.ts = `{}` (0) | **FALSE (0)**, VERIFIED | none | DROP (the test keeps its own count) |
| adr/016:232-257 | "Thirteen files construct a STATELESS class …"; table "26 / 12 / 10 suites"; "26 suites mock it, across 8 of the 13" | mock-wall measure | `grep -rlE "jest\.mock\([^)]*[Hh]elix" tests` ≈ 8 | **FALSE (~8, not 26)**, VERIFIED (rough) | none ("a measure, not a ledger") | GENERATE (from test-strategy-scan), or KEEP-AS-HISTORY dated 2026-08-29 |
| docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md:89 | "Three launch paths to keep working instead of one" | Chat engines | package.json `demoBuilder.ai.engine` enum = 2 (`copilot-vscode`, `claude-code`) | **likely FALSE (2)**. Copilot CLI was dropped as an engine the same day | none | KEEP-AS-HISTORY, or say "two" with the enum as source |
| docs/architecture/adr/004-claude-code-harness.md:4 (status line) | "Claude Code is now one of three agents" | supported agents | the readers listed in docs/systems/ai-agents.md (Copilot VS Code, Copilot CLI, Claude Code) | TRUE as listed, GUESSED (no registry) | none | DROP ("one of the supported agents, see ADR-025") |
| docs/README.md:3, :32, :35, :153 | "Nine kinds of document"; "The nine kinds"; "of the nine kinds" ×2 | rows of the table right below | count the table rows = **10** (Session context through Records) | **FALSE (10)**, VERIFIED (list just below) | none (doc-module-refs.test.ts:439 says "nine kinds" in a comment only) | DROP ("the kinds below") |
| docs/README.md:27 | "Anything in the top eight rows describes the world today" | table rows | same table: only Records (row 10) is the exception | **FALSE (9)**, VERIFIED | none | DROP ("every row except Records") |
| docs/README.md:39 | "Four of the five areas already have one" | front doors | table below = 5 of 5 | **FALSE (5 of 5)**, VERIFIED | none | KEEP-AS-HISTORY or DROP |
| docs/testing/test-file-splitting-playbook.md:18 | "Where the repo stands: 90 test files are over 500 lines and none is over 750" | test file sizes | `find tests -name '*.test.ts*'` and `wc -l`: 179 over 500, 0 over 750 | **FALSE (179)**. The "none over 750" half is TRUE and test-file-size-check.yml enforces it | 750 enforced by CI; 90 not pinned | DROP the 90. Keep the gated claim |
| docs/troubleshooting/adobe-cli-timeouts.md:51 | "Six modules run `aio console org list` or `workspace list` today" (list of 6) | modules running the command | `grep -rn "aio console (org\|workspace) list" src` → 3 files run it (adobeOrgReads, adobeWorkspaceReads, diagnosticsChecks). The other three only mention it or reach it indirectly | **PARTLY FALSE**, VERIFIED | none | DROP the number. Re-check the list |
| docs/systems/agent-alerts.md:4, :10, :20 | "Five surfaces"; "The five surfaces"; "All five are authored now" | rows of the table right below | table (5 rows) | TRUE, VERIFIED (list just below) | none | DROP the number, or leave it (low risk) |
| docs/development/sop/dialog-design.md:43, :246 | "Every dialog is built from five"; "The five layouts" (names 5) | layout components | `FormDialog`, `ConfirmActionDialog`, `ProgressDialog`, `ResultDialog`, `GuideDialog` (tests/sop/modal-layouts.test.ts) | TRUE, GUESSED (names read, not counted from code) | modal-layouts.test.ts pins the files, not the word | DROP the number (list just below) |
| docs/systems/prerequisites-system.md:13 | "Four ways to report progress" | `progressStrategy` values | `enum` in prerequisites.schema.json = 4 | TRUE, VERIFIED (list just below) | config-contracts (enum), not the prose | DROP ("Ways to report progress") |
| docs/systems/race-conditions.md:3 | "Four races this extension hits" | numbered sections | `grep -c '^## [0-9]'` = 4 | TRUE, VERIFIED (list just below) | none | DROP the number |
| docs/systems/sharing-a-demo.md:103 | "Demo Builder reads four files" | files read | bullets below = 4 | TRUE, VERIFIED (list just below) | none | DROP the number |
| docs/diagrams/data-flow/README.md:3 | "Four Lucid diagrams" | outlines | `ls docs/diagrams/data-flow/d*-sketch.md` = 4 | TRUE, VERIFIED (list just below) | none | DROP the number |
| docs/systems/moving-projects.md:3, :6 | "three ways"; "All four go through one file" | export/import/copy/edit doors | named in the same sentence | TRUE (list just below) | none | leave (counts its own sentence) |
| docs/build.md:29 | "emits three things" | esbuild outputs | table below | TRUE (list just below) | none | DROP the number |
| docs/architecture/component-system.md:13; service-resolution-pattern.md:12; logging-system.md:3; error-logging.md:6 | "Three kinds"; "three things read them"; "the three loggers" | component types, readers, loggers | table below; loggers in src/core/logging/README.md | TRUE, GUESSED (lists read, not counted from code) | none | DROP the number where a table follows. "three loggers" points at another file, so drop it |
| .rptc/backlog/README.md (generated block) AI-1b title | "104 tools, and agents reach 20 of them (measured 2026-08-25; 121 tools now)" | MCP tools | generated mcp-tools.md = 189 | **FALSE (189)**, VERIFIED | none | Fix the item's title in its own file: drop "121 tools now". The index regenerates from item titles |
| .rptc/backlog/README.md PL-27 title | "Is any of our 37 skills doing a job a check should hold?" | skills | `ls .claude/skills` = 37 | TRUE today, by chance | none | KEEP-AS-HISTORY (it is the title of a shipped item) |

### History counts per file

Dated or past-tense measurements, and ADR Context sections. These are fine as they are.
Counts are approximate.

- docs/architecture/adr/001-component-naming-standardization.md: 8
- docs/architecture/adr/002-helix-bulk-api-fallback.md: 5
- docs/architecture/adr/003-multisite-architecture-seam.md: 1
- docs/architecture/adr/004-claude-code-harness.md: 7
- docs/architecture/adr/005-byom-pdp-routing.md: 1
- docs/architecture/adr/006-thin-layer-storefront-customization.md: 13
- docs/architecture/adr/007-pdp-sku-url-encoding.md: 1
- docs/architecture/adr/008-derive-runtime-surface-inventory.md: 9
- docs/architecture/adr/011-app-builder-deployables.md: 2
- docs/architecture/adr/012-diagnostic-surfaces.md: 3
- docs/architecture/adr/014-data-installer-shared-credential.md: 2
- docs/architecture/adr/015-dependency-architecture.md: 16
- docs/architecture/adr/016-test-strategy.md: 18
- docs/architecture/adr/017-webview-architecture.md: 10
- docs/architecture/adr/018-css-architecture.md: 40
- docs/architecture/adr/019-claude-code-delivery-terminal-only.md: 2
- docs/architecture/adr/020-session-accessors.md: 2
- docs/architecture/adr/021-dependency-envelope.md: 3
- docs/architecture/adr/022-barrel-files.md: 8
- docs/architecture/adr/023-error-handling.md: 6
- docs/architecture/adr/024-pdp-sku-in-the-page.md: 3
- docs/architecture/adr/025-demo-builder-serves-the-scs-agent.md: 1
- docs/architecture/adr/README.md: 0 (the whole file is generated by `npm run docs:adr-index`, including "Four words, and only four")
- docs/architecture/CLAUDE.md: 1
- docs/architecture/error-handling.md: 6
- docs/architecture/eds-content-separation.md: 1
- docs/architecture/eds-byom-pdp-routing.md: 1
- docs/CLAUDE.md: 2
- docs/README.md: 2
- docs/development/styling-guide.md: 1
- docs/development/sop/consistency-patterns.md: 1
- docs/development/sop/god-file-decomposition.md: 2
- docs/development/sop/testing-guide.md: 1
- docs/development/sop/dialog-design.md: 4
- docs/systems/mcp-server.md: 20
- docs/systems/data-installer.md: 10
- docs/systems/erp-integration.md: 4
- docs/systems/agent-alerts.md: 3
- docs/systems/sharing-a-demo.md: 2
- docs/systems/configure.md: 1
- docs/systems/category-pages.md: 1
- docs/systems/debugging.md: 1
- docs/testing/jest-force-exit.md: 2
- docs/testing/test-file-splitting-playbook.md: 2
- docs/troubleshooting/adobe-cli-timeouts.md: 1
- .rptc/CLAUDE.md: 5
- .rptc/backlog/README.md: about 25 in the hand-written prose (lines 1-174, 667-752, 816-906). Lines 187-666 and 753-815 are generated: "### ai (62)", "**A** — 3 items", "*410 item(s) sit outside*"
- .rptc/loop-rules.md: 0
- scripts/overnight/BURNDOWN.md: 15
- scripts/overnight/PL48.md: 8
- scripts/overnight/README.md: 2

### Generated counts already in this scope (the model to copy)

- **docs/systems/mcp-tools.md:5 "189 tools"**: written by `npm run docs:tools`. `npm run docs:tools:check` checks it, and tests/sop/tool-catalog-gating.test.ts reads the file on every jest run. This is the only count here that cannot go stale unnoticed.
- **docs/architecture/adr/README.md**: the whole file is generated by scripts/generate-adr-index.mjs, including the status-vocabulary prose. But `docs:adr-check` runs only `periodic` (tests/sop/toolingRegistry.ts:217), not per push, so the index can lag until the next sweep.
- **.rptc/backlog/README.md** registry and layer counts: generated between BEGIN/END markers. But the marker comment says to rebuild with `node .claude/skills/backlog-item/backlog.mjs sync`, and that path no longer exists. The skill was retired, and the dev-pipeline `backlog` tool does this now. That is a dead instruction, not a count, but it sits right next to the counts.
- **The ADR-017/018 ledgers** (`dynamicClassSiteCeiling`, `classesDefinedNowhere`, `capturedProperties` in tests/sop/webview-architecture-rules.exemptions.json) already hold the true numbers with their dated history in `_note` fields. The ADR prose copies those numbers and has fallen behind. The fix is to name the key, not the number.

### Notes on tricky live-vs-history cases

1. **A dated ADR section can still make a claim about now.** ADR-015's 2026-08-31 amendment
   is a dated record, yet "It is the REGISTRAR: it builds and registers all 25 commands, so
   it cannot be one of them" is a present-tense fact about the code (43 `registerCommand`
   calls today). The earlier amendment's "`HelixService` alone accounts for 8 of the 13, at
   26 suites" sits under "What this GIVES UP" and describes the moment of the trade, so it
   is history. ADR-016 copies the same figures as a standing table ("It is a measure, not a
   ledger … it shrinks as suites convert"), which makes the table live.
2. **"Was" next to a live number.** ADR-017 writes "**123 class lists cannot be read
   statically** (was 151)". The "(was 151)" makes it look dated, but 123 is stated as the
   current state, and the real ceiling is now 20. The doc also tells you the ledger is the
   source ("The ceiling ratchets downward") without naming the key. ADR-018 repeats the
   pattern with "Enforced today as `classesDefinedNowhere`, with 19 known cases seeded".
   "Seeded" is history, "today" is live, and the ledger now holds 5.
3. **A count describing the list right below it can still be wrong.** docs/README.md opens
   "Nine kinds of document" above a table that now has ten rows (The toolchain was added).
   Four more sentences repeat "nine kinds" or "top eight rows". Even next to its list, a
   typed count goes stale when the list grows. The same file's "Four of the five areas
   already have one" was true on 2026-08-30 and is false now (five of five). That is a
   historical statement written in the present tense.

---

## 4. src/, tests/, scripts/, hooks (helper agent)

Scope read: 10 `CLAUDE.md` files under src/ and tests/, `tests/README.md`, 34 markdown files under src/
(17 shipped skill templates), and comments in src/tests/scripts/.claude/hooks.
Method: a wide grep (a number, as a digit or a word, before any of ~60 plural nouns: 1,507 comment
lines), split into dated and undated, then the candidates read by hand. Each "true now?" below was
measured with a command unless it says GUESSED.

**Headline.** Nine hand-typed counts in the guide files are wrong today. Four test titles say one
count while their own assertion checks another. The shipped skill templates hold no repo counts.
The best pattern to copy already exists: `tests/sop/doc-module-refs.test.ts` ("the counts a
directory guide states match its own source") and `claude-md-handbook-agreement.test.ts` both
COUNT the source and compare it with the prose.

### LIVE: present-tense counts

FALSE = measured and wrong. TRUE = measured and right.

| file:line | phrase | counts | true source | true now? | pinned by | rec |
|---|---|---|---|---|---|---|
| src/core/ui/CLAUDE.md:43 | "There are eight bundles, not one." | webview bundles | keys of `WEBVIEW_ENTRIES` in esbuild.config.js | **FALSE: 9** (VERIFIED) | nothing | DROP the number ("one bundle per `WEBVIEW_ENTRIES` key"), or pin it the way claude-md-handbook-agreement pins root CLAUDE.md's "Nine webview bundles" |
| src/core/ui/CLAUDE.md:29 | "handbook §7 — 20 conventions, 18 enforced" | conventions in handbook §7 | `> **Convention.**` blocks between `## 7.` and `## 8.` | **FALSE: 55** blocks (VERIFIED). The enforced count was not measured | nothing | DROP |
| src/CLAUDE.md:55 | "`layerDirection` ledger, which holds seven pre-existing crossings" | ledger rows | `layerDirection` in tests/sop/architecture-rules.exemptions.json | **FALSE: 1** (VERIFIED). src/core/CLAUDE.md:44 already says "One row remains" | nothing | DROP ("a shrink-only ledger") |
| src/core/CLAUDE.md:34 | "Features build on core — 367 files do" | feature files importing `@/core` | `grep -rl "from '@/core" src/features` | **FALSE: 1,006** (VERIFIED) | nothing | DROP |
| src/core/ui/components/CLAUDE.md:51 | "only inside the five layout components above" | Modal layouts (adjacent list) | `LAYOUTS` in tests/sop/modal-layouts.test.ts | **FALSE: 6**. The table above lists 5 and leaves out `StepsDialog` (VERIFIED) | modal-layouts pins the six files, not this prose | DROP the word, add the StepsDialog row. (docs/development/handbook.md also says "five layouts": outside this scope) |
| src/commands/CLAUDE.md:26 | "Six modules here are not commands but support them:" | table rows below | rows in that table | **FALSE: 7** (VERIFIED: `orphanedSettings.ts` is the 7th) | doc-module-refs checks names, not this count | DROP ("These modules support commands:") |
| src/core/communication/webviewCommunicationManager.ts:158,161 | "(the seven editor surfaces)", "all EIGHT bundles instead of seven" | panels and bundles | `WEBVIEW_ENTRIES` (9, of which 8 are panels and 1 is the sidebar) | **FALSE: 8 panels, 9 bundles** (VERIFIED) | nothing | DROP |
| src/features/sidebar/ui/index.tsx:35 | "The shared client, like the other seven bundles" | bundles | `WEBVIEW_ENTRIES` minus 1 | **FALSE: 8** (VERIFIED) | nothing | DROP ("like every other bundle") |
| 5 entry files: data-installer/ui/index.tsx:38, dashboard/ui/main.tsx:44, aiSurface/index.tsx:26, configure/index.tsx:21, integrationsSurface/index.tsx:48, plus project-creation/ui/wizard/index.tsx:80 | "The shared UI vocabulary — 19 small families. Seven of the eight entries." | entries importing shared-ui.css; families in it | entry files that import `styles/shared-ui.css` | **FALSE: 8 of 9** (VERIFIED). The 19 families are GUESSED | nothing | DROP both numbers in all 6 copies |
| src/core/ui/styles/shared-ui.css:3,5 (CSS, next to this scope) | "Nineteen families, 64 rules … SEVEN of the eight entries" | same | same | **FALSE: 8 of 9** (VERIFIED). Rules GUESSED (80 lines start with a selector) | nothing | DROP |
| src/features/project-creation/ui/wizard/index.tsx:57 | "Five of the eight entries render it." | entries importing modal.css | entry files importing `styles/modal.css` | **FALSE: 8 of 9** import it (VERIFIED) | nothing | DROP |
| wizard/index.tsx:55 | "three entries render it" (integration-cards.css) | entries | entry imports | 5 import it. "Render" may mean fewer (GUESSED) | nothing | DROP |
| wizard/index.tsx:59 | "The wizard's 14 small families" | families in wizard-misc.css | that sheet's family headers | GUESSED | nothing | DROP |
| tests/sop/claude-md-handbook-agreement.test.ts:272 | "the eight webview bundles it names" | bundles | `WEBVIEW_ENTRIES` | **FALSE: 9** (VERIFIED). The test code under it derives the real count | it is the pin; only its comment is stale | DROP the word |
| tests/sop/webviewBundleClasses.ts:16; tests/sop/stylesheet-bundles.test.ts:41,203; tests/sop/architecture-rules.test.ts:488,499 | "all eight entries", "Building eight bundles", "All EIGHT entries", "the eight webview bundle entries", "eight more rows" | bundles | `WEBVIEW_ENTRIES` | **FALSE: 9** (VERIFIED) | architecture-rules:500 asserts `>= 8`, a floor (fine) | DROP |
| scripts/check-css-baseline.mjs:6; .claude/hooks/rules/34-css-baseline.rule:5 | "eight webview bundles" | bundles | `WEBVIEW_ENTRIES` | **FALSE: 9** (VERIFIED) | nothing | DROP |
| .claude/hooks/rules/31-registry-dir.rule:25 | "tests/sop/ (46 enforcer suites, whose count is pinned in CLAUDE.md…)" | sop suites | `ls tests/sop/*.test.ts` | **FALSE: 77** (VERIFIED) | the root CLAUDE.md copy is pinned; this copy is not | DROP (point at the pinned copy) |
| 12 `.claude/hooks/rules/*.proof.sh` headers (e.g. 36-ai-bundle:7, 42-eds-publish:7, 30-reuse-first:15, 50-adobe-docs:18) | "twelve / fifteen / nineteen rules share one router" (3 different numbers) | rules loaded by router.sh | `ls .claude/hooks/rules/*.rule` (router.sh:127 loops over all of them) | **FALSE: 22** (VERIFIED) | nothing | DROP ("every rule shares one router") |
| .claude/hooks/router.sh:165 | "all fifteen routing rules stay silent" | path-keyed rules | rules with a path matcher | GUESSED (22 rules in all) | nothing | DROP ("every path rule") |
| tests/README.md:16 | "Two suites call the real `activate()`" | suites starting the MCP server | `grep -l "activate(" tests/extension-*.test.ts` | 8 suites call `activate(`. Not checked which start the real server (GUESSED stale) | nothing | DROP or name the suites |
| src/features/eds/handlers/edsHelpers.ts:6-7 | "83 files import from `edsHelpers` (37 src, 46 test) and 45 test suites mock this specifier" | importers and mocks | grep for imports and `jest.mock` of edsHelpers | **FALSE**: 54 src, 30 test importers, about 86 files mock it (VERIFIED, rough grep) | nothing | DROP |
| src/features/eds/services/pdp/publishKeyRegistrar.ts:60 | "25 suites do exactly that" | suites mocking HelixService | `grep -l "jest.mock('…helixService'"` | 7 found (GUESSED: path pattern) | nothing | DROP |
| src/features/authentication/services/tokenManager.ts:135 | "`isAuthenticated` has eight call sites" | call sites | grep `.isAuthenticated(` | 21 in src (GUESSED: the comment limits it to two areas) | nothing | DROP |
| src/core/state/workingProjectStateManager.ts:9 | "the 149 call sites need no change" | `getCurrentProject` callers | grep | not measured | nothing | DROP ("every call site") |
| scripts/dataInstallerDrift.js:9 | "The 265 tests in this feature" | data-installer tests | `it(` count in tests/features/data-installer | about 3,373 (VERIFIED, rough) | nothing | DROP |
| scripts/edsDrift.js:10 | "EDS has 36 service files making external HTTP calls" | files | grep fetch/octokit in eds/services | 51 (GUESSED heuristic) | nothing | DROP |
| `family (N suites)` headers in 9 testUtils files | e.g. configure.testUtils.ts:2 "(4 suites)", storefrontSetupPhases.testUtils.ts:2 "(4 suites)", projectDatapackInstallDeps.testUtils.ts:2 "(2 suites)", deployMesh.testUtils.ts:2 "(5 suites)", edsResetService.testUtils.ts:2 "(5 suites)" | suites importing the harness | `grep -l "/<name>.testUtils'" tests` | **5 of 9 FALSE**: configure 11, storefrontSetupPhases 8, projectDatapackInstallDeps 5, deployMesh 6, edsResetService 6 (VERIFIED). True: componentManager 7, deleteHandler 2, deployMeshWithFeedback 2, openAi 2 | nothing | DROP the number |
| `Coverage: N tests` / `(N tests)` headers: 36 lines in 12 test files | e.g. toolManager.test.ts:10 "30 tests across 5 categories", useGitHubAuth.test.tsx:6 "Coverage: 4 tests" | `it(` in that file | count `it(`/`test(` | **FALSE**: toolManager 28, useGitHubAuth 18 (VERIFIED). edsHandlers-githubAuth "7 tests" is TRUE | nothing | DROP all 36 |
| src/core/vscode/envFileWatcherService.ts:274 | "Registers 14 internal commands:" then a numbered list | adjacent list | `registerCommand(` in the file | TRUE: 14 (VERIFIED) | not the prose. tests/core/vscode/envFileWatcherService.test.ts:86 comment says "All 7" (FALSE) | DROP the number (the list is the count) |
| src/features/projects-dashboard/CLAUDE.md:9 | "30 keys — the source of truth" | handler-map keys | `defineHandlers({…})` keys | TRUE: 30 (VERIFIED) | doc-module-refs.test.ts:430 derives it | KEEP (already generated-and-checked) |
| src/features/sidebar/CLAUDE.md:31, :111 | "Seven tiles total: two in `AiZone`, five in `UtilityBar`"; "7 tiles … <- TODAY" | tiles | aria-labels and `tileFor` | TRUE (VERIFIED) | doc-module-refs.test.ts:394,409 derive it | KEEP |
| src/features/sidebar/CLAUDE.md:115 | "The breakpoint fits seven tiles again." | tiles | same | TRUE | **not pinned** (only :31 and :111 are) | DROP the number, or add it to the pin |
| src/features/CLAUDE.md:139,153 | "Three writers"; "all four of its seams" | AI-bundle writers; gate seams | the bullet list; `SEAMS` | TRUE (adjacent list; the seams count is pinned for root CLAUDE.md) | the seams count only for root | DROP "Three" (the list follows); fine as is |
| src/features/data-installer/CLAUDE.md, src/core/ui/hooks/CLAUDE.md:48,73, src/commands/CLAUDE.md:44,74, tests/README.md:155 | "three async ones", "Three hooks whose…", "four edits:", "Two single-purpose internal commands", "Three things keep it honest:" | adjacent lists | the list under each | TRUE (VERIFIED by reading) | nothing | low risk. DROP the word when the list next changes |
| src/features/ai/server/readDescriptors.ts:636 | "The six read handlers, and only those." | descriptors below | data-installer descriptors | TRUE: 6 (VERIFIED) | nothing | DROP (adjacent list) |
| src/types/erpDemoControls.ts:69; dashboard/handlers/aiHandlers.ts:45; addIntegrationFlowHandlers.ts:74; eds/services/storefront/storefrontTeardown.ts:4 ("Five steps"); sharedDemoProbe.ts:330 ("The four files"); eds/ui/helpers/edsConfigDefaults.ts:4,20 ("six fields"); types/prerequisites.ts:7 ("all nine of its fields": TRUE, 9) | counts of things listed or declared right there | adjacent list or interface | read below | spot-checked TRUE where measured | nothing | DROP the word; the code is the count |
| eds/services/configService/noAdminRoleRemedy.ts:4 ("four surfaces"), lostGrantsMessage.ts:4 ("Five surfaces"), core/ui/components/layout/StepAreaShell.tsx:8, FullScreenSurface.tsx:5, FullScreenLoading.tsx:5 | "N surfaces render/report it", each naming them | consumers | importers of the module | roughly TRUE (4, 6, 4, 4, 5 importers) | nothing | DROP the number, keep the names |
| src/CLAUDE.md:3 | "Three entry points, three layers." | entry points | esbuild entry points | ambiguous: extension + mcp-proxy + 9 webviews (GUESSED) | nothing | DROP |

**Templates shipped into SC projects** (`src/features/project-creation/templates/**`): no counts of
repo things found. Only numbered steps and percentages.

### Hard-coded count assertions (tests)

Hand-typed numbers that count a repo registry. Fixture-size checks (e.g. "40 rows in the captured
catalog") and limits (100-entry cache, 500-char truncation) are left out: those are NOT counts the repo
could derive.

**Test title and assertion disagree.** This proves the titles are maintained by hand and go stale:
- tests/features/eds/handlers/edsHandlers.test.ts:77 `it('should have exactly 15 handlers')`, asserts `toHaveLength(14)` at :88
- tests/features/dashboard/handlers/configureHandlers.test.ts:114 title "exactly 11", asserts `toHaveLength(10)` at :134
- tests/features/dashboard/handlers/aiHandlers-setup.test.ts:40 title "exactly 8", asserts `toHaveLength(7)`
- tests/features/project-creation/handlers/wizardLifecycleHandlers.test.ts:61 title "exactly 7", asserts `toHaveLength(8)`

**Handler-map and registry size pins:**
- tests/features/dashboard/handlers/dashboardHandlers-map.test.ts:148 (title "102") and :343 `toHaveLength(102)`
- tests/features/projects-dashboard/handlers/projectsListHandlers.test.ts:146/148 `toHaveLength(30)`
- tests/features/mesh/handlers/meshHandlers.test.ts:35 `toHaveLength(4)`; tests/features/prerequisites/handlers/prerequisitesHandlers.test.ts:33 `toHaveLength(3)`
- tests/features/data-installer/handlers/dataInstallerHandlers.test.ts:47 "exactly the six Stage 1 message types"; tests/features/data-installer/commands/showDataInstaller.test.ts:165 "at least the six"
- tests/commands/commandManager.test.ts:163 "all 41 commands", :183 `toHaveBeenCalledTimes(41)`. This one sits under a running history comment of each change from 34 up to 41
- tests/features/ai/server/siteTools.test.ts:49 "registers the eight Group 6 tools"; tests/features/ai/server/dataInstallerDescriptors.test.ts:29 "the twenty-five tools". The title number repeats the list it asserts with `toEqual([...])`
- tests/features/components/services/demoPackageLoader-logic.test.ts:168 "ships exactly 5 packages (citisignal, isle5, buildright, custom, bodea)" plus `toHaveLength(5)`. The title also says `custom` where the id is `starter`
- tests/templates/demo-packages-data.test.ts:101/103 `packages` `toHaveLength(5)`; :130/134 "10 storefronts total" `toBe(10)`
- tests/features/components/services/demoPackageLoader-stacks.test.ts:28 "The four shipped stacks" (comment over a 4-id `it.each`)
- tests/features/project-creation/services/aiBundle/skillsWriter*.test.ts: 13 assertions of skill counts (16, 15, 13, 12), e.g. skillsWriter.test.ts:172,246,542; skillsWriter.toolGating.test.ts:120,131,142,154,200,216,246; skillsWriter.hashAndSkip.test.ts:125,168,178
- tests/features/data-installer/ui/dataTypeLabel.test.ts:104 `REAL_CODES` `toHaveLength(21)`
- tests/features/app-builder/services/setupChecklist.test.ts:105 `toHaveLength(10)`; tests/features/eds/services/github/githubRepoArchive.test.ts:289 `toBe(12)`
- tests/features/project-creation/ui/steps/edsConfigFromStorefront.test.ts:38 "exactly the eleven fields"; tests/features/app-builder/services/appManagementInstaller.test.ts:80 "the spec-required eight fields"
- tests/core/vscode/envFileWatcherService.test.ts:86 comment "All 7 internal commands" (the source registers 14)

**Ratchets: hand-maintained on purpose.** These are not drift. A reviewer is meant to see the
number move in the diff:
- tests/templates/ai-bundle-coherence.test.ts:194 `DIRECT_WRITE_EXCEPTIONS` `toHaveLength(4)` ("the number of exceptions only falls")
- `patternBSendMessageCeiling` 145, `godFileCandidates` 16 and `godFileCoupled` 2 in architecture-rules.exemptions.json. Each `_note` carries a long dated history

Not found: no test pins the MCP tool total (189) by a literal. It lives only in the generated
docs/systems/mcp-tools.md.

### History counts per file

About 364 of the 1,507 grep hits carry a date or past tense ("was", "found", "measured", "until",
"predate"). Top files:

| file | dated/past count lines |
|---|---|
| tests/sop/stylesheet-bundles.test.ts | 5 |
| tests/sop/architecture-rules.test.ts | 5 |
| tests/sop/toolingRegistry.ts | 4 |
| tests/features/eds/handlers/storefrontSetup/storefrontSetupPhases.testUtils.ts | 4 |
| tests/features/ai/server/responseSize-ceilingTable.test.ts | 4 |
| src/core/constants.ts (the `AI_CONTEXT_VERSION` changelog) | 4 |
| scripts/mutationScope.mjs, scripts/cloneLedger.mjs | 4 each |
| guide files: src/features/sidebar/CLAUDE.md 7, src/features/projects-dashboard/CLAUDE.md 7, tests/README.md 6, src/core/CLAUDE.md 5 | |

Also history, and fine as written: ".claude/hooks/rules/49-god-file.rule:10 Measured 2026-09-10: 67
source files", "src/features/CLAUDE.md:31 was broken by 857 imports", and the dated handler-count
changelogs inside the handler-map tests.

### Tricky live-vs-history cases

1. **A dated frame around a present-tense count.** tests/sop/god-file-ratchet.test.ts:15-16: "WHY IT
   DID NOT EXIST UNTIL 2026-09-10 … `toolingRegistry.ts` holds 39 instruments and none measures source
   size". The paragraph is history, but "holds" reads as now (the registry has about 47 `id:` rows).
   Rewrite in the past tense ("held 39") or drop the number.
2. **One sentence, half history, half live.** The same comment in all 9 entry files: "the reset and
   every design token were absent from all eight bundles for five months" is history: there were 8
   bundles then. But the next block in 6 of them, "Seven of the eight entries", is a live claim and
   is wrong. The two stale numbers sit side by side and look the same.
3. **A pin that pins the wrong thing.** The test titles in the handler-map suites carry the number
   AND a running changelog ("History: 20 → 14 … 15 → 14 when check-credential-service was removed").
   The assertion was updated each time. The title (`'should have exactly 15 handlers'`) was not. The
   history in the comment is fine. The count in the title is LIVE and false. A derived check (the
   map's keys equal the set of message types the webview sends, or equal a typed list) would retire
   both the title number and the literal.

Patterns worth reusing for GENERATE:
- doc-module-refs.test.ts:353-435 counts the source (aria-labels, `defineHandlers` keys) and requires
  the prose to contain that number. It needs no allowlist of current names: its own comment explains
  why an allowlist could never catch a fifth tile.
- claude-md-handbook-agreement.test.ts:285-292 reads `WEBVIEW_ENTRIES` and requires "<n> webview
  bundles". The same helper could cover src/core/ui/CLAUDE.md, but deleting the numbers is cheaper.

---

## 5. Dated records (all HISTORY, counts per area)

These are frozen records and fine as they are. Counts are lines matching a number before a
countable noun (a rough regex, not read one by one):

| area | files | count lines |
|---|---|---|
| docs/CHANGELOG.md | 1 | about 40-60 |
| docs/research/ | 10 | about 64 |
| .rptc/handoff/ | 45 | about 400 (largest: 2026-11-12-loop-report 54, 2026-08-31-track3-loop-report 52, 2026-10-10-release-test-plan 44) |
| .rptc/research/ | 207 | about 640 |
| .rptc/complete/ | 984 | about 4,900 |
| .rptc/plans/ | 106 | about 180 |
| .rptc/backlog/ (item files) | 453 | about 1,100 |
| .rptc/dream/ | 135 | about 85 |

One exception reaches a live page: backlog item titles flow into the generated
`.rptc/backlog/README.md`, so a title like AI-1b's "(measured 2026-08-25; 121 tools now)" shows a
stale "now" in the index (section 3 covers it).

---

## Totals

Rows below are table rows. Some rows group several sites (for example, one row covers 12
`.proof.sh` headers, another 36 "Coverage: N tests" headers), so the number of SITES is higher.

| scope | LIVE rows | wrong now | pinned by a test |
|---|---|---|---|
| root CLAUDE.md | 20 | 3 (+1 unclear) | 10 |
| handbook | 44 | 27 (6 of them from rough greps) | 3 |
| toolchain, CONTRIBUTING, README | 13 | 4 | 1 |
| .claude/skills (section 2) | 45 | 16 (1 "probably") | 3 |
| docs/ and .rptc index (section 3) | 57 | 36 (a few "likely" or "partly") | 0 |
| src/, tests/, scripts/, hooks (section 4) | 38 | 20 | 3 |
| **total** | **about 217** | **about 106** | **20** |

Plus about 30 hard-coded count assertions in tests (section 4), 4 of which have a title that
disagrees with their own assertion (e.g. `it('should have exactly 15 handlers')` asserting
`toHaveLength(14)`).

**Every pinned count is true. Every wrong count is unpinned.** That is the whole case for the
owner's decision in one line.

The single most repeated wrong number: **"eight" webview bundles** (true: 9), in about 30 places
across handbook, ADR-015/017/018, docs/architecture/overview.md, docs/CLAUDE.md, styling-guide,
src/core/ui/CLAUDE.md, six entry-file comments, shared-ui.css, sop test comments, a hook rule
and a script. Runner-up: the MCP tool count (114, 158, 109 in three docs; true 189).

## Tests that pin a prose count today

| test | what it pins |
|---|---|
| tests/sop/tooling-registry.test.ts | root CLAUDE.md cadence table: hook rules, enforcer suites, periodic (scripted + guided), overnight. Handbook "N rules in `.claude/hooks/rules/`" and "N in `tests/sop/`" |
| tests/sop/claude-md-handbook-agreement.test.ts | root CLAUDE.md: stacks, demo packages, "N of them, M with an enforcer" (also in CONTRIBUTING.md, read from generated conventions.md and the handbook scorecard), "four seams", "nine webview bundles", "three sub-steps". ai-context-authoring SKILL.md: 15 / 12 / 3 |
| tests/sop/handbook-links.test.ts | handbook scorecard "states N conventions. M ... enforced; K ... not" against the callouts |
| tests/sop/doc-module-refs.test.ts | src/features/sidebar/CLAUDE.md tile count (two places), src/features/projects-dashboard/CLAUDE.md "30 keys". (It checks NAMES, not counts, for src/features, src/core and src/commands CLAUDE.md.) |
| tests/templates/sharing-a-demo-doc.test.ts | docs/systems/sharing-a-demo.md "and the other N" (B2B dropins) |

Generated counts with a freshness check (the model to copy): docs/systems/mcp-tools.md
(`docs:tools:check`), docs/development/conventions.md (`docs:conventions:check`),
docs/architecture/adr/README.md (`docs:adr-check`, but only in the periodic sweep), the
generated block of .rptc/backlog/README.md (its rebuild note names a deleted script path).

## What a test banning new live counts would need to tell apart

1. **A date nearby does not make a number history. Tense does, per sentence.** Root CLAUDE.md:240
   has a dated number and a live one in the same bullet: "(31 Project shapes across 30 suites,
   measured 2026-11-21). HandlerContext is its control — 269 suites share a builder". The first is
   history; the second is live and wrong (274). The handbook does the opposite inside dated
   callouts: "Measured 2026-08-31: `{ dispose }` (78 uses) ... 222 literals" is fine. A ban needs
   to look at the clause: past-tense or dated ("was", "found", "measured <date>", "when it
   landed", "seeded") passes; present tense ("is", "are", "has", "holds", "lists", "today",
   "now") next to a number before a countable noun fails.

2. **"Predate" sentences are half history, half live.** "67 sites predate the rule and are
   ledgered" (handbook:517, ADR-023:43) reads like a seed count but "are ledgered" states the
   ledger's size now, which is 37. Same shape: "16 titles and 40 messages predate the rule and are
   ledgered" (now 1 and 1), "seven predate the rule and the set may only shrink" (now 1). A ban
   should treat a number beside a ledger name as live unless it is dated, and the fix should be
   to name the ledger key (`rawMessageToUser`) rather than its size.

3. **A count of the list right below it still rots when that list mirrors code.** "Every window
   is one of five layouts ... Form, Confirm, Progress, Result and Guide" (handbook:1072, also
   src/core/ui/components/CLAUDE.md:51) went stale when `StepsDialog` was added, list and count
   together. docs/README.md says "Nine kinds" over a ten-row table. So "adjacent list" cannot be
   a blanket exemption. It is safe only when the list is the thing being defined in that
   document (CLAUDE.md:29 "Five properties"), not when it copies a set that lives in code. The
   same applies to spelled-out numbers: the worst drift here is the WORD "eight", so a digits-only
   check would miss most of it, while "two programs", "three tiers" and "one-way" must pass.

Last point: test titles count too. Four handler-map titles disagree with the assertion under
them, and `tests/commands/commandManager.test.ts` asserts `toHaveBeenCalledTimes(41)`. A ban
aimed only at Markdown would leave those alone.
