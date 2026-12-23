# Backlog — Future Work

Plans for features, fixes, and improvements that aren't active yet. Each file is a self-contained plan with the context, scope, and kickoff prompt needed to pick the work up later — possibly months later, possibly by a different agent.

This directory is the **single source of truth** for "what's next." If it belongs here it should not also live in TODO files, the CHANGELOG, or scattered code comments.

## Conventions

- **Shape**: a single file `<topic-slug>.md` for an idea, OR a directory `<topic-slug>/` for an already-structured RPTC plan that's paused (overview + step files).
- **Filename**: `<topic-slug>` or `YYYY-MM-DD-<topic>` — date prefix when the deferral date matters (e.g., the item was scoped during an audit and you want the snapshot date visible).
- **Required sections** (for single-file entries): Provenance · Goal/Scope · Execution plan · Constraints · Kickoff prompt.
- **Before filing, grep `.rptc/plans/` as well as this directory.** An active plan for
  the same work is the more likely home, and a backlog duplicate splits the record. On
  2026-08-07 an item was filed here for work `.rptc/complete/integrations-destination-control/`
  had covered since 2026-08-03, including the very question the session was answering.
- **Promotion**: when an item becomes active, move it to `.rptc/plans/<topic-slug>/`.
- **File it into a LAYER, not into "active".** The sections below (A–G) are a
  dependency map, not priority buckets — see "The through-line". A new item goes
  where it sits in the chain: does it ask whether the surface is good enough (A),
  find gaps (B), point the agent at what exists (C), show what happened (D),
  render it (E), build demo capability (F), or tidy the codebase (G)?
  **"Active front" was retired 2026-08-26** after it accumulated sixteen items
  with nothing in common but being un-started, which made the list unusable for
  choosing work — the exact failure this index exists to prevent.

## Lifecycle

**Status is the truth; the folder is storage.** Until 2026-08-26 the folder WAS
the state machine — `backlog/` → `plans/` → `complete/` — and with only three
states, everything real happened between them. Six of 27 items were carrying
"partly shipped / superseded / historical" banners because there was nowhere else
to put it.

An item's phase now lives in its `status:` frontmatter, and what has already
landed against it lives in its `## Shipped so far`. Moving a file is a filing
decision, not a statement about progress. The phases, the two enforced rules and
the reopen path are in the `backlog-item` skill.

### The old folder lifecycle (still how files are stored)

```
draft  →  ready  →  active  →  shipped/dropped
  │         │          │            │
  │         │          │            └─ move the file to .rptc/complete/ (archive;
  │         │          │               git history holds the full implementation record)
  │         │          └─ move to .rptc/plans/<topic-slug>/ (multi-step) OR
  │         │             promote in place when starting work
  │         └─ ready for execution; pick up any time
  └─ idea capture, may still change shape
```

> **Index last reconciled: 2026-08-23 evening** (FIFTH pass — end-of-day sweep after the
> largest single-day churn on record: 8 items closed, 2 releases cut. All 24 remaining
> backlog files verified open/indexed/nested; the mechanical scan is clean both directions.
> The PLANS tree got the actual moves: `data-installer` (all extension stages shipped;
> the service-side export blocker lives in the datapack-authoring-loop item) and
> `config-service-admin-grant` (steps 01–07 all shipped) → `complete/`; the beta.128-era
> `NEXT-SESSION.md` handoff deleted. `plans/` now holds exactly two live dirs:
> `ai-surface` (phase 6 open) and `bodea-template` (external steps pending).)
>
> Previous: **2026-08-23 morning** (FOURTH pass — the first FULL re-measure: every
> active item's central claim checked against the code by four parallel read-only agents,
> each claim paired with the command that would falsify it and a positive control on every
> absence). Score across 33 items measured: **10 fully current, 5 dead (archived same day:
> Model A seed, site-access tools, AI-surface phase 4, data-installer writes, Code Sync
> reference + the org-context residual entry), 12 partially dead (entries rewritten in
> place with dated re-measure notes), 6 current-with-stale-citations or gated.** The
> third pass's age rule held perfectly: everything filed on a re-measure day stayed true;
> the 2026-06→08 age band was again a coin flip. Two new lessons: (a) an item can die in
> NINE DAYS (site-access, filed 08-14, shipped by phase 4 before 08-23); (b) a proposal
> can be built AND reverted between reconciles, leaving the index advertising as "proposed"
> something the code now argues against (the install-click gate). The re-measure-before-
> pickup rule is not optional at ANY age.
>
> **Previous: 2026-08-13** (THIRD pass — a claim-validation pass; see below).
> The second pass verified in both directions with a control for each: 65 links, 0 dead;
> 38 items, every one reachable from a `####` entry or as a numbered slice inside one.
>
> ### The third pass checked whether the entries were TRUE, and five were not
>
> Structure and truth are different properties. The first two passes established that every
> link resolves and every item is reachable — and every one of those findings still holds.
> Neither pass asked whether the described defect still existed, so **five items were
> describing work that had already shipped**, one of them ranked first on a
> pick-your-next-task list minutes before it was checked.
>
> The 14 actionable items were validated against `src/` on 2026-08-13. Result: **5 shipped**
> (now archived — see "Archived 2026-08-13" below), **1 premise stale**
> (`legacy-soft-deprecation`: ~2.5 months out of date, re-scoped in place), **1 partly
> overtaken** (`third-party-tooling-visible-and-optional`), **6 confirmed accurate**, and
> **1 spot-checked only** (`appbuilder-deployable-model` — treat as unverified).
>
> **The predictor is age, not topic.** Everything filed 2026-08-13 measured true. Everything
> filed 2026-07-29 → 2026-08-11 was roughly a coin flip. The mechanism is simple and will
> recur: a fixing commit touches `src/` and `tests/`, never `.rptc/`, so nothing in the
> workflow makes the item's death visible. The hygiene scan cannot catch this — a shipped
> item's links resolve perfectly.
>
> **So before picking an item up, re-measure its central claim.** Two of the five had counts
> in them (`19 references`, `zero of 13 skills`); both took one command to disprove. And note
> the trap in the entry that read "verified 2026-08-13" — that was a re-assertion of the
> item's own text, not a re-measurement.
>
> **That rule has a known blind spot, stated here so it is not read as a clearance.** It is
> cheap only when you already know which command falsifies the claim. An item naming a SYMBOL
> (`stripSecretValues`, `legacyLookupKey`) or asserting a COUNT is one grep away. An item
> asserting a SHAPE — "X and Y are two implementations of the same thing", "nothing links A to
> B" — has no such command, and a stale one would survive this rule untouched. Every item
> caught so far has been a symbol or a count, which may say more about the detector than about
> the backlog.
>
> **Read that last sentence literally.** These are not three kinds of staleness; they are two
> kinds of staleness and one kind of *detectability*. A shape claim rotting is not a different
> failure — it is the same failure with no instrument pointed at it. So the honest state of
> this backlog is **"no evidence of shape rot"**, never "no shape rot", and from here those two
> look identical. That is the `|| echo "none"` ambiguity this repo keeps re-learning, applied
> to this very table.
>
> The reason there is no instrument is probably not laziness: a shape claim requires holding
> both shapes in mind at once, which is judgement rather than grep — the same reason
> `architecture-duplication-scan` is a guided review and not a scanner. So the detector for
> shape rot is **a person deciding to look, on a schedule**, which is the shape `dream` and
> `codebase-sweep` already have. Do not expect a hook to cover it.
>
> **And being well-written is not evidence of being current.** The most credible-looking of
> the five — precise `file:line` table, traced chain, quoted MCP description — is the one that
> later fooled a second session into building on it. Those signals record how carefully
> somebody checked *on the day they wrote it*. The `file:line` table is actively the worst of
> them: line numbers here have a half-life of about a day, so a precise citation reads as more
> reliable and is less.
>
> The first pass checked only that links resolve. That is half a reconcile, and it hid four
> things: three plan directories moved in from `plans/` with **no index entry at all**
> (`appbuilder-deployable-model`, `integrations-host-contract`,
> `per-integration-api-attribution` — filed then; `integrations-host-contract` has since been
> archived as shipped), `ai-surface-coverage` filed under **Live
> defects** because it was inserted against a convenient anchor rather than a correct one, and
> `hybrid-storefront-model` sitting under "In flight" while gated on a live B2B backend.
> A bulk path-rewrite had also produced `../backlog/…` links from files already inside
> `backlog/` — resolvable, so invisible to a dead-link check, and collapsed now.
>
> **Section A was renamed.** "In flight (active front)" is a contradiction in a backlog: by
> definition nothing here is in progress. It now says so.
>
> `.rptc/plans/` holds `data-installer` and this handoff's sibling. Five shipped plans were
> archived to `complete/` in the same pass and `mesh-staleness-scope` was dropped outright.
>
> Descriptions still drift between audits — when in doubt, trust the code and `git log`.

## Recently shipped (archived to `../complete/`)

Verified merged to `develop` and moved out of `.rptc/plans/` during the 2026-06-19 reconciliation. Listed here only as a pointer; git history holds the record.

