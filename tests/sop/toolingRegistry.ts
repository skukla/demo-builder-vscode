/**
 * Every quality instrument this repo owns, in one list.
 *
 * WHY IT EXISTS. Auditing the tooling on 2026-08-29 found ~50 instruments across
 * six layers and NO index of them. Nothing in `docs/` named a single executable
 * scan; the bullet list in the root CLAUDE.md was the de facto index and was
 * missing three skills. The consequences were not theoretical:
 *
 *  - `agent-gap-scan` and `ai-coverage-scan` were in no list, no hook, no CI and
 *    no npm script. They were reachable only by browsing the folder.
 *  - `validate:test-guidelines` had been FAILING, silently, because nothing ran
 *    it — and the failure was a bug in the validator itself. Its export detector
 *    missed `export class`, `export ASYNC function`, and re-exports, so it
 *    called a file with six exports and eight importers empty. An unrun check
 *    does not stay correct; it just stops telling you it is wrong.
 *  - `docs:check` called a Python file that no longer existed. It could not have
 *    succeeded, and never ran, so nobody found out. (Deleted the same day, along
 *    with `scripts/hooks.js` — all three of its commands were equally dead.)
 *
 * Those are three different failures with one cause: an instrument that nothing
 * lists and nothing runs decays without producing a signal. A registry alone
 * would decay the same way, so the point is not this file — it is
 * `tooling-registry.test.ts`, which fails the build when disk and registry
 * disagree in EITHER direction. Adding a scan without registering it is a red
 * test; deleting one without deregistering is also a red test.
 *
 * WHY TYPESCRIPT AND NOT JSON. The repo's own rule: an object literal in a
 * `.mjs` or a `.json` has opted out of the only check that works. This file is
 * covered by `npm run typecheck:tests`, which CI runs.
 */

/** What kind of thing this is — determines where the enforcer looks for it. */
export type InstrumentKind =
    /** A PreToolUse rule in `.claude/hooks/rules/`. */
    | 'hook-rule'
    /** A shell hook in `.claude/hooks/`. */
    | 'hook-script'
    /** An enforcer suite in `tests/sop/`. */
    | 'sop-test'
    /** A skill directory under `.claude/skills/`. */
    | 'skill'
    /** A script in `package.json`. */
    | 'npm-script'
    /**
     * A measurement instrument living under `.rptc/` — a census, a metric, an
     * audit gate. These are the tools the consolidation program runs ON itself,
     * and they were invisible to everything until 2026-08-29.
     */
    | 'rptc-instrument';

/**
 * How often it runs — the axis that matters, because it says who is responsible
 * for running it. Anything not `automatic` depends on a person remembering, and
 * that is precisely where this repo's tooling rotted.
 */
export type Cadence =
    /** Fires on every matching tool call. Nobody has to remember. */
    | 'per-tool-call'
    /** Runs inside `jest`, so on every test run and in CI. */
    | 'per-jest-run'
    /** Wired into the CI workflow. */
    | 'per-push'
    /** Release cuts / sweeps. Run by `npm run sweep`. */
    | 'periodic'
    /**
     * Stryker runs. They hold the machine and collide with any other test run, so a
     * person starts them when nothing else needs it — the long one before leaving
     * for the night. Split from `periodic` on 2026-10-09: Stryker inside `npm run
     * sweep` turned a half-minute report into hours. The sweep reports; this
     * re-measures.
     */
    | 'overnight'
    /** Invoked by a human or an agent when the situation calls for it. */
    | 'on-demand';

/**
 * Whether the exit code means anything.
 *
 * This distinction was missing from the first version of the registry and the
 * sweep immediately proved why: `ai-coverage-scan` reported a 34% agent-surface
 * gap, exited 0 as it always does, and the runner printed "clean". A tool that
 * ran and whose output nobody read is the exact failure this whole system exists
 * to stop — reproduced, on day one, by the system itself.
 *
 * Verified rather than assumed: none of the five scan scripts contains a literal
 * non-zero exit (checked with a positive control that found 1 and 3 in files
 * that do). Their exit code is always 0, so it can never be evidence.
 */
