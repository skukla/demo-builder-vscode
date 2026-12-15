/**
 * Core extension constants
 */

import { plain } from './utils/plainText';

/**
 * The one sentence both surfaces say when a store view will show guests nothing:
 * the store pickers (wizard and Configure) and `create_project`'s answer.
 */
export const NO_GUEST_PRODUCTS_WARNING = plain("Guests won't see any products in this store view.");

/**
 * Global state key for tracking last update check version
 */
export const LAST_UPDATE_CHECK_VERSION = 'lastUpdateCheckVersion';

/**
 * Global state key for the timestamp (ms) of the last successful auto
 * update check. Read by `SidebarProvider.triggerUpdateCheck` to throttle
 * the auto-check across workspace reloads.
 */
export const LAST_UPDATE_CHECK = 'lastUpdateCheck';

/**
 * Current version of the AI context bundle (skills, AGENTS.md/CLAUDE.md, MCP
 * config, settings) the extension generates into each project.
 *
 * Hand-bump this integer whenever any AI-context template/skill changes — see
 * skillsWriter / aiContextWriter / mcpConfigWriter (all writing through the
 * GeneratedFileWriter seam, ADR-013). It is stamped into the project manifest
 * (`Project.aiContextVersion`) each time the bundle is generated. Since v8 a
 * stale stamp no longer prompts anyone: the activation sweep
 * (aiBundleActivationRefresh) silently refreshes tiers 1+2 with hash-and-skip
 * protection; only the freshness check's COMPOSITION axis (a package download
 * genuinely needed) still surfaces the badge + Regenerate.
 */
