# Process map: demo-builder

Generated from the map file by `lib/process_map.py render`. Do not edit by hand:
change the map file, then render again (the checks compare the two).

## session-start

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |
| claude-settings | Claude Code's project settings: registers the hooks below | component-reuse-check, deletion-scan-router, doc-drift, eslint-changed, format-on-edit, router |  |

## before-tool

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |
| router | One process runs every rule in .claude/hooks/rules before a tool; helpers find the paths a shell command writes and what it does with jest |  | claude: a blocked call, or the skill to read first |
| rules-jest | Router rules that block jest piped into tail/head/grep, the redirect order that leaves an empty file, and a second jest run while one is live | router | claude: blocked, with the safe form |
| rules-safety | Router rules that block secret files written into the tree and git push --no-verify | router | claude: blocked |
| rule-toolbox-scripts | Router rule that refuses a hand-typed run of a script that is a declared toolbox tool | router | claude: refused, with the tool to call instead |
| rules-skill-pointers | Router rules that point at the right skill (or registry, or playbook), once per session, before matching work | router | claude: read this skill first |
| rule-god-file | Router rule that interrupts an edit to a source file already over its size limit | router | claude: decompose first |

## after-tool

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| format-on-edit | prettier and eslint --fix on the edited TS/TSX file; advice only |  | claude: what the formatter could not fix |

## turn-end

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |
| eslint-changed | eslint on the TS/TSX files the turn changed; advice only, never blocks |  | claude: lint findings on changed files |
| doc-drift | Docs that name a symbol which no longer exists |  | claude: the stale names in docs |
| deletion-scan-router | After a turn deleted exported symbols, points at the dead-code scan |  | claude: run the dead-code scan |
| component-reuse-check | Markup that rebuilds a shared component instead of importing it |  | claude: the component to import |

## pre-commit

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |
| npm-gate | The gate (npm run gate) runs whole-repo lint, tsc twice, the blind-spot and file-size checks, all of jest, the duplication pin and the dead-code scan. The commit check needs it to have passed on the staged files |  |  |

## commit-msg

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |

## pre-push

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |
| hook-tests | Jest suites for the router, every rule's proof file, and the format hook | format-on-edit, router |  |
| pre-push | Before a push: the rule suites (the docs gate) on every push, plus the whole-repo checks and the related tests when code changed | css-baseline-check | user: the push is refused, with the failing check |
| sop-enforcers | The enforcer suites in tests/sop (run in every jest run), with the ledgers, fixtures and scanners they read; the registry and toolbox suites hold the tooling registry and the toolbox tools to the disk | codemods, convention-index, tool-catalog |  |
| manifest-schema | Generates the JSON schemas for the three user files the extension reads (project manifest, exported project, shared demo) from their TypeScript interfaces; run by hand after changing one, and loaded on every jest run by the schema freshness test (tests/templates/manifest-schema-freshness.test.ts) |  |  |
| codemods | One-shot refactoring codemods, run by hand for a sweeping edit; their self-test runs in every jest run (tests/sop/codemod-harness.test.ts) |  |  |
| tsc-blindspots | Files tsc silently skips because a same-named file shadows them |  |  |
| source-duplication | Copy-paste in src/ may not grow: a shrink-only pin |  |  |
| test-file-sizes | Test files past the 750-line CI limit |  |  |
| css-baseline-check | Refuses a stylesheet change pushed with no resting visual baseline behind it |  |  |

## ci

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| hook-tests | Jest suites for the router, every rule's proof file, and the format hook | format-on-edit, router |  |
| ci | GitHub workflows on every push: tsc, test types, blind spots, lint, build, jest; test files past 750 lines |  | user: a red check on the push or pull request |
| sop-enforcers | The enforcer suites in tests/sop (run in every jest run), with the ledgers, fixtures and scanners they read; the registry and toolbox suites hold the tooling registry and the toolbox tools to the disk | codemods, convention-index, tool-catalog |  |
| manifest-schema | Generates the JSON schemas for the three user files the extension reads (project manifest, exported project, shared demo) from their TypeScript interfaces; run by hand after changing one, and loaded on every jest run by the schema freshness test (tests/templates/manifest-schema-freshness.test.ts) |  |  |
| codemods | One-shot refactoring codemods, run by hand for a sweeping edit; their self-test runs in every jest run (tests/sop/codemod-harness.test.ts) |  |  |
| tsc-blindspots | Files tsc silently skips because a same-named file shadows them |  |  |
| test-file-sizes | Test files past the 750-line CI limit |  |  |

## release-cut

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| battery | The AI prompt battery against a live dev host: tier 1, skills, tier 2, coverage gates |  |  |
| codebase-sweep | Runs the scans together at a release cut, triages, proposes cleanups | architecture-duplication-scan, circular-dependency-scan, code-duplication-scan, component-extraction-scan, dead-code-scan | user: proposed cleanups to accept or reject |
| cut-release | Cut a VSIX beta release | battery, codebase-sweep, rptc-hygiene-scan, test-divergence-scan, test-strategy-scan |  |