export type ResultKind =
    /** Exit code is meaningful: zero means clean, non-zero means a real failure. */
    | 'gate'
    /** Always exits 0. The OUTPUT is the result, so it must always be shown. */
    | 'report';

export interface Instrument {
    /** The on-disk name: directory, filename, or npm script key. */
    readonly id: string;
    readonly kind: InstrumentKind;
    readonly cadence: Cadence;
    /** Required wherever `runs` is set — see {@link ResultKind}. */
    readonly resultKind?: ResultKind;
    /** One line, plain: what it catches. */
    readonly what: string;
    /**
     * The command that runs it, or `null` when the cadence makes it automatic.
     * `npm run sweep` executes exactly the `periodic` entries that name one.
     */
    readonly runs: string | null;
    /**
     * Set when an instrument is deliberately NOT wired to anything automatic,
     * with the reason. Anything else that is `on-demand` shows up in the
     * registry report as unwired, which is the state we want to see.
     */
    readonly unwiredReason?: string;
    /**
     * Running it MUTATES tracked files. Such an instrument is never run by
     * `npm run sweep`, and a test enforces that.
     *
     * Learned by doing it: `classify.mjs` was run blind on 2026-08-29 to find out
     * whether it still worked. It rewrites the audit ledger, and took it from 998
     * rows to 5. Nothing in the file's name, its output, or any list said it
     * wrote anything — because no list existed. Git had the rows, so it cost
     * minutes; a sweep that ran it on a schedule would have cost the audit.
     */
    readonly writes?: boolean;
    /** Repo-relative path, for instruments identified by file rather than name. */
    readonly path?: string;
}

/**
 * The periodic tier — the scans. This is the layer that had no automation and no
 * index, so it is the layer `npm run sweep` exists to run.
 */
const PERIODIC: readonly Instrument[] = [
    {
        id: 'clones:check',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: 'the duplication burn-down: every duplicate block in tests/ is fixed or carries a written reason, and a reason for code that no longer duplicates has to leave',
        runs: 'npm run clones:check',
    },
    {
        id: 'patches:released',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: "the patches repo's daily gate is switched on, has run, and its verified boilerplate is in a release, so new projects and Check for Updates get it (seven weeks without one went unseen until 2026-10-16). Also runs daily as .github/workflows/patches-released.yml",
        runs: 'npm run patches:released',
    },
    {
        id: 'components:ci',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: 'every repository the builder owns still carries the release process: a checks job on every push, RELEASING.md, nothing else publishing',
        runs: 'npm run components:ci',
    },
    {
        id: 'block-examples:render',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: "every shipped block example opened headless with its block's real code: loads, no errors, visibly there; screenshots go to a contact sheet",
        runs: 'npm run block-examples:render',
    },
    {
        id: 'health',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'one reading of codebase health across duplication, mutation, debt ledgers and enforcement — appended to a time series so runs can be compared',
        runs: 'npm run health',
    },
    {
        id: 'css:cycle',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: "the CSS migration's actions and its own checks — `--worklist` triages what is left and re-measures every deferred item, `--move` takes a family out of the god file in source order, `--verify` proves a moved family is byte-identical to the version before the move, and `--check` refuses a count that moved inconsistently",
        runs: 'npm run css:cycle -- --worklist',
        writes: true,
    },
    {
        id: 'dead-mock-scan',
        kind: 'skill',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'jest.mock calls that do nothing — redundant automocks (static) and mocks no test needs (scoped probe)',
        runs: 'bash .claude/skills/dead-mock-scan/scan.sh tests',
    },
    {
        id: 'dead-code-scan',
        kind: 'skill',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'unused exports (ts-prune) and docs naming symbols that no longer exist',
        runs: 'bash .claude/skills/dead-code-scan/scan.sh src',
    },
    {
        id: 'circular-dependency-scan',
        kind: 'skill',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'import cycles (madge), and how to break them',
        runs: 'bash .claude/skills/circular-dependency-scan/scan.sh src',
    },
    {
        id: 'code-duplication-scan',
        kind: 'skill',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'copy-paste LOGIC duplication (jscpd) that should be one function',
        runs: 'bash .claude/skills/code-duplication-scan/scan.sh src',
    },
    {
        id: 'docs:adr-check',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: "every path and identifier an ADR names either resolves, or is DECLARED under its `## Reference notes` with a reason; every row of the index's routing table points at an ADR section that still exists; and every ADR's status starts with one of the four vocabulary words",
        runs: 'npm run docs:adr-check',
    },
    {
        id: 'rptc-hygiene-scan',
        kind: 'skill',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'rot in the RECORD: backlog index drift, shipped plans never moved, citations naming deleted files',
        runs: 'bash .claude/skills/rptc-hygiene-scan/scan.sh',
    },
    {
        id: 'ai-coverage-scan',
        kind: 'skill',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'which features an agent can reach: the human surface (handler types) minus the agent surface (MCP tools)',
        runs: 'bash .claude/skills/ai-coverage-scan/scan.sh',
    },
    {
        id: 'test:mutation:stale',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'report',
        what: 'mutation baseline rows whose module or mirroring suite changed after the row was recorded — a floor that may sit ABOVE the truth. Lists only; `mutationSweep.mjs --stale` is the overnight re-measure',
        runs: 'npm run test:mutation:stale -- --limit 30',
    },
];