// v2: Developer Agent tooling (commerce-extensibility MCP + integration-starter-kit
// skills) un-gated from EDS-only to all App Builder-adjacent projects — existing
// mesh/headless projects need a regenerate to receive it.
// v3: extend-app-builder-app skill + AGENTS.md "Adding Adobe API Access" section
// (the list_console_apis / add_console_apis loop) for App Builder-adjacent projects.
// v4: per-integration addressing (shell instancing) — a project can hold N AI-built
// integrations, each under components/<id>/ with its own app.config.yaml + isolated
// OpenWhisk package; extend-app-builder-app rewritten + AGENTS.md "App Builder
// Integrations" section added (confirm WHICH integration before editing).
// v5: AGENTS.md "Finding Adobe Documentation" section — routes agents to Adobe's
// own Wayfinder doc router (adobe-commerce/wayfinder), pinned to a commit rather
// than @main so upstream cannot alter a generated project's instructions without
// our review. Re-pinning the SHA is itself a bundle change: bump this again.
// v6: the generated PostToolUse git-sync hook actually FIRES. It read a
// `$CLAUDE_TOOL_INPUT` env var Claude Code never sets, so `TOOL_FILE` was always
// empty and the hook silently did nothing on every EDS project ever generated —
// while sync-changes.md told the agent the hook handled commit+push, so it
// skipped sync_storefront and AI-authored block edits never reached the live
// site. Existing projects MUST regenerate to get a hook that works.
// v7: new always-on `diagnose-demo` skill. Of the twelve generated skills none
// covered DIAGNOSIS — every one told the agent how to DO something, so a read
// like get_store_structure had no home and nothing told an agent to check store
// scope when product pages come back empty. Routes symptom → check, and carries
// the two traps that read as false negatives: pushed is not published, and
// deploy_mesh does not regenerate `.env` (only a Configure save does).
// v8: hash-and-skip edit survival (ADR-013) + tiered refresh + Playwright-skill
// gating. Every bundle file flows through GeneratedFileWriter (sha-256 recorded
// in the manifest's aiFileHashes; user-edited files are skipped and reported,
// never overwritten). The activation sweep repairs config paths silently on
// every start and refreshes content when this stamp is stale — so this is the
// last bump that touches every project uninvited, and from v8 on version
// staleness never flips the badge (only a genuinely-needed package download
// does, via the composition axis). The Playwright-driven skills are
// written only when @playwright/mcp is actually installed. This bump triggers
// the first silent tier-2 sweep on next activation; pre-v8 files get
// overwrite-once + hash recording (ADR-013 grandfather rule).
// v9: the AGENTS.md generated-file banner told users "hand edits are
// overwritten" — the exact opposite of v8's hash-and-skip behavior. Reworded
// to state the real trade: edits are kept but freeze the file at your version
// until you delete it and regenerate. First bump under the silent-sweep model:
// nobody is prompted; the activation sweep folds it in.
// v10: `promote_block_to_library` is now confirm-gated, matching its inverse
// `remove_block_from_library`. It commits, pushes and publishes to the live
// site; being the ADDING half of the pair never made that safe, and the gap was
// an inconsistency rather than a policy. register-custom-block.md now passes
// `confirm: true` and says why — without this bump, existing projects keep the
// old skill text and the tool refuses every call it makes.
// v11: phase 5 (guidance). `diagnose-demo` was routing the FIRST symptom it
// names — "product page renders empty" — straight to `get_store_structure` and
// then to the Commerce admin. The classic cause is a refused Configuration
// Service write, which leaves a storefront that builds, pushes and browses and
// serves no product page; an agent following the old table found scope healthy
// and told the user their catalog was empty while it was fine. The tools that
// distinguish the two (`get_site_access`, `repair_site_configuration`) did not
// exist when that skill was written. It now routes there first, and also knows
// the rest of the Group 1 diagnosis tools and `get_settings`. New skill
// `import-datapack.md` teaches the six-call sample-data loop, whose worst trap
// is that `start_datapack_import` returns a RECEIPT and reporting it as an
// outcome is invisible — the user sees "imported" and an empty catalog.
// v12: the import scope now defaults to the PROJECT's website/store view rather
// than the service's `base`/`default`. Omitting the pair used to send nothing,
// so an agent that skipped `list_datapack_import_scopes` could import — or
// RESET — against a website nobody chose. `import-datapack.md` says so, and
// says to send both or neither.
// v13: the SECOND wrong route in diagnose-demo, found the same way as the first.
// "Catalog is empty everywhere" pointed at store scope and then the Admin, but
// `GET /V1/categories` returns only the default store group's subtree — so on a
// multi-root instance a successful import reads as a no-op and an agent reports
// an empty catalog that is not empty. The cause is usually a root category
// nobody assigned, which is an Admin step. import-datapack also gains the
// instance-level limits (B2B enablement, pre-existing scopes, unsupported
// customer segments) that no API can report.
// v14: `update-credentials.md` was telling agents that ALL credentials live in
// component `.env` files and to read them with `get_component_config`. Passwords
// and client secrets now live in the OS keychain, so that instruction is both
// wrong and harmful — an agent following it would find nothing and could "fix"
// the gap by writing the secret back into project files with
// `update_project_config`, undoing the protection. The skill now separates the
// two kinds of value, says a secret read as absent is deliberate, and routes the
// user to Configure. It also corrects `ACCS_ENDPOINT`, which is not a key that
// exists — the catalog calls it `ACCS_GRAPHQL_ENDPOINT`.
// v15: `diagnose-demo` had no entry for "my change is not on the site", the
// symptom an agent hits every time it edits a storefront file. With nothing
// routing it to git, one agent verified against the DEPLOYED SITE, read CDN
// propagation lag as lost commits, re-applied work that had never been lost,
// and filed a bug report about the extension force-pushing — which never
// happened. The skill now says to run `git log` before concluding anything, and
// gives the `gh api .../compare` check that settles a rewrite claim outright.
// v16: ai-defaults gains the `dropins` MCP entry (@dropins/mcp — tools for
// the boilerplate storefront's drop-in components; verified live against a
// real storefront, every vendored dropin knownInRegistry) for EDS storefront
// projects, and un-freezes Playwright: ^0.0.75 was an exact pin (caret on
// 0.0.x allows nothing newer), now ~0.0.79 so patch releases install.
// v17: scrape-reference-site and connect-authenticated-site told users first
// Playwright use downloads ~150 MB of Chromium. Measured false (2026-08-22):
// the MCP drives the installed Google Chrome by default — verified with the
// bundled-browser store empty on both shipped versions. The wrong claim made
// agents warn customers about a download that never happens; corrected to name
// the real case (Chrome-less machines only, via install-browser).
// v18: the type-scale oracle (backlog 2026-08-13). The boilerplate ships
// `--type-*` custom properties in styles/styles.css and NO generated guidance
// mentioned them (measured with controls), so agents authoring blocks picked
// font sizes by eye — "fonts are too small", unbounded visual iteration.
// AGENTS.md's Storefront section now carries the standing rule (read the
// scale, `font: var(--type-…)`, never invent a size), and the scrape-flow
// skills (commerce-block-mapper, refine-visual-match) route typography fixes
// through the scale. Phrased as "read the properties", never a token list —
// the scale belongs to aem-boilerplate-commerce and a hardcoded list rots.
// v19 (2026-08-23): third-party tooling opt-out — ai-defaults entries can
// declare `thirdParty: true` (Playwright does), additionally gated on the
// demoBuilder.ai.enableThirdPartyTools setting through the ONE code point in
// aiToolingGate; dependent skills gate with the tool, and the AI Capabilities
// modal states why an absent skill is absent.
// v20 (2026-08-24): agent-traversability + consent guidance in AGENTS.md's
// Notes for AI Agents — front-load get_auth_status before multi-step flows
// (sign-in is the one human step; sign_in(dalive) now returns immediately,
// poll for completion), and destructive confirm:true tools may raise the
// native consent dialog (demoBuilder.ai.requireAgentConsent): a "user
// declined" answer means the operation did not run.
// v21 (2026-08-24): the first PreToolUse hook in the generated bundle — a
// guard blocking the commerce-extensibility MCP's aio-configure-global /
// aio-app-use / aio-where. Those write and read the aio CLI's process-global
// org selection, which Demo Builder deliberately stopped using (per-operation
// withOrgContext); one unwrapped write once deployed a mesh into a DELETED
// project for two days. Guidance structurally cannot fix it — we install the
// tool that causes it, and its description competes with our skill saying
// "don't" — so it is enforced, not advised. Rides
// projectNeedsAppBuilderTooling (the same predicate as the ai-defaults entry
// that installs those tools) and ships unconditionally for the home Chat.
// v22 (2026-08-24): the home AGENTS.md states the active project instead of
// ordering a call to discover it. It told agents, in bold, to call
// `get_current_project` before any project task, and 5 of 6 measured runs did
// exactly that — a whole round trip, which is the unit of cost (2 calls and 4
// calls both measured ~47k tokens; docs/research/2026-08-24-llm-path-measurement.md).
// The name is written at CHAT LAUNCH (`refreshHomeAgentsMd`), not at activation:
// activation runs once, the current-project pointer changes freely afterwards,
// and a stale name asserted with confidence is the "right data, wrong project"
// failure that made StateManager.getCurrentProject() re-read the pointer per
// call. With no name available the original directive is kept verbatim.
// Home-only, so delivery does not depend on this stamp (the home context is
// rewritten every activation regardless); recorded here to keep the bundle
// changelog complete.
// v23: a `Querying Commerce` section naming `get_commerce_endpoints`, and the
// warning that a Catalog Service query with the wrong store scope returns an
// EMPTY result with no error. Added because a survey of 48 sessions run inside
// demo projects (2026-08-25) found agents calling 20 of 104 tools, overwhelmingly
// the ones this bundle NAMES — and the one long stretch of real Commerce work
// hand-assembling 28 `curl`s because nothing answered "what is this project's
// GraphQL endpoint". Points at the TOOL rather than baking values in: the
// endpoint, the mesh and the scope all change between regenerations, and a
// confidently stale endpoint is worse than none.
// v24: "Your MCP Servers" — the bundle names the OTHER servers a project has
// (commerce-extensibility, playwright, dropins) and what each is for, generated
// from ai-defaults.json so it cannot claim a server the project did not get.
// Written on a measurement that was later DISPROVEN — seven runs showing zero
// dropins use turned out to be the wrong prompt, and given a question only
// dropins can answer the agent reaches it on its first call unprompted. The
// section stays because telling an agent what servers it has is reasonable on its
// own; it is not evidence-backed. See buildToolServers for the full correction.
//
// v25: the aem-boilerplate-commerce skills (block-developer, content-modeler,
// dropin-developer, project-manager, researcher, tester) now actually land. They
// were declared via the component's `aiSkillBundle`, which resolved inside the
// storefront checkout — a directory that has never contained them — so every
// project silently ENOENT-skipped the copy. Sourced from the isolated MCP tools
// dir now, like the integration-starter-kit bundle beside it.
//
// v26: the integration-starter-kit skills follow whether a project actually
// BUILDS an App Builder app, not whether it needs App Builder tooling. Every
// EDS project satisfied the old gate — a storefront calls search-commerce-docs
// — so storefronts carried a set of skills whose architect tells the agent it is
// working on a starter-kit integration. The bump is what makes existing
// projects reconcile: the sweep removes the bundle, file by file, on proof.
//
// v27: Demo Builder skills move from flat `.claude/skills/<name>.md` files to
// `.claude/skills/<name>/SKILL.md` directories — the one layout Claude Code
// registers as an invocable skill. Measured live 2026-08-27: a session
// registered every directory-format skill (Adobe bundles, global skills) and
// NONE of our flat files, so the modal promised "skills" that agents could
// only reach as prose via file reads. The sweep rewrites the layout and
// reconciles the legacy flat files away on proof.
// v28 (2026-08-28): the project AGENTS.md states the connection-scope promise —
// sessions started inside a project act on THAT project (the MCP server scopes
// per connection via the proxy's cwd preamble) and never move the dashboard's
// pointer. Owner decision after the tier-2 battery run measured an agent
// inspecting one project while its tools acted on another.
// v29 (2026-08-28): the skills route config-value changes to configure_project.
// They pointed at raw update_project_config — written before the structured
// tool existed — and the tier-2 battery measured agents obeying that stale
// guidance 2/2, taking the door that skips secret-refusal and
// staleness-marking. Two templates even showed a key/value call signature the
// raw tool never had.
// v30 (2026-08-28): the token-first theming rule generalizes beyond type.
// commerce-block-mapper and refine-visual-match taught the bounded-choice rule
// for `--type-*` only; the shipped styles.css defines the WHOLE theme as tokens
// (~114 in a real project: color/type/spacing/shape/grid). Both skills now say:
// read the file for the real inventory, edit tokens, literals only where no
// token covers the property. AI-1a design axis, step 1 (constraints where
// feedback is impossible).
// v31 (2026-08-28): extend-app-builder-app routes kit knowledge to the
// commerce-extensibility server FIRST. Both ERP journeys measured that server
// at zero calls while the kit build re-derived its rules from source — the
// routing lead the journey measurement's calls-by-server line exists to catch.
// v32 (2026-08-30): sync-changes named the mesh deploy command `aio api:mesh:update`.
// No such command exists — the topic is `api-mesh`, and that spelling appeared in
// exactly one file in the repo: this shipped template. An agent following it got
// "command not found" in every project generated since. Found by reading every
// document; the fix only reaches existing projects because of this bump.
// v33 (2026-09-21): AB-23 slice 6. An integration added since AB-23 runs in an
// Adobe workspace of its own, and AGENTS.md named only the project's — so an agent
// looked for the ERP in Production. The Adobe section now lists each integration
// workspace, and both AGENTS.md and extend-app-builder-app tell agents to pass
// `componentId` to add_console_apis, which gained it in the same change; without it
// an API meant for an integration landed on a workspace that integration never uses.
// v34 (2026-10-03): two tools landed that the bundle never named, so an agent
// inside a project was not told they exist. AGENTS.md now names reset_project —
// one reset for both project kinds (it was reset_eds_project and refused a
// headless project), what it needs and that it cannot be undone — and
// create-eds-project teaches create_project_from_file: what an exported project
// file decides, and what it never carries. The old tool name was taught nowhere.
// v35 (2026-10-04): factual fixes from the AI-files audit
// (.rptc/research/ai-files-audit-2026-10/), each re-checked against the code. Removed
// diagnose-demo's mesh .env "trap" (deploy_mesh regenerates the .env since 2026-08-04);
// open_view takes "projects_list"; register-custom-block now agrees with
// commerce-block-mapper and AGENTS.md that a block on /products/default shows on real
// product URLs; header-nav-footer and commerce-block-mapper stop naming nav,
// breadcrumb and commerce-search blocks the template does not have; nothing
// gitignores .scraped/ (the project root is not a repository); sync-changes names
// write_page/publish_page (both confirm:true) for a page and says sync_storefront
// publishes only the home page; settings live in the project and .env files are
// generated from them; integrations deploy with deploy_integration.
// v36 (2026-10-04): a new always-on skill, author-commerce-data (AI-10) — building a
// demo's catalog in the project's Commerce store from a brief: the order of operations,
// the silent create failures as rules, bulk loads, the per-customer-group visibility
// check, and that an "Error:" answer wrote nothing. Without the bump, existing projects
// never receive it.
// v37 (2026-10-05): category pages and the catalog menu are written at storefront setup
// (EDS-24). header-nav-footer says the nav's product menu comes from the catalog-menu line,
// not typed categories; author-commerce-data says a new category gets its page from
// sync_content, never from write_page one page at a time. Same unreleased version: a
// hand-built category page at any address is honored, and the nav's catalog-menu table
// holds the "category | page" rows that link the menu to it. Same unreleased version again
// (EDS-27): both skills name check_category_pages / add_category_pages for a category added
// after setup, and author-commerce-data says Demo Builder looks by itself while the project
// is open and that the autoAdd setting is the SC's to turn on. Same unreleased version
// (ADR-024): AGENTS.md says render-pdp writes the real SKU into each product page and that
// custom blocks link to products with getProductLink.
// v38 (2026-10-06): the bundle stops naming one agent (Copilot support, AI-12 step 02).
// "Try asking Claude" became "Try asking", and the tool-servers paragraph no longer tells
// the agent to reach for `ToolSearch` with an `mcp__server__` prefix — Claude Code's
// mechanism; Copilot spells an MCP tool `server-tool`. Existing projects only get the
// neutral text because of this bump.
// v39 (2026-10-07, AI-13): the ai-defaults tools install and RUN on the Node they need
// (ai-defaults `nodeVersion`, 24, through fnm) instead of the PATH's: .mcp.json launches each
// node server as `fnm exec --using=24 node <script>`. And `@dropins/mcp` became
// `@dropins/ai-tools` (npm's rename; its server lists 20 tools, measured 2026-10-07). Existing projects get both at the
// next sweep only because of this bump.
// v40 (2026-10-07, PR-1a): the ai-defaults tools install into Demo Builder's Node folder
// (`~/.demo-builder/node`), so each .mcp.json node entry now carries
// `env: { FNM_DIR: <that folder> }`. Without it `fnm exec` read the SC's own fnm, which may
// not have the Node, and the tool did not start. Existing projects get it only through this bump.
// v41 (2026-10-13): the sync-changes skill no longer calls `promote_block_to_library` "push
// back to source library". The tool adds a block to this site's own DA.live block library; it
// never saved a block for other projects. Existing projects get the corrected skill only
// through this bump.
// v42 (2026-10-21, EDS-57): the storefront git-sync hook in .claude/settings.json skips while
// a storefront update's clash is kept in the local copy (`.git/demo-builder-kept-clash`).
// An agent's first edit to the clashed file committed and pushed the whole half-applied
// update, past finish_storefront_update. The home Chat's hook is rewritten at every start;
// each project's only reaches existing projects through this bump.
// v43 (2026-10-22, EDS-61): category pages come from the product page overlay, at each
// category's own url path, filled from the site's /categories/default, and authored pages at
// those addresses are kept by /authored-category-pages.json. author-commerce-data
// and header-nav-footer drop check_category_pages, add_category_pages and the autoAdd
// setting (all removed), and say a new category's page appears on first visit and that
// sync_content re-publishes every one (so a template edit reaches them). Existing projects
// would keep naming two removed tools without this bump.
// v44 (2026-10-23, EDS-63): the agent's `republish` does what the dashboard's Republish
// does (settings, code and every page), and `sync_content`, which did that job under
// another name, is removed. sync-changes, diagnose-demo, header-nav-footer and
// author-commerce-data name `republish`; existing projects would keep naming a removed tool.
// v45 (2026-10-25): the nav's catalog line is "Commerce: All" / "Commerce: <category>",
// not "Shop the catalog". header-nav-footer says so; existing projects would keep telling
// the agent to type the old line.
// v46 (2026-10-29, EDS-61): AGENTS.md's storefront routing section says the smart-404 recovery
// script runs inline in 404.html, not scripts/delayed.js (Adobe's B2B template has none), and
// covers category pages. Existing projects would keep sending an agent to delayed.js.
// v47 (2026-10-30, datapack-engine step 12): import-datapack and diagnose-demo no longer say a
// pack's root category is always assigned by hand: Demo Builder's engine puts the pack's categories
// under the store's own root, and only a SHARED root leaves one Admin step, which the install asks
// for and a reinstall re-checks. Existing projects would keep telling the agent every root is manual.
// v48 (2026-10-30, datapack-engine step 14): import-datapack says an install checks every row
// before writing and skips (and names) a row Commerce refuses; removing a pack with no install
// record points to Clear demo data; a pack can be saved from any store with the items picked;
// and an ACO pack can be made from the store. Existing projects would keep telling the agent one
// bad row stops everything and that only a pack the engine installed can be saved.
// v49 (2026-11-02, datapack ticks): import-datapack says Demo Builder's engine installs only the
// dataTypes named and what they need, and that its removal takes all the record lists, whichever
// are sent. Existing projects would keep telling the agent removal scope follows dataTypes.
// v50 (2026-11-02, Experience Workspace default): a project that never chose an authoring experience
// now opens Experience Workspace. Existing projects' AGENTS.md would keep the DA.live Classic link.
// v51 (2026-11-03, ACCS credential fields removed): update-credentials stops telling the agent about
// an OAuth pair nothing reads.
// v52 (2026-11-03, datapacks without the Data Installer): the enabled setting is gone, and import-datapack
// and diagnose-demo say datapacks come from Demo Builder's datapack store first, the Data Installer being
// an extra. Existing projects would keep sending the agent to a setting that no longer exists.
// Also in v52: a project's storefront git-sync hook is plain POSIX sh (`case`, not bash's `[[`),
// so it runs on Linux, where /bin/sh is dash. Existing projects would keep a hook that never pushes there.
// v53 (2026-11-03, datapack Save and Save As): import-datapack says a save goes into the pack the
// project uses when it is the user's, else asks for a name, and that there is no automatic pack per
// demo. Existing projects would keep telling the agent saves go to "this demo's own pack".
// v54 (2026-11-04, no suggested Save As name): import-datapack stops telling the agent to offer
// `suggestedName`, which the save no longer answers. Existing projects would keep pointing at it.
// v55 (2026-11-05, Data Installer on and off): import-datapack and diagnose-demo name
// `dataInstaller.enabled` and the `turned-off` reason. Existing projects would keep telling the agent
// an address alone decides it.
// v56 (2026-11-06, install check): import-datapack adds verify_datapack_install after a successful
// install. Existing projects would keep treating `success` as proof the data came out right.
// v57 (2026-11-06, the install checks itself): import-datapack reads the install's own `check` and keeps
// verify_datapack_install for later. Existing projects would keep calling the check after every install.
// v58 (2026-11-06, a reinstall removed what the pack still had): import-datapack previews before
// installing a pack again and stops when an unchanged pack would change anything. Existing projects
// would keep reinstalling blind.
// v59 (2026-11-06, the service's install engine deleted, DI-12): import-datapack and diagnose-demo
// describe one engine, and import-datapack says how a pack is copied into the Data Installer.
// Existing projects would keep telling agents to set an Engine setting that no longer exists.
// v60 (2026-11-09, walk F85): import-datapack says a save from a pack takes everything the demo uses,
// picking only what it does not use yet (`unused: true`). Existing projects would keep telling the
// agent to pick what was added by hand, which the save now takes on its own.
// v61 (2026-11-09, walk F97): import-datapack says importing another pack or version over the
// project's removes that one first, asking about the user's changes, and no longer stops another
// version or a team pack's in-place update as "lost track". Existing projects would keep treating
// another version as a first install.
// v62 (2026-11-13, datapack simplification Phase 8): import-datapack speaks the Datapacks screen's
// words (Install, Uninstall, Switch, Save As New, Add from File, Delete, Demo Builder datapacks), maps
// each screen action to its tool, gives the save question and the failed-install Retry, says Clear Demo
// Data uninstalls the datapack first, and drops copy_library_datapack_to_installer, which agents no
// longer have (D7). Existing projects would keep sending the agent to a tool that is gone, and to the
// removed `unused` and Data Installer inputs.
// v63 (2026-11-14, datapack simplification step-07 E1/E2): import-datapack sends a whole data type as
// `wholeKinds` instead of paging list_datapack_export_items for every id, and asks
// preview_datapack_changes with `added: true` what a Save takes. Existing projects would keep telling
// the agent to list and send every id of a type.
// v64 (2026-11-14, datapack simplification step-07 U1): import-datapack gains update_datapack (a
// newer version's changes, the user's edits kept, chosen data types) and restore_datapack's points
// (`to: lastSaved | original`, `changes` for Original over unsaved edits), and maps Update to its tool.
// Existing projects would keep telling the agent Restore installs the newest save, and never offer Update.
// v65 (2026-11-14, datapack simplification step-07 F1/F2): import-datapack gives Keep Both (`saveAs` on
// load_datapack_zip), the exact undo of a load (`keepSettingsLayer` on delete_library_datapack), and
// reads `check.leftOutDeleted` (products the user deleted, no longer counted as kept as changed).
// Existing projects would keep offering only Replace for a file already in My Datapacks.
// v66 (2026-11-14, datapack simplification step-07 A3, owner answer Q5): six datapack tools take the
// Datapacks screen's words, with no aliases: install_datapack, add_datapack_from_file,
// read_datapack_file, uninstall_datapack, create_datapack, mark_demo_builder_datapack (input
// `demoBuilder`). The guide is now `datapacks`; writeSkillFiles removes the old guide's copy by its
// recorded hash (an edited copy is left and reported). Existing projects would keep naming tools that
// no longer exist. (The notes above were renamed with the tools; docs/CHANGELOG.md keeps the old names.)
// v67 (2026-11-23, EDS-71 step 5, owner: one rule, no hide list): the DA.live block list follows the
// storefront's code. register-custom-block gives a block its example and title (no
// component-definition.json, no `description` input), remove-custom-block deletes the block's code
// and undo is restoring it, and sync-changes, header-nav-footer and commerce-block-mapper send a new
// block through refresh_block_library. Existing projects would keep telling the agent a block can be
// unregistered while its code stays, and to edit a file Adobe's template no longer has.
// v68 (2026-11-23, EDS-71 step 4c): storefront projects gain the draft-block-examples skill (the
// Draft Examples loop: list_blocks_needing_examples, show each draft, then promote_block_to_library
// with a whole example page and a description). Existing storefronts would never get the skill.
// v69 (2026-11-29, EDS-71 step 4d): draft-block-examples says the blocks that make up a Commerce
// page, and the plumbing (header, footer, modal), are not in the block list and never need an
// example; it drafted them as blocks an author places. Existing storefronts would keep drafting
// examples promote now refuses.
// v70 (2026-11-29, DI-19): the datapacks skill names check.alreadyThere (products the store had before
// the install, never a difference, left by an uninstall) and stops saying verify_datapack_install
// checks every product. Existing projects would read the old claim.
// v71 (2026-12-03, AI-87): create-eds-project and the home AGENTS.md say how to switch the GitHub
// account, and what the `enterpriseManaged` hand-back means. Existing bundles would send the
// agent to a plain sign-in, which brings the company's account back.
// v72 (2026-12-03, AI-86): a new project's name may have spaces, and the project tools take a title
// as well as a folder name (create-eds-project, register- and remove-custom-block, the home
// AGENTS.md). Existing bundles would go on telling SCs that names can't have spaces.
// v73 (2026-12-04, DI-40): the datapacks skill says what ADDED_NEED_ANSWER asks (what the user added that
// keeps part of a datapack in Commerce) and how `added` answers it. Existing bundles would not know the
// question, whose answer deletes the user's own things.
// v74 (2026-12-09, EDS-131): the git-sync hook pushes through dist/storefront-push.js, the entry
// point sync_storefront uses: the copy is brought up to GitHub first, a Demo Builder fix an npm
// install undid is put back, and a change that needs the user's answer stops the push. The hook
// itself reaches existing projects on the activation sweep's tier 1; sync-changes.md says what the
// agent is now told and what to do, and existing bundles would describe the old bare git push.
// v75 (2026-12-11, AI-100): AGENTS.md writes web addresses without Markdown backslashes, so the
// DA.live canvas address reads `canvas#/org/site` rather than `canvas\#/org/site`. Existing
// bundles would go on handing the agent a broken address.
// v76 (2026-12-14, EDS-134): register- and remove-custom-block name the storefront push as its own
// step (`push`, with `pushError`), and the page step after a failed push is `not-run`. Existing
// bundles would read a refused push as `unpublish: failed` and miss the reason.
export const AI_CONTEXT_VERSION = 76;