- **Thin-layer storefront (ADR-006)** — code-patch engine v2, LKG-pinned create/reset, CitiSignal cutover to canonical; the two storefront forks are retired. (`6e511081`, `b2907616`, `840df341`, `04d16487`)
- **Content-copy completeness (ADR-010)** — follow document references so dropped content (e.g. `/customer/nav`) is copied; post-copy completeness audit. (`68165492`, `d5dc1383`, `dc993610`)
- **Adobe org-context self-heal** — `ensureOrgContext` + proactive mismatch detection + forced-switch recovery; in-app org picker removed. (merge `ff0fe022`) — see residual below.
- **IMS org-mismatch notification** — action-time org-context gate + Switch IMS Org feedback. (PR #51, `b1b50779`)
- **Unify mesh deploy pipeline** — dashboard deploy delegates to the shared deploy core. (PR #52, `39279076`, `1053a1b0`)
- **PDP reversible SKU encoding (ADR-007)** — Helix-safe `_HH` encoding for PDP URLs. (merge `2edcff21`)
- **Experience Workspace default authoring** — per-project authoring experience as a Configure setting. (merge `92101734`)
- **MCP affordance coverage** — all five agent-tool gaps closed 2026-07-11: `get_project_urls`, `deploy_mesh`, `deploy_integration`/`redeploy_integration`/`remove_integration`, `refresh_block_library`, and `export_project_settings` (write-a-file action; secrets to disk, not the response). ([`../complete/2026-07-11-mcp-affordance-coverage.md`](../complete/2026-07-11-mcp-affordance-coverage.md))
- **Wizard org-context follow-ups** — 2026-07-13. Shipped the real residual: `testDeveloperPermissions` now targets the token org via `withOrgContext` + a defensive project omit on auth cache-miss ([`../complete/2026-07-01-wizard-org-project-mispairing.md`](../complete/2026-07-01-wizard-org-project-mispairing.md)). The multi-org guard item was **closed as overtaken** — its premise contradicts the canonical single-reachable-org model ([`../complete/2026-07-01-wizard-multi-org-selection-guard.md`](../complete/2026-07-01-wizard-multi-org-selection-guard.md)).

- **parseJSON call-site audit** — 2026-08-21, closed same day with verdict NOT A SMELL: all 33 sites read; own-file reads all fall back with logs, the aio-CLI bucket is the most defensive code in the repo (routine failure forced defense long ago). Lessons recorded in the sweep: counts nominate, reading decides; drift hides where nothing ever visibly fails. Note: `parseJSON`'s optional guard parameter has zero users — future strict sites should use it. ([`../complete/2026-08-21-parsejson-call-sites-are-unchecked-casts.md`](../complete/2026-08-21-parsejson-call-sites-are-unchecked-casts.md))
- **Partial HandlerContext narrowing** — 2026-08-21, all seven sites same day. Every non-panel entry point that cast a few-field context to the full ~15-field `HandlerContext` traced; every callee now declares the fields it actually reads (`Pick<>`), so the casts are gone and a callee growing a new dependency breaks compilation instead of receiving `undefined`. The headlessHandlerContext prose claim became a measurement (zero non-optional-chained reads of the three absent fields; they were already optional, so its casts never needed to exist). No live gaps found. ([`../complete/2026-08-21-partial-handler-contexts-cast-to-full.md`](../complete/2026-08-21-partial-handler-contexts-cast-to-full.md))
- **Bundled-config contract validation** — 2026-08-21, both halves same day. Every `*.schema.json` now validates its sibling's REAL data (`config-contracts.test.ts`; the old suites only schema-checked demo-packages), and every config also validates against a schema GENERATED from the TS interface its load-site cast claims (`config-interface-contracts.test.ts`, ts-json-schema-generator) — so schema, interface and data can no longer diverge anywhere the shipped data exercises. Day-one catches: components.schema.json was unparseable JSON describing the pre-v3 format; prerequisites' install schema described three retired formats with an always-failing oneOf; `RawComponentDefinition`/`ServiceDefinition` required `id` fields no raw entry carries; two dead components.json sections (brands/stacks) and six dead fields deleted. ([`../complete/2026-08-21-bundled-config-json-is-cast-not-validated.md`](../complete/2026-08-21-bundled-config-json-is-cast-not-validated.md))
- **Webview payload typing** — 2026-08-20, all five steps plus step 0. Every `getInitialData` producer and its webview consumer now check against one declaration in `src/types/webviewPayloads.ts`; `BaseWebviewCommand<TInitialData>` is generic and the four `MessagePayload` casts are gone; the display-name brand crosses the boundary. Fixed on the way: the dashboard entry was the one tsx file tsc never checked (`index.ts` shadowed `index.tsx`; now `main.tsx`), which hid the dead `brandName` read that blanked the dashboard subtitle's package name, and the Configure entry never delivered `componentSecretFlags`. ([`../complete/2026-08-20-webview-payloads-are-typed-then-cast-away.md`](../complete/2026-08-20-webview-payloads-are-typed-then-cast-away.md))

Also resolved since last index (now archived to `../complete/`): **oversized test-file splits** (0 `max-lines` warnings — the rule skips blanks/comments, and the worst file counts 481 of 500), **regenerate-AI-files progress** (shipped as `aiRegenProgress` in `useDashboardStatus.ts`; the old note pointed at a `creationProgress` symbol in `features/ai/handlers/`, a path that has since moved to `features/dashboard/handlers/`), **logs-toggle → sidebar**, and **B2B feature-pack dropin delivery**. The **DaLive permission-log "typo"** was a false positive — deleted outright rather than archived, since there was never anything to do.

The `jest worker force-exit` warning (once wrongly listed here as resolved, then reopened) is now genuinely CLOSED — diagnosed 2026-08-23 as jest-worker's hardcoded 500ms deadline, not a leak; see the 2026-08 archive section.

---
## Active backlog

## Registry

<!-- GENERATED — do not hand-edit anything between the BEGIN/END markers below.
     Rebuild:  node .claude/skills/backlog-item/backlog.mjs sync
     Validate: node .claude/skills/backlog-item/backlog.mjs check
     Filing rules, the phases, and the write commands: the `backlog-item` skill. -->

Every open item, its kind, what it needs, its value and its phase. Detail lives in
each item's own file; what has already landed against an item is in its
`## Shipped so far`.

<!-- BEGIN GENERATED registry -->

### ai  (78)

| ID | Kind | Item | Needs | Value | Status |
|---|---|---|---|---|---|
| `AI-80` | feature | └ [Debug log search can match several words at once](2026-11-21-debug-log-search-several-words.md) | — | low | shipped |
| `AB-31` | feature | [Runtime debugging from the agent surface — the three gaps the ERP validation measured](2026-09-25-runtime-debugging-tools.md) | — | high | shipped |
| `AB-32` | fix | [read_runtime_activation cannot read the App Management installer's runs](2026-09-26-runtime-activation-read-fails-on-installer-runs.md) | — | med | shipped |
| `AB-70` | feature | [Ownership reconcile: adding or removing an ERP leaves no products behind](2026-10-09-erp-ownership-reconcile.md) | — | high | shipped |
| `AI-1` | epic | [Is the surface good enough for an agent to do the work?](epic-ai-surface-good-enough.md) | — | high | backlog |
| `AI-1a` | question | └ [AI-surface coverage: do the MCP tools, skills and agents empower an agent to USE the extension?](2026-08-16-mcp-surface-for-sc-design-work.md) | AI-1c | high | shipped |
| `AI-1b` | question | └ [104 tools, and agents reach 20 of them (measured 2026-08-25; 121 tools now)](2026-08-25-agents-barely-use-the-tool-surface.md) | AI-1c | high | shipped |
| `AI-1c` | feature | └ [The other half of suggestions: finding holes in OUR tools](2026-08-26-find-the-gaps-in-our-own-surface.md) | — | high | shipped |
| `AI-1d` | feature | └ [Journeys, not prompts, are what the battery should measure](2026-08-26-journeys-not-prompts-are-the-battery.md) | AI-1c | high | shipped |
| `AI-1e` | feature | └ [Agent round-trip optimisation — four measured candidates](2026-08-24-agent-round-trip-optimisation.md) | AI-1c | med | shipped |
| `AI-1f` | feature | └ [An open-ended design skill — for a pass that adds design skills, not for phase 5](2026-08-17-open-ended-design-skill.md) | — | low | superseded |
| `AI-1g` | fix | └ [The home AGENTS.md has two different contents, and which one you get is luck](2026-08-26-home-agents-md-flip-flops.md) | — | high | shipped |
| `AI-1h` | feature | └ [run_commerce_query — the agent finds the endpoint, then has to leave to use it](2026-08-26-run-commerce-query-tool.md) | — | med | shipped |
| `AI-1i` | fix | └ [The battery destroys its own baseline on every run](2026-08-26-battery-results-are-overwritten.md) | — | high | shipped |
| `AI-1j` | feature | └ [reload_window — the last manual step in the measure loop](2026-08-26-reload-window-mcp-tool.md) | — | high | shipped |
| `AI-1k` | feature | └ [The agent can query Commerce now, but has to discover the schema every time](2026-08-26-commerce-schema-guidance.md) | — | med | dropped |
| `AI-1l` | question | └ [Does a tool make the agent faster, or just move where it gets stuck?](2026-08-26-tools-must-not-narrow-what-works.md) | — | high | shipped |
| `AI-1m` | fix | └ [The storefront skills we mean to install have never installed, silently](2026-08-26-storefront-skills-never-install.md) | — | high | shipped |
| `AI-1n` | fix | └ [The battery measures a world that does not exist, and feeds itself](2026-08-26-battery-measures-a-world-that-does-not-exist.md) | — | high | shipped |
| `AI-1q` | feature | └ [Every tool and skill the modal promises gets a prompt that proves it](2026-08-27-full-surface-prompt-coverage.md) | — | high | shipped |
| `AI-1r` | question | └ [34% of the surface is "agent-relevant and uncovered" — is any of it real?](2026-08-29-agent-surface-gap-34-percent.md) | — | med | shipped |
| `AI-75` | feature | └ [An agent can look at the storefront it is changing, and judge the design](2026-10-20-agent-visual-design-feedback.md) | — | high | backlog |
| `AI-1o` | fix | [Every project gets the App Builder skills, including projects with no App Builder app](2026-08-26-pair-skills-to-project-shape.md) | — | high | shipped |
| `AI-1p` | feature | [Nothing checks that the AI bundle we ship is internally consistent](2026-08-26-ai-bundle-coherence-check.md) | — | high | shipped |
| `AI-81` | feature | └ [The prompt battery proves each project shape's tools, not just Edge Delivery on Cloud Service](2026-11-21-battery-proves-every-project-shape.md) | — | med | backlog |
| `AI-2` | epic | [Can you see what the agent is doing?](epic-ai-see-what-agent-does.md) | _parked by the owner (2026-10-03)_ | high | gated |
| `AI-2b` | epic | └ [Own the chat surface — render Claude Code's stream in our own UI](2026-08-24-own-the-chat-surface.md) | — | low | spiked |
| `AI-2c` | feature | └ [The agent activity record — a foundation, with a live view as its first use](2026-08-28-durable-agent-call-trace.md) | — | med | shipped |
| `AI-2d` | feature | └ [A call tag links the activity record to its debug-log lines](2026-08-28-call-id-links-trace-to-logs.md) | — | med | shipped |
| `AI-3` | epic | [Helping a producer write a better ask](epic-ai-better-ask.md) | _parked by the owner (2026-10-03)_ | med | gated |
| `AI-3a` | feature | └ [The Prompt Workbench is built and nobody has opened it](2026-08-26-prompt-workbench-is-built-not-verified.md) | — | high | superseded |
| `AI-3b` | feature | [Take the Prompt Workbench off develop and onto its own branch](2026-08-26-extract-prompt-workbench-from-develop.md) | — | high | shipped |
| `AI-4` | epic | [Getting into the chat at all](epic-ai-chat-access.md) | — | med | backlog |
| `AI-4a` | feature | └ [Engine-aware AI launch + detection + opt-in install (Claude wired, Codex placeholders)](claude-cli-detection-and-install/overview.md) | PR-1 | med | shipped |
| `AI-4b` | feature | └ [The Chat tile can only reach the MOST RECENT conversation](2026-08-25-resume-a-past-chat.md) | — | med | shipped |
| `AI-5` | fix | [delete_adobe_project hangs on the headless path](2026-08-27-delete-adobe-project-headless-hang.md) | — | med | shipped |
| `AI-6` | fix | [One agent deploy, three progress notifications](2026-08-27-agent-deploy-duplicate-progress-notifications.md) | — | med | shipped |
| `AI-7` | question | [Unattended teardown consent — how does a commissioned journey get to zero?](2026-08-28-unattended-teardown-consent.md) | — | med | shipped |
| `AI-8` | question | [Audit our context files against what the research actually says](2026-08-29-context-file-audit-against-evidence.md) | — | high | shipped |
| `AI-9` | question | [Should an agent's project delete also clean up the cloud, as a person's does?](2026-09-19-agent-project-delete-leaves-cloud.md) | — | med | shipped |
| `AI-10` | feature | [A demo-data authoring skill: an SC's agent builds and loads the demo data from a brief](2026-09-30-demo-data-authoring-skill-for-agents.md) | — | high | shipped |
| `AI-11` | feature | [Create project cannot set store scope for an added demo](2026-09-30-create-project-cannot-set-store-scope-for-an-added-demo.md) | — | med | shipped |
| `AI-12` | feature | [Demo Builder works with GitHub Copilot, and with Claude Code while it lasts](2026-09-16-copilot-first-agent-support.md) | _the owner's live check: one destructive call from the Copilot panel (or waive it)_ | high | gated |
| `AI-13` | fix | [The AI tools install and run on whatever Node is first on the PATH](2026-10-07-ai-tools-wrong-node.md) | — | med | shipped |
| `AI-14` | fix | [Agent-run project creation waited for the AEM Code Sync App and told nobody](2026-10-09-agent-creation-waits-for-code-sync-silently.md) | — | med | shipped |
| `AI-15` | fix | [A screen opened for one project acts on whichever project is current](2026-10-09-screens-act-on-the-current-project.md) | — | high | shipped |
| `AI-71` | fix | [An agent's project delete ignores the "deleteAll" setting](2026-10-10-agent-delete-ignores-delete-all-setting.md) | — | low | shipped |
| `AI-72` | fix | [The Commerce REST tools work on a project with no Adobe workspace](2026-10-16-commerce-rest-without-workspace.md) | — | med | shipped |
| `AI-73` | fix | [An agent's create_project never deletes an existing project, and cleans up when it fails](2026-10-16-create-project-name-guard.md) | — | high | shipped |
| `AI-74` | feature | [An agent can rebuild a project on a repository and site that already exist](2026-10-16-create-project-adopt-existing.md) | — | med | shipped |
| `AI-76` | fix | [An agent's write stops when the open project moved under it](2026-10-20-agent-write-stops-when-project-moved.md) | — | high | shipped |
| `AI-77` | fix | [The "ask" permission setting may not make Claude Code ask](2026-10-21-claude-ask-permission-may-not-ask.md) | — | med | built |
| `AI-78` | question | [Can long jobs use MCP tasks, so the agent's client waits instead of the AI?](2026-11-06-mcp-tasks-for-long-jobs.md) | — | med | backlog |
| `AI-79` | chore | [Triage untriaged agent coverage handlers](2026-11-16-triage-untriaged-agent-coverage-handlers.md) | — | med | shipped |
| `AI-82` | feature | [An agent can check whether a project without a storefront can be shared](2026-11-23-share-check-tool-for-projects-without-storefront.md) | — | med | backlog |
| `AI-83` | feature | [An agent can check a settings file's datapack before creating from it](2026-11-23-recorded-datapack-check-tool.md) | — | low | backlog |
| `AI-84` | fix | [Copilot chat in VS Code finds Demo Builder's tools in any window, with nothing to register](2026-11-24-copilot-chat-finds-demo-builder-in-any-window.md) | — | high | shipped |
| `AI-85` | fix | [The prompt library opens without a project, and prompts are not tied to one](2026-11-30-prompt-library-needs-no-project.md) | — | high | shipped |
| `AI-86` | fix | [Agents can name a project the way the wizard does, spaces included](2026-11-30-create-project-takes-a-display-name.md) | — | high | shipped |
| `AI-87` | fix | [An agent can see that the GitHub account is wrong, and switch it](2026-11-30-agent-can-switch-github-account.md) | — | high | shipped |
| `AI-88` | fix | [A failed create, delete or reset by an agent flashes "done" in the window](2026-12-03-agent-failed-answers-read-done.md) | — | med | shipped |
| `AI-89` | fix | [A confirmed agent call refused before it starts still flashes "done"](2026-12-03-agent-refusals-without-an-outcome.md) | — | low | shipped |
| `AI-90` | fix | [Three more agent refusals still flash "done"](2026-12-03-agent-updates-and-delete-refusals.md) | — | low | shipped |
| `AI-91` | fix | [Many more agent answers still flash "done" when nothing was done](2026-12-03-agent-answers-with-an-error-and-no-outcome.md) | — | low | shipped |
| `AI-92` | fix | [list_workspaces lists another Adobe project's workspaces, not the one just selected](2026-12-07-list-workspaces-ignores-selected-project.md) | — | high | shipped |
| `AI-93` | fix | [The issue report tool cuts off multi-paragraph fields](2026-12-07-issue-report-draft-truncates-fields.md) | — | med | shipped |
| `AI-94` | fix | [An agent's creation goes silent while it waits for the AEM Code Sync app](2026-12-07-agent-creation-silent-while-waiting-for-code-sync-app.md) | — | high | shipped |
| `AI-95` | chore | [create_project's tool file is twice the size limit](2026-12-07-create-project-tool-over-size-limit.md) | — | med | built |
| `AI-96` | fix | [Tool catalog cuts long descriptions](2026-12-08-tool-catalog-cuts-long-descriptions.md) | — | low | built |
| `AI-97` | fix | [create_project names one missing input at a time](2026-12-09-create-project-names-one-missing-field.md) | — | low | built |
| `AI-98` | chore | [The three files split out of create_project have no mutation score yet](2026-12-10-create-project-split-mutation-scores.md) | — | low | backlog |
| `AI-99` | fix | [A chat that auto-declines approval blocks every agent write](2026-12-10-chat-auto-decline-blocks-agent-writes.md) | — | high | built |
| `AI-100` | fix | [AGENTS.md writes a backslash into web addresses](2026-12-11-agents-md-addresses-escaped.md) | — | med | built |
| `AI-101` | fix | [An open Configure screen misses the agent's changes](2026-12-14-configure-screen-misses-agent-changes.md) | — | med | built |
| `AI-102` | fix | [The agent's custom library removal refuses the bare repository name](2026-12-14-remove-custom-library-takes-bare-repo-name.md) | — | low | built |
| `AI-103` | fix | [Agent consent messages are far too long](2026-12-14-agent-consent-messages-too-long.md) | — | med | backlog |
| `EDS-33` | fix | [A storefront teardown leaves its pages live when the DA.live content is already gone](2026-10-09-teardown-unpublish-lists-from-deleted-content.md) | — | high | shipped |
| `EDS-63` | fix | [The agent's `republish` does what the dashboard's Republish does](2026-10-23-agent-republish-matches-the-button.md) | — | med | shipped |

### eds  (129)

| ID | Kind | Item | Needs | Value | Status |
|---|---|---|---|---|---|
| `AB-28` | fix | [The republish inside an add, a deploy or a save asks for the DA.live sign-in, and says when the CDN did not take it](2026-09-24-inner-republish-asks-for-dalive-session.md) | — | high | shipped |
| `EDS-1` | epic | [Multi-site: storefront and backend data](2026-05-19-multisite-multilocale.md) | — | med | backlog |
| `EDS-2` | epic | [Plan — Hybrid storefront (Tier 2) + B2B-ready prerequisite & detection](hybrid-storefront-model/overview.md) | _a live login check: an individual buyer vs a company buyer_ | low | gated |
| `EDS-3` | feature | [EDS site-scraping capability for Demo Builder](2026-05-28-eds-site-scraping.md) | _the hand trial of Stardust's deploy on a Commerce storefront (owner 2026-11-19: build the skills in, do not rely on Mod Agent access)_ | med | gated |
| `EDS-4` | feature | [Rebuild BuildRight on the thin-layer model](2026-06-10-buildright-eds-disposition.md) | — | low | backlog |
| `EDS-5` | feature | [Block authoring has no oracle — the type scale exists and nothing points at it](2026-08-13-block-authoring-has-no-type-scale-oracle.md) | _field feedback — the next authored block, or the next 'fonts too small' report_ | med | gated |
| `EDS-6` | fix | [Bodea's shared catalogs assign identical categories — catalog-driven menus cannot be demoed](2026-08-17-bodea-shared-catalogs-are-undifferentiated.md) | _owner decision on which catalog-differentiation approach to take; the unattended re-measure is also blocked on a machine-scoped data-installer setting absent from the isolated dev-host profile_ | med | dropped |
| `EDS-7` | fix | [The two EDS service cards are one shell rendered twice](2026-08-25-eds-service-cards-are-one-shell.md) | — | low | shipped |
| `EDS-9` | feature | [DA.live sign-in has no command palette entry](2026-08-26-dalive-sign-in-from-command-palette.md) | — | med | shipped |
| `EDS-10` | feature | [Custom themes as savable entities](2026-08-28-custom-themes-as-savable-entities.md) | — | med | backlog |
| `EDS-11` | fix | [RETRACTED — HelixService's optional credentials are not the hazard I described](2026-08-28-helix-auth-variance-unmodeled.md) | — | low | dropped |
| `EDS-12` | fix | [Resetting the same EDS project does less from the dashboard than from the projects list](2026-09-02-two-reset-doors-differ.md) | — | med | shipped |
| `EDS-13` | epic | [Portable demos: share storefronts, move whole projects](2026-09-11-colleague-built-storefront.md) | — | high | backlog |
| `EDS-13a` | feature | └ ["Add a demo": build a project on a demo someone shared by link](2026-09-11-add-a-demo-import.md) | PL-56a | high | shipped |
| `EDS-13b` | feature | └ ["Share this demo": turn an existing project into a demo others can add](2026-09-11-share-a-demo-export.md) | EDS-13c | med | shipped |
| `EDS-13c` | chore | └ [The shareable-demo process, published: how to make a storefront addable](2026-09-11-shareable-demo-contract.md) | PL-56a | high | shipped |
| `EDS-13d` | feature | └ [A team catalog of shared demos](2026-09-11-team-demo-catalog.md) | EDS-13a, EDS-13b | low | backlog |
| `EDS-13e` | feature | └ [Share a headless demo](2026-09-11-share-a-headless-demo.md) | EDS-13b | low | superseded |
| `EDS-13f` | feature | └ [Shared demos carry their boilerplate, their patches and a way to stay fixed](2026-09-14-shared-demo-patches-and-provenance.md) | EDS-13a, EDS-13b | high | backlog |
| `EDS-13g` | feature | └ [A headless project keeps its code in a repository of the SC's own, as Edge Delivery does](2026-09-15-headless-storefront-repository.md) | — | med | backlog |
| `EDS-40` | fix | └ [A storefront copied from a colleague's demo loses the demo's label sheets](2026-10-12-added-demo-copy-drops-the-label-sheets.md) | — | med | built |
| `EDS-56` | feature | └ [A colleague's storefront gets the tested boilerplate updates too, when it qualifies](2026-10-20-colleague-storefront-tested-boilerplate-updates.md) | _the owner's live Apply onto a throwaway storefront (release row 1.18)_ | high | gated |
| `EDS-14` | fix | [Template update falls back to a full reset on conflict, overwriting the SC's own edits](2026-09-11-template-update-conflict-fallback-overwrites-edits.md) | — | med | shipped |
| `EDS-15` | fix | ["Cleanup DA.live sites" builds its DA.live calls on the Adobe token DA.live refuses](2026-09-13-dalive-cleanup-command-token.md) | — | low | shipped |
| `EDS-16` | fix | [The "no admin role" remedy sent people to a page that cannot grant anything](2026-09-14-site-access-remedy-dead-link.md) | — | high | shipped |
| `EDS-17` | feature | [A storefront can live in an organization's repository, not only the SC's own](2026-09-16-storefront-in-an-org-repository.md) | _the owner's four decisions (D1-D4 in the plan), then two live checks: adopt an empty org repo, and an SSO org refusal_ | high | gated |
| `EDS-18` | fix | [A created GitHub repository becomes the selected repository, and the Code Sync notice centres](2026-09-25-eds-created-repo-becomes-the-selection.md) | — | high | shipped |
| `EDS-19` | fix | [The Code Sync sub-step leaves the Storefront area; setup is the one place the App is asked about](2026-09-25-eds-code-sync-substep-removed.md) | — | high | shipped |
| `EDS-20` | fix | [Setup resumes when the install dialog detects AEM Code Sync, instead of demanding a Retry](2026-09-25-eds-setup-resumes-after-code-sync-install.md) | — | high | shipped |
| `EDS-21` | feature | [A project tile that opens AEM Assets](2026-09-30-aem-assets-project-tile.md) | — | med | shipped |
| `EDS-22` | feature | [Shared storefront: read access to the colleague's DA.live site is the missing piece](2026-09-30-shared-storefront-read-access-to-the-source-dalive-site.md) | _the owner's decisions on the sharer-side reader intake and the shared-catalog facts, then one live grant on a real org_ | high | gated |
| `EDS-23` | fix | [An inner code status 400 can mean "the App is not on this repository", and the check calls it installed](2026-09-30-eds-code-status-400-is-not-installed.md) | — | high | shipped |
| `EDS-24` | feature | [Category pages and the nav are generated from the Commerce category tree](2026-10-01-category-pages-and-nav-from-the-commerce-tree.md) | _the owner watching the first real run on Tailspin_ | high | shipped |
| `EDS-25` | question | [Should product pages use Adobe's prerender, and how?](2026-10-05-prerender-for-product-pages.md) | — | med | shipped |
| `EDS-26` | fix | [Reset and delete leave a storefront's product pages published](2026-10-05-product-pages-survive-reset.md) | — | med | shipped |
| `EDS-27` | feature | [New categories get their pages without a Republish](2026-10-05-new-categories-get-pages-automatically.md) | EDS-24 | med | dropped |
| `EDS-28` | fix | [Existing storefront gains a block library](2026-10-05-existing-storefront-gains-a-block-library.md) | — | high | shipped |
| `EDS-29` | fix | [Republish says "No publishable pages found" when the DA.live sign-in has expired](2026-10-05-republish-blames-content-for-an-expired-sign-in.md) | — | med | shipped |
| `EDS-30` | fix | [The sign-in status says DA.live is signed in when the sign-in has expired](2026-10-05-dalive-sign-in-status-says-yes-when-expired.md) | — | med | shipped |
| `EDS-31` | fix | ["Manage DA.live Sites" deletes a site's content and leaves its pages published](2026-10-05-manage-dalive-sites-leaves-pages-published.md) | — | low | shipped |
| `EDS-32` | question | [Sharing a storefront: should Site access also make someone a GitHub collaborator?](2026-10-07-share-storefront-github-collaborator.md) | — | med | dropped |
| `EDS-34` | fix | [Publish and cache purge give up on an expired session that preview recovers from](2026-10-09-publish-purge-403-reprompts.md) | — | med | shipped |
| `EDS-35` | fix | [The DA.live access token sat in plaintext globalState](2026-10-09-dalive-token-secretstorage.md) | — | med | shipped |
| `EDS-36` | fix | [A block library install put back block entries the SC had deleted](2026-10-09-block-library-respects-hand-deletions.md) | — | med | shipped |
| `EDS-37` | fix | [Storefront setup recorded its block libraries on the wrong project](2026-10-09-storefront-setup-records-block-libraries-on-the-open-project.md) | — | med | shipped |
| `EDS-38` | question | [Should a block library report success when its site-config registration failed?](2026-10-10-block-library-success-when-site-config-registration-fails.md) | — | low | shipped |
| `EDS-39` | feature | [Choose block libraries on Configure, not only in Edit](2026-10-12-block-libraries-on-configure.md) | _one run on a real storefront, and the owner's call on showing orphaned custom libraries_ | med | gated |
| `EDS-41` | fix | [The Site Access screen's loading spinner matches the rest of the extension](2026-10-13-site-access-loading-spinner.md) | _the owner's side-by-side look in the Extension Dev Host (or waive it)_ | low | gated |
| `EDS-42` | feature | [Edit switches a project's repository or site](2026-10-13-edit-switches-repository-or-site.md) | PL-75 | med | backlog |
| `EDS-43` | feature | [Save a block from a storefront as a reusable block library](2026-10-13-save-a-storefront-block-as-a-library.md) | — | med | backlog |
| `EDS-44` | fix | [Changing the store in Configure makes pages for the new catalog](2026-10-15-store-change-makes-pages-for-the-new-catalog.md) | — | med | shipped |
| `EDS-45` | fix | [The B2B template's 404 page renders blank](2026-10-15-b2b-template-404-page-renders-blank.md) | — | low | shipped |
| `EDS-46` | feature | [The store step warns about a website with no products](2026-10-15-store-step-warns-about-a-website-with-no-products.md) | — | low | shipped |
| `EDS-47` | feature | [Grant a B2B website's categories to its shared catalogs](2026-10-15-grant-categories-to-b2b-shared-catalogs.md) | — | med | backlog |
| `EDS-48` | fix | [Storefronts stopped receiving Adobe's boilerplate updates after 2026-08-28](2026-10-16-boilerplate-baseline-froze.md) | — | high | shipped |
| `EDS-49` | feature | [A storefront canary: check that the patched boilerplate still WORKS, not just that patches fit](2026-10-16-patch-behaviour-canary.md) | EDS-48 | high | shipped |
| `EDS-50` | fix | [Copied pages lose their own page settings (template, robots, cache-control)](2026-10-16-copy-drops-page-metadata.md) | — | med | shipped |
| `EDS-51` | fix | [Updates bring a storefront to the TESTED version, and keep Demo Builder's layer on it](2026-10-16-thin-layer-updates-tested-version.md) | — | high | shipped |
| `EDS-52` | fix | [The new-category offer reads the SAVED store, before it is published](2026-10-17-category-offer-after-store-switch.md) | — | med | shipped |
| `EDS-53` | fix | [CitiSignal's checkout label sheet will not preview on a copy](2026-10-18-citisignal-checkout-sheet-will-not-preview.md) | — | med | shipped |
| `EDS-54` | fix | [An expired DA.live sign-in during the access grant is logged and passed over](2026-10-19-dalive-grant-401-passed-over.md) | — | low | shipped |
| `EDS-55` | chore | [The storefront pipeline's warnings travel one route, not one each](2026-10-20-storefront-warnings-one-channel.md) | — | med | shipped |
| `EDS-57` | feature | [A storefront update that stops on a clash can be fixed with AI, from the builder](2026-10-21-update-clash-fix-with-ai.md) | _live runs of release rows 1.19 (the next real clash), 1.20 and 1.21_ | high | gated |
| `EDS-58` | question | [Does the Sync Storefront button earn its keep when no SC edits code?](2026-10-21-sync-storefront-earns-its-keep.md) | — | med | open |
| `EDS-59` | feature | [A storefront update can be undone from the builder](2026-10-21-undo-a-storefront-update.md) | — | med | backlog |
| `EDS-60` | question | [Does a storefront update work on a machine with no git name or email?](2026-10-22-storefront-update-without-git-identity.md) | — | med | open |
| `EDS-61` | feature | [Category pages through the same overlay as product pages](2026-10-22-category-pages-through-the-overlay.md) | — | high | backlog |
| `EDS-62` | fix | [A demo made before a storefront fix never gets it](2026-10-23-storefront-repairs-for-older-demos.md) | — | high | shipped |
| `EDS-64` | fix | [The Storefront Report is readable, and its fixes are offered honestly](2026-10-23-storefront-report-readable-and-fixes-honest.md) | — | med | shipped |
| `EDS-65` | fix | [A storefront delete goes on deleting while its pages are still live](2026-10-25-delete-stops-while-pages-stay-live.md) | — | high | shipped |
| `EDS-66` | fix | [A new storefront's template code reaches the site, or setup says it did not](2026-10-27-template-code-reaches-the-site.md) | — | med | shipped |
| `EDS-67` | fix | [Deleting a storefront leaves its code on aem.live](2026-10-28-delete-leaves-site-code.md) | — | low | shipped |
| `EDS-68` | fix | [The DA.live status still says signed in when IMS has cancelled the sign-in](2026-10-28-dalive-status-says-yes-for-a-cancelled-sign-in.md) | — | high | shipped |
| `EDS-69` | fix | [A storefront delete carries on when AEM refuses the sign-in](2026-10-28-delete-carries-on-when-aem-refuses-the-sign-in.md) | — | high | shipped |
| `EDS-70` | question | [Could one Adobe credential replace our separate DA.live and publishing sign-ins?](2026-11-03-eds-service-credential-question.md) | — | med | backlog |
| `EDS-71` | feature | [The DA.live block library without Universal Editor's `component-definition.json`](2026-11-08-block-library-without-universal-editor.md) | — | high | active |
| `EDS-72` | fix | [Importing a demo file gives the SC the project, not a template to build one from](2026-11-18-import-file-creates-the-project.md) | _the owner's live check: reset an imported project and see its own code come back_ | high | gated |
| `EDS-73` | fix | [Deleting a storefront leaves its AEM Configuration Service site behind](2026-11-18-delete-leaves-config-service-site.md) | — | med | shipped |
| `EDS-74` | fix | [Deleting a storefront leaves its publish key registered with the shared PDP action](2026-11-18-delete-leaves-publish-key-registration.md) | — | low | built |
| `EDS-75` | fix | [A created storefront's sitemap is the template's, unchanged](2026-11-18-created-site-keeps-template-sitemap.md) | — | med | shipped |
| `EDS-76` | fix | [Reset and creation record the storefront's state from what they published](2026-11-22-storefront-state-from-the-published-snapshot.md) | — | low | shipped |
| `EDS-78` | fix | [Bodea's Form block fails to load on every Bodea storefront](2026-11-24-bodea-form-block-fails-to-load.md) | — | high | shipped |
| `EDS-80` | fix | [Bodea's Circle Carousel hides its images](2026-11-24-bodea-circle-carousel-hides-images.md) | — | low | shipped |
| `EDS-81` | fix | [Four Bodea blocks carry wording authors cannot change](2026-11-24-bodea-blocks-with-fixed-wording.md) | — | low | shipped |
| `EDS-82` | fix | [Demo Team's Tabs shows inactive tab labels white on white](2026-11-24-demo-team-tabs-labels-white-on-white.md) | — | med | shipped |
| `EDS-83` | fix | [Demo Team's Table uses a colour the template never defines](2026-11-24-demo-team-table-undefined-colour.md) | — | low | shipped |
| `EDS-84` | fix | [Isle5's pop-up links throw an error](2026-11-24-isle5-modal-links-throw.md) | — | low | shipped |
| `EDS-85` | fix | [An agent cannot remove a custom block library, so a dead one blocks Apply Updates for good](2026-11-30-agents-cannot-remove-a-custom-block-library.md) | — | high | shipped |
| `EDS-86` | fix | [A repair that stops on an unexpected error doesn't say which admins were lost](2026-12-02-repair-that-throws-drops-lost-admins.md) | — | low | shipped |
| `EDS-87` | fix | [An AEM outage tells the SC to change their GitHub account](2026-12-03-aem-outage-blamed-on-github-sign-in.md) | — | low | shipped |
| `EDS-88` | fix | [An AEM answer with no code status reads as "no response"](2026-12-03-aem-answer-without-a-status.md) | — | low | shipped |
| `EDS-89` | fix | [Diagnostics says AEM can't be reached when it answered with something that is not JSON](2026-12-03-github-diagnostics-not-json.md) | — | low | shipped |
| `EDS-90` | fix | [Diagnostics says a Code Sync check should succeed when AEM says it won't](2026-12-03-diagnostics-healthy-whatever-aem-says.md) | — | low | shipped |
| `EDS-91` | fix | [A block library update never replaces a block the storefront already has](2026-12-03-library-update-never-replaces-a-changed-block.md) | — | high | shipped |
| `EDS-92` | fix | [Small older faults in Bodea's blocks](2026-12-03-bodea-block-leftovers.md) | — | low | shipped |
| `EDS-93` | fix | [Pop-up links do nothing on every B2B storefront](2026-12-03-b2b-template-pop-up-links-throw.md) | — | low | shipped |
| `EDS-94` | fix | [Bodea's home page and examples have no photos, and two heroes have dead buttons](2026-12-03-bodea-pages-without-their-photos.md) | — | med | shipped |
| `EDS-95` | fix | [A reset names lost site admins only in a progress line that moves on](2026-12-03-reset-says-lost-admins-only-in-passing.md) | — | low | shipped |
| `EDS-96` | fix | [A site configuration written on a retry forgets the admins the first try lost](2026-12-03-site-config-retry-forgets-lost-admins.md) | — | low | shipped |
| `EDS-110` | fix | [Bodea's home page is wider than the screen](2026-12-03-bodea-home-page-wider-than-screen.md) | — | med | shipped |
| `EDS-112` | fix | [Should an agent's confirmed update replace library blocks when the setting is Ask First?](2026-12-03-agent-library-update-waits-on-ask-first.md) | — | med | shipped |
| `EDS-113` | feature | [Should Apply Updates bring a brand's own files to an existing storefront?](2026-12-03-brand-files-never-updated.md) | — | med | shipped |
| `EDS-114` | fix | [Catalog menu: every category page 404s on one site](2026-12-07-catalog-menu-category-404.md) | — | med | shipped |
| `EDS-115` | fix | [A removed block stays in the DA.live palette for about a minute](2026-12-07-removed-block-stays-in-palette.md) | — | low | shipped |
| `EDS-116` | fix | [configure_project accepts a block library the storefront cannot take, and says nothing](2026-12-07-configure-project-accepts-wrong-block-library.md) | — | med | shipped |
| `EDS-117` | fix | [A cancelled creation can leave the AEM site entry, and nothing can remove it after](2026-12-07-cancel-leaves-aem-site-entry.md) | — | med | shipped |
| `EDS-118` | fix | [An agent cannot remove a catalog block library](2026-12-07-agent-cannot-remove-catalog-block-library.md) | — | med | shipped |
| `EDS-119` | fix | [Headless create skips a package's native block library](2026-12-07-headless-create-skips-native-block-library.md) | — | high | shipped |
| `EDS-120` | fix | [Headless create writes the template's store codes into config.json](2026-12-07-headless-create-template-store-codes.md) | — | high | shipped |
| `EDS-121` | fix | [The catalog menu block breaks a store with more than about 30 menu categories](2026-12-07-catalog-menu-root-field-limit.md) | — | med | shipped |
| `EDS-122` | fix | [A package's head.html script is blocked by the storefront's security policy](2026-12-07-brand-head-snippet-missing-nonce.md) | — | high | shipped |
| `EDS-123` | fix | [config.json's analytics section names the template store, not the project's](2026-12-07-config-json-analytics-names-template-store.md) | — | med | shipped |
| `EDS-124` | fix | [apply_updates says applied: 0 after it removed a block library](2026-12-07-apply-updates-does-not-count-block-library-removal.md) | — | med | shipped |
| `EDS-125` | fix | [The Bodea storefront home page is titled "Targeted Block"](2026-12-07-bodea-home-page-title-targeted-block.md) | — | med | shipped |
| `EDS-126` | fix | [A Bodea project's "Browse full catalog" link points at an app address](2026-12-08-bodea-project-catalog-link-app-url.md) | — | med | shipped |
| `EDS-127` | fix | [The patch target test's list of real targets is out of date](2026-12-08-patch-target-test-real-targets-stale.md) | — | low | shipped |
| `EDS-128` | fix | [Targeted-block fragments are not followed by the content copy](2026-12-08-targeted-block-fragments-not-followed.md) | — | low | built |
| `EDS-129` | fix | [Template update: say who GitHub refused, and check before starting](2026-12-09-template-update-push-refused-says-why.md) | — | med | built |
| `EDS-130` | fix | [An update that worked shows green; the local copy gets a quiet note](2026-12-09-update-local-copy-note-not-warning.md) | — | med | built |
| `EDS-131` | fix | [An agent's push brings the local copy up to GitHub first](2026-12-09-agent-push-repairs-local-copy-first.md) | EDS-130 | high | built |
| `EDS-132` | fix | [Bodea home page shows no hero banner](2026-12-10-bodea-home-hero-banners-hidden.md) | — | high | built |
| `EDS-133` | fix | [Config sync leaves the local copy behind GitHub](2026-12-14-config-sync-leaves-local-copy-behind.md) | — | high | built |
| `EDS-134` | fix | [Block tools hide a refused push](2026-12-14-block-tools-hide-a-refused-push.md) | — | med | built |
| `EDS-135` | fix | [New storefronts miss the product-image fix, and nothing says so](2026-12-14-assets-fix-skipped-on-new-storefronts.md) | — | high | backlog |
| `EDS-136` | fix | [A creation that ran twice forgets which blocks a library added, so the library can't be removed](2026-12-14-creation-retry-loses-library-blocks.md) | — | high | backlog |
| `EDS-137` | chore | ["Are these two the same GitHub repository?" is written in several places](2026-12-14-same-repository-check-written-five-times.md) | — | low | backlog |
| `EDS-138` | fix | [Inspector tagging is logged as applied but never committed when every block is already there](2026-12-15-inspector-tagging-skipped-when-blocks-present.md) | — | med | backlog |
| `EDS-139` | fix | [Other GitHub API writes still leave the local copy behind](2026-12-15-api-writes-leave-local-copy-behind.md) | EDS-133 | med | backlog |
| `PL-35` | fix | [The extractResetParams stand-in has drifted from the real function](2026-09-02-eds-reset-params-fake-drift.md) | — | med | shipped |

### app-builder  (145)

| ID | Kind | Item | Needs | Value | Status |
|---|---|---|---|---|---|
| `AB-1` | epic | [App Builder app family — attach a deployable app to a demo](epic-appbuilder-app-family.md) | — | med | backlog |
| `AB-1a` | feature | └ [App Builder app — package-bound apps (auto-attach to a demo template)](2026-06-17-appbuilder-app-package-bound.md) | AB-1 | low | gated |
| `AB-1b` | feature | └ [App Builder app — app-only / no-storefront project](2026-06-17-appbuilder-app-only-project.md) | AB-1 | low | planned |
| `AB-1c` | feature | └ [Promote a shell-built custom app to a GitHub repo](2026-07-13-promote-app-to-repo.md) | AB-1 | low | shipped |
| `AB-4` | feature | └ [Uninstall an App Management app before removing it](2026-08-27-app-management-uninstall-on-remove.md) | — | med | shipped |
| `AB-5` | feature | └ [Surface App Management install state to the dashboard and agents](2026-08-27-app-management-install-surface.md) | — | med | shipped |
| `AB-9` | feature | └ [ERP integration: the first pre-built integration in the catalog](2026-09-14-erp-integration-first-prebuilt.md) | _the owner's live acceptance (step-06-acceptance.md), or the owner's word that the Tailspin release-walk rows count_ | high | gated |
| `AB-1d` | feature | [Build Commerce integrations FROM the integration starter kit, not a blank shell](2026-08-26-scaffold-integrations-from-starter-kit.md) | — | med | shipped |
| `AB-2` | epic | [Move deliberately to a per-SC Adobe I/O project (Option 2)](per-sc-io-project.md) | — | med | spiked |
| `AB-3` | fix | [Integration add must fail on install error](2026-08-27-integration-add-must-fail-on-install-error.md) | — | med | shipped |
| `AB-6` | feature | [Event-provider lifecycle tooling — so eventing round-trips to zero](2026-08-28-event-provider-lifecycle-tooling.md) | — | high | shipped |
| `AB-7` | fix | [remove_integration reports success while leaving deployed code running](2026-08-28-remove-integration-leaves-runtime-deployed.md) | — | high | shipped |
| `AB-8` | question | [Where does event-provider management belong, and what does an SC do with it?](2026-09-09-event-provider-surface-design.md) | — | med | shipped |
| `AB-10` | feature | └ [An "ERP" section in Commerce Admin where a business user configures the integration](2026-09-16-erp-settings-in-commerce-admin.md) | — | med | superseded |
| `AB-11` | feature | └ [Explain the optional App Management listing, and warn that unassociating deletes settings](2026-09-17-app-management-associate-handoff.md) | — | low | shipped |
| `AB-12` | feature | └ [Removing an integration leaves it "Associated" in App Management](2026-09-17-app-management-teardown-order.md) | AB-11 | low | shipped |
| `AB-13` | feature | └ [An installed integration takes an update: new code, then Commerce brought to it](2026-09-17-integration-updates.md) | — | high | shipped |
| `AB-14` | question | └ [Where does an ERP price go when the project also has ACO?](2026-09-17-erp-pricing-to-aco.md) | PL-60 | low | gated |
| `AB-15` | fix | └ [Refuse an ERP integration that would collide with another project's](2026-09-17-erp-integration-conflicting-setups.md) | AB-23 | med | dropped |
| `AB-16` | feature | └ [One integration, several ERPs](2026-09-17-erp-integration-several-erps.md) | AB-23 | med | shipped |
| `AB-17` | question | └ [Should each system and integration get its own Adobe workspace?](2026-09-17-workspace-per-system.md) | — | high | shipped |
| `AB-18` | fix | └ [A Commerce product profile the SC is not a developer on locks them out of their own project](2026-09-17-accs-subscription-makes-project-read-only.md) | — | high | shipped |
| `AB-19` | feature | └ [Ask the ERP live whether it can ship this, and when](2026-09-18-live-availability-check.md) | — | med | shipped |
| `AB-20` | feature | └ [Ask the ERP live whether the account has the credit, as the order is placed](2026-09-18-live-credit-check.md) | — | med | shipped |
| `AB-23` | feature | └ [Every integration and system gets its own Adobe workspace](2026-09-20-workspace-per-integration.md) | — | high | shipped |
| `AB-25` | epic | └ [The two-way ERP integration, as the two business users experience it](2026-09-22-erp-two-way-experience.md) | — | med | superseded |
| `AB-26` | epic | └ [The ERP programme — every ERP slice, in one order, run by the loop](2026-09-24-erp-programme.md) | — | high | backlog |
| `AB-27` | fix | └ [The first add of an integration dies on a Console 504 that the second add gets past](2026-09-24-console-first-try-504-on-credential-read.md) | — | high | shipped |
| `AB-16a` | feature | └ [The integration signs in to each ERP with that ERP's own credential](2026-09-28-erp-per-erp-credentials.md) | — | high | shipped |
| `AB-16b` | fix | └ [Bodea carts fail intermittently with "Internal server error"](2026-09-28-erp-bodea-carts-fail.md) | — | high | shipped |
| `AB-16c` | feature | └ [Screens and agent tools that still assume one ERP](2026-09-28-erp-one-erp-surfaces.md) | — | med | shipped |
| `AB-16d` | feature | └ [Live proofs still owed on Bodea for several ERPs](2026-09-28-erp-live-proofs.md) | AB-16a | high | shipped |
| `AB-16e` | feature | └ [Returns across several ERPs](2026-09-28-erp-returns-across-erps.md) | — | med | shipped |
| `AB-16f` | feature | └ [Fresh start: delete Bodea, rebuild from the setup guide, walk the journeys](2026-09-28-erp-fresh-start-rehearsal.md) | AB-16a, AB-16d, AB-26z | high | superseded |
| `AB-16g` | fix | └ [Northwind's key map lost its company pairs](2026-09-28-erp-key-map-lost-pairs.md) | — | high | shipped |
| `AB-16h` | fix | └ [Integration paths that still reach only the first ERP](2026-09-28-erp-paths-first-erp-only.md) | AB-16a | high | shipped |
| `AB-16i` | fix | └ [Events from an added ERP never reach the integration](2026-09-28-erp-added-erp-events-undelivered.md) | — | high | shipped |
| `AB-16j` | feature | └ [An agent tool for an ERP's own settings (ownership, sales-org per website)](2026-09-29-erp-settings-agent-tool.md) | — | med | shipped |
| `AB-16k` | question | └ [Two Admin-page designs diverge: shipped tabs vs the §5b side-list prototype](2026-09-29-admin-page-design-divergence.md) | — | high | shipped |
| `AB-16l` | feature | └ [Commerce promotions reach the ERP's sales order](2026-09-28-erp-promotions-reach-erp.md) | — | med | shipped |
| `AB-16m` | question | └ [One shared catalog per priced company: does it scale to thousands?](2026-09-28-erp-shared-catalog-scale.md) | — | med | shipped |
| `AB-16n` | feature | └ [A reset returns the whole ERP story to zero, orders included](2026-09-28-erp-reset-closes-orders.md) | — | high | shipped |
| `AB-16o` | feature | └ [The integration has a name of its own, and Commerce's labels are neutral](2026-09-28-erp-integration-own-name.md) | — | high | shipped |
| `AB-16p` | feature | └ [The ERP sends the price it would charge, whatever set it](2026-09-28-erp-net-price-in-force.md) | — | high | shipped |
| `AB-16q` | feature | └ [The ERP's maintenance mode: take an ERP down on purpose, and bring it back](2026-09-28-erp-maintenance-mode.md) | — | high | shipped |
| `AB-48` | fix | └ [The key-map State lock is not exact, and its commit message says more than it does](2026-09-30-erp-key-map-lock-not-exact.md) | — | med | shipped |
| `AB-51` | feature | └ [An ERP's list id is named for the ERP, not `erp` or a component id](2026-09-30-erp-list-ids-named-for-the-erp.md) | — | med | shipped |
| `AB-52` | feature | └ [Bodea's demo data reflects the Tailspin picture: two brands, two ERPs, one cart](2026-09-30-tailspin-demo-data-two-brands-two-erps.md) | AB-51 | high | superseded |
| `AB-88` | fix | └ [Move stock offers only the warehouses the selected products' ERP holds](2026-11-21-move-stock-only-the-erps-warehouses.md) | — | med | shipped |
| `AB-89` | chore | └ [The several-ERPs plan describes the tabbed Admin page that shipped](2026-11-21-several-erps-plan-describes-shipped-admin-page.md) | — | low | shipped |
| `AB-91` | feature | └ [A buyer sees each brand's promised delivery date for lines that ship later](2026-11-21-buyer-sees-promised-delivery-date.md) | — | med | backlog |
| `AB-21` | feature | [An integration's settings live on its tile, not on Configure Project](2026-09-18-integration-settings-on-tile.md) | — | med | shipped |
| `AB-22` | feature | [Import a colleague's integration, and ask only for what it really needs](2026-09-18-import-colleague-integration.md) | AB-21 | med | backlog |
| `AB-24` | chore | [Stop creating a Stage workspace](2026-09-20-drop-the-stage-workspace.md) | — | med | shipped |
| `AB-26a` | feature | └ [Composite-entity research: what a buying organization (and seven others) is made of, record by record](2026-09-24-erp-composite-entities.md) | — | high | shipped |
| `AB-26aa` | feature | └ [ERP and integration screens: the readability pass](2026-11-22-erp-screens-readability.md) | _the owner's go to start the readability pass (waiting since 2026-09-28)_ | med | gated |
| `AB-26ab` | feature | └ [ERP admin page: what changed, real links, and ERP columns on Commerce's grids](2026-11-22-erp-admin-change-detail-and-grid-columns.md) | — | med | backlog |
| `AB-26b` | feature | └ [Commerce API inventory and validation — every call the programme needs, proven to exist, captured as fixtures](2026-09-24-erp-commerce-api-inventory.md) | — | high | shipped |
| `AB-26c` | feature | └ [Pair-in-a-box: the ERP in-process behind the integration, a fake Commerce in front (T-1)](2026-09-24-erp-pair-in-a-box.md) | AB-26b | high | shipped |
| `AB-26d` | feature | └ [Headless screen checks over the ERP preview (T-2)](2026-09-24-erp-headless-screen-checks.md) | — | med | shipped |
| `AB-26e` | feature | └ [Sync validation — every entity, both directions, proved (V)](2026-09-24-erp-sync-validation.md) | AB-26c | high | shipped |
| `AB-26f` | feature | └ [The credit hold reaches Commerce (hold / unhold), undone on reset](2026-09-24-erp-hold-to-commerce.md) | AB-26b | high | shipped |
| `AB-26g` | feature | └ [Changes made in Commerce Admin flow back to the ERP (shipment, invoice, cancel, hold)](2026-09-24-erp-commerce-side-changes.md) | AB-26b | high | shipped |
| `AB-26h` | feature | └ [Per-source stock changes reach the ERP, plus the small gaps (product delete, credit truth, currency)](2026-09-24-erp-per-source-stock.md) | AB-26b | med | shipped |
| `AB-26i` | feature | └ [Pricing conditions with validity, minimum quantity, value help and "why not"](2026-09-24-erp-pricing-conditions.md) | — | high | shipped |
| `AB-26j` | feature | └ [Business structure — sales organisation per website, prefix and ownership per pair, legal identity, warehouse names, the Organisation card](2026-09-24-erp-business-structure.md) | AB-26g, AB-26h | high | shipped |
| `AB-26k` | feature | └ [The product as a master record — available, open orders, sales status](2026-09-24-erp-product-master.md) | AB-26j | med | shipped |
| `AB-26l` | feature | └ [Home as a work list, rail counts, the journal naming documents, global search](2026-09-24-erp-home-and-search.md) | AB-26i | med | shipped |
| `AB-26m` | feature | └ [The entity map — the Commerce Admin page where the settings are the mapping](2026-09-24-erp-entity-map.md) | AB-26j, AB-26g | high | superseded |
| `AB-26n` | feature | └ [Screen redesign 1 — shell and navigation](2026-09-24-erp-ui-shell.md) | AB-26l | med | shipped |
| `AB-26o` | feature | └ [Screen redesign 2 — lists](2026-09-24-erp-ui-lists.md) | AB-26k | med | shipped |
| `AB-26p` | feature | └ [Screen redesign 3 — documents](2026-09-24-erp-ui-documents.md) | AB-26j, AB-26k | med | shipped |
| `AB-26q` | feature | └ [Screen redesign 4 — settings and journal](2026-09-24-erp-ui-settings-journal.md) | AB-26j | med | shipped |
| `AB-26r` | feature | └ [Credit memo and Repeat order — the way back from invoiced and cancelled](2026-09-24-erp-credit-memo.md) | AB-26g | med | shipped |
| `AB-26s` | feature | └ [Order to cash — the payment leg (incoming payment, open items, company balance)](2026-09-24-erp-payment-leg.md) | AB-26b, AB-26r | med | shipped |
| `AB-26t` | feature | └ [The routing integration — one Commerce order split across ERP pairs](2026-09-24-erp-routing-integration.md) | AB-16, AB-26j | high | superseded |
| `AB-26u` | feature | └ [The walk-through — what to look at in the ERP, what to look at in Commerce, and how each relates](2026-09-24-erp-walkthrough.md) | AB-26e, AB-26m, AB-26l | high | shipped |
| `AB-26v` | feature | └ [Reconciling partial invoices against one Commerce order — a customization opportunity](2026-09-24-erp-partial-invoice-reconciliation.md) | — | med | shipped |
| `AB-26w` | feature | └ [Business-user settings for the ERP pair — which behaviours a merchant chooses, and where](2026-09-25-erp-business-user-settings.md) | _a Commerce store that sends mail, or an Adobe source saying what the notify flag does_ | high | gated |
| `AB-26x` | feature | └ [Manual Commerce steps the pair depends on — are they required, and how does the SC learn?](2026-09-25-erp-manual-commerce-steps.md) | — | high | shipped |
| `AB-26y` | feature | └ [The mock ERP knows nothing about Commerce: filling at reset, running as if the ERP were the source](2026-09-25-erp-standard-features.md) | — | high | shipped |
| `AB-26z` | feature | └ [ERP contract prices live in each company's shared catalog, not in a cart webhook](2026-09-26-erp-contract-prices-in-shared-catalogs.md) | — | high | shipped |
| `AB-35` | fix | └ [The Commerce stock handler fails on a stock event with no product_id](2026-09-26-stock-event-without-product-id.md) | — | med | shipped |
| `AB-36` | fix | └ [The integration's Admin page lists no websites to set things for](2026-09-26-erp-admin-website-scope.md) | — | high | shipped |
| `AB-37` | question | └ [Four places the several-ERPs design and the ACCS docs disagree](2026-09-27-erp-accs-order-model-findings.md) | AB-16 | high | shipped |
| `AB-38` | feature | └ [A business user edits the integration's schedules](2026-09-28-erp-schedules-business-user.md) | AB-26z | med | shipped |
| `AB-40` | fix | └ [write_erp_rest with a body fails: the ERP action's own inputs leak into the body](2026-09-29-erp-write-rest-erp-id-leak.md) | — | high | shipped |
| `AB-41` | fix | └ [Company updates never reach the ERP: the company-saved event carries no id](2026-09-29-erp-company-event-no-id.md) | — | high | shipped |
| `AB-42` | question | └ [Should the ERP be seeded with price groups / price lists from Commerce's shared catalogs at setup?](2026-09-29-erp-seed-price-groups-from-shared-catalogs.md) | — | high | superseded |
| `AB-43` | fix | └ [ERP shipment never lands in Commerce for a non-default inventory source](2026-09-29-erp-shipment-source-not-applied.md) | — | high | shipped |
| `AB-44` | feature | └ [Seed the ERP with price groups and price lists from Commerce's shared catalogs](2026-09-30-erp-seed-price-groups-from-commerce.md) | — | high | shipped |
| `AB-45` | feature | └ [A Warehouses master-data screen in the ERP](2026-09-30-erp-warehouses-master-data-screen.md) | — | med | shipped |
| `AB-46` | fix | └ [A price condition scoped to one sales organization is published to every website](2026-09-30-erp-pricing-sales-org-published-everywhere.md) | — | high | shipped |
| `AB-47` | fix | └ [An ERP reset wipes the ERPs even when Commerce failed to close an order](2026-09-30-erp-reset-wipes-despite-failed-close.md) | — | med | shipped |
| `AB-49` | fix | └ [A shipment with no warehouse still fails when a product sits in several warehouses](2026-09-30-erp-shipment-warehouse-default-several.md) | — | med | shipped |
| `AB-54` | fix | └ [The ERP lookup fails on a SKU Commerce does not have](2026-10-02-erp-lookup-sku-missing-from-commerce.md) | — | low | shipped |
| `AB-55` | fix | └ [Every order on Tailspin is refused: the placement check outruns Commerce](2026-10-02-erp-placement-check-outruns-commerce.md) | — | high | shipped |
| `AB-56` | fix | └ [A split order is sent to its ERPs again on later saves](2026-10-02-erp-split-order-resent-on-later-saves.md) | — | med | shipped |
| `AB-57` | fix | └ [An ERP's own shipment, echoed back from Commerce, was refused and re-delivered for hours](2026-10-02-erp-shipment-echo-child-line.md) | — | high | shipped |
| `AB-58` | fix | └ [A removed alarm survives the deploy, and Demo Builder cannot see or delete it](2026-10-02-runtime-trigger-left-after-deploy.md) | — | low | shipped |
| `AB-59` | feature | └ [The ERP's Settings screen should be settings: a form an ERP user edits, not panels of text](2026-10-02-erp-settings-screen-is-a-form.md) | — | med | shipped |
| `AB-60` | question | └ [How fine-grained can events be, in each direction?](2026-10-02-event-payload-granularity.md) | — | med | open |
| `AB-61` | fix | └ [Reset ERPs stops when the integration's undo takes longer than 60 seconds](2026-10-02-erp-reset-outruns-sixty-seconds.md) | — | high | shipped |
| `AB-62` | fix | └ [A second ERP edit to a product can lose to the first edit's echo](2026-10-02-erp-edit-lost-to-its-own-echo.md) | — | med | shipped |
| `AB-63` | fix | └ [The ERP's on-hand stock does not drop when it posts a shipment](2026-10-02-erp-stock-does-not-drop-at-goods-issue.md) | — | med | shipped |
| `AB-64` | feature | └ [An ERP can own the products sold on named websites](2026-10-02-erp-owns-products-by-website.md) | — | med | shipped |
| `AB-65` | fix | └ [A stray dot after the first editable number in the ERP's Number Series table](2026-10-03-erp-number-series-stray-dot.md) | — | low | shipped |
| `AB-66` | fix | └ [A checkout invoice's event arriving late could tell an ERP to invoice an order it has not confirmed](2026-10-03-checkout-invoice-event-race.md) | — | med | shipped |
| `AB-92` | chore | └ [The ERP integration's Commerce event handlers are tested against captured real payloads](2026-11-21-erp-event-handlers-tested-on-captured-payloads.md) | — | med | backlog |
| `AB-29` | feature | [Commerce test data cleanup tools](2026-09-24-commerce-test-data-cleanup-tools.md) | — | med | shipped |
| `AB-30` | feature | [The ERP integration's Commerce Admin page uses the Commerce back-office design system](2026-09-24-erp-admin-page-commerce-design-system.md) | — | med | shipped |
| `AB-33` | fix | [Removing an integration reports Runtime packages left behind in a workspace it then deletes](2026-09-26-remove-integration-leaves-runtime-packages.md) | — | med | shipped |
| `AB-34` | fix | [add_integration's answer names the catalog entry, not the name the SC gave](2026-09-26-add-integration-answer-names-catalog-entry.md) | — | low | shipped |
| `AB-39` | question | [Loop branch labels use AB-16 sub-ids that are not their backlog items](2026-09-29-erp-branch-label-id-divergence.md) | — | low | shipped |
| `AB-90` | fix | └ [Redeploying the ERP integration updates its Commerce event fields on existing projects](2026-11-21-redeploy-updates-existing-event-subscriptions.md) | — | med | shipped |
| `AB-50` | chore | [Push the stranded docs commits; delete the two remote branches already on main](2026-09-30-erp-branches-housekeeping.md) | — | low | shipped |
| `AB-53` | epic | [Tailspin from nothing: wipe the Adobe I/O project, rebuild on Person B's storefront, one data model](2026-09-30-tailspin-from-nothing-fresh-project-person-b-storefront.md) | AB-51 | high | shipped |
| `AB-67` | fix | [An agent cannot name the first ERP when it adds the ERP integration](2026-10-04-add-integration-names-its-first-erp.md) | — | med | shipped |
| `AB-68` | feature | [Remember custom integration repos across projects](2026-10-06-remember-custom-integration-repos.md) | — | med | backlog |
| `AB-69` | fix | [One deployment per Adobe project](2026-10-08-one-deployment-per-adobe-project.md) | — | med | shipped |
| `AB-71` | fix | [An update whose deploy failed then says "already up to date"](2026-10-09-update-after-failed-deploy-says-up-to-date.md) | — | med | shipped |
| `AB-72` | fix | [ERP ownership: the ERP on "everything" is the catch-all](2026-10-09-erp-ownership-all-is-the-catch-all.md) | — | high | shipped |
| `AB-73` | feature | [Integrations in the extension update check](2026-10-09-integrations-in-the-extension-update-check.md) | — | med | shipped |
| `AB-74` | feature | [Assign products to an ERP, and put erp_owner in every attribute set](2026-10-09-erp-assign-products.md) | — | high | shipped |
| `AB-75` | feature | [Preview what every ERP will own before "Add another ERP"](2026-10-09-erp-add-preview.md) | — | med | shipped |
| `AB-76` | feature | [The ERP setup checklist follows each ERP's ownership mode](2026-10-09-erp-setup-checklist-follows-the-ownership-mode.md) | — | low | dropped |
| `AB-77` | feature | [Prepare this store: the ERP setup steps the extension can apply, not only check](2026-10-10-prepare-this-store-for-the-erp-integration.md) | — | high | shipped |
| `AB-78` | feature | [One Commerce instance runs one ERP integration](2026-10-15-second-erp-on-a-shared-commerce-backend.md) | — | med | shipped |
| `AB-79` | fix | [The mesh's "redeploy needed" flag only ever turns on](2026-10-17-mesh-stale-flag-never-clears.md) | — | low | shipped |
| `AB-80` | fix | [An add into a workspace it just made skips the leftover-code check](2026-10-17-add-skips-leftover-check-on-fresh-workspace.md) | — | low | shipped |
| `AB-81` | fix | [An order paid on account leaves the buyer short by its shipping](2026-10-22-erp-invoice-carries-no-shipping.md) | — | med | shipped |
| `AB-82` | feature | [One place for store setup](2026-10-26-one-place-for-store-setup.md) | — | med | backlog |
| `AB-83` | fix | [Undo leaves what changed since](2026-10-27-undo-leaves-what-changed-since.md) | — | med | shipped |
| `AB-84` | feature | [The integration catalog row lives outside the extension](2026-11-04-integration-catalog-row-outside-the-extension.md) | AB-85 | med | backlog |
| `AB-85` | fix | [Five generic paths treat every bound system as an ERP](2026-11-04-generic-paths-treat-every-system-as-an-erp.md) | — | high | shipped |
| `AB-86` | feature | [Bulk selection on the Integrations screen](2026-11-05-integrations-bulk-selection.md) | — | med | backlog |
| `AB-87` | fix | [Deleting a project leaves its mesh and App Builder integrations deployed](2026-11-18-delete-leaves-adobe-deployments.md) | — | med | shipped |
| `AB-93` | feature | [Updating an integration and its ERP drops the ERP's raw reason](2026-12-02-pair-update-drops-erp-raw-reason.md) | — | low | built |
| `AB-94` | question | [Does a renamed ERP integration show its new name in Commerce after a redeploy?](2026-12-03-renamed-integration-same-version.md) | — | low | backlog |
| `AB-95` | fix | [A project's ERP, integration and mesh keep getting updates after their repository is made again](2026-12-04-update-follows-a-recreated-repository.md) | — | high | shipped |
| `AB-96` | fix | [An ERP remembers every warehouse it ever received stock for, and a reset keeps it](2026-12-08-erp-keeps-warehouses-after-reset.md) | — | med | shipped |
| `AB-97` | fix | [An integration's undeploy runs without its folder](2026-12-08-integration-undeploy-without-its-folder.md) | — | high | shipped |
| `AB-98` | fix | [A removal reports success when the integration's code may be left in Adobe](2026-12-08-removal-reports-success-when-code-may-be-left.md) | — | high | shipped |
| `AB-99` | fix | [Mesh removal reports success when the mesh delete failed](2026-12-08-mesh-removal-ignores-a-failed-delete.md) | — | med | built |
| `PL-24` | feature | [Component updates cannot follow an environment-variable rename](2026-08-30-env-var-rename-migration.md) | — | med | shipped |

### data-installer  (44)

| ID | Kind | Item | Needs | Value | Status |
|---|---|---|---|---|---|
| `DI-1` | feature | [Datapack authoring loop — export, modify, publish-your-own via project skills](2026-08-23-datapack-authoring-loop.md) | _the owner's call: run the live round trip, or close it as done by the datapack store_ | med | gated |
| `DI-2` | feature | [Instance wipe option — remove as much data as the service allows](2026-08-22-instance-wipe-option.md) | — | med | backlog |
| `DI-4` | question | [Has the Data Installer superseded the ACO data ingestion tool?](2026-10-07-aco-ingestion-tool-vs-data-installer.md) | — | low | superseded |
| `DI-5` | feature | [Demo Builder installs datapacks itself, beside the service](2026-10-27-demo-builder-installs-datapacks.md) | — | high | shipped |
| `DI-6` | chore | [The Commerce secrets gathered for the Data Installer service are no longer needed](2026-10-28-datapack-credential-gathering-removed.md) | _the owner's live reset of an older project (Before finishing); the clean-up shipped in ee0a413a3_ | med | gated |
| `DI-7` | feature | [Datapack images: how a pack carries its product images](2026-10-30-datapack-images.md) | — | low | backlog |
| `DI-8` | feature | [`product_export`: the bulk product form Luma and Venia carry](2026-10-30-datapack-bulk-product-form.md) | — | med | shipped |
| `DI-9` | fix | [A pack links products to categories by url key, which two categories can share](2026-10-30-datapack-category-links-by-url-key.md) | — | med | built |
| `DI-10` | feature | [A colleague's shared pack should say who made it](2026-10-31-library-pack-owner-name.md) | — | low | backlog |
| `DI-11` | feature | [One Export motion for a datapack's copies](2026-11-05-datapack-one-export-motion.md) | — | low | backlog |
| `DI-12` | feature | [Datapack sources as adapters, and one setting for either or both](2026-11-05-datapack-sources-as-adapters.md) | — | med | backlog |
| `DI-13` | question | [The same pack in both stores, with different data: which one does an SC get?](2026-11-06-same-pack-in-both-stores.md) | — | med | open |
| `DI-14` | feature | [A reinstall misreads a pack that holds one thing in two forms](2026-11-06-datapack-reinstall-both-product-forms.md) | — | med | backlog |
| `DI-17` | feature | [Update's Review Records: what Commerce holds now, and what each changed record was](2026-11-17-update-review-records-now-and-was.md) | — | low | backlog |
| `DI-18` | feature | [Datapack installs: the smaller kinds through Commerce's bulk API](2026-11-22-datapack-bulk-for-the-small-kinds.md) | — | low | backlog |
| `DI-19` | fix | [Verify Installation's "3 of 56 products differ" gives the SC nothing to act on, and checks the wrong set](2026-11-24-datapack-verify-differ-says-nothing-actionable.md) | — | high | shipped |
| `DI-20` | fix | [Uninstall says "took everything back" while most of the pack's data stays in the store](2026-11-24-datapack-uninstall-leaves-adopted-records-silently.md) | — | high | shipped |
| `DI-21` | fix | [Clear Demo Data uninstalls the datapack, then refuses to clear: "Commerce changed since the list was made"](2026-11-24-clear-demo-data-refuses-after-its-own-uninstall.md) | — | high | shipped |
| `DI-22` | fix | [Bodea install stops at B2B Companies, and skips rows while still saying "Installed"](2026-11-24-bodea-install-skips-companies-groups-tier-prices.md) | — | high | shipped |
| `DI-23` | fix | ["Refused: the Data Installer is turned off" warns every time the Datapack Library opens](2026-11-24-data-installer-turned-off-warning-noise.md) | — | med | shipped |
| `DI-24` | fix | [Clear Demo Data leaves a datapack's company, and the SC's buyer in it](2026-11-30-clear-keeps-pack-containers.md) | — | high | shipped |
| `DI-25` | fix | [Uninstall leaves the datapack's containers behind for what the SC linked to them](2026-11-30-uninstall-asks-about-additions.md) | — | high | shipped |
| `DI-26` | fix | [A failed engine job shows its raw error text, ours and a library's alike](2026-11-30-engine-job-errors-plain.md) | — | med | shipped |
| `DI-27` | fix | [A failed creation install keeps its raw reason, and the dashboard shows it](2026-11-30-creation-install-failure-plain.md) | — | med | shipped |
| `DI-28` | feature | [The result window's outcome line is the data installer's last unmarked sentence](2026-12-01-result-window-outcome-plain.md) | — | med | shipped |
| `DI-29` | fix | [A copy to the Data Installer where every data type fails names no reason](2026-12-01-copy-all-failed-reasons.md) | — | med | shipped |
| `DI-30` | fix | [A copy to the Data Installer where nothing landed leaves an empty datapack behind](2026-12-03-failed-copy-leaves-empty-datapack.md) | — | low | shipped |
| `DI-31` | fix | [Add from File can leave an empty datapack in the Data Installer](2026-12-03-failed-load-leaves-empty-datapack.md) | — | low | shipped |
| `DI-32` | fix | [Datapacks hold yes/no attributes whose only option is the word "string"](2026-12-03-yes-no-attribute-named-string.md) | — | high | shipped |
| `DI-33` | fix | [A failed install's reason is squeezed to about one word per line](2026-12-03-failed-install-reason-one-word-per-line.md) | — | med | shipped |
| `DI-34` | fix | [A project's datapack install says the service holds no data when the Data Installer was never asked](2026-12-03-installer-off-reads-as-empty-datapack.md) | — | low | shipped |
| `DI-35` | fix | [Clear Demo Data lists an attribute as removed, leaves it, and says everything is done](2026-12-04-clear-lists-attribute-then-leaves-it.md) | — | high | shipped |
| `DI-36` | fix | [The preview before an install counts records the store already has as new, for B2B and customers](2026-12-04-preview-counts-what-store-has-as-new.md) | — | med | shipped |
| `DI-37` | fix | [Installing an unchanged B2B datapack again tries to delete its company admins](2026-12-04-reinstall-tries-to-delete-company-admins.md) | — | high | shipped |
| `DI-38` | fix | [Bodea from our library sells a 7,500 rack for 10 to its best customers](2026-12-04-bodea-percent-prices-as-amounts.md) | — | high | shipped |
| `DI-39` | fix | [After an uninstall that kept something, uninstalling again asks about changes the uninstall made](2026-12-04-second-uninstall-asks-about-its-own-changes.md) | — | high | shipped |
| `DI-40` | feature | [Uninstall offers to remove everything, and does it when the SC agrees](2026-12-04-uninstall-offers-to-remove-everything.md) | — | high | shipped |
| `DI-41` | fix | [Uninstall never offers to remove a company the SC put in the datapack's shared catalog](2026-12-09-uninstall-misses-added-company.md) | — | high | built |
| `DI-42` | fix | [A save still writes a shared category url key as the plain key (DI-9 not taking effect)](2026-12-09-save-writes-shared-category-key-plain.md) | — | med | built |
| `DI-43` | fix | [Uninstall keeps what the SC saved into their pack, as if the store had it before](2026-12-09-uninstall-keeps-what-a-save-took-in.md) | — | med | built |
| `DI-44` | feature | [Turn a client's product page into a datapack](2026-12-23-product-page-to-datapack.md) | — | med | backlog |
| `DI-15` | feature | └ [Several datapacks per project](2026-11-12-several-datapacks-per-project.md) | — | med | backlog |
| `DI-16` | question | └ [Will a multi-site datapack still install through the Data Installer service?](2026-11-15-multisite-datapacks-and-the-data-installer-service.md) | — | high | open |
| `DI-3` | question | └ [Spike: export a pack to the service through the item APIs, end to end](2026-09-11-spike-export-a-pack-through-the-item-apis.md) | — | low | superseded |

### prerequisites  (4)

| ID | Kind | Item | Needs | Value | Status |
|---|---|---|---|---|---|
| `PL-23` | feature | [Graph-based dependency system](2026-08-30-graph-based-dependencies.md) | — | low | dropped |
| `PL-36` | fix | [The third Node-version sort in installHandler is untested](2026-09-02-install-handler-target-version-sort.md) | — | med | shipped |
| `PR-1` | epic | [Reframe prerequisites: extension-wide tools vs project-shape requirements (Path A)](2026-06-11-prereqs-architecture-reframe.md) | — | low | backlog |
| `PR-1a` | feature | └ [Node versions in one place: one register, one resolver, one runner](2026-10-07-node-versions-in-one-place.md) | — | med | backlog |

### platform  (145)

| ID | Kind | Item | Needs | Value | Status |
|---|---|---|---|---|---|
| `EDS-8` | chore | [Files over the god-file threshold](eds-services-over-size-threshold.md) | — | high | active |
| `PL-56` | epic | └ [Project portability: export, import and copy carry the whole project](2026-09-11-project-portability.md) | — | high | backlog |
| `PL-1` | chore | [Manifest write-back migration — retire the legacy-format read layer](2026-08-24-manifest-write-back-migration.md) | — | med | shipped |
| `PL-2` | chore | [Regroup crowded service directories into subfolders — where measurement says so](2026-08-23-services-directory-regrouping.md) | — | low | shipped |
| `PL-120` | chore | └ [authentication/services is past its own size bar again](2026-11-21-authentication-services-past-its-bar.md) | — | low | shipped |
| `PL-3` | chore | [Monorepo Support with Independent Release Tracking - Implementation Plan](monorepo-independent-release-tracking/overview.md) | — | low | dropped |
| `PL-4` | chore | [Claude Code's storage grows ~4 GB a year, and nothing reports it](2026-08-25-claude-code-disk-footprint.md) | — | low | shipped |
| `PL-5` | feature | [Adobe sign-in has no command palette entry](2026-08-26-adobe-sign-in-from-command-palette.md) | — | med | shipped |
| `PL-6` | fix | [aio CLI tree staleness is invisible to version checks](2026-08-27-aio-cli-tree-staleness-invisible-to-version-checks.md) | — | med | shipped |
| `PL-7` | fix | [rptc-hygiene-scan check 5 parses zero active entries](2026-08-27-rptc-hygiene-scan-section5-broken.md) | — | low | shipped |
| `PL-8` | fix | [Dedup pass over the pre-boundary clones the sweeps filed](2026-08-27-dedup-pass-pre-boundary-clones.md) | — | med | shipped |
| `PL-9` | chore | └ [Tests-tree dedup — the census after the first-ever scan](2026-08-27-tests-tree-dedup-census.md) | — | med | shipped |
| `PL-10` | question | └ [Testing approach audit — do the tests need the same scan toolkit the code got?](2026-08-28-testing-approach-audit.md) | — | med | shipped |
| `PL-14` | chore | └ [ADR-016 enforcement tooling — the seven artifacts](2026-08-28-adr-016-enforcement-tooling.md) | — | high | shipped |
| `PL-15` | chore | └ [Run-noise burn-down to zero](2026-08-28-noise-burndown.md) | PL-14 | med | shipped |
| `PL-16` | fix | └ [Give StateManager and Project fixtures a shared builder, the way HandlerContext has one](2026-08-28-shared-test-builders.md) | — | high | shipped |
| `PL-22` | question | └ [93% was the ceiling, not the norm — mutation scores fall as async density rises](2026-08-30-mutation-score-beyond-confident-modules.md) | PL-9 | med | shipped |
| `PL-32` | chore | └ [Work the type-erasing casts in tests to zero](2026-08-31-type-erasing-casts.md) | — | med | shipped |
| `PL-46` | question | └ [Functional testing that drives the real VS Code, and where to stop](2026-09-06-functional-ui-testing-through-the-real-vs-code.md) | — | high | shipped |
| `PL-47` | feature | └ [One harness, more probes: themes, widths, and the accessibility gap](2026-09-06-deepen-the-webview-visual-baseline-themes-widths-accessibility.md) | — | high | shipped |
| `PL-48` | chore | └ [Read the most repetitive suites. Consolidation is the excuse, not the point.](2026-09-07-consolidate-over-covered-test-suites.md) | — | high | shipped |
| `PL-49` | chore | └ [635 tests catch nothing — find out WHY before deciding what goes](2026-09-07-tests-that-catch-nothing.md) | — | high | shipped |
| `PL-50` | question | └ [160 modules are measured against the suites that share their NAME, not the suites that run them](2026-09-08-modules-measured-by-filename-not-by-what-tests-them.md) | — | high | shipped |
| `PL-67` | fix | └ [Six enforcer suites cannot see a file git does not track](2026-10-03-sop-checks-blind-to-untracked-files.md) | — | med | shipped |
| `PL-12` | question | [Pattern-conformance audit — one architecture, or one per feature?](2026-08-28-pattern-conformance-audit.md) | — | med | shipped |
| `PL-121` | chore | └ [The Pattern B sendMessage ceiling rose; nothing brings it down](2026-11-21-pattern-b-ceiling-rising-again.md) | — | low | dropped |
| `PL-17` | question | [The architecture is written for the extension host only; the frontend has rules but no document](2026-08-28-adr015-webview-jurisdiction.md) | — | high | shipped |
| `PL-18` | feature | [ADR-017 §6 is stated but unenforced — the check that closes it](2026-08-29-adr017-stylesheet-bundle-check.md) | — | high | shipped |
| `PL-42` | fix | └ [Read the redundancy lists and delete what pins nothing — about half of every suite is a candidate](2026-09-04-redundant-test-read.md) | — | high | active |
| `PL-43` | fix | └ [651 assertions claim something is empty using a comparison that accepts an empty value instead](2026-09-04-lenient-equality-hides-empty-values.md) | — | high | shipped |
| `PL-45` | fix | └ [Tests named so the mirror convention misses them](2026-09-05-tests-named-so-the-mirror-convention-misses-them.md) | — | high | shipped |
| `PL-25` | chore | [Skill descriptions should trigger, not describe](skill-description-triggers.md) | — | med | dropped |
| `PL-28` | question | [Rules stated as law that no handbook, ADR or check backs](unratified-rules-register.md) | — | high | shipped |
| `PL-30` | epic | [The four-track program — enforceable conventions, in sequence](four-track-program.md) | — | high | shipped |
| `PL-11` | epic | └ [Test health and optimization](2026-08-28-test-health-epic.md) | — | med | shipped |
| `PL-13` | chore | └ [ADR-015 convergence — empty the exemption ledger](2026-08-28-adr-015-convergence.md) | — | high | shipped |
| `PL-19` | fix | └ [The sidebar is the only webview not using the shared client](2026-08-29-sidebar-converge-on-webview-client.md) | — | med | shipped |
| `PL-20` | fix | └ [19 classes a component asks for that nothing styles](2026-08-29-triage-classes-defined-nowhere.md) | — | med | shipped |
| `PL-21` | question | └ [CSS: understand it, then get a safety net, then rule on it — refactor last, if at all](2026-08-29-css-architecture-understand-before-refactor.md) | — | high | shipped |
| `PL-26` | feature | └ [A glossary, so the agent describes things back in our words](project-glossary.md) | — | med | shipped |
| `PL-27` | question | └ [Is any of our 37 skills doing a job a check should hold?](skills-vs-enforcement-layer.md) | — | low | shipped |
| `PL-29` | epic | └ [Track 2 — documentation synthesis, and every document enforced](doc-synthesis-track.md) | PL-11 | high | shipped |
| `PL-31` | chore | └ [Retire the 43 re-export index files, module by module](2026-08-31-core-barrels-are-not-curated.md) | — | med | shipped |
| `PL-33` | chore | └ [Every convention is enforced, or it stops being a convention](2026-08-31-every-convention-enforced.md) | — | high | shipped |
| `PL-34` | chore | └ [Every open finding from the 2026-09-01 toolchain day, in one list](2026-09-01-cast-and-builder-worklog.md) | — | high | shipped |
| `PL-54` | fix | └ [The nudge rules cover two file shapes; reinvention happens in more than two](2026-09-10-agent-nudge-coverage.md) | — | high | shipped |
| `PL-55` | chore | └ [Two architectural domains have no convention at all — one of them is a non-negotiable](2026-09-10-architecture-conventions-never-written.md) | — | high | shipped |
| `PL-57` | chore | └ [The component-extraction convention was enforced by nothing](2026-09-11-component-extraction-convention-unenforced.md) | — | med | shipped |
| `PL-58` | chore | └ [The never-compromise property with no convention — and a writer that may already bypass it](2026-09-11-user-edits-never-overwritten-no-convention.md) | — | high | shipped |
| `PL-112` | chore | └ [Tests ban `as any` and `as never` through eslint, and the zero-count ceiling test is deleted](2026-11-21-eslint-bans-erasing-casts-in-tests.md) | — | low | shipped |
| `PL-113` | chore | └ [Test code has no unneeded type assertions or object-to-string conversions](2026-11-21-type-aware-lint-residue-in-tests.md) | — | low | built |
| `PL-37` | chore | [The webview handshake's `stateVersion` is write-only](2026-09-02-webview-state-version-dead.md) | — | low | shipped |
| `PL-38` | chore | [Our two most-mocked modules are faked 122 different ways](2026-09-02-webviewclient-mock-divergence.md) | — | med | shipped |
| `PL-114` | chore | └ [Every hand-written vscode mock says why the shared one is not enough, or is deleted](2026-11-21-hand-written-vscode-mocks-say-why.md) | — | low | shipped |
| `PL-115` | chore | └ [WebviewClient suites use the shared double](2026-11-21-webviewclient-suites-use-shared-double.md) | — | low | shipped |
| `PL-39` | chore | [An item can be marked done while its own body says what is left](2026-09-02-finished-items-carrying-remainders.md) | — | med | shipped |
| `PL-40` | question | [Can the wizard's configuration warnings even fire, and does anyone need them?](2026-09-03-webview-warnings-reach-nobody.md) | — | med | shipped |
| `PL-41` | fix | [Three suites fail only under full-suite load, and it costs real pushes](2026-09-03-suites-that-fail-only-under-load.md) | — | med | shipped |
| `PL-44` | fix | └ [A lint probe planted inside tests/ races every suite that walks tests/](2026-09-05-lint-probe-races-every-tree-walker.md) | — | med | shipped |
| `PL-116` | fix | └ [One rule decides which test suites belong to a module, in every mutation script](2026-11-21-one-rule-for-a-modules-suites.md) | — | low | shipped |
| `PL-117` | chore | └ [agentsMdSections and useProjectSelectHandlers get mutation-baseline rows](2026-11-21-two-modules-get-mutation-rows.md) | — | low | built |
| `PL-51` | fix | [Test suites that rebuild a mock wall their family helper already owns](2026-09-08-suites-rebuilding-their-family-mock-wall.md) | — | med | shipped |
| `PL-52` | fix | [A hook-proof suite fails under full parallel load and refuses pushes](2026-09-08-hook-proof-suite-flakes-under-load.md) | — | med | shipped |
| `PL-53` | question | [351 of the god file's 647 classes appear in no source string — 254 rules deleted](2026-09-09-god-file-classes-nothing-uses.md) | — | med | shipped |
| `PL-56a` | feature | └ [The portable-project contract: one versioned file, and the storefront slice of it](2026-09-11-portable-project-contract.md) | — | high | shipped |
| `PL-56b` | chore | └ [Portability: delete what is already dead](2026-09-11-portability-delete-the-dead.md) | PL-56d | low | shipped |
| `PL-56c` | feature | └ [Export carries the whole project, and never a credential](2026-09-11-export-carries-the-project.md) | PL-56a | high | shipped |
| `PL-56d` | fix | └ [Import creates what the file says, re-proves sign-ins, and tells the SC what it did](2026-09-11-import-creates-what-the-file-says.md) | PL-56c | high | shipped |
| `PL-56e` | fix | └ [Copy and Edit read the same complete file, so neither can drop what the other keeps](2026-09-11-copy-and-edit-on-one-file.md) | PL-56c, PL-56d | med | shipped |
| `PL-56f` | feature | └ [Agent tools for import and copy](2026-09-11-portability-agent-tools.md) | PL-56d | med | shipped |
| `PL-56g` | chore | └ [A feature page for moving projects](2026-09-11-portability-docs.md) | PL-56d | low | shipped |
| `PL-56h` | feature | └ [An imported or copied project gets its own storefront and its own Adobe project, already named](2026-10-07-import-copy-gets-its-own-everything.md) | — | med | backlog |
| `PL-118` | feature | └ [Moving projects to a new machine asks for each backend's login once](2026-11-21-import-asks-each-backend-login-once.md) | — | med | backlog |
| `PL-119` | feature | └ [An imported project says what it brought in, what it still needs, and whether its datapack can install](2026-11-21-imported-project-says-what-it-brought.md) | — | med | backlog |
| `PL-59` | feature | [A long operation should say what it is doing, not just spin](2026-09-16-progress-surface-for-long-operations.md) | — | high | shipped |
| `PL-60` | feature | [Finish Adobe Commerce Optimizer (ACO) support](2026-09-17-aco-support.md) | — | high | backlog |
| `PL-61` | question | [What does a product profile per Commerce instance change for each SC?](2026-09-17-per-instance-commerce-profiles.md) | — | high | dropped |
| `PL-62` | feature | [Adding something is a card, everywhere](2026-09-21-add-is-a-card.md) | — | low | shipped |
| `PL-63` | fix | [The CSS baseline check refuses every push that MERGES a stylesheet change](2026-09-23-css-baseline-cannot-accept-a-merged-capture.md) | — | med | shipped |
| `PL-64` | fix | [Deleting a project leaves its secrets in SecretStorage](2026-10-02-project-delete-leaves-secrets.md) | — | med | shipped |
| `PL-65` | fix | [The wizard's two config warnings should reach the log channel](2026-10-03-wizard-warnings-to-log-channel.md) | — | low | shipped |
| `PL-66` | feature | [UI tests that drive more than one VS Code surface](2026-10-03-vscode-multi-surface-ui-tests.md) | — | low | shipped |
| `PL-68` | fix | ["Features do not import other features" says it is enforced by eslint; nothing enforces it](2026-10-08-features-import-features-unenforced.md) | — | med | shipped |
| `PL-69` | chore | [Every clone pair gets a verdict, and the 34 that are the same job get extracted](2026-10-08-every-clone-pair-gets-a-verdict.md) | — | med | shipped |
| `PL-70` | chore | [Mutation gaps after the stale row remeasure](2026-10-10-mutation-gaps-after-the-stale-row-remeasure.md) | _the overnight mutation re-measure, started by the owner; close it if it still reads 0_ | med | gated |
| `PL-71` | fix | [Widening a mutation measurement crashes when the module is imported everywhere](2026-10-10-mutation-widen-crashes-on-widely-imported-module.md) | — | low | shipped |
| `PL-72` | chore | [The result builders' failure-flag tests sit in a suite a mutation measurement cannot count](2026-10-10-mutation-suite-named-for-behaviour-hides-mcp-tool-result-tests.md) | — | low | built |
| `PL-73` | chore | [Review the tests the redundancy sweep found idle](2026-10-11-review-the-idle-test-leads.md) | — | low | backlog |
| `PL-74` | fix | [The jest-concurrent hook proof failed once under the full suite's load](2026-10-12-the-jest-concurrent-hook-proof-failed-once-under-load.md) | — | low | shipped |
| `PL-75` | feature | [Edit applies only what changed](2026-10-12-edit-applies-only-what-changed.md) | — | high | backlog |
| `PL-76` | fix | [Configure saves what changed, in one place, and tells the truth about it](2026-10-13-configure-is-solid.md) | _the owner's live check: release rows 2.9, 3.1, 3.2, 3.4 and 3.10-3.14_ | high | gated |
| `PL-77` | feature | [Edit switches a project's Adobe org](2026-10-13-edit-switches-adobe-org.md) | PL-75 | med | backlog |
| `PL-78` | feature | [Edit switches a project's Commerce backend](2026-10-13-edit-switches-backend.md) | PL-75 | med | backlog |
| `PL-79` | feature | [Edit switches a project's stack](2026-10-13-edit-switches-stack.md) | PL-75 | med | backlog |
| `PL-81` | epic | [Every choice the SC makes is asked in a modal, not a notification](2026-10-16-choices-in-modals-not-notifications.md) | — | med | backlog |
| `PL-80` | feature | └ [Check for Updates in a modal, with the updates already ticked](2026-10-16-update-picker-as-a-modal-with-updates-preselected.md) | — | med | shipped |
| `PL-82` | fix | [The projects list shows a project an agent is building, with an honest status](2026-10-16-projects-list-creating-status.md) | — | med | shipped |
| `PL-83` | fix | [The hooks resolve a shell edit's path against the wrong folder when the command starts with `cd`](2026-10-18-hook-shell-paths-ignore-cd.md) | — | low | shipped |
| `PL-84` | fix | [Signing in to Adobe again also signs the SC out of DA.live, and nobody says so](2026-10-28-forced-adobe-sign-in-signs-out-of-dalive.md) | — | high | shipped |
| `PL-85` | feature | [Dialogs: one design for content, size and motion](2026-10-31-dialog-design-system.md) | — | high | backlog |
| `PL-86` | fix | [The hook router's tests flake: old once-per-session markers survive and collide](2026-11-01-hook-router-tests-flake-on-stale-markers.md) | — | med | shipped |
| `PL-88` | feature | [A mesh is released and updated like the other components](2026-11-01-mesh-updates-like-other-components.md) | — | high | shipped |
| `PL-89` | feature | [Every component ships as a semantic-version release](2026-11-02-component-semantic-versions.md) | — | high | shipped |
| `PL-90` | fix | [Work through the dependency security alerts on the repositories we own](2026-11-02-dependency-security-alerts.md) | — | high | built |
| `PL-91` | question | [Should the other libraries live outside the extension, the way datapacks now do?](2026-11-04-libraries-outside-the-extension.md) | — | med | spiked |
| `PL-92` | question | [What plug-in contract lets an SC's own integration bring its extension behaviour?](2026-11-04-integration-plugin-mechanism.md) | — | med | open |
| `PL-93` | chore | [Colleague first names in tracked files](2026-11-04-colleague-names-in-tracked-files.md) | — | low | built |
| `PL-94` | chore | [Harden what we take from npm, and act on the advisories already in the tree](2026-11-06-npm-supply-chain-hardening.md) | — | high | backlog |
| `PL-95` | chore | [Before the next release cut: the two lapsed quality passes](2026-11-07-pre-cut-quality-passes.md) | _the next release cut (beta.153) — run just before `cut-release`, after the walk's last fix_ | high | shipped |
| `PL-96` | chore | [Dependabot's open alerts on the lockfile](2026-11-09-dependabot-vulnerabilities.md) | — | med | built |
| `PL-97` | chore | [Real store codes from local settings](2026-11-16-real-store-codes-from-local-settings.md) | — | low | backlog |
| `PL-98` | chore | [Batch question table shell](2026-11-16-batch-question-table-shell.md) | — | low | shipped |
| `PL-99` | chore | [Finished items still naming work](2026-11-16-finished-items-still-naming-work.md) | — | low | shipped |
| `PL-100` | fix | [A project name that starts with a number loses it, and nothing says why](2026-11-17-project-name-drops-leading-number.md) | — | low | built |
| `PL-101` | feature | [What a run left to finish: one list, each item with its fix](2026-11-17-what-a-run-left-to-finish.md) | _before the beta.153 cut (owner, 2026-11-17)_ | high | active |
| `PL-102` | fix | [Failure text a person reads, in plain words, everywhere outside the datapack windows](2026-11-17-plain-failure-wording-everywhere.md) | — | high | shipped |
| `PL-103` | chore | [One Adobe sign-in handler for a screen's Sign In button](2026-11-18-one-screen-sign-in-handler.md) | — | med | backlog |
| `PL-104` | chore | [Make the drifted doors of 13 user actions agree](2026-11-18-entry-point-drift-fixes.md) | — | high | shipped |
| `PL-105` | chore | [After beta.153 ships: clear out the owner's unused demo resources](2026-11-18-post-release-cloud-cleanup.md) | — | low | backlog |
| `PL-106` | feature | [Retry only when it can help; Fix with AI when it cannot, everywhere](2026-11-19-retry-only-when-it-can-help.md) | — | med | built |
| `PL-107` | fix | [Four periodic checks have no recorded run since at least October](2026-11-20-periodic-checks-unrun-since-october.md) | — | high | built |
| `PL-108` | feature | [Build the nine accepted reflect proposals that are Demo Builder's](2026-11-20-build-nine-accepted-reflect-proposals.md) | — | med | shipped |
| `PL-109` | fix | [The record scan should take a second or two](2026-11-20-hygiene-scan-in-two-seconds.md) | — | low | shipped |
| `PL-110` | fix | [Remove the router's pre-filter entries for the rules that moved to the plugin](2026-11-20-retire-router-rules-moved-to-plugin.md) | — | low | shipped |
| `PL-111` | chore | [Live checks and decisions the owner owes, from the 2026-11-21 reconciliation](2026-11-21-owner-checks-from-reconciliation.md) | — | med | backlog |
| `PL-122` | feature | [Demo Builder has a process map the pipeline checks](2026-11-21-demo-builder-process-map.md) | — | med | built |
| `PL-123` | feature | [Every screen is designed for the width the chat panel leaves](2026-11-30-layouts-for-chat-open-widths.md) | — | high | shipped |
| `PL-124` | feature | [Plain words everywhere: finish PL-102 in the safe order](2026-11-30-plain-words-completion.md) | — | high | shipped |
| `PL-125` | feature | [No Hand-Maintained Counts](2026-12-01-no-hand-maintained-counts.md) | — | med | shipped |
| `PL-126` | feature | [Teach the Hand-Count Scanner the Words It Misses](2026-12-01-hand-count-scanner-test-nouns.md) | PL-125 | med | shipped |
| `PL-127` | fix | [Move the testing tool's `tar` to a patched version](2026-12-02-tar-8-security-fixes.md) | — | med | shipped |
| `PL-128` | fix | [A failed Adobe project delete says too much, and names a workspace by its id](2026-12-02-failed-adobe-project-delete-words.md) | — | low | shipped |
| `PL-129` | fix | [Two wizard failures show the SC nothing](2026-12-03-wizard-failures-nobody-sees.md) | — | med | shipped |
| `PL-130` | fix | [A failed prerequisite install leaves Install and Recheck switched off](2026-12-03-failed-install-locks-recheck.md) | — | med | shipped |
| `PL-131` | fix | [The log still says an Adobe project "was not deleted" when nobody knows](2026-12-03-adobe-project-delete-log-line.md) | — | low | shipped |
| `PL-132` | fix | [Install on a tool that is already there leaves its row reading "Installing"](2026-12-03-install-nothing-left-row-waits.md) | — | low | shipped |
| `PL-133` | chore | [Walk the beta.154 release tests](2026-12-04-walk-beta-154.md) | — | high | shipped |
| `PL-134` | fix | [Mutation ledger reasons that name another line by number go stale](2026-12-07-mutation-ledger-reasons-cite-line-numbers.md) | — | low | shipped |
| `PL-135` | fix | [A mutation ledger entry can point at the wrong copy of a repeated line](2026-12-07-mutation-ledger-anchor-matches-twin-line.md) | — | low | shipped |
| `PL-136` | fix | [The Headless + ACCS stack can be picked by no demo package](2026-12-09-headless-accs-stack-unreachable.md) | — | low | dropped |
| `PL-137` | fix | [A tracked package.json.backup still lists removed scripts](2026-12-11-package-json-backup-left-tracked.md) | — | low | built |
| `PL-138` | fix | [The ledger tool turns a progress row's key into a bare number](2026-12-11-ledger-move-bare-number-progress-key.md) | — | low | backlog |
| `PL-139` | feature | [A failed integration card offers Retry whether or not it can help](2026-12-11-integration-card-retry-only-when-it-can-help.md) | PL-106 | med | built |
| `PL-140` | fix | [The Updates window's Apply count includes ticked rows out of view](2026-12-14-updates-apply-counts-rows-out-of-view.md) | — | med | built |
| `PL-141` | fix | [Two quick_check runs can start jest at the same moment](2026-12-16-quick-check-jest-start-race.md) | — | low | backlog |

<!-- END GENERATED registry -->

## The through-line — read this before picking anything

**Re-mapped 2026-08-26**, after the owner named the chain out loud:

> *"What I want to do to unblock other backlog items as a developer of the tool
> is to confirm that the Demo Builder MCP is as robust as possible. That's why I
> wanted the tool trace to uncover gaps where we might need new tools or new
> skills to point the LLM in which direction to use the tools we have, or agents
> or hooks or whatever. Then that grew into a prompt workbench. Then that grew
> into a brand new chat surface."*

Everything below used to sit in one undifferentiated "Active front" of sixteen
items. It is really **one goal with four layers of means**, and the layers depend
on each other:

```
   GOAL   Can an agent actually BUILD a demo with our surface?          [A]
            |  the thing that unblocks the rest of the roadmap
            |
   +--------+----------------------------------------------------+
   |                                                             |
  (1) EVIDENCE - where is it weak?                        [B]    |
      tool traces . what agents did INSTEAD . coverage           |
            |  findings feed (2)                                 |
            v                                                    |
  (2) GUIDANCE - does the agent know what we have?        [C]    |
      new tools . skills . hooks . fewer round trips             |
            |                                                    |
            v                                                    |
  (3) VISIBILITY - can anyone SEE what it did?            [D] <--+
      the Activity view . the prompt workbench
            |  needs somewhere to render
            v
  (4) SURFACE - where does that get drawn?                [E]
      companion panel (cheap) . own the chat (spiked 2026-08-26)
```

**The warning this map exists to give:** the chain grew AWAY from the goal.
Section E is three steps removed from "is my MCP good enough" and has absorbed
the most design effort; section B is one step removed and is still unbuilt.
**Effort should invert.**

Two sections sit outside the chain and should not be read as competing with it:
**F, demo capability** (what the product does for a customer) and **G, codebase
health**.

### Where the active work actually lives

Not all of this is backlog. Some is an ACTIVE PLAN, and items are not duplicated
into the backlog just to appear on this map:

| Layer | Active plan | Backlog |
|---|---|---|
| (1) Evidence | `.rptc/plans/evaluation-mode/measurement/` | B |
| (2) Guidance | — | C |
| (3) Visibility | `.rptc/plans/evaluation-mode/` (step 11) | D |
| (4) Surface | `.rptc/plans/own-the-chat-surface/` (spike RUN 2026-08-26) | E |

### The layers, and what sits in each

*The prose that used to live here repeated each item's own summary in a second
place — 26 blocks, ~69KB, written independently of the files they described and
therefore drifting from them. Those summaries moved into the items themselves
(`## Index hook` in each file) on 2026-08-26. What stays here is the reasoning
the table cannot hold: why the layers are ordered this way.*

- **A — the question everything else serves.** Is the agent surface good enough
  for real work? Not tasks; the two standing questions that make the rest worth
  doing.
- **B — evidence.** How we learn where the surface is weak instead of guessing.
  One step from the goal, and the least built layer here.
- **C — guidance.** Most gaps are not missing capability; they are capability the
  agent never finds. The 2026-08-25 measurement is the evidence: the generated
  bundle NAMES 15 of 105 tools, and the tools it names are the ones that get used.
- **D — visibility.** Seeing what the agent did. Active plan:
  `.rptc/plans/evaluation-mode/` step 11.
- **E — the surface it renders on.** Three steps from the goal. The spike RAN on
  2026-08-26 and found it more feasible than assumed — which is why this carries a
  warning rather than a green light. Read
  `.rptc/research/own-the-chat-surface/spike.md` before arguing either way.
- **F — demo capability.** Outside the agent chain. These do not wait on A–E, and
  A–E do not wait on them.
- **G — codebase health.** Maintenance. Run at a release cut, or when the file is
  already open.

<!-- BEGIN GENERATED layers -->

**A** — 3 items

- `AI-1a` [AI-surface coverage: do the MCP tools, skills and agents empower an agent to USE the extension?](2026-08-16-mcp-surface-for-sc-design-work.md) — shipped
- `AI-1b` [104 tools, and agents reach 20 of them (measured 2026-08-25; 121 tools now)](2026-08-25-agents-barely-use-the-tool-surface.md) — shipped
- `PL-22` [93% was the ceiling, not the norm — mutation scores fall as async density rises](2026-08-30-mutation-score-beyond-confident-modules.md) — shipped

**B** — 6 items

- `AI-1c` [The other half of suggestions: finding holes in OUR tools](2026-08-26-find-the-gaps-in-our-own-surface.md) — shipped
- `AI-1d` [Journeys, not prompts, are what the battery should measure](2026-08-26-journeys-not-prompts-are-the-battery.md) — shipped
- `AI-1i` [The battery destroys its own baseline on every run](2026-08-26-battery-results-are-overwritten.md) — shipped
- `AI-1j` [reload_window — the last manual step in the measure loop](2026-08-26-reload-window-mcp-tool.md) — shipped
- `AI-1n` [The battery measures a world that does not exist, and feeds itself](2026-08-26-battery-measures-a-world-that-does-not-exist.md) — shipped
- `AI-1r` [34% of the surface is "agent-relevant and uncovered" — is any of it real?](2026-08-29-agent-surface-gap-34-percent.md) — shipped

**C** — 8 items

- `AI-1e` [Agent round-trip optimisation — four measured candidates](2026-08-24-agent-round-trip-optimisation.md) — shipped
- `AI-1f` [An open-ended design skill — for a pass that adds design skills, not for phase 5](2026-08-17-open-ended-design-skill.md) — superseded
- `AI-1g` [The home AGENTS.md has two different contents, and which one you get is luck](2026-08-26-home-agents-md-flip-flops.md) — shipped
- `AI-1h` [run_commerce_query — the agent finds the endpoint, then has to leave to use it](2026-08-26-run-commerce-query-tool.md) — shipped
- `AI-1k` [The agent can query Commerce now, but has to discover the schema every time](2026-08-26-commerce-schema-guidance.md) — dropped
- `AI-1l` [Does a tool make the agent faster, or just move where it gets stuck?](2026-08-26-tools-must-not-narrow-what-works.md) — shipped
- `AI-1m` [The storefront skills we mean to install have never installed, silently](2026-08-26-storefront-skills-never-install.md) — shipped
- `EDS-5` [Block authoring has no oracle — the type scale exists and nothing points at it](2026-08-13-block-authoring-has-no-type-scale-oracle.md) — gated

**D** — 2 items

- `AI-3a` [The Prompt Workbench is built and nobody has opened it](2026-08-26-prompt-workbench-is-built-not-verified.md) — superseded
- `AI-4b` [The Chat tile can only reach the MOST RECENT conversation](2026-08-25-resume-a-past-chat.md) — shipped

**E** — 1 item

- `AI-2b` [Own the chat surface — render Claude Code's stream in our own UI](2026-08-24-own-the-chat-surface.md) — spiked

**F** — 10 items

- `AB-1c` [Promote a shell-built custom app to a GitHub repo](2026-07-13-promote-app-to-repo.md) — shipped
- `AB-2` [Move deliberately to a per-SC Adobe I/O project (Option 2)](per-sc-io-project.md) — spiked
- `AI-4a` [Engine-aware AI launch + detection + opt-in install (Claude wired, Codex placeholders)](claude-cli-detection-and-install/overview.md) — shipped
- `DI-1` [Datapack authoring loop — export, modify, publish-your-own via project skills](2026-08-23-datapack-authoring-loop.md) — gated
- `DI-2` [Instance wipe option — remove as much data as the service allows](2026-08-22-instance-wipe-option.md) — backlog
- `EDS-1` [Multi-site: storefront and backend data](2026-05-19-multisite-multilocale.md) — backlog
- `EDS-2` [Plan — Hybrid storefront (Tier 2) + B2B-ready prerequisite & detection](hybrid-storefront-model/overview.md) — gated
- `EDS-3` [EDS site-scraping capability for Demo Builder](2026-05-28-eds-site-scraping.md) — gated
- `EDS-4` [Rebuild BuildRight on the thin-layer model](2026-06-10-buildright-eds-disposition.md) — backlog
- `PR-1` [Reframe prerequisites: extension-wide tools vs project-shape requirements (Path A)](2026-06-11-prereqs-architecture-reframe.md) — backlog

**G** — 7 items

- `EDS-7` [The two EDS service cards are one shell rendered twice](2026-08-25-eds-service-cards-are-one-shell.md) — shipped
- `EDS-8` [Files over the god-file threshold](eds-services-over-size-threshold.md) — active
- `PL-1` [Manifest write-back migration — retire the legacy-format read layer](2026-08-24-manifest-write-back-migration.md) — shipped
- `PL-2` [Regroup crowded service directories into subfolders — where measurement says so](2026-08-23-services-directory-regrouping.md) — shipped
- `PL-3` [Monorepo Support with Independent Release Tracking - Implementation Plan](monorepo-independent-release-tracking/overview.md) — dropped
- `PL-4` [Claude Code's storage grows ~4 GB a year, and nothing reports it](2026-08-25-claude-code-disk-footprint.md) — shipped
- `PL-58` [The never-compromise property with no convention — and a writer that may already bypass it](2026-09-11-user-edits-never-overwritten-no-convention.md) — shipped

*508 item(s) sit outside the A–G chain.*

<!-- END GENERATED layers -->

## Recently shipped — 2026-08

- **Structural baseline + all five trim cycles** — 2026-08-24, measured then executed same day. Report `docs/research/2026-08-24-structural-baseline.md` (the "before" snapshot; re-measure with `scripts/measure-structure.mjs`). Executed: 25 dead barrels + 9 dead production files deleted; feature-level import cycles **15 → 1** (catalog config moved to `features/components`, runner-deps composition to `project-creation`, symbol moves to core; the ai↔dashboard survivor adjudicated LEAVE — MCP composition surface); the four longest functions extracted in place (545/368/218/213 → all under 300); the 177-`legacy`-mention sweep deleted the dead paste-token chain, fixed two false "Legacy field" comments, and retired the HandlerContext re-export shim. ([`../complete/2026-05-21-structural-baseline.md`](../complete/2026-05-21-structural-baseline.md))

#### Native consent for destructive MCP operations ([`../complete/2026-08-23-mcp-destructive-ops-native-consent.md`](../complete/2026-08-23-mcp-destructive-ops-native-consent.md))

All three legs shipped — visibility 2026-08-23 (`agentOperationNotifier`), traversability + consent 2026-08-24: a modal VS Code dialog now gates any agent call carrying `confirm: true` (the surface's own destructive marker), with `demoBuilder.ai.requireAgentConsent` (default on) as the headless escape hatch and a prose refusal on decline; `sign_in(dalive)` returns immediately with poll-`get_auth_status` instructions; AGENTS.md v20 front-loads auth checks. Design record: `.rptc/complete/mcp-agent-consent/overview.md`; docs: `mcp-server.md` §11.

- **Third-party AI tooling — visible, optional, coherently gated** — closed 2026-08-23, steps 3–7 in one slice (AI bundle v19): the `demoBuilder.ai.enableThirdPartyTools` opt-out lives INSIDE the shared gate predicate via an injected resolver (all four seams inherit it; dependent skills gate atomically), the AI Capabilities modal states WHY an absent skill is absent, the verifier pre-checks for a drivable browser on Chrome-less machines, npm's own output streams as install progress, and flipping the setting prompts an Apply Now that installs/removes across projects ([`../complete/2026-08-13-third-party-tooling-visible-and-optional.md`](../complete/2026-08-13-third-party-tooling-visible-and-optional.md))
- **Per-integration API attribution — step 07** — closed 2026-08-23, completing the campaign: the release gate was long satisfied (keyed reader shipped in beta.127, twelve releases prior), so the flat `additionalConsoleApis` write is retired at all four surfaces, its two helper functions died with their only callers, every read path keeps legacy tolerance forever, and the parity test is inverted to pin the ABSENCE of flat writes ([`../complete/per-integration-api-attribution/overview.md`](../complete/per-integration-api-attribution/overview.md))
- **Content patches have no drift gate** — closed 2026-08-23, same day it was filed, via shape 2: `patchMissTracker` counts consecutive non-applies per patch (apply resets; fail-open; headless callers count too), and at 3 misses the create/reset report escalates to "likely obsolete, retire it from the ledger" in both toast and logs — the toast is now a detector WITH memory ([`../complete/2026-08-23-content-patches-have-no-drift-gate.md`](../complete/2026-08-23-content-patches-have-no-drift-gate.md))
- **Webview channel typing** — converted to a standing rule 2026-08-23: "type the channel you touch, one per slice" is not finishable work and could never leave a backlog. The rule + slice discipline + worked examples now live in the `webview-command-handler` skill (loaded exactly when someone touches a channel); the cast-cluster leads stay in the archived item ([`../complete/2026-08-21-webview-push-channels-are-untyped.md`](../complete/2026-08-21-webview-push-channels-are-untyped.md))
- **`executeEdsPipeline` step-list rewrite** — closed 2026-08-23 exactly as designed: gating in PIPELINE_STEPS data, shared locals as an explicit context, per-step error semantics declared on the descriptors, complexity 27 → a loop (the eslint warning is gone; whole-repo lint now 0 warnings). Live-validated on all three consumer paths (refresh, reset, create) against real resources — and the first live run caught the beta.138 reset-breaking daLiveSite regression, vindicating the item's live-runs bar ([`../complete/2026-08-19-eds-pipeline-orchestrator-complexity.md`](../complete/2026-08-19-eds-pipeline-orchestrator-complexity.md))
- **Audit: project-level facts stored per-component** — closed 2026-08-23 via the item's own preferred fix (mechanism, not per-key). The one reachable write/read divergence post-reconcile was ORPHANED entries: component removal never deleted `componentConfigs[id]`, and configGenerator's sweep gives mesh entries override priority — so a removed mesh's stale `ADOBE_COMMERCE_URL` could outvote the backend's fresh value (the 2026-08-10 failure shape, open for all 11 non-scope keys). Removal now deletes the entry + `stripOrphanedComponentConfigs` sweeps existing manifests on load; none of the 11 keys needs per-key single-sourcing. ACO keys classified out of reach (no config surface walks addons/tools) ([`../complete/2026-08-11-project-level-facts-stored-per-component.md`](../complete/2026-08-11-project-level-facts-stored-per-component.md))
- **DX follow-through — verification pipeline + guidance freshness** — closed 2026-08-23, all four items shipped or found shipped: the secret-file guard BUILT as router rule `20-secret-files` (hard-stop; .env* + high-confidence secret content bound for the public repo; router now parses Write/Edit content; 10 RED-first pins); guidance freshness BUILT as a path-drift section in `doc-drift.sh` (continuous, deterministic existed-vs-illustrative split — first run found 25 real stale refs, 23 fixed same turn); gate evidence + fresh-context review found already shipped (gate's extracted-lines discipline + RPTC automatic verify); webpack devDeps shipped `c43d1bbe7` ([`../complete/2026-07-03-dx-verification-pipeline.md`](../complete/2026-07-03-dx-verification-pipeline.md))
- **PDP empty-data redirect to native /404 (warm path)** — closed 2026-08-23. The investigate-first gate resolved cheaply: `fetchProductData` returns null for an unknown SKU (pinned in the vendored bundle) and the boilerplate initializer holds that null right before mounting — the fix is a 3-line guard using the file's own `loadErrorPage()` (= the native-404 redirect this item decided). Shipped as code patch `pdp-empty-data-redirect` (b2b + citisignal-b2b ledgers, LKG-gate verified), wired into all 6 `codePatches` arrays, and proven live on the bodea demo: fake-SKU PDP published (RED: empty block), guard synced (GREEN: redirect to the native 404), throwaway page deleted ([`../complete/2026-06-09-pdp-graceful-empty-state.md`](../complete/2026-06-09-pdp-graceful-empty-state.md))
- **Decouple project from VS Code workspace folder** — closed 2026-08-23: the goal had already shipped via the always-root home model (in-place dashboard rendering off the persisted pointer; `shouldReHomeToRoot` re-homes stray project-anchored windows), and the item's acceptance criteria — removing the `.115` dual-listen MCP shim — executed after verifying nothing targets the secondary socket (every `.mcp.json` pins the root socket; cwd-derived proxies fall back to live-socket discovery). `secondarySocketPath`, `mcpSocketBindings`, four dual-listen tests, and their describe are gone; ADR-012 amended, mcp-server.md socket section rewritten. One deliberate deviation: `bindSocket()` stays a method (it since grew the rename + first-window-wins machinery) ([`../complete/2026-05-30-decouple-project-from-workspace.md`](../complete/2026-05-30-decouple-project-from-workspace.md))
- **Retire `legacyLookupKey` infrastructure** — closed 2026-08-23 under the user-decided Option A: repair now runs the storefront name migration BEFORE re-registering (same migration reset runs; a failed migration aborts the repair instead of repairing into the broken name), which made the legacy branch dead on every path — so `legacyLookupKey`, its params field, and `cleanUpLegacyRegistration` are deleted, `buildSiteConfigParams` is 4-arg, and the manifest's `daLiveSite` is stripped on load ONLY when it equals the repo name (an unequal value stays — it is the migration net's detection signal and the pointer to where the DA content lives; readers fall back to the repo name). Repair surfaces now say they can rename a DA site ([`../complete/2026-06-08-rename-existing-da-content-to-repo-name.md`](../complete/2026-06-08-rename-existing-da-content-to-repo-name.md))
- **App Builder deployable model — the unresolved gaps** — archived 2026-08-23 at user prompting ("I think this may be shipped?" — correct): the gap list predated execution and shipped nearly end to end (wizard picker + three front doors, dashboard integrations grid with per-id lifecycle, env-schema collection, secrets in SecretStorage, shell instancing), and the two claims this morning's re-measure left unmeasured were verified today — D2 Track A IS wired (mesh handlers → apiSubscriberClientAdapter) and step 09 happened (MeshErrorDialog gone). Remainders live in their own items: slice 3 (package binding, gated) and slice 5 (app-only projects) ([`../complete/appbuilder-deployable-model/overview.md`](../complete/appbuilder-deployable-model/overview.md))
- **EDS contract drift checker** — shipped 2026-08-23 as `npm run eds:drift`: the four already-bitten contracts pinned (Helix status two-level semantics, Config Service site entry keyed on the REPO + org roster, DA.live site-scope config, the aem.live percent-encoding rejection as a behavioural probe with an invalidating control), over a shared drift core extracted from the Data Installer checker (its 33 tests untouched). `--capture` bootstraps fixtures (first run pending — needs a real storefront's credentials; until then checks FAIL loudly by design); wired into `cut-release`'s advisory block with the not-a-CI-gate reasoning; the three ad-hoc `scripts/test-*` probes retired ([`../complete/2026-08-13-eds-contract-drift-checker.md`](../complete/2026-08-13-eds-contract-drift-checker.md))
- **Custom integration — language standard + model** — CLOSED 2026-08-23 with item 5, the last live piece: a demo rename now syncs the remote Adobe I/O project title (best-effort, PATCH of `{title}` only) — and ONLY when the remote title still matches the demo's old identity, so a user-selected shared Console project is never renamed by a demo rename ([`../complete/2026-07-15-custom-integration-language-and-model.md`](../complete/2026-07-15-custom-integration-language-and-model.md))
- **Legacy / soft-deprecation cleanup** — CLOSED 2026-08-23 with its last item: the `stalenessDetector.ts` service class (a pure delegation wrapper, zero production callers, only its own DI test instantiated it) deleted; the function surface is the one public surface, 222 mesh tests green untouched ([`../complete/2026-05-21-legacy-soft-deprecation.md`](../complete/2026-05-21-legacy-soft-deprecation.md))
- **AI surface coverage — phase 4** — found EXECUTED when re-measured 2026-08-23: every group (1–8) landed or was explicitly decided against in the plan's own annotations; the tool surface is 103 (57 direct + 46 descriptor rows), not the filed 58; the two example gaps (data-installer writes, prerequisites) are both closed. The backlog file predated execution and was never updated. **The other phases were verified and the whole program closed 2026-08-24** — phase 6 shipped the bundle's first PreToolUse hook (the aio-global guard) and, by design, zero agents; the annotated plan moved to [`../complete/ai-surface/`](../complete/ai-surface/overview.md) ([`../complete/ai-surface-coverage/overview.md`](../complete/ai-surface-coverage/overview.md))
- **Data Installer — MCP write tools** — found SHIPPED when re-measured 2026-08-23: 8 of the 9 named handlers are descriptor-row tools (`start_datapack_import`, `validate_datapack_import`, `reset_datapack`, `start_datapack_export`, + the four target/scope/status/export-list reads); `delete-datapack` and `async-process-status` stay deliberately withheld. One-line residue: `provision-accs-credentials` is still handler-only — expose or decline it next time this surface is touched ([`../complete/2026-08-16-data-installer-mcp-write-tools.md`](../complete/2026-08-16-data-installer-mcp-write-tools.md))
- **Code Sync detection limits** — archived 2026-08-23 as pure reference: its one proposal (gate Continue on the install-link click) was BUILT 2026-08-20 (`fcb39d19`) and deliberately REVERTED the same day (`5d9a0f10`, reasoning now in `repoSelectionInline.helpers.tsx` — a forced click on an unreliable inference bought friction, not safety); `siteUnknownReason.ts`, which the item cites as load-bearing, was deleted `547d159a`. The reference half (two-level status semantics, GitHub API dead ends) re-measured current and lives on in code docblocks ([`../complete/2026-08-19-code-sync-detection-limits.md`](../complete/2026-08-19-code-sync-detection-limits.md))
- **Adobe org-context — residual workstreams** — index entry retired 2026-08-23 after re-measure: facet B's concurrency risk was dissolved (per-invocation `withOrgContext` env targeting + `ResourceLocker.executeExclusive` wired through `commandExecutor`), the typed non-retryable `ORG_MISMATCH` shipped end-to-end (error code + `non_retryable: true` + the proxy refusing to retry it + AGENTS.md guidance), and the human org-picker was built and deliberately withdrawn (`babbc78f` → `1f8fa280`). The item file was already in `complete/`; only its live index entry survived it ([`../complete/2026-06-15-adobe-org-context-self-heal-consolidation.md`](../complete/2026-06-15-adobe-org-context-self-heal-consolidation.md))
- **MCP tools for Configuration Service site access** — found ALREADY SHIPPED when picked up 2026-08-23: AI-surface phase 4 (Group 6) delivered the whole scope in `siteTools.ts` — `get_site_access`, `set_site_admin` (grant/revoke merged, confirm-gated), `repair_site_configuration` — wired, tested (36), documented, in the bundle; every filed constraint honored, one deliberate deviation (unmasked emails, rationale in the module docstring). The item aged out in nine days without its death being visible — the index's re-measure-before-pickup rule caught the picker, not the filer ([`../complete/mcp-site-access-tools.md`](../complete/mcp-site-access-tools.md))
- **App Builder attach — Model A seed** — archived 2026-08-23 during a whole-backlog review: everything in the item is shipped, declined, or superseded. The seed's five "build new" gaps all exist on develop via the ADR-011 track (`deployAppComponent`, the keyed `appBuilderComponents` map, the dashboard integrations grid, per-integration package renaming, `getProvidedEnvVars`); Effort 1 shipped long ago; Effort 2 stays declined. Adjacent remainders live in their own items ([`../complete/2026-06-15-integration-service-cleanup-and-discovery-token.md`](../complete/2026-06-15-integration-service-cleanup-and-discovery-token.md))
- **Jest worker force-exit warning** — closed 2026-08-23, diagnosed to the mechanism. A live-handle audit of all 1130 suites found and fixed the only two real leaks: two `commerceStoreDiscovery` error-path tests under-mocked a `Promise.all` fan-out (calls 2–3 fell through the fetch spy to REAL fetches whose DNS+TLS handles lived for seconds), and `componentManager-install-git-clone`'s install-by-tag test hit the LIVE GitHub API (its 404 fell back to the configured tag, so it passed while touching the network). The residual warning is NOT a test leak: jest-worker's hardcoded 500ms end-of-run deadline racing twelve simultaneous worker teardowns — a SIGTERM dump on a warned run never even executed, proving the laggard's loop was blocked in teardown/GC, not idling on a handle. Machine-state-sensitive (~44% before and after); recurrence is not a regression unless the handle audit (recipe in `tests/README.md`) shows a leak ([`../complete/2026-06-09-jest-worker-force-exit.md`](../complete/2026-06-09-jest-worker-force-exit.md))
- **Catalog prewarm fails on a store view with no Catalog Service index** — closed 2026-08-23, all three decisions made. The ordering question was already answered in code (creation imports the datapack before prewarming, and the creation-time pipeline deliberately passes no project to the step-8 prewarm — the item’s premise went stale between filing and pickup). An unindexed scope is a supported state with a documented, non-self-serve remedy: Live Search's public Catalog data retention policy HIBERNATES an environment whose catalog stays empty 45 days (or a testing env unqueried 90), and syncing products does not by itself wake it (internal search-team corroboration, paraphrased) — the fix is an Adobe support request titled "Reactivate Live Search". The warn now carries that remedy, that runtime smart-404 covers every PDP regardless, and that Republish or Reset re-runs prewarming (Republish gained prewarm the same day — decided and implemented in the shared republish spine, so the dashboard button and MCP sync_content both retry it); branch-discriminated from generic failures, both pinned by test. No products(skus:) fallback ([`../complete/2026-08-18-prewarm-enumeration-needs-an-indexed-scope.md`](../complete/2026-08-18-prewarm-enumeration-needs-an-indexed-scope.md))
- **Placeholder sheets: does anything need them?** — answered and fixed 2026-08-23: the reset-time code fetch (`fetchPlaceholderFiles`) and its 16-path `placeholderSheets` inventory are DELETED. Closed by a dominance argument, every link verified: the DA.live copy's full-tree walk carries authored sheets (they are `.xlsx` on DA.live; verified live on isle5), so a source with sheets needs no fetch and a source without has nothing to fetch — while the fetch targeted the template's live site, dead for b2b (17 silent 404s per reset) and content-shadowing where alive. Content owns labels; dropins' compiled-in English defaults cover the rest. Docs synced (`eds-content-separation.md` rewritten around creating-vs-copying; ADR-008 amended); a stale ledger shipping the retired field is ignored leniently, pinned by test. Same-day follow-up: the console 404s themselves silenced via static one-row sentinel stubs (`placeholderStubs.ts`, wired into creation + reset; empty sheets would still warn — the fetch code checks `data.length`; real DA sheets shadow the stubs) ([`../complete/placeholder-sheets-who-owns-them.md`](../complete/placeholder-sheets-who-owns-them.md))
- **A package that requires a mesh must be forced to add one** — designed and built 2026-08-23. Premises corrected first: CitiSignal's headless-paas storefront override also resolves `requiresMesh: true` (not just hidden BuildRight), and the requirement predicate existed twice in disagreement. Shipped: one predicate (`resolveRequirement` delegates to `getResolvedMeshRequirement`, stackId threaded), the orphaned `AppBuilderComponentsStepContent` deleted, the required mesh row locked (no Remove, "Required by this package" subline), the toggle refuses, and `isIntegrationsComplete` holds Continue until the mesh is selected. Closes the silent empty-product-blocks failure ([`../complete/2026-08-18-force-the-mesh-a-package-requires.md`](../complete/2026-08-18-force-the-mesh-a-package-requires.md))
- **MCP: which window serves, and which project it acts on** — closed 2026-08-23. Race 2 (stale pointer) had shipped 2026-08-16; this pass added first-window-wins socket binding (probe before rename, loud warn on refusal; dead files still hand over) and made `reset_eds_project` name its target project in the confirm gate and every result. Accepted limitations recorded in the bind docstring: no auto-rebind after the serving window closes; a narrow same-instant TOCTOU ([`../complete/mcp-window-and-project-binding.md`](../complete/mcp-window-and-project-binding.md))
- **A refused credential is reported as a missing permission** — closed 2026-08-23 with the probe shape: `isServerAccepted(org)` (one HEAD against the admin plane; 401 indicts the credential, 403 is an org fact, network fails open) wired into `ensureDaLiveAuth` at the two pipeline pre-flights, with refusal-specific prompt copy. `previewFailed` now rides the unpublish warn; the block-library retry loop ruled a deliberate variant of `withDaLiveAuthRetry` (typed `cancelled` contract) and documented as such. Open product note stays in the archived item: failed unpublishes remain non-fatal unless field complaints say otherwise ([`../complete/2026-08-16-refused-credential-reported-as-missing-permission.md`](../complete/2026-08-16-refused-credential-reported-as-missing-permission.md))
- **What does a datapack removal actually delete?** — answered 2026-08-22 by the Data Installer service owner (the route the item itself named as cheaper than the experiment): pack-scoped; a removal cannot clear an instance, and hand-created data is out of its reach. Pack-scoped branch applied same day — the reset removal prompt now states "anything you added by hand stays" as a fact. The clean-slate want lives on as the active [`2026-08-22-instance-wipe-option.md`](2026-08-22-instance-wipe-option.md) ([`../complete/2026-08-17-what-does-a-datapack-removal-actually-delete.md`](../complete/2026-08-17-what-does-a-datapack-removal-actually-delete.md))
- **Spine sweep — every auditable action pinned to one implementation** — campaign completed 2026-08-22, the same day it was directed. 13/13 auditable rows pinned in `tests/templates/spine-chokepoints.test.ts` (2 excluded by design: npm install / git clone serve unrelated actions); worklist + verdicts live in `.claude/skills/call-path-audit/SKILL.md`. Same-day fixes: one spelling for the destructive mesh-delete command, the MCP manifest door refuses malformed JSON, the DA.live host constant single-sourced, two false cross-module claims corrected. All three filed consolidations shipped the same day: [`../complete/2026-08-22-helix-publish-has-two-engines.md`](../complete/2026-08-22-helix-publish-has-two-engines.md) (including the missing publish-Authorization fix its audit predicted), [`../complete/2026-08-22-dalive-services-bypass-their-own-client.md`](../complete/2026-08-22-dalive-services-bypass-their-own-client.md), and [`../complete/2026-08-22-post-reset-mesh-redeploy-has-two-wrappers.md`](../complete/2026-08-22-post-reset-mesh-redeploy-has-two-wrappers.md)
- **Storefronts are hardcoded to `main`** — closed 2026-08-20 on scope, not on a platform rule: this tool builds throwaway demo storefronts from a `main` boilerplate, so a storefront living on `master` does not arise. Whether Adobe serves `.aem.live` from a non-`main` ref stays deliberately unresolved, and the item corrects a misattribution — the original Helix 404 was never about the ref (`admin.hlx.page` 401s for a known site on any ref) ([`../complete/2026-08-20-storefront-branch-is-hardcoded-main.md`](../complete/2026-08-20-storefront-branch-is-hardcoded-main.md))
- **Data Installer access requires an Adobe I/O project** — decided 2026-08-16 and split in two: Option 1 (one shared `demo-builder-s2s` pair served from the discovery service) shipped to develop the same day, proven end to end including a write (`../complete/data-installer-credential-broker/`); everything else lives in the active [`per-sc-io-project.md`](per-sc-io-project.md). The two smaller defects it carried also shipped (`11dea998`): reset resolves credentials before prompting, and the auto-credentials offer is gated on a real workspace binding ([`../complete/2026-08-16-data-installer-requires-adobe-io-project.md`](../complete/2026-08-16-data-installer-requires-adobe-io-project.md))
- **`create_project` demands a mesh workspace for mesh-free packages** — shipped 2026-08-18. `createHeadless` already asked `getResolvedMeshRequirement`; `createEds` did not, so the tool refused EVERY EDS creation an agent attempted (all EDS packages except BuildRight declare `requiresMesh: false`). Now conditional, with `adobe` optional through the three consumers that read it. Sibling guards audited and correctly scoped — `repoName`/`daLiveOrg`/`daLiveSite` apply to all EDS, `accsEndpoint` is already conditional on `-accs`. The forced-mesh half is a separate, undesigned item ([`../complete/2026-08-18-force-the-mesh-a-package-requires.md`](../complete/2026-08-18-force-the-mesh-a-package-requires.md)) ([`../complete/2026-08-18-create-project-tool-demands-a-mesh-workspace.md`](../complete/2026-08-18-create-project-tool-demands-a-mesh-workspace.md))
- **`delete_mesh` deletes whatever the CLI last selected** — shipped in `v1.0.0-beta.132` (`ed47288e`). All three filed parts landed: the delete is wrapped in `withOrgContext` with `workspaceId` feeding `buildOrgTargetFromProjectAdobe`, so the validated argument now targets the delete instead of being discarded; and `ORG_SCOPED_AIO` matches the space form (`api-mesh[:\s]+`), so the guard no longer shares the blind spot its own tests had. Never reproduced live, and now cannot be ([`../complete/mesh-delete-untargeted.md`](../complete/mesh-delete-untargeted.md))
- **Catalog prewarm 401s on every new storefront** — Fix A shipped 2026-08-15 (`0d8ca651`); the runtime self-heal the entry called "designed, not built" shipped in `v1.0.0-beta.130` as `5d7c40b4` (mint + register), `8c8ec642` (re-mint on every path that destroys the key) and `73ff0378` (30-day renewal sweep). Verified live 2026-08-18: a creation minted and registered a key and prewarm reported `Enumerated 30 SKUs … 30/30 succeeded`, against the filed symptom of `0/39` ([`../complete/pdp-prewarm-401-after-admin-pinning.md`](../complete/pdp-prewarm-401-after-admin-pinning.md))
- **Reset sample-data ordering** — the data step now runs BEFORE the storefront pipeline, so catalog pre-warming is not spent on products about to be deleted (measured: 30 PDP pages published, then those products removed). The RESTORE half of that item was built and withdrawn before release — it tripled the tail of a three-minute operation and made "reset" mean two things depending on a button; reset removes sample data or leaves it, as it always did. Also unresolved and worth knowing: a removal is pack-scoped, and whether it can clear hand-created data is UNVERIFIED ([`../complete/2026-08-17-reset-should-restore-sample-data.md`](../complete/2026-08-17-reset-should-restore-sample-data.md))

Pointers only; `../complete/` holds each writeup and git history holds the implementation.

- **Tier the AI-bundle refresh (watch both staleness axes)** — shipped 2026-08-14 on `feature/tiered-ai-refresh`, merged `0614c4bd`: composition axis + ADR-013 hash-and-skip seam, tier split, silent activation sweep, Playwright-skill gating, one v8 bump — the last bump that prompts anyone ([`../complete/2026-08-13-tier-the-ai-bundle-refresh.md`](../complete/2026-08-13-tier-the-ai-bundle-refresh.md))
- **Nothing typechecks test files** — shipped 2026-08-13/14 across twelve commits (`9e6e5ac2..1e7d9b19`): `tsconfig.test.json` + `npm run typecheck:tests` took 802 naive / 711 real errors to **0**, wired into CI and the `gate` skill §3/§6; full suite stayed green throughout (12,803 tests — one dead test deleted deliberately) ([`../complete/2026-08-13-test-files-are-not-typechecked.md`](../complete/2026-08-13-test-files-are-not-typechecked.md))
- **Mesh deployment state: one fact, five readers, two writers** ([`../complete/2026-08-04-mesh-deployment-state-one-accessor.md`](../complete/2026-08-04-mesh-deployment-state-one-accessor.md))
- **One status vocabulary, three tables** ([`../complete/2026-08-04-two-status-vocabularies-one-grid.md`](../complete/2026-08-04-two-status-vocabularies-one-grid.md))
- **Storefront staleness misses the two PaaS endpoints** ([`../complete/2026-08-04-storefront-staleness-misses-paas-endpoints.md`](../complete/2026-08-04-storefront-staleness-misses-paas-endpoints.md))
- **Cosmetic Adobe reads should be non-interactive** ([`../complete/2026-08-04-cosmetic-adobe-reads-should-not-prompt.md`](../complete/2026-08-04-cosmetic-adobe-reads-should-not-prompt.md))
- **Face buttons vs the kebab** ([`../complete/2026-08-04-card-face-buttons-vs-kebab.md`](../complete/2026-08-04-card-face-buttons-vs-kebab.md))
- **The add path bypasses the "one deploy-record writer"** ([`../complete/2026-08-04-two-deploy-record-writers.md`](../complete/2026-08-04-two-deploy-record-writers.md))
- **Console teardown pre-empts one delete blocker of three** — closed as robustness, not a live bug ([`../complete/2026-08-04-console-delete-blockers-not-preempted.md`](../complete/2026-08-04-console-delete-blockers-not-preempted.md))
- **A second, dead, unwrapped mesh-creation implementation** ([`../complete/2026-08-04-dead-second-mesh-create-implementation.md`](../complete/2026-08-04-dead-second-mesh-create-implementation.md))
- **Eleven superseded message handlers, still registered** ([`../complete/2026-08-05-eleven-superseded-message-handlers.md`](../complete/2026-08-05-eleven-superseded-message-handlers.md))
- **MCP socket resolution: existence is no longer evidence of liveness** — filed and shipped 2026-08-10 alongside the socket-TOCTOU fix that created the condition; `resolveProxyTarget` now probes liveness first and falls back to existence only once some window is confirmed live ([`../complete/2026-08-10-mcp-socket-existence-is-not-liveness.md`](../complete/2026-08-10-mcp-socket-existence-is-not-liveness.md))

### Archived 2026-08-13 by the claim-validation pass — shipped weeks earlier, never moved

Five items were sitting in this index describing defects that no longer existed. None of the
fixing commits touched `.rptc/`, which is exactly how they survived. Each archived file carries
an outcome banner with the verifying evidence.

- **`export_project_settings` ignores `includeSecrets`** — fixed by `345aa541`; `stripSecretValues()` at the single emit site, the ambiguous default removed (now a required parameter), tests assert the value's absence ([`../complete/2026-08-11-export-settings-ignores-include-secrets.md`](../complete/2026-08-11-export-settings-ignores-include-secrets.md))
- **PDP routing silently broken two ways** — both halves fixed by one commit, `b7725806`: `rehydratePackageDerivedConfig()` restores package-derived config in edit mode and the guard now logs instead of returning silently; `writeDelayedJsWithStaleShaRetry()` re-reads and retries once, on SHA mismatch only ([`../complete/2026-07-29-code-patches-not-rehydrated-in-edit-mode.md`](../complete/2026-07-29-code-patches-not-rehydrated-in-edit-mode.md) · [`../complete/2026-07-29-pdp404-stale-sha-conflict.md`](../complete/2026-07-29-pdp404-stale-sha-conflict.md))
- **Reset consent only when there is something to lose** — the "UI wiring remains" status was stale; all four readiness kinds are live in `repoStorefrontReadiness.ts`, and `not-a-storefront` refuses rather than offers ([`../complete/2026-07-29-reset-consent-only-when-there-is-something-to-lose.md`](../complete/2026-07-29-reset-consent-only-when-there-is-something-to-lose.md))
- **Generated diagnosis skill** — premise dead: `templates/skills/diagnose-demo.md` exists and ships in the always-on bundle ([`../complete/2026-08-11-generated-diagnosis-skill.md`](../complete/2026-08-11-generated-diagnosis-skill.md))
- **Integrations host contract** — fixed by `5e94f4ed`; `showIntegrations.ts` enumerates both handler maps via `getRegisteredTypes()`, so the hand-list that drifted is gone (measured: 0 references, down from the claimed 19) ([`../complete/integrations-host-contract/overview.md`](../complete/integrations-host-contract/overview.md))

### Archived 2026-08-13, second sweep — the items that ANNOUNCED they were done

The five above were **silently** stale. These five are the opposite failure and were found by
the user simply looking at the folder: their own text or index entry said SHIPPED / LANDED /
IMPLEMENTED / RETIRED, in some cases for over a month, and nobody moved the file. A backlog
entry that declares itself finished is not a backlog entry.

Each was re-verified against `src/` before moving, not taken from its own claim.

- **Mesh create-vs-update remote probe** — said SHIPPED since 2026-07-15 and sat here four weeks. Retry-as-update live in `meshDeployment.ts` behind an `/already has a mesh/i` probe; `errorFormatter.ts` present ([`../complete/2026-07-15-mesh-create-vs-update-remote-probe.md`](../complete/2026-07-15-mesh-create-vs-update-remote-probe.md))
- **Shell instancing** — `feature/shell-instancing` no longer exists on the remote and the instancing services are in `develop`. Its execution plan had already been archived while the item stayed here, so one job had two records in two lifecycle states; they are now one directory ([`../complete/shell-instancing/item.md`](../complete/shell-instancing/item.md))
- **App Builder deploy spine (slice 1)** — the file still said "Status: READY" while the index said "✅ LANDED". `c3f6ec81` confirmed an ancestor of `develop` ([`../complete/2026-06-17-appbuilder-app-deploy-spine.md`](../complete/2026-06-17-appbuilder-app-deploy-spine.md))
- **App Builder scaffold-and-author (slice 4)** — RETIRED 2026-07-16, subsumed by shell instancing. A retired item in the active backlog is soft deprecation ([`../complete/2026-06-17-appbuilder-app-scaffold-author.md`](../complete/2026-06-17-appbuilder-app-scaffold-author.md))
- **Deterministic integrations** — discharged: Layers 1 and 2 shipped and Layer 3 was scoped out to its own item, which the file says itself. An item whose entire remainder lives in another item is done ([`../complete/2026-07-13-deterministic-integrations.md`](../complete/2026-07-13-deterministic-integrations.md))

**The lesson is not the same as the first sweep's.** These needed no measurement to catch —
only someone reading the folder and asking why finished work was in it. The
`backlog-claim-drift` hook does not catch this class either: it fires when code changes, and
these were already done. What catches it is a periodic look at the list, which is what
`rptc-hygiene-scan` §3 does for `plans/` and nothing did for `backlog/`.