/**
 * Guided reviews. Real instruments, but their output is judgement rather than a
 * exit code, so they cannot be part of an automated sweep — a script cannot
 * decide whether two things SHOULD be one thing.
 */
const JUDGEMENT: readonly Instrument[] = [
    {
        id: 'architecture-duplication-scan',
        kind: 'skill',
        cadence: 'periodic',
        what: 'competing implementations of the same job; resolved by deleting one',
        runs: null,
        unwiredReason: 'guided review — the verdict is judgement, not an exit code',
    },
    {
        id: 'component-extraction-scan',
        kind: 'skill',
        cadence: 'periodic',
        what: 'UI markup duplicated across 3+ sites that should be one component',
        runs: null,
        unwiredReason: 'guided review — the verdict is judgement, not an exit code',
    },
    {
        id: 'call-path-audit',
        kind: 'skill',
        cadence: 'periodic',
        what: 'proves a user action has ONE definitive path to its ground-truth primitive',
        runs: null,
        unwiredReason:
            'guided review, per-action; its verdicts are pinned in spine-chokepoints.test.ts ' +
            'and its doors in tests/templates/action-doors.ledger.json',
    },
    {
        id: 'test-divergence-scan',
        kind: 'skill',
        cadence: 'periodic',
        what: 'how many DIFFERENT ways the suite builds the same fake',
        runs: null,
        unwiredReason: 'guided review over a generated census',
    },
    {
        id: 'test-strategy-scan',
        kind: 'skill',
        cadence: 'periodic',
        what: "the release-cut read of the test suite's STRATEGY: runs the three censuses (craft, queue, ledger) together and says which of their columns actually track defects",
        runs: null,
        unwiredReason:
            'guided review; it INTERPRETS three registered instruments rather than adding a check of its own, and three of their columns are known not to track defects',
    },
    {
        id: 'agent-gap-scan',
        kind: 'skill',
        cadence: 'periodic',
        what: 'tools nobody calls and jobs agents did with Bash, read from real session transcripts',
        runs: null,
        unwiredReason: 'reads Claude Code transcripts outside the repo; not reproducible in CI',
    },
    {
        id: 'tool-verdicts',
        kind: 'skill',
        cadence: 'periodic',
        what: 'per-tool keep/fix/investigate verdict from transcript usage AND battery outcomes',
        runs: null,
        unwiredReason: 'needs battery results as input; run after a battery sweep',
    },
    {
        id: 'ai-bundle-coherence',
        kind: 'skill',
        cadence: 'periodic',
        what: 'do real projects AI bundles match their shape (live half)',
        runs: null,
        unwiredReason:
            'needs real projects on disk; the static half runs every commit in tests/templates/',
    },
    {
        id: 'codebase-sweep',
        kind: 'skill',
        cadence: 'periodic',
        what: 'the release-cut umbrella: runs the mechanical scans together and triages the hits',
        runs: null,
        unwiredReason: 'orchestrates the others; npm run sweep is its scripted half',
    },
];