/**
 * Component IDs for standardized component instance access
 *
 * These IDs match the component definitions in templates/components.json
 * and are used for type-safe access to componentInstances entries.
 */
export const COMPONENT_IDS = {
    /** Edge Delivery Services storefront component */
    EDS_STOREFRONT: 'eds-storefront',
    /** EDS-specific API Mesh (for EDS PaaS storefronts) */
    EDS_COMMERCE_MESH: 'eds-commerce-mesh',
    /** EDS-specific API Mesh (for EDS ACCS storefronts) */
    EDS_ACCS_MESH: 'eds-accs-mesh',
    /** Headless-specific API Mesh (for Next.js storefronts) */
    HEADLESS_COMMERCE_MESH: 'headless-commerce-mesh',
} as const;

/** Type for component ID values */
export type ComponentId = (typeof COMPONENT_IDS)[keyof typeof COMPONENT_IDS];

/**
 * All mesh component IDs
 *
 * Use isMeshComponentId() or hasMeshInDependencies() for type-safe checks.
 */
export const MESH_COMPONENT_IDS = [
    COMPONENT_IDS.EDS_COMMERCE_MESH,
    COMPONENT_IDS.EDS_ACCS_MESH,
    COMPONENT_IDS.HEADLESS_COMMERCE_MESH,
] as const;

/** Type for mesh component ID values */
export type MeshComponentId = (typeof MESH_COMPONENT_IDS)[number];

/**
 * Baseline Console API always subscribed for App Builder workspaces (free;
 * needed for `aio app` operations). Shared by the subscribe spine
 * (app-builder/services/apiSubscriber) and Adobe project teardown
 * (authentication) — see the appbuilder-component-authoring skill.
 */
export const BASELINE_API = 'AdobeIOManagementAPISDK';

/**
 * Check if a component ID is a mesh component
 */
export function isMeshComponentId(componentId: string): componentId is MeshComponentId {
    return MESH_COMPONENT_IDS.includes(componentId as MeshComponentId);
}

/**
 * Check if dependencies array includes any mesh component
 */
export function hasMeshInDependencies(dependencies: string[] | undefined): boolean {
    return dependencies?.some((id) => isMeshComponentId(id)) ?? false;
}