## periodic

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| dev-pipeline | The dev-pipeline plugin (its own map lives in its repo). Here it runs the commit and push hooks (then this repo's .githooks), the shell guard, the freshness list, the toolbox and reflect |  |  |
| sweep | The sweep (npm run sweep) runs every periodic registry entry that names a command and writes nothing | tooling-registry |  |
| clones-check | The test duplication burn-down: every duplicate block is fixed or carries a reason (it rewrites the clone-pairs ledger in tests/sop) |  |  |
| patches-released | The patches repo's daily gate is on, has run, and its verified boilerplate is in a release; also a daily workflow |  |  |
| components-ci | Every repository the builder owns still carries the release process; also a daily workflow |  |  |
| lint-types | The test tree stays clean of four type-aware lint rules the per-push lint cannot run |  |  |
| health | One reading of codebase health, appended to a time series | code-duplication-scan |  |
| css-cycle | One cycle of the CSS migration: triage what is left, move a family, check it |  |  |
| adr-index | Generates the ADR index; --check fails when an ADR names a path or identifier that does not resolve |  |  |
| convention-proofs | Whether a convention's named enforcer would actually go red when the convention breaks (it plants the break by rewriting the guarded file for the run, including the codemod self-test and the mutation ledger) | css-baseline-check, sop-enforcers, source-duplication, test-file-sizes |  |
| jest-config-check | Jest config drift |  |  |
| test-guidelines-check | Test files that break the documented test guidelines |  |  |
| drift-checks | Did the external contracts EDS and the data installer build on move: re-fetch safe reads and compare each shape to its committed fixture |  |  |
| block-examples | Renders every shipped block example and checks it shows as it should |  |  |
| mutation | Stryker mutation testing beyond the pilot: focused and bounded runs, the baseline ratchet, worklists, the stale-row and overnight re-measure, the burn-down runner and its ledgers |  |  |
| battery | The AI prompt battery against a live dev host: tier 1, skills, tier 2, coverage gates |  |  |
| agent-gap-scan | Gaps in the agent surface from what agents did in real session transcripts |  |  |
| ai-bundle-coherence | Do real projects' AI bundles match their shape |  |  |
| ai-coverage-scan | Which features an agent can reach: human surface against agent surface |  |  |
| architecture-duplication-scan | Two code paths that must agree about one fact while nothing makes them |  |  |
| call-path-audit | Prove a user action has one path, entry points included, and pin it |  |  |
| circular-dependency-scan | Import cycles (madge) and how to break them |  |  |
| code-duplication-scan | Copy-paste logic duplication (jscpd) |  |  |
| codebase-sweep | Runs the scans together at a release cut, triages, proposes cleanups | architecture-duplication-scan, circular-dependency-scan, code-duplication-scan, component-extraction-scan, dead-code-scan | user: proposed cleanups to accept or reject |
| component-extraction-scan | Markup duplicated across three or more sites that should be one component |  |  |
| dead-code-scan | Unused exports and abandonment markers |  |  |
| dead-mock-scan | jest.mock calls that do nothing |  |  |
| mutation-test-pilot | Stryker over the pilot scope: would a test catch a defect | mutation, npm-gate |  |
| rptc-hygiene-scan | Rot in the RPTC record: index drift, shipped plans not moved, dead citations |  |  |
| test-divergence-scan | How many different ways the suite builds the same fake |  |  |
| test-strategy-scan | How the test suite is built: tier mix, mock density, hollow suites | conformance-harness |  |
| tool-verdicts | Keep, fix, investigate or find out, per agent tool, from use and battery outcomes |  |  |

## on-demand

| Piece | What it does | Calls | Tells |
|---|---|---|---|
| hook-tests | Jest suites for the router, every rule's proof file, and the format hook | format-on-edit, router |  |
| pre-push-test | Tests the pre-push hook in a throwaway repository; run after changing it | pre-push |  |
| npm-gate | The gate (npm run gate) runs whole-repo lint, tsc twice, the blind-spot and file-size checks, all of jest, the duplication pin and the dead-code scan. The commit check needs it to have passed on the staged files |  |  |
| sop-enforcers | The enforcer suites in tests/sop (run in every jest run), with the ledgers, fixtures and scanners they read; the registry and toolbox suites hold the tooling registry and the toolbox tools to the disk | codemods, convention-index, tool-catalog |  |
| compile | The esbuild production build of the extension and its webviews |  |  |
| manifest-schema | Generates the JSON schemas for the three user files the extension reads (project manifest, exported project, shared demo) from their TypeScript interfaces; run by hand after changing one, and loaded on every jest run by the schema freshness test (tests/templates/manifest-schema-freshness.test.ts) |  |  |
| reset-rule-sync | Copies the order reset rule's cases into an ERP integration checkout and prints the fingerprint both repositories pin; run after changing the cases |  |  |
| codemods | One-shot refactoring codemods, run by hand for a sweeping edit; their self-test runs in every jest run (tests/sop/codemod-harness.test.ts) |  |  |
| hand-run-scripts | Scripts a person runs by hand against a live system or the license keys; none is part of a check |  |  |
| whole-repo-lint-types | Whole-repo eslint and the test-tree typecheck, as CI runs them |  |  |
| ledger | Reads and edits the mutation and progress ledgers in their own format |  |  |
| quick-check | Checks while working: typecheck and eslint of changed files, jest failures only, one mutation | rules-jest |  |
| plain-words | Demo Builder's failure words: scan, ledger sync, gaps |  |  |
| node-resolve | The Node version Demo Builder ships on still matches every component |  |  |
| tool-catalog | Regenerates docs/systems/mcp-tools.md from the tool registrations |  |  |
| convention-index | Generates the convention index; --check fails when it is stale |  |  |
| datapack-check | Demo Builder's own install checks over datapack zip files |  |  |
| mutation | Stryker mutation testing beyond the pilot: focused and bounded runs, the baseline ratchet, worklists, the stale-row and overnight re-measure, the burn-down runner and its ledgers |  |  |
| measurements | Measurement scripts run by hand and listed in no registry: guidance cost, an agent's path through a session, structure and test-memory baselines |  |  |
| conformance-harness | The convergence programme's instruments: impact metrics, the craft census, the audit classifier (rewrites its ledger) |  |  |
| adobe-docs-lookup | Route an Adobe docs question to the source that has it |  |  |
| adobe-org-context | The canonical IMS org/auth model for any org guard |  |  |
| ai-context-authoring | Change the generated AI bundle without stranding existing projects |  |  |
| appbuilder-component-authoring | App Builder catalog entries and the deploy/subscribe spine |  |  |
| ask-the-tool | Let tsc, jest and eslint decide which sites a mechanical refactor must touch |  |  |
| component-release | Publish a version of a component the builder owns, after every check |  |  |
| debug-log-triage | Parse a pasted Debug Logs dump |  |  |
| decompose-god-file | Split an oversized file without breaking its public API | mutation |  |
| eds-dropin-vendoring | Dropin delivery, import maps, B2B template rules |  |  |
| eds-publish-and-config | Helix, DA.live and Config Service auth and scoping traps |  |  |
| gate | The inner-loop quality gate: scoped jest, tsc, eslint | dead-code-scan, npm-gate, quick-check |  |
| mcp-live-probe | Call the running MCP server over its socket |  |  |
| mcp-tool-authoring | Add an in-extension MCP tool |  |  |
| reuse-first | Find the house component before building a new one |  |  |
| spectrum-webview-ui | Load-bearing Spectrum and webview UI gotchas |  |  |
| webview-command-handler | Add an extension-to-webview message end to end |  |  |
| webview-test-authoring | Write or fix a React/Spectrum webview test |  |  |
| webview-visual-baseline | Computed-style fingerprint of every webview, before and after a CSS change |  |  |
| wizard-step-authoring | Add or modify wizard steps and Build-Your-Project areas |  |  |
| worktree-setup | Create or relocate a worktree and start the preview loop |  |  |

## Called by other pieces

| Piece | Called by | What it does |
|---|---|---|
| tooling-registry | sweep | Every quality instrument with its kind, cadence and gate-or-report; the toolbox tools in .pipeline.yaml are generated from it |
| pipeline-last |  | Helper the periodic checks call to record the date they ran in .pipeline.yaml |
| hand-counts |  | Library that finds hand-typed counts of what the repo has, for the enforcer suites |

## Stores

| Store | Where | Written by | Read by |
|---|---|---|---|
| backlog | .rptc/backlog/ |  | sop-enforcers, codemods, ai-coverage-scan, appbuilder-component-authoring, debug-log-triage, rptc-hygiene-scan |
| plans | .rptc/plans/, .rptc/complete/ |  | rules-jest, ci, tooling-registry, sop-enforcers, css-cycle, mutation, agent-gap-scan, appbuilder-component-authoring, codebase-sweep, component-release, cut-release, eds-dropin-vendoring, eds-publish-and-config, mcp-tool-authoring, mutation-test-pilot, rptc-hygiene-scan, test-strategy-scan, tool-verdicts, webview-command-handler, wizard-step-authoring |
| research | .rptc/research/ |  | tooling-registry, sop-enforcers, mutation, agent-gap-scan, call-path-audit, codebase-sweep, mutation-test-pilot, rptc-hygiene-scan, webview-visual-baseline |
| dream-record | .rptc/dream/ |  | cut-release, rptc-hygiene-scan |
| pipeline-settings | .pipeline.yaml | pipeline-last | rule-toolbox-scripts, tooling-registry, sop-enforcers, cut-release, rptc-hygiene-scan, test-strategy-scan |
| mutation-reports | reports/mutation/ | mutation, mutation-test-pilot | tooling-registry, sop-enforcers, health, mutation, decompose-god-file, mutation-test-pilot |
| visual-baselines | reports/visual-baseline/ | webview-visual-baseline | rules-skill-pointers, tooling-registry, css-baseline-check |
| health-history | reports/health/ | health | health, codebase-sweep |
| block-example-reports | reports/block-examples/ | block-examples |  |

## Gaps