/**
 * Mutation testing. Every entry that starts Stryker is `overnight`, never
 * `periodic`, and `tooling-registry.test.ts` enforces that by reading each
 * command — so `npm run sweep` cannot start Stryker however a new entry is filed.
 * The sweep still LISTS what needs re-measuring (`test:mutation:stale`, above).
 */
const MUTATION: readonly Instrument[] = [
    {
        id: 'test:mutation:sweep',
        kind: 'npm-script',
        cadence: 'overnight',
        resultKind: 'report',
        what: 'the overnight re-measure: with `--stale` it runs Stryker over every baseline row older than its module, oldest first, and pins what it finds — a lower floor included, because a stale row sits above the truth',
        runs: 'npm run test:mutation:sweep -- --stale --minutes 480',
        writes: true,
    },
    {
        id: 'mutation-test-pilot',
        kind: 'skill',
        cadence: 'overnight',
        what: 'Stryker mutation testing over a 4-module pilot scope — the only instrument that measures whether the tests would CATCH a defect rather than whether they executed a line',
        runs: 'npm run test:mutation',
        resultKind: 'report',
        writes: true,
    },
    {
        id: 'ledger',
        kind: 'npm-script',
        cadence: 'on-demand',
        what: 'lists, checks, adds, removes or re-keys rows in the mutation, errors and progress ledgers, keeping each file byte-for-byte in its own format (reflect proposal 5, 2026-11-16)',
        runs: 'npm run ledger -- check <mutation|errors|progress>',
        resultKind: 'gate',
        writes: true,
        unwiredReason:
            'Run when code moves under a ledger row: the pipeline toolbox exposes it as the `ledger` tool, and the ledger suites name it in their failure messages.',
    },
    {
        id: 'test:mutation:focus',
        kind: 'npm-script',
        cadence: 'on-demand',
        what: "Stryker over ONE module — 3 minutes instead of the sample's 16, so a survivor can be killed and re-measured inside a working session rather than a release cut",
        runs: 'npm run test:mutation:focus',
        resultKind: 'report',
        writes: true,
        unwiredReason:
            'a working-session step on one chosen module; it starts Stryker, so it is never swept',
    },
    {
        id: 'test:mutation:measure',
        kind: 'npm-script',
        cadence: 'on-demand',
        what: 'the BOUNDED focused measurement, and the way a working session measures: refuses a group over 400 mutants, kills the whole Stryker tree at a 12-minute limit, cleans up on every exit path and records what it is doing in reports/mutation/run-status.json',
        runs: 'npm run test:mutation:measure -- <src/module.ts>',
        resultKind: 'gate',
        writes: true,
        unwiredReason:
            'a working-session step on a chosen module; it starts Stryker, so it is never swept',
    },
    {
        id: 'mutation:status',
        kind: 'npm-script',
        cadence: 'on-demand',
        what: 'how far the mutation burn-down is and whether it is still moving: gaps now against the run start, the batch and measurement in flight, pace, and a STALLED line decided by recorded pids and timestamps, never by searching the process list',
        runs: 'npm run mutation:status',
        resultKind: 'gate',
        unwiredReason:
            'describes a run in progress — exit 4 means nothing is running, which in a sweep would read as a failure',
    },
    {
        id: 'test:mutation:worklist',
        kind: 'npm-script',
        cadence: 'on-demand',
        what: 'turns a Stryker report into the ranked list of DECISIONS nothing constrains — dropping log lines, log-only branches and non-decisions, because a score is not a thing anyone can act on',
        runs: 'npm run test:mutation:worklist',
        resultKind: 'report',
        unwiredReason:
            'runs no Stryker, but only reads the report the last focused run left behind — on its own in a sweep it would rank whichever module someone last measured',
    },
];

/**
 * npm scripts that check something. `per-push` means CI runs it; anything else
 * here is a check a human invokes.
 *
 * Two of these were orphaned before the registry existed — `validate:jest-config`
 * and `validate:eslint-rules` worked fine and nothing ran them, while
 * `validate:test-guidelines` was outright failing unseen. They are wired into
 * `npm run sweep` now, which is why the failure is visible.
 *
 * `validate:eslint-rules` is gone (2026-09-23). Being run is what exposed it: it
 * demanded a `max-lines` eslint rule that was DELETED on 2026-09-10 as a second
 * opinion disagreeing with `check-test-file-sizes.js`, which owns that policy. A
 * validator for a retired rule is the same soft-deprecation the rule's own removal
 * avoided, so it went rather than being taught the new answer — it had no other
 * check in it.
 */
const NPM_CHECKS: readonly Instrument[] = [
    {
        id: 'lint',
        kind: 'npm-script',
        cadence: 'per-push',
        resultKind: 'gate',
        what: 'eslint over the whole repo — the check a scoped local lint misses',
        runs: 'npm run lint',
    },
    {
        id: 'typecheck:tests',
        kind: 'npm-script',
        cadence: 'per-push',
        resultKind: 'gate',
        what: 'typechecks the test tree, so a fixture cannot invent a shape',
        runs: 'npm run typecheck:tests',
    },
    {
        id: 'validate:tsc-blindspots',
        kind: 'npm-script',
        cadence: 'per-push',
        resultKind: 'gate',
        what: 'files tsc silently skips through basename shadowing (index.ts beats index.tsx)',
        runs: 'npm run validate:tsc-blindspots',
    },
    {
        id: 'validate:source-duplication',
        kind: 'npm-script',
        cadence: 'per-push',
        resultKind: 'gate',
        what: "copy-paste in src/ may not GROW: a shrink-only pin on jscpd's clone-pair count. The periodic code-duplication-scan reads the same number and proposes fixes; this one stops a new copy landing between release cuts. Source duplication had no automatic check of any kind until 2026-09-11 — the existing clone ledger scans tests, and the reuse-first hook fires only on WRITE of a file that does not exist yet, which is not how a third copy arrives",
        runs: 'npm run validate:source-duplication',
    },
    {
        id: 'validate:test-file-sizes',
        kind: 'npm-script',
        cadence: 'per-push',
        resultKind: 'gate',
        what: 'test files past the 750-line CI limit',
        runs: 'npm run validate:test-file-sizes',
    },
    {
        id: 'validate:css-baseline',
        kind: 'npm-script',
        cadence: 'per-push',
        resultKind: 'gate',
        what: 'a stylesheet change pushed with no resting visual baseline captured while it was modified — the evidence gap that let a dashboard regression reach a release spot-check on 2026-09-10',
        runs: 'npm run validate:css-baseline',
        unwiredReason:
            'runs from .githooks/pre-push, not from `npm run gate`. Gate is the inner-loop command, where mid-edit is exactly when no capture exists yet; and CI runs the same checks with no browser and no reports/visual-baseline, so there it would fail every time and be switched off',
    },
    {
        id: 'validate:convention-proofs',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: "whether a convention's named enforcer would actually go RED if the rule were broken - it plants a real violation in a throwaway worktree and requires the enforcer to reject it. The handbook's 'all enforced' claim is otherwise verified only as far as the cited path RESOLVES; hook rules have carried .proof.sh for this since August and test-enforced conventions carried nothing",
        runs: 'npm run validate:convention-proofs',
    },
    {
        id: 'validate:jest-config',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: 'jest config drift',
        runs: 'npm run validate:jest-config',
    },
    {
        id: 'validate:test-guidelines',
        kind: 'npm-script',
        cadence: 'periodic',
        resultKind: 'gate',
        what: 'test files that break the documented guidelines (its own export detector was buggy while unrun)',
        runs: 'npm run validate:test-guidelines',
    },
    {
        id: 'eds:drift',
        kind: 'npm-script',
        cadence: 'on-demand',
        resultKind: 'gate',
        what: 'did the external contracts EDS builds on move since the last release',
        runs: 'npm run eds:drift',
        writes: true,
        unwiredReason:
            'needs interactive credentials; wired into CI it would fail on missing env and get disabled',
    },
    {
        id: 'data-installer:drift',
        kind: 'npm-script',
        cadence: 'on-demand',
        resultKind: 'gate',
        what: 'datapack contract drift',
        runs: 'npm run data-installer:drift',
        writes: true,
        unwiredReason: 'needs interactive credentials — same reason as eds:drift',
    },
    {
        id: 'plain:words',
        kind: 'npm-script',
        cadence: 'on-demand',
        what: "Demo Builder's failure words (PL-124). Subcommands: help, scan, ledger-sync, gaps [FILE], split N, mark FILE:LINE, unmark FILE:LINE. scan reports every plain sentence and where it lands, every own sentence not yet plain by kind and area, rule breaks and the debt counts; ledger-sync writes the own-sentences ledger in step with the code; gaps lists unmarked sentences and notYetPlain uses by file, or with --debt only the uses, by area and file; split groups the same list for helpers, balanced by work (reflect proposal R-276)",
        runs: 'npm run plain:words',
        resultKind: 'report',
        writes: true,
        unwiredReason:
            'a working-session step: each plain-words slice runs it to prove its area done (owner decision 7, 2026-11-30); the enforced half is tests/sop/own-sentences.test.ts, which runs in every jest run',
    },
];

/**
 * Skills that TEACH rather than scan — how to do a job correctly. They have no
 * cadence in the sweep sense; they load when the work calls for them.
 */
const AUTHORING: readonly Instrument[] = (
    [
        ['gate', 'the inner-loop quality gate: scoped jest + tsc + eslint'],
        ['cut-release', 'the VSIX beta release process'],
        [
            'component-release',
            'publish a version of a component the builder owns, after every check',
        ],
        ['worktree-setup', 'create/relocate a worktree and start the preview loop'],
        ['adobe-org-context', 'the canonical IMS org/auth model for any org guard'],
        ['eds-publish-and-config', 'Helix/DA.live/Config Service auth and scoping traps'],
        ['eds-dropin-vendoring', 'dropin delivery, import maps, B2B template rules'],
        ['webview-command-handler', 'add an extension-to-webview message end to end'],
        ['wizard-step-authoring', 'add or modify wizard steps and Build-Your-Project areas'],
        [
            'appbuilder-component-authoring',
            'App Builder catalog entries and the deploy/subscribe spine',
        ],
        [
            'ai-context-authoring',
            'change the generated AI bundle without stranding existing projects',
        ],
        ['mcp-tool-authoring', 'add an in-extension MCP tool'],
        ['mcp-live-probe', 'call the RUNNING MCP server over its socket'],
        ['spectrum-webview-ui', 'load-bearing Spectrum/webview UI gotchas'],
        ['webview-test-authoring', 'write or fix a React/Spectrum webview test'],
        ['debug-log-triage', 'parse a pasted Debug Logs dump'],
        ['adobe-docs-lookup', 'route an Adobe docs question to the source that has it'],
        ['decompose-god-file', 'split an oversized file without breaking its public API'],
        ['reuse-first', 'find the house component before building a new one'],
        [
            'ask-the-tool',
            'let tsc, jest and eslint decide which sites a mechanical refactor must touch, instead of reading each one',
        ],
    ] as const
).map(
    ([id, what]): Instrument => ({
        id,
        kind: 'skill',
        cadence: 'on-demand',
        what,
        runs: null,
        unwiredReason: 'authoring guidance — loads when the work calls for it, nothing to schedule',
    })
);

/**
 * The consolidation program's own instruments — how we measure whether the ADRs
 * are landing. Every one lived under `.rptc/` reachable from nothing until
 * 2026-08-29, and the cost was concrete: `program-metrics.mjs`, the program's
 * impact meter, had been CRASHING since the ADR-015/017 split moved `hookRefs`
 * to the webview ledger (cf49e8fbd), and nobody knew, because nothing ran it.
 *
 * Note how many of these WRITE. That is why they are on-demand rather than in
 * the sweep, and why `writes` is a required part of the record.
 */
const PROGRAM_INSTRUMENTS: readonly Instrument[] = [
    {
        id: 'program-metrics',
        kind: 'rptc-instrument',
        cadence: 'on-demand',
        resultKind: 'report',
        path: '.rptc/plans/pattern-conformance-audit/harness/program-metrics.mjs',
        what: "the convergence program's impact meter — one dated snapshot; impact is the diff between two",
        runs: 'node .rptc/plans/pattern-conformance-audit/harness/program-metrics.mjs',
        writes: true,
        unwiredReason:
            'writes a dated snapshot + re-runs the censuses; run at program checkpoints, not on a schedule',
    },
    {
        id: 'craft-census',
        kind: 'rptc-instrument',
        cadence: 'on-demand',
        resultKind: 'report',
        path: '.rptc/plans/pattern-conformance-audit/harness/craft-census.mjs',
        what: 'every suite classified against the accepted test-craft patterns and double styles (ADR-016)',
        runs: 'node .rptc/plans/pattern-conformance-audit/harness/craft-census.mjs',
        writes: true,
        unwiredReason: 'writes craft-census.json',
    },
    {
        id: 'test-census',
        kind: 'rptc-instrument',
        cadence: 'on-demand',
        resultKind: 'report',
        path: '.rptc/plans/pattern-conformance-audit/harness/test-census.mjs',
        what: 'for each ADR-015 queue file, can its tests OBJECT to a bad refactor, or would they pass regardless',
        runs: 'node .rptc/plans/pattern-conformance-audit/harness/test-census.mjs',
        writes: true,
        unwiredReason: 'writes test-census.json',
    },
    {
        id: 'classify',
        kind: 'rptc-instrument',
        cadence: 'on-demand',
        resultKind: 'report',
        path: '.rptc/plans/pattern-conformance-audit/harness/classify.mjs',
        what: 'fills the audit ledger with one verdict per (unit, pattern)',
        runs: 'node .rptc/plans/pattern-conformance-audit/harness/classify.mjs',
        writes: true,
        unwiredReason:
            'REWRITES ledger.json wholesale — running it blind cost 998 rows on 2026-08-29',
    },
    {
        id: 'webview-visual-baseline',
        kind: 'skill',
        cadence: 'on-demand',
        resultKind: 'report',
        path: '.claude/skills/webview-visual-baseline/serve.sh',
        what: 'computed-style fingerprint of every webview — the baseline that makes an ADR-018 CSS change provable. `serve.sh` is the ONE launcher (--build/--restage/--stop); it starts server.py, which serves the stage and records every capture to reports/visual-baseline/ so that "was a baseline taken?" is answerable',
        runs: 'eval "$(.claude/skills/webview-visual-baseline/serve.sh --build)"',
        writes: true,
        unwiredReason:
            'drives a browser and a person reads the diff. Moved out of .rptc/research on 2026-08-29: PL-21 runs it repeatedly, and a research folder is where findings live, not instruments. The npm-script entry `css:harness` was a SECOND launcher for this same skill and was deleted with it on 2026-09-10',
    },
];

/**
 * `.rptc/` executables that are deliberately NOT instruments — one-shot probes
 * answering a question that is now answered, and migration scripts for work that
 * has shipped. Listed so a NEW parked script forces a decision rather than
 * joining them silently.
 *
 * Same shape as every other ledger here: it may shrink, and each row says why.
 */
export const NON_INSTRUMENT_SCRIPTS: Readonly<Record<string, string>> = {
    '.rptc/complete/datapack-simplification/mockups/flow/scenario.js':
        "the click-through prototype's scripted fake host for the Data Installer bundle; a mockup the owner clicks, not a check",
    '.rptc/complete/datapack-simplification/mockups/flow/scenario-integrations.js':
        "the click-through prototype's scripted fake host for the integrations bundle; a mockup the owner clicks, not a check",
    '.rptc/complete/datapack-simplification/mockups/flow/build-j1.js':
        'bundles the click-through prototype for the owner to open; a build step for a mockup, not a check',
    '.rptc/complete/datapack-simplification/mockups/flow/gen-decisions.mjs':
        "regenerates the prototype's decisions panel from prototype-feedback.md; a mockup's data step, not a check",
    '.rptc/complete/datapack-simplification/mockups/flow/gen-journeys.mjs':
        "regenerates journeys.md from the prototype's review steps (its --check only compares two plan files); not a check of the product",
    '.rptc/complete/datapack-simplification/mockups/flow/log-verdict.mjs':
        'writes one owner verdict into prototype-feedback.md during a walk; a record-keeping step, not a check',
    '.rptc/complete/datapack-simplification/mockups/flow/steps-loader.mjs':
        "loads the prototype's review steps for the two generators above; a helper, not a check",
    '.rptc/plans/datapack-store/step02-roundtrip.sh':
        "one-shot proof of the datapack store's step 02: a live round trip against a deployed scratch namespace",
    '.rptc/research/probe-config.mjs':
        'one-shot research probe; its question is answered in the writeup beside it',
    '.rptc/research/agent-activity-visibility/probe-server.mjs':
        'one-shot probe for AI-2c, which shipped',
    '.rptc/research/consent-in-the-chat/probe-elicit.mjs':
        'one-shot MCP elicitation probe; answered in AI-7',
    '.rptc/research/consent-in-the-chat/probe-capabilities.mjs':
        'one-shot MCP capability probe; answered in AI-7',
    '.rptc/plans/several-erps/rehearse-order-to-return.sh':
        'a manual live rehearsal of the order-to-return journey on Tailspin: it places, ' +
        'ships, returns and credits real orders, so it is run by a person before a showing, ' +
        'never on a schedule',
    '.rptc/complete/frontend-architecture-cleanup/update-imports.sh':
        'migration script for completed work',
    '.rptc/complete/frontend-architecture-cleanup/update-test-imports.sh':
        'migration script for completed work',
    '.rptc/complete/frontend-architecture-cleanup/usage-analyzer.sh':
        'migration script for completed work',
    '.rptc/plans/pattern-conformance-audit/harness/check-ledger.mjs':
        "the ADR-015 audit's done-gate. RETIRED from the sweep 2026-09-10: it proves a " +
        'ledger accounts for every unit AT THE TIME OF THE AUDIT, and PL-12 shipped on ' +
        '2026-08-29. Re-run against a tree 1,600 commits later it measures drift, not ' +
        'completeness — 66 of its rows named files that shipped work had since deleted, ' +
        'mostly the barrels PL-31 retired. A gate that fails forever on work going well ' +
        'is the crying-wolf pattern this repo has now paid for twice. Kept on disk as the ' +
        "audit's record, and runnable by hand if the audit is ever redone.",
    '.rptc/plans/pattern-conformance-audit/harness/denominators.sh':
        'helper invoked by the censuses, not a standalone instrument',
    '.rptc/plans/pattern-conformance-audit/harness/kinds.mjs':
        'shared classifier library imported by the censuses',
    '.rptc/plans/pattern-conformance-audit/harness/sample.mjs':
        'sampling helper for spot-checking a census',
    '.rptc/plans/evaluation-mode/battery/sweep.sh':
        'the AI battery entry point — named in the cut-release skill',
    '.rptc/plans/evaluation-mode/battery/run.mjs': 'battery internals, invoked by sweep.sh',
    '.rptc/plans/evaluation-mode/battery/score.mjs': 'battery internals',
    '.rptc/plans/evaluation-mode/battery/score.test.mjs': "the battery scorer's own tests",
    '.rptc/plans/evaluation-mode/battery/enumerate-tools.mjs': 'battery internals',
    '.rptc/plans/evaluation-mode/battery/tier2-harness.mjs': 'battery internals',
    '.rptc/plans/evaluation-mode/battery/verify-coverage.mjs': 'battery internals',
    '.rptc/plans/evaluation-mode/journeys/run-erp-roundtrip.sh':
        'a single named journey, run deliberately',
};

export const INSTRUMENTS: readonly Instrument[] = [
    ...PERIODIC,
    ...JUDGEMENT,
    ...MUTATION,
    ...NPM_CHECKS,
    ...AUTHORING,
    ...PROGRAM_INSTRUMENTS,
];

/** The periodic tier that `npm run sweep` can actually execute. */
/**
 * May `npm run sweep` run this unattended?
 *
 * Exported as a PREDICATE rather than folded into the filter below, so a test can
 * hand it a writer and watch it say no. The first version of this rule was tested
 * as `sweepable().filter(i => i.writes)` — empty by construction, a test that
 * could not fail. Flipping `classify` (a writer) to `periodic` passed every
 * check; only planting that mutation revealed it.
 */
export function isSweepable(i: Instrument): boolean {
    // A writer is EXCLUDED however it is otherwise classified. A sweep is
    // something you run without thinking about it; an instrument that rewrites an
    // audit ledger is not.
    return i.cadence === 'periodic' && i.runs !== null && !i.writes;
}

export function sweepable(): readonly Instrument[] {
    return INSTRUMENTS.filter(isSweepable);
}
