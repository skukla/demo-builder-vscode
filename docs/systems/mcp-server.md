# The Demo Builder MCP Server

This document explains how the Adobe Demo Builder extension lets an AI coding
agent (Claude Code) drive the extension's functionality — creating projects,
deploying meshes, publishing storefront content, applying updates, and more —
through a **Model Context Protocol (MCP) server** that runs *inside* the
extension.

It assumes you're a capable engineer but have never worked with MCP. Read the
first two sections for the mental model; the rest is reference.

---

## 1. What is MCP, in one minute?

**Model Context Protocol (MCP)** is an open standard for letting an AI agent call
*tools* — ordinary functions exposed by some external program — instead of only
generating text. It is, in effect, "USB for LLM tools": a uniform way to plug a
catalog of capabilities into any MCP-aware agent.

The pieces:

- **MCP client** — the agent's side. For us that's **Claude Code** (the CLI /
  the chat panel). The client asks "what tools do you have?" and later "please
  run tool `X` with these arguments."
- **MCP server** — the program that *publishes* tools. Each tool has a **name**,
  an **input schema** (declared with [Zod](https://zod.dev), which doubles as
  runtime validation), and a **handler** that does the work and returns a
  result.
- **Transport** — the pipe between them. The protocol is JSON-RPC 2.0; it can
  run over stdio (a child process's stdin/stdout), HTTP, or — as you'll see —
  any duplex byte stream.

A tool result is a list of "content" items. We only ever return **one text
item**. That text is usually JSON we stringify ourselves — but not always:
refusals and errors are plain sentences the agent reads rather than parses (see
[§10 Conventions](#10-conventions-every-tool-follows)).

That's the whole model: *the agent discovers tools, calls them with validated
arguments, and reads back one text answer.* Everything below is about how Demo
Builder implements the server side well.

---

## 2. Why Demo Builder runs an MCP server

Demo Builder is a VS Code extension with a rich wizard UI. But a lot of users now
want an **AI agent** to do the same things conversationally: "spin up a CitiSignal
demo," "redeploy the mesh," "publish my content," "update everything."

Every one of those actions already exists inside the extension as a tested
service or message handler. The MCP server exposes those *same* code paths as
agent-callable tools — so the agent and the UI button do **literally the same
work**, with no second implementation to drift out of sync.

The design north star, repeated throughout the codebase: **single source of
truth.** A tool is a thin headless adapter over an existing service; it does not
re-implement the logic.

---

## 3. The big picture

```
┌─────────────┐   stdio (JSON-RPC)   ┌──────────────────┐   Unix domain socket   ┌────────────────────────────┐
│ Claude Code │ ───────────────────▶ │  dist/mcp-proxy.js │ ─────────────────────▶ │  In-extension MCP server     │
│  (client)   │ ◀─────────────────── │  (tiny forwarder)  │ ◀───────────────────── │  (VS Code extension host)    │
└─────────────┘                      └──────────────────┘                          │   • reuses extension services│
                                                                                    │   • one McpServer per client │
                                                                                    └────────────────────────────┘
```

Three processes, one logical server:

1. **Claude Code** spawns a small Node process and talks MCP to it over stdio.
   That's all the client knows or cares about.
2. **`dist/mcp-proxy.js`** is a ~one-job forwarder: copy bytes between its stdio
   and a **Unix domain socket** (UDS) whose path is fixed (derived from the
   projects root). It
   exists only to bridge "client speaks stdio" with "the real server lives in an
   already-running process."
3. **The in-extension server** (`InExtensionMcpServer`,
   `src/features/ai/server/inExtensionMcpServer.ts`) listens on that socket from
   *inside the VS Code extension host*. Because it runs in the extension's own
   process, its tools can `import` and call the extension's services and handlers
   directly.

### Why not just have Claude Code spawn the server directly?

Because the valuable code — `StateManager`, the auth services, the EDS/mesh/
update services — lives in the **extension host** and depends on the `vscode`
API. A separate child process *cannot* `import 'vscode'`; it has no extension
host to talk to. So the server must live where that code already runs. The proxy
is the small adapter that lets a stdio-only client reach a server embedded in a
long-lived process.

### Why a deterministic socket path?

The socket path is derived deterministically from the **projects root** — not
the workspace folder (`resolveMcpSocketPath` in
`src/core/utils/mcpSocketPath.ts` — a SHA-256 of the absolute path,
truncated to keep under the OS's ~104-char UDS limit). This means:

- The config Claude Code reads is **stable across restarts** — no rewriting a
  port number on every activation.
- Every window computes the **same** root socket; the first window to bind
  serves it (first-window-wins, see `bindSocket`), and `serverInfo.version`
  names which build answered. The dual-listen shim that additionally bound a
  distinct workspace-folder socket was removed 2026-08-23 — nothing targets a
  workspace socket in the always-root model.
- `mcpSocketPath.ts` is deliberately **`vscode`-free** because *both* ends (the
  extension server and the bundled proxy) import it and must agree on the path.

The **directory** holding those sockets comes from `mcpSocketDir()`:
`$TMPDIR/demo-builder-mcp`, overridable with `DEMO_BUILDER_MCP_SOCKET_DIR`
(mirroring `DEMO_BUILDER_PROJECTS_DIR`). Server and proxy both read that one
function, so they cannot disagree.

That override is not a convenience — it is load-bearing for the test suite.
`tests/extension-context.test.ts` and `tests/extension-activation-navigation.test.ts`
call the **real** `activate()`, which starts the in-extension MCP server. Its
socket path derives from the projects dir, and the *default* projects dir hashes
to the **exact** socket a running Extension Dev Host binds — verified 2026-08-10
by computing both (`135b859e0a31db31.sock`). So a plain `npx jest` renamed its own
socket over the live window's and killed the developer's MCP session mid-run, with
the listener still alive on a path no client could resolve. `tests/setup/node.ts`
now points every worker at an isolated tree; `globalTeardown.ts` removes it.

---

## 4. A note on the retired standalone server

Historically there was a **standalone** MCP server: `src/mcp-server.ts` compiled
to `dist/mcp-server.js`, run by Claude Code as its own `node` process over stdio.
It exposed seven read/sync "project tools" and could not import `vscode`, so it
operated purely on files under `~/.demo-builder/projects`.

That process has been **retired.** Its limitation was the whole reason: with no
`vscode` access it could never create projects, deploy meshes, authenticate, or
do anything that needed the live extension. The in-extension server replaced it
and now carries the full surface.

What survived the retirement, and why it matters when reading the code:

- **`src/mcp-server.ts` still exists**, but only as a **shared, `vscode`-free
  tool-registration module.** Its `registerProjectTools(server, projectsDir)`
  registers the file-based tools, and the in-extension server
  calls it (see §6). The standalone *bootstrap* (the `StdioServerTransport`
  process entry) is gone.
- Only **`dist/mcp-proxy.js`** is built as a standalone artifact now (see
  `esbuild.config.js`). There is no `dist/mcp-server.js`.

---

## 5. The transport chain, concretely

When Claude Code starts a session in a Demo Builder project:

1. It reads the project's `.mcp.json` (see [§12](#12-client-discovery--configuration))
   and finds an entry named `demo-builder` whose `command` is `node` and whose
   `args` point at `dist/mcp-proxy.js`, with `env.DEMO_BUILDER_MCP_SOCKET` set to
   this project's socket path.
2. Claude Code spawns `node dist/mcp-proxy.js` and speaks MCP to it over stdio.
3. The proxy dials the Unix socket at `DEMO_BUILDER_MCP_SOCKET` (retrying with
   backoff if the extension hasn't started listening yet) and then just forwards
   bytes both directions.
4. The in-extension server `accept`s that connection and serves the full tool
   catalog over it.

When the entry carries **no** `DEMO_BUILDER_MCP_SOCKET` — the global
`~/.claude.json` entry Demo Builder keeps at every start-up (AI-84) — the proxy resolves its own target
(`src/features/ai/server/mcpSocketDiscovery.ts`): the cwd-derived socket if its
file exists, else a newest-mtime-first liveness sweep of the socket directory
that connects to a running extension window (several open windows tiebreak to
the most recently started one). This is what makes genuinely global ops
(`create_project`, `list_projects`) reachable from an arbitrary cwd.

If VS Code isn't running (no server listening), a socket-pinned proxy simply
can't connect — the agent sees the `demo-builder` server as unavailable, which
is the correct behavior (the tools genuinely need the live extension). In
discovery mode the proxy instead fails fast with guidance ("open Demo Builder in
VS Code first") rather than spending the retry window.

---

## 6. Server lifecycle inside the extension

Wiring lives in `src/extension.ts`:

- **On activation** (and whenever the workspace folder changes) the extension
  calls `startInExtensionMcpServer(context)`. That disposes any previous server,
  resolves the current workspace's socket path, and constructs an
  `InExtensionMcpServer`.
- The server's `start()` creates the socket directory `0700`, then binds each
  socket under a **private** name (`<socket>.<pid>`), `chmod`s it to `0600`, and
  `rename`s it over the shared path. **Those file permissions are the access
  control** — only the OS user who owns the socket can connect (see
  [§11 Security](#11-security-model)). Two details are load-bearing: `chmod`
  precedes the rename so the shared name is never briefly world-readable, and
  libuv unlinks the pathname it bound, so the shared name must be one libuv never
  learns — otherwise `server.close()` deletes whichever successor holds it.
- **Per connection**, the server creates a *fresh* `McpServer` instance from the
  MCP SDK, wraps it in a logging shim (`withToolLogging`, see §11), registers all
  tools onto it, and connects it to the socket via the SDK's
  `StdioServerTransport` — which, despite the name, accepts any duplex stream, so
  we hand it the socket.
- **On deactivation / workspace change**, `dispose()` closes the server and
  **leaves the socket file in place**. Nothing unlinks the shared name: POSIX has
  no atomic unlink-if-inode, so "delete it only if it is still mine" verifies an
  inode and then deletes a *name*, and a successor's rename landing between the
  two gets deleted instead. The leftover file is harmless — the next bind renames
  over it, and every consumer probes liveness rather than trusting existence.
  `resolveProxyTarget` is split into liveness-first then existence-as-fallback for
  exactly this reason (see §3), so a leftover no longer short-circuits the proxy's
  fast "no window running" failure.

Tool registration on each connection happens in two layers:

1. `registerProjectTools(server, projectsDir)` — the shared file-based
   tools from `src/mcp-server.ts` (the name-by-name pin
   is `inExtensionMcpServer.test.ts`).
2. A `registerExtraTools` callback (injected by `extension.ts` so the server
   module stays free of `vscode`/handler imports) that calls every other
   `register…` function: descriptor tools, discovery, auth, Adobe, create/open/
   delete project, create from an exported file, cloud resources, storefront,
   project reset, apply updates, view tools.

---

## 7. How a single tool call flows end-to-end

Take `delete_mesh` as a representative action tool:

1. Claude Code → proxy → socket → the per-connection `McpServer` receives a
   `tools/call` for `delete_mesh` with `{ confirm: true }`.
2. The SDK validates the arguments against the tool's Zod `inputSchema`.
3. `withToolLogging` logs `[MCP] tool: delete_mesh` to the "Demo Builder: User Logs"
   channel and the **argument keys** (never values) to "Demo Builder: Debug Logs",
   then calls the handler.
4. The handler builds a **headless `HandlerContext`** via the injected
   `ctxFactory` (see §8) and dispatches to the *same* mesh-deletion service/
   handler the dashboard uses.
5. The handler returns an ordinary `HandlerResponse`; `delete_mesh` is a
   descriptor row, so `registerDescriptorTools` shapes it and wraps the result
   (`asRawText(shape(res, args))` — `shape` returns a string already). On the
   failure branch that text is `Error: …` prose, not JSON.
6. `withToolLogging` logs success + elapsed ms (or the error), and the result
   travels back out the socket → proxy → Claude Code.

No webview, no modal, no button — but the work is identical to the UI path.

---

## 7b. Connection scoping — the session's directory decides the project

Two agent entries are supported: the home chat (session at the projects root;
the dashboard's current-project pointer decides which project "this project"
means) and a session started inside a project directory (each project's
generated `.mcp.json`/AGENTS.md exist for exactly this). Since 2026-08-28 the
second entry is **connection-scoped**: the proxy writes a one-line
`#cwd:<path>` preamble as the first bytes of every connection (MCP framing is
newline-delimited JSON-RPC, so every legitimate first byte is `{` and the
preamble is unambiguous; bare clients — the probe, old proxies — skip it and
are handed to the transport untouched). The server (`connectionScope.ts`)
resolves the cwd to the containing project and, for that connection only:

- current-project reads load THAT project fresh from disk per call;
- saves never move the dashboard's pointer to that project
  (`workingProjectStateManager.ts`);
- `get_current_project` answers `scope: "session-directory"` (vs
  `"dashboard-pointer"`), so an agent can always tell why it got the project
  it got.

Decided by the owner after the battery's first tier-2 run measured an agent
inspecting one project while its tools acted on another.

### Every connection has its own working project (AI-15, 2026-10-19)

The same rule now covers every connection, not only scoped ones. A connection's
working project (`HandlerContext.agentWorkingProject`) starts as the session
directory's project, or unset; unset means it follows the person's current
project. It moves only by the agent's own action, and never moves the person's:

- `create_project`, `create_project_from_file` and `copy_project` build the new
  project as its own (`runProjectCreation`), so creation's saves leave the
  person's current project alone, and the agent's next tools act on what it made;
- `set_current_project` sets the connection's working project only. It used to
  run the projects list's "open project", which switched the person's project
  and opened its dashboard on their screen;
- `get_current_project` answers `scope: "agent-chosen"` once the agent has
  created or picked a project.
- while a connection follows the person's project, a read's answer gains one
  line when the person opened another project since the agent's last call,
  naming both and how to go back (`projectChangeNotice.ts`). A tool that
  changes something (it does not declare `readOnlyHint: true`) does not run at
  all then: its answer is an error naming both projects, and calling it again
  runs it on the new one (AI-76). A line on the answer came too late for a
  write, which had already landed. The project choosers (`set_current_project`
  and the three creators) are never stopped. The first call on a connection has
  nothing to compare with, so nothing stops it. An agent with its own working
  project is never told or stopped: nothing it does changed.

Screens keep their own project the same way (`openForCurrentProject` in
`bundledPanelCommand.ts`), and the lifecycle commands they and agents run take
the project's path rather than reading the current project.

## 8. The headless `HandlerContext`

Most of the extension's logic is written as **message handlers** that expect a
`HandlerContext` — a bundle containing the `StateManager`, the auth manager, a
logger, the `vscode.ExtensionContext`, and a `sendMessage` function for talking
back to a webview.

MCP tools have no webview. So `createHeadlessHandlerContext`
(`src/features/ai/server/headlessHandlerContext.ts`) builds a context where
`panel`/`communicationManager` are `undefined` and `sendMessage` is a no-op, but
the real `StateManager`, auth manager, logger, and extension context are present.
This lets a tool reuse a handler **as long as that handler never touches the
webview and never pops a modal dialog** (`vscode.window.show*Message`). Handlers
that *do* are not exposed this way; they get a purpose-built headless service
extracted from the UI code instead (e.g. `republishStorefrontContent`,
`deleteProjectFiles`, `applyBlockLibraryUpdateResolved`).

`extension.ts` passes a `ctxFactory: () => createHeadlessHandlerContext(...)` into
each tool group, so every tool call gets a fresh context.

---

## 9. Tool catalog

**[mcp-tools.md](mcp-tools.md)** — generated from the code that registers the tools,
by `npm run docs:tools`.

It used to be written here by hand. Measured 2026-08-30: 114 tools existed, 12 were
undocumented, and 6 documented tools had been deleted — `cleanup_dalive_sites`,
`evaluate_prompt`, `manage_github_repos`, `migrate_storefront_names` and
`github_change_account` among them.

That is worse than it sounds, because an agent reads the catalog to decide what it
can do: a phantom entry sends it hunting for a capability that does not exist, and a
missing one hides one it has.

## 10. Conventions every tool follows

These conventions are what make the surface predictable for an agent. New tools
**must** follow them.

**One envelope, two builders.** Every tool returns
`{ content: [{ type: 'text', text }] }`, built by `src/features/ai/server/mcpToolResult.ts`
and nothing else:

- `asText(value)` — serializes the value. The default; use it for any answer.
- `asRawText(text)` — wraps a string verbatim. For a refusal or error written as
  prose, and for the descriptor registrar's `shape()` output (already stringified).

**A failed call says so: `isError: true`.** MCP has two error mechanisms and they are
not interchangeable — a JSON-RPC error means the REQUEST was wrong (unknown tool,
malformed call) and is opaque to a model, while `isError` on a normal result means the
call RAN and failed. The specification asks clients to hand the second kind back to the
model so it can self-correct and retry with different arguments.

`asText` sets it from the answer's own top-level `success`, because handlers already
answer `{ success, … }` (Pattern B) — so the fact is present and this only restates it
in the protocol's vocabulary. An answer with an `error` has failed too, unless it says it did
something (`{ reset: true, error }`, and the same with `created`, `deleted`, `migrated`, `published`,
`renamed` and `written`) or that someone stopped it (`stopped: true`). What the window then shows is
`agentOutcome.ts`'s reading: done, failed, waiting on the user, or nothing, as for a call that is not
confirmed yet. `writeToolRefusals.test.ts` asks every write tool where nothing can be done, and fails
when one reads as done (AI-91). `asRawText` takes a string and therefore has to be TOLD:
`asRawText(text, { isError: true })`. The descriptor registrar does both — the handler's
failure branch and the confirm refusal, which is an input-validation error an agent
corrects by calling again with `confirm: true`.

**Only the top level counts.** Cancellation is
`{ success: true, data: { success: false, error: 'cancelled' } }` — a handler that ran
correctly and is reporting that the user backed out. Marking that as a tool failure
would tell an agent to retry something a person just declined.
`tests/features/ai/server/mcpToolResult-failureFlag.test.ts` (the builders) and
`tests/features/ai/server/toolDescriptors-failureFlag.test.ts` (descriptor rows) pin all
of this, including that case. Added 2026-09-11; before that the flag was set nowhere and every failure returned
as a success whose text happened to say otherwise.

So an agent **cannot** assume every response parses as JSON — refusals are prose,
including the shared `"<tool> requires confirm:true to proceed."`. It can assume
the envelope. Keep the JSON small and purposeful — it's consumed as LLM context
tokens.

`tests/features/ai/server/responseEnvelope.test.ts` enforces both halves of the
surface: descriptor rows at runtime (through the real registrar, including the
confirm-refusal and preflight early returns), bespoke tools at the source level
(a registrar module must import a builder and must not hand-roll the envelope).
The source scan covers `src/features/ai/server/` **and** `src/mcp-server.ts` —
the second is listed by name, because the first version of the guard scanned the
directory alone and the file-based project tools escaped it.

**Confirmation gating for destructive ops.** A tool requires an explicit
`confirm: true` when its effect is hard to walk back: it deletes something, or it
pushes/publishes to a live site. Without it the tool refuses and does nothing.

**The list of which tools those are lives in [mcp-tools.md](mcp-tools.md), generated.**
It used to be written out here, and on 2026-08-30 it named 8 of the 28 that are
actually gated — in the same document that explains, two sections up, why the tool
catalog stopped being hand-maintained. The list moved for the same reason the catalog
did, and the reason is sharper here: an agent reads this to decide what is safe, so an
incomplete list of destructive tools understates the blast radius of everything it
omits.

The same pass found the generator undercounting them — its metadata window was a fixed
600 characters after a tool's name, so a long description pushed `confirm: true` out of
range and four genuinely gated tools published as ungated. `set_console_apis` was one,
which is the worst possible one to get wrong: it says "set" and it REMOVES, its own
source comment calls it "a delete wearing a setter's name", and the catalog was telling
agents it needed no confirmation. Judge against the rule, not the verb — and if you are
checking whether something is gated, read the generated table rather than any prose.

Merely *mutating* is deliberately not the bar. Deploys (`deploy_mesh`,
`add_integration` for every entry but the ERP integration, which prepares the store and
takes `confirm` (below), `deploy_integration`, `redeploy_integration`,
`update_integration`, `install_integration`), lifecycle (`start_demo`,
`stop_demo`) and config writes (`update_project_config`, `rename_project`) change
state and are ungated, because they are idempotent or trivially reversible and
gating them would make the agent surface useless for the routine work it exists
to do.

This paragraph used to claim that *anything* changing state was gated. It never
was — and the overclaim hid a real gap: `promote_block_to_library` pushed a commit
and published to a live site ungated while its exact inverse
`remove_block_from_library` was gated. If you add a tool, decide against the rule
above, not against this list.

`load_erp_demo_data` (2026-09-27) is gated because it sets any ERP value changed by hand
back to Commerce's; it removes nothing. Like `reset_erp_records`, it ends by publishing each
filled ERP's customer prices into the companies' shared catalogs (AB-26z); prices not
published are the answer's `warning`, not a failure. Both, and `add_erp`, also answer
`data.mapping` (AB-26y): the website-to-sales-organization mappings the fill filled from the
ERP's own sales organizations and the ones it kept because they were already set.

`add_erp` (2026-09-28, AB-16) is gated although it only adds: it creates an Adobe workspace
and deploys a new ERP into it, which takes minutes and is undone only by `remove_integration`
on the new ERP's id. Since 2026-10-09 (AB-75) the gate is in its handler: a call without
`confirm` previews what every ERP will own once it is added (`data.preview`, the same numbers
the "Add another ERP" dialog shows, and `data.next` when the new ERP would own nothing), and
only `confirm: true` deploys, with the consent dialog. Its optional `owns` (AB-64) says which products the new ERP owns —
attribute or websites — and without it the default applies, `erp_owner=<its list id>`. An ERP
on "everything" is the catch-all for what no other ERP claims by attribute (AB-72), so adding
by attribute changes no other rule; only a website rule narrows such an ERP, to the websites
left over. The answer's `owns` / `existingOwns` say the rules saved in words, and its
`warning` what the user still has to do, including products two rules both claim.
`assign_erp_products` and `add_erp_owner_to_attribute_sets` (2026-10-09, AB-74) preview
WITHOUT `confirm`, so they are not refused by the descriptor's confirm gate: a call without
it reads Commerce and answers what would change, and writes nothing. With `confirm: true`
they raise the consent dialog and write. `assign_erp_products` dispatches into the same
handler as "Assign products" on an ERP's card: it writes `erp_owner` on the chosen products
in one Commerce bulk call (`V1/async/bulk/products/bySku`), follows the bulk to its end,
records each product's previous value on the ERP, and applies ownership across every ERP.
`add_erp_owner_to_attribute_sets` is the fix the erp-attributes setup step offers. Their
undos, `undo_erp_assignment` and `remove_erp_owner_from_attribute_sets`, follow the same
pattern and dispatch into the same handlers as the card's "Undo last assignment" and the
setup guide's "Take erp_owner out again".
`prepare_commerce_store`, `undo_commerce_store_preparation` and `set_commerce_config`
(2026-10-10, AB-77) take the same shape: without `confirm` they read Commerce and answer what
would change, and write nothing; with `confirm: true` they raise the consent dialog and
write. The first applies an integration's setup steps through one engine shared with the
setup guide's Apply all and per-step Apply — settings through
`PUT /V1/system/config` (whose `errors` list under HTTP 200 is read on every write), the
`erp_owner`/`brand` attributes, a warehouse and stock per ERP, a shared catalog per company
— checking each step first and skipping one a datapack already did, and recording what each
changed on the integration so the second puts it back newest first (a source it created is
disabled, not deleted: Commerce cannot). The undo keeps what changed since and says so in one
line per step (`steps[].kept`, datapack-engine step 06): a setting no longer holding the value
written, a shared catalog holding what the run did not put there, a stock holding a source the
run did not link, a source changed since. The third writes settings outside a catalog step and
records the previous values on the project, which `undo: true` writes back. The setup
checklist tools say which steps are applicable (`setup` on the item) and which were applied
(`setupApplied`). `add_integration` for the ERP integration runs the same engine before its ERP
is filled (owner, 2026-10-22), so it takes the same shape for that one entry: without
`confirm` it answers what preparing the store will change (`data.preparation`) and adds
nothing; with `confirm: true` it adds. Every other add is ungated, as above. Details:
`docs/systems/erp-integration.md`, "Preparing the store".
The ERP tools that act on one ERP (`load_erp_demo_data`,
`open_erp_screen`, `run_erp_rest`, `write_erp_rest`, `get_erp_status`) take an optional `erp`,
the ERP's component id, and default to the integration's first, except `load_erp_demo_data`,
which fills every ERP without it. `reset_erp_records` takes no `erp`: a reset always covers
every ERP and closes off the orders they hold (AB-16n). `get_erp_status` lists every ERP the
integration serves — each row with its `listId`, the value a product's `erp_owner` takes to
route to that ERP (AB-51) — and its live health is the named ERP's.

`reset_erp_records` (2026-09-14) is gated for the same reason `uninstall_datapack` is: it wipes
every ERP the ERP integration serves, cancels the open orders they hold (a cancelled order
cannot be reopened) and undoes what those ERPs wrote into Commerce companies. Its read, `get_erp_status`, is not. `open_erp_screen` (2026-09-16) is gated for
`open_url`'s reason: it opens a browser window.

The demo ERP's demo controls (2026-10-02, AB-59): `set_erp_appearance` (a theme and/or a colour,
`PATCH settings`) is agent-only, since people set the ERP's look on its own screen; the
downtime pair dispatches into the same handlers as the card's "Simulate downtime":
`start_erp_downtime` (`POST settings/maintenance`, 1–1440 minutes, default
30) and `end_erp_downtime` (`DELETE settings/maintenance`). Only `start_erp_downtime` is gated,
with a consent dialog: while it lasts the ERP refuses every call, so the integration's orders
wait. The look is cosmetic and ending the downtime restores the ERP, so neither is gated. Whether
a downtime is running is `run_erp_rest` on `health` (`maintenance`).

Both block-library gaps were closed together on 2026-08-16, and they are the
worked example of the rule: `promote_block_to_library` was ungated because it
only *adds* things, and `refresh_block_library` because "rebuild" sounds local.
Both push to a live site. Reach, not intent, is what decides.

`write_page` and `publish_page` were the last two content tools open, and closed on
2026-10-04 (owner: "Yes, write_page should ask"). Both are `confirm:true`-gated and
raise the consent dialog: the sign-in pre-flight
runs first, then the gate, so the refusal can name the storefront (`org/site`) and the
page, and for `write_page` whether it publishes (`site`, `path`, `publish` in the
refusal). A write WITHOUT `publish` is gated too: it replaces the DA.live source the
live site is built from, and the page's next publish, by anyone, ships it. The dialog
shows the page and, for `write_page`, the `publish` flag; neither is session-grantable.

`read_page`, `write_page` and `publish_page` also reach a demo package's shared DA.live
content source, the site new projects of that package copy their pages from (owner,
2026-12-08). The optional `demoPackage` argument takes a package id and is resolved by
`packageSourceSite.ts` to the one `contentSource` the package's storefronts declare; an
unknown id, a package with no source, or one whose storefronts name different sources is
refused, so no other site can be named. Same calls and gates; the refusal and the answer
carry `site`, and the dialog adds a line naming the site and saying new projects copy it.

`read_page_history` takes the same `path` and `demoPackage` and answers a page's saved
versions in DA.live (its `versionlist`): when each was saved and by whom, newest first,
at most 50 with a `total`. It exists to find when and by whom a change entered a page
(EDS-126). Every save made through Demo Builder carries the SC's own DA.live sign-in, so
the list cannot say whether a save came from Demo Builder, an agent or the SC in the
editor. To tell them apart, match each save's time against other records, such as the
session that made it.

Note the shape of the refusal differs by tool. Most return an error and do
nothing. `apply_updates` is the one that reports what *would* happen: no
`confirm` = a read-only "here's what's available". Don't assume the dry-run
behavior generalizes. With `confirm:true` it raises the consent dialog (2026-10-16,
EDS-51): it rewrites storefront code, and `onClash: 'reset'` discards the
user's own edits; `onClash: 'keep'` leaves a clash in the local storefront copy for the
agent to fix (EDS-57). A storefront built on Demo Builder's tested boilerplate is brought to
that tested version with its fixes put back, and is never reset to the bare template;
its way through a conflict is `reset_project`. A storefront built from a colleague's demo that the
colleague has since reset to its template is counted in `summary.templateSourceReset` and left out
of `confirm:true`: applying it replaces the storefront with the reset, so `includeSourceReset: true`
only when the user chose it (2026-11-03). That selected row uses the shared template reset
directly, not a merge from the old source version; the storefront's configuration files stay
preserved. The Updates window runs the same reset when the user ticks that row.

`report_demo_builder_issue` (Report to Demo Builder, 2026-11-19) is what an agent uses when it finds
the cause of a failure in Demo Builder itself, instead of changing Demo Builder's own code: it opens a
GitHub issue draft on the public repository's new-issue page, every text value from the SC's project
manifests taken out unless it is Demo Builder's own public word (`demoBuilderIssue.ts`), and posts
nothing; the SC reads it and submits. Requires `confirm:true`. Fix with AI's prompt points the agent at
it. Every paragraph, list and code block of each field arrives. A report too long for the link opens
cut, with a note at its top saying so, and the whole report is put on the SC's clipboard first to
paste over it (the response says `cut: true`); nothing is dropped silently.

`finish_storefront_update` (EDS-57) previews the same way: without `confirm` it returns the
kept clash's files, the ones still carrying conflict markers, and the diff that would go
live. With `confirm:true` it raises the consent dialog, then checks the fix (still the
current update, only the clashing files changed, no markers, the JavaScript and JSON
parse), pushes one commit with the user's token and records the version; with `leave:true`
it drops the fix instead. It takes the project by name, because the Updates window's Fix
with AI starts on Your Projects, where the open project can be any other. The agent never
pushes a fixed clash itself: the tool is the one path that checks it and records it.
When the fix is finished or dropped (by `leave:true`, or because a newer version came out)
the tool tells the user itself, with a notification (a finished one offers the live
storefront) and, when the Updates window that kept the clash is still showing that run,
by flipping its row (`fixEndedNotice.ts`, EDS-56). The answer's `scNotified` is the
sentence the user was shown, so the agent need not send them to look.

**Extra-strict gating for irreversible ops.** Some tools require a `confirmName`
that exactly echoes the resource, so an agent can't destroy the wrong one on a
fuzzy match — `delete_project`, `delete_github_repo`, `delete_adobe_project` and
`delete_adobe_workspace` among them. Each tool's description says what it echoes; the generated
[`mcp-tools.md`](mcp-tools.md) lists them (search it for `confirmName`).

**Whether a deleted storefront is really down.** `cleanup_dalive_site` and
`delete_project` (with `deleteDaLiveSite`) run the storefront teardown. It unpublishes
what Helix lists as published, not only what DA.live still holds, then checks the live
host. `stillPublished` is false only when that check found the pages gone;
`publishState` (`down`, `still-live`, `sign-in-refused`, `unknown`) and `publishSummary`
say which, in words, including "could not tell" (EDS-33). `delete_project` carries
`publishSummary` under `daLiveSite`. When the check finds pages still live (`still-live`),
or AEM answers 401/403 to the listing of what is published or to the product pages
(`sign-in-refused`), the teardown stops there: the DA.live content, the site settings
and, for `delete_project`, the repository and the project are kept, `stopped` says why,
and `delete_project` answers `deleted: false` (EDS-65). Deleting them would leave a live
site with nothing to take it down by. `unknown` (could not tell) does not stop it.

**A storefront's repository needs a working DA.live sign-in to go.** Its code on
aem.live is removed file by file after the repository is deleted, and the files can only
be listed while the repository exists (EDS-67). So `delete_github_repo` and
`delete_project` first ask IMS whether the DA.live sign-in still works; with none, or
one IMS refuses or cannot be asked about, the repository is kept (`kept: true` /
`stopped` with the sentence to sign in to DA.live and delete again), and `delete_project`
keeps the project too.

**The site's AEM configuration goes with its repository.** Once a storefront's repository
is deleted, its AEM Configuration Service record (`/config/{owner}/sites/{repo}.json`, with
the site's access grants and publish keys) is deleted too, and a re-read confirms it is gone
(EDS-73). `delete_github_repo` answers it as `siteConfiguration`, and `delete_project` under
`githubRepo.siteConfiguration`: `{ removed: true }`, or `removed: false` with `summary`, the
sentence for the user, and `agentDetail` when the service said why. A kept repository keeps
its record. The Delete window lists anything left this way under the project's row.

**A record outlives nothing it should (EDS-117).** A repository with no `scripts/aem.js`
still loses its record when it has one: a creation stopped before its code landed may have
registered the site. And a repository GitHub already answers 404 for is not an error: the
delete answers `repositoryAlreadyGone: true` and removes the orphaned record if there is one,
so `delete_github_repo` with the gone repository's `owner/repo` is how an agent clears a site
entry left behind. It answers `deleted: false`; `siteCode` says whether aem.live still serves
the code, which can no longer be listed for removal; `siteConfiguration` is there when a record
was found, and also when it could not be checked (no DA.live sign-in, or a read that failed).
A project's delete and a stopped setup remove the record even when it cannot be read first,
since their storefront registered it.

**A project's API Mesh and integrations go with it unless the call says not to.** `delete_project`
takes `removeAdobe`, the Delete window's "Remove the API Mesh and Integrations" box (AB-87, owner
2026-12-07), which starts ticked: left out, it is `true`; `localOnly` refuses it with a `note`. Each
one is removed through the Integrations screen's own Remove (`removeWithCleanup`, handed in as
`projectDeleteAdobeDoor`), AFTER the storefront, because a forced Adobe sign-in cancels the DA.live
sign-in the storefront part needs. With nobody to ask, Adobe must already be signed in; the org and
the App Builder permission are checked too, and a refusal from any of them is known before anything
runs, so the call answers `deleted: false` and deletes nothing. Each one in an Adobe workspace
another local project uses is kept: `adobe.kept` says which project, and `adobe.left` lists what
stayed (a mesh or integration in a workspace of its own still goes). A removal that stops keeps
the project (`deleted: false`), and `adobe.left` names what is still in Adobe. The answer's `adobe`
carries `removed`, `left`, and `warnings` for what a removal that went through could not clean up.
An Edge Delivery storefront the same call did not take down (its repository and DA.live site kept,
or their deletion did not go through) is republished without what was removed, as Remove does (owner,
2026-12-07); when the demo needs the API Mesh, `warnings` then says the storefront won't work
without it.

**A project's datapack data comes out only when asked.** `delete_project` takes `removeData`, the
button's "Uninstall Datapack" box (walk F96, 2026-11-09): the data the project's datapack put in
its Commerce instance, removed FIRST, through the reset's own removal, so a removal that does not
finish, or one that left part in Commerce on purpose, deletes nothing and `error` says why (for part
left behind, "Part of its datapack was left in Commerce, so the project was kept: " and the engine's
note; step-07 D1). The user's changes in it are settled as
`uninstall_datapack` settles them: saved into their own pack without asking; when the pack is not
theirs, the call answers `code: CHANGES_NEED_ANSWER` and deletes nothing until `changes` is `keep`
with `saveAs`, or `drop`. What the user added that keeps part of it in Commerce is settled first, by
`added` (`ADDED_NEED_ANSWER`, under `uninstall_datapack` below). `changes: drop` loses the user's changes in any pack, their own included, as the window's Without Saving answer does (step-05 S1). It is off unless the call asks, `deleteAll` never turns it on (it writes to
a store), and `localOnly` refuses it with a `note`. `datapackData.removed` in the answer says whether
it went; a project with no datapack Demo Builder installed answers `removed: false` with a `note`. A
`removed: true` answer can carry a `note` too: the user's own datapack the changes were saved into
first, and what was taken out of the datapack's shared catalog and stays in the store (DI-25).
Deleting a datapack itself is the library's job (`delete_library_datapack`); a project delete never
does it (the `deletePack` argument, which deleted every version of the project's pack, was removed
the same day).

`delete_page` deliberately uses the plain `confirm: true` gate instead — it removes
one page from the current project's own storefront, not a whole repository or site.
That proportionality holds only because the page path is confined to the current
site; see the traversal note in the content-authoring section.

<a name="auth-handoff"></a>**Auth handoff instead of silent failure.** Tools that
need credentials pre-flight the relevant provider and, if not signed in, return a
structured handoff rather than erroring:
`{ needsAuth: 'github' | 'dalive' | 'adobe', message: '…check get_auth_status, then sign_in(...)' }`.
The agent then drives `get_auth_status` / `sign_in` and retries. This keeps the
human-in-the-loop browser sign-in flows working through an agent.

**Progress as a captured timeline.** There's no progress bar on the agent
surface, so long multi-step tools (`reset_project`, `apply_updates`) collect
their per-step messages into a `phases` array and return it, so the agent can
narrate what happened.

**Single source of truth.** A tool is an adapter. It calls the same service the
UI calls. When the UI logic was entangled with modals/progress, the headless core
was *extracted* and both call it — never copied.

**Re-runnable failures.** Idempotent operations (e.g. `reset_project`) report
`rerunSafe: true` on failure so the agent knows it can fix the cause and call
again.

### One reset, two kinds of project (2026-10-03)

`reset_project` is the agent's door to the same action as the Reset button, and it
dispatches the way the button's handler does: an Edge Delivery project goes to
`executeEdsReset` (storefront repo, DA.live content and config back to the
template; the site stays up while the content is replaced, and afterwards any page
still published from before that was not republished is unpublished: `leftoverPages`
in the answer says `removed`, `some-left`, or `not-listed` when Helix could not say
what is published, in which case old pages may still be live (EDS-33); a headless
project goes to `executeProjectReset` (components deleted and installed again;
integrations and configuration kept), the same steps a batch row runs through
`runProjectResetAnswered`. Before that date the tool was `reset_eds_project` and
refused a headless project. The headless half refuses a running demo and names
`stop_demo` rather than stopping it unasked, and asks for the Adobe sign-in only
when there is a mesh to redeploy. Nothing undoes a reset — it is the return to
zero — which is why it is consent-gated (`reversibility.ledger.json`).

**The window's storefront reset, with nobody to ask (PL-104 fix 1, 2026-11-18).** An Edge Delivery
`reset_project` runs `resetEdsProject` (`edsResetRun.ts`), the same reset the Reset button and an Edit
run: listed as resetting while it runs, and the same pre-flight. Where the window would show a
dialog, the agent is refused with the reason and nothing is reset: a missing sign-in is a
`needsAuth` handoff (Adobe for any project carrying an Adobe org or an ACCS backend), the wrong
Adobe organization answers `ORG_MISMATCH`, and a missing AEM Code Sync app answers
`errorType: APP_NOT_INSTALLED` with the `installUrl` to give the user. The reset always restores
the block library and checks the CDN; the tool no longer takes `includeBlockLibrary` or `verifyCdn`.

**An added demo's source, checked as the button checks it (owner, 2026-11-14).** Before anything is
touched, a storefront built on an added demo has its source checked (`decideResetSource` in
`resetSourceDecision.ts`, which the Reset window runs too): a repository that can't be reached
refuses with the same sentence the window shows and `errorType: DEMO_SOURCE_UNREACHABLE`, nothing
reset; when only the demo's pages can't be reached, the reset keeps the storefront's content, resets
the code, and `note` says "Content kept: the demo's pages can't be reached." (a note, not a
`caveats` line: kept on purpose, as the batch row and the Edit say it). Until then the
agent's reset cleared the content and left the site empty.

**Uninstall Datapack on a reset (step-05 S7, 2026-11-13).** `reset_project` takes `removeData`,
`changes`, `saveAs` and `added`, the same arguments `delete_project` takes, and both kinds of reset run the
Reset window's own datapack step with them (`removeAnsweredDatapack`, the answer passed as given):
a headless reset removes the data once the components are read and before anything is removed, a
storefront reset before the storefront reset runs, as the window's does. With no answer, the user's
changes in their own pack are saved into it; changes in a pack that is not theirs make the call
answer `code: CHANGES_NEED_ANSWER` with nothing removed and nothing reset, until `changes` is
`keep` with `saveAs`, or `drop`. `changes: drop` loses the user's changes in any pack, their own included, as the window's Without Saving answer does (step-05 S1). `datapack` in the answer is the window row's line for what happened
(uninstalled, part of it, part left in Commerce with the engine's note, or not, with why); a removal
that stops does not stop the reset. The
consent dialog shows the Uninstall Datapack choice under the open project's name.

### A creation's name, and a creation that fails (2026-10-16)

The `projectName` a creating tool takes is the name as the user says it, spaces included. It
becomes the title and the folder name is made from it (`projectNaming`, which the rename uses
too); the answer has both, as `title` and `name`. A tool that takes an existing project takes
either, in any letter case (`projectByName`). A title two projects have is refused, with both
folder names (AI-86).

`runProjectCreation` — which `create_project`, `create_project_from_file` and
`copy_project` all end in — first runs the wizard's own name check
(`projectNameProblem`): an unsafe name, or one a project already has, is refused before
anything is built. Creation removes whatever folder already has the new name, so
without the check an agent reusing a name deleted that project (AI-73). When creation
then fails, `cleanupFailedCreation` removes the half-built project and any API Mesh the
creation made, as the wizard does. A mesh the workspace already had is never counted
as made, so it is never removed. A storefront provisioned before the failure stays, as
it does in the wizard. A re-run uses it by passing `adoptExisting:true`: the repository
(`githubOwner`/`repoName`) and DA.live site (`daLiveOrg`/`daLiveSite`) are taken as they
are, the wizard's "use existing" choice for both, with no reset of the code and no new
copy of the content. The same flag rebuilds a deleted project whose storefront survived. `resetExisting:true` is
the wizard's Reset to Template instead: the named repository is wiped and made again from
the template, and the site's content is copied fresh. The two are refused together.

The creation step itself runs through `runCreation` (`creationRun.ts`), the function the
wizard's `create-project` handler calls too, so every door has the same 30-minute limit
and the same stop (PL-104 fix 14). `cancel_project_creation` stops a running creation by
the project's name, whichever door started it: it dispatches the wizard's own
`cancel-project-creation` handler, given the name, because an agent call has no panel to
cancel from. A stopped creation is cleaned up as a failed one is, and the same holds for
the wizard's Cancel and the 30-minute limit: creation checks the stop before each step, so
the step that was running finishes and no other starts, and `runCreation` answers only
once that step has ended, so the cleanup sees what it made (F274). A step that never ends
is waited for `TIMEOUTS.PROJECT_CREATION_STOP_GRACE`; then cleanup runs anyway and the
error says a step was still running. Storefront setup before the creation step holds the
same stop (F275): `runProjectCreation` claims it for the project's folder when the run
starts (`claimCreationStop`), and setup and creation each join it, so
`cancel_project_creation` finds the run in either. Stopped during setup, the running step
finishes, no other starts, and setup then removes the repository it created and the new
DA.live site it began writing (`storefrontSetupStop.ts`, through the delete path's
`performEdsCleanup`). The agent has nobody to answer a sign-in, so a removal that needs one
is refused and the answer (`stopped: true`, `left`) names what stayed. A repository or site
the run was handed (`adoptExisting`) is never removed. The 30-minute limit covers the
creation step, not storefront setup before it, which has its own 30-minute wait for the
AEM Code Sync GitHub App; Stop ends that wait.

A step that fails pauses the creation rather than ending it (F307), as the wizard's
creation screen does. The call answers `paused: true` with the step, the reason (plain words), the
run's own words behind it as `agentDetail` when there are any (PL-124), and the
answers it can give (`Retry` or `Check Again`, and `Skip This Step` once a fix attempt
has failed too and the project's code is on disk), every step before it done, while the run waits. The agent fixes the
cause with its tools and answers with `continue_project_creation`, which hands the answer
to the run (`creationAgentPause.ts`) and waits for the next pause or the end, answering as
`create_project` would. The run's 30-minute limit does not count while it waits.
`cancel_project_creation` stops a paused run like a running one.

The AEM Code Sync wait answers the same way (AI-94). Storefront setup and the creation step
are one run the call waits on, so when setup waits for the app on a new repository the call
answers `paused: true` at once, with a reason naming the repository and the install page, a
`hint` saying only the SC can install it, and `Check Again` as the answer
(`githubAppAgentPause.ts`). The wait goes on meanwhile and the run resumes by itself once
the app is there; `Check Again` checks once at once and answers paused again while the app
is still missing. Until 2026-12-07 setup ran before that wait, so the call answered nothing
for the whole wait and the agent's request timed out first. The wizard keeps its install dialog.

### Creating from an exported file (2026-10-03)

`create_project_from_file` takes an absolute PATH to a file `export_project_settings`
(or the projects list's Export) wrote. The path is checked at the boundary (absolute,
exists, a file, under 1 MB) and the text is read through `readProjectFile`, which
reads the version-2 file Export writes, migrates a version-1 file from before
2026-10, and strips every credential. Creation then
runs through `runProjectCreation` — the same function `create_project` ends in — with
the file's package, stack, addons, settings, block libraries, integrations (custom
sources and API picks included), mesh, datapack and store structure as its inputs.
The integrations are derived by `integrationStateFromSettings`, the function the
wizard's edit AND import modes use, so the wizard's Import and this tool agree.

The file never decides the receiver's sign-ins, Adobe workspace, storefront
repository or DA.live site, or any credential. The answer says what came from the
file (`fromFile.applied`), what did not and why (`fromFile.notApplied`), and which
credentials the new project still needs (`stillNeeded.credentials`, read from the
components' declared env vars against `SECRET_ENV_KEYS`). Like `create_project` it is
gated by `confirm:true` and is not on the consent-dialog list.

Given a `.zip` (2026-11-18, EDS-72), it reads a demo bundle: the setup decides as a project file
does, and storefront setup is handed `edsConfig.bundleSource` so it makes the project's own new
repository from the bundle's storefront (`storefrontSetupBundle.ts`) instead of from a template.
A bundle with no setup or no storefront is refused before anything is created, as is one whose
setup names a headless stack. Creation records `importedFrom` with the pushed commit, which
`reset_project` restores and names in its `restored` answer.

`copy_project` (2026-10-04, PL-56f) is the projects list's Copy from Existing without
its picker: it takes the source project's NAME, loads it without saving it back, and
reads it the way the human Copy does — `copySeedFromProject`, the file Export writes
read back through `readProjectFile` — then goes down `create_project_from_file`'s own
second half (`createFromProjectFile` in `createProjectFromFileTool.ts`). So a copy
carries what an import carries and nothing more: never a credential, and the source's
storefront only as provenance. An Edge Delivery copy gets its own repository and
DA.live site (owner, 2026-10-04): it needs `repoName`, `daLiveOrg` and `daLiveSite`
like an import, and naming the source's own repository or site is refused before
anything is created. The answer reports `fromProject` where an import reports
`fromFile`. Gated by `confirm:true`, not on the consent-dialog list, undone by
`delete_project`.

### Store scope at creation (AI-11, 2026-10-03)

`create_project`, `create_project_from_file` and `copy_project` take an optional `storeScope
{ website, store, storeView }` — the input `configure_project` takes, from the one
schema in `storeScope.ts`, so all three agree on what a valid scope is (all three
codes, as text) and where it is stored (the backend's `ACCS_WEBSITE_CODE`,
`ACCS_STORE_CODE`, `ACCS_STORE_VIEW_CODE`). It is checked before anything is created,
and refused when the stack has no backend to hold it. It reaches the creation that
generates `config.json`, so a storefront built on a store other than the demo's is not
published with the wrong codes first and corrected after. On the file path the call's
codes win over the file's; omitted, the file's codes stand.

On ACCS, a given `storeScope` is also checked the way the wizard's and Configure's store
pickers check it (EDS-46): one anonymous Catalog Service search for that store view
(`storeViewProducts.ts`). When it finds no products, or the scope has no search index, the
answer carries `warnings: ["Guests won't see any products in this store view."]` — the
same sentence the pickers show. It never blocks or fails creation, and a check that cannot
answer (timeout, network, HTTP error) adds nothing.

### The storefront report (EDS-13f, 2026-10-03)

`get_storefront_report` (read-only, GitHub sign-in) answers the same report as the
Diagnostics section: the storefront's boilerplate
against Demo Builder's current one, its lineage, what Demo Builder wrote, the content's links
to pages that do not exist, and `summary`, the words the SC reads. `needsReset: true` (and
`storefrontNeedsReset: true` in `get_project_status`) says the storefront is behind how Demo
Builder builds storefronts now (`storefrontChanges.ts`); `reset_project` is the way up to date.
The dashboard's report window and the `Demo Builder: Storefront Report` command were removed
on 2026-10-23 (EDS-64); `reset_project` answers the fresh copy's broken links as `brokenLinks`.

It no longer lists Demo Builder's fixes, and `reset_project` and `create_project` no longer
take `applyFixes`: there is nothing to ask. Creation and reset apply every live patch in the
shipped ledgers that fits the storefront's code, an added demo's included (owner, 2026-10-23,
EDS-64; `knownPatches.ts`).

### Category pages and the catalog menu (EDS-24, EDS-61)

There is no catalog menu tool and no category page tool. The category pages and the nav
switch are part of storefront setup: project creation, `reset_project` and `republish`
(and the dashboard's Reset and Republish) each run the same step, `catalogMenuStep.ts`,
when the storefront's own repository has `blocks/catalog-menu/` (the Demo Builder Blocks
library) and the product page overlay is on. Each category's page is its own url path
(`/signs`): an authored DA.live page there, or else the one the shared `render-pdp` overlay
makes from the site's `/categories/default` template. The step first publishes
`/authored-category-pages.json`, the sheet listing the authored addresses, which the
overlay steps aside for (and without which it renders no category page); then it
publishes every category page (generated ones on ACCS), writes a starter template when the
site has none, takes down pages of categories the store no longer has, adds the menu line
and the block to `/nav`, and keeps a record on the storefront instance
(`metadata.catalogMenu`). The step's sentence comes back on `reset_project` and
`republish` as `categoryPages`: how many pages were published, how many authored pages
the sheet keeps, any removed, and any edited page it kept.

So an agent that wants the menu gone deselects the library and resets (confirm-gated).
A category added in Commerce later needs nothing: its page is published on its first
visit, and `republish` publishes every page again (the way to make a template edit, a
renamed category, or a page an author just wrote at a category's address show). `check_category_pages` and `add_category_pages` were removed on
2026-10-22 with the per-category DA.live pages they wrote. See
`docs/systems/category-pages.md`.

After a store change (EDS-44) the pages belong to the old store. `configure_project`'s
note then says the republish also replaces the product and category pages. `republish`
does it when the project's `edsStorefrontState.catalogPagesPending` is
set and its own config publish reached the CDN: the old store's product and category
pages come off, the new store's are published (an edited page Demo Builder wrote is
kept). Both answer `storePages`, the one sentence the SC reads in Configure ("Now on
CitiSignal: 11 category pages and 39 product pages published. 30 old product pages
removed."). One service does it for every door (`storeScopePages.ts`).

A `configure_project` change that points a project holding a datapack at another Commerce
instance (step-07 D6) applies nothing and says so: the datapack would stay in the instance
it went into, where nothing could then uninstall it. The agent uninstalls it first with
`uninstall_datapack`, or calls again with `installedDatapack: "keep"` once the user agrees to
leave it there. Configure's Save asks the SC the same question
(`datapackLeftByChange`, `connectionChange.ts`). The install record notes the instance
(`instance`), and every removal, save and changes read stops when the project now points
at another one (`installedElsewhere.ts`). The engine refuses the same itself: an install
again, a removal, or the removal an import runs for the pack it replaces, on another
instance, writes nothing (`instanceKey.ts`). An Edit that changes the connection asks
before it rebuilds (`executorEditConnection.ts`).

### Installing a datapack again, and saving the store back (datapack-engine step 05, 2026-10-29)

With Demo Builder's engine, `install_datapack` on a pack it already installed in the project
brings what it made up to the pack, takes out what the pack no longer has, and keeps anything
changed in the Admin. It never overwrites that: the outcome `get_datapack_import_status` reads
carries one line, `note` ("Kept 2 things you had changed in the Admin."). The start itself still
answers only the job's id, so that line arrives with the outcome, not with the start.
`preview_datapack_changes` (a read) says beforehand what an install would do: counts per data kind
and at most three names per count, never rows; with `added: true` it also answers `added`, what the
user added by hand since the install that a save would take (step-07 E1). `save_store_changes_to_pack` (confirm-gated) saves
the store's copy of the pack into the datapack library, Save or Save As (2026-11-03): without
`saveAs` the new latest save of the pack the project uses, only when it is the user's own (the save
before it is kept for `undo_last_save` and older saves are deleted, Phase 2); otherwise it
writes nothing and answers `data.needsName`, and `saveAs: {displayName}`
makes a new pack of the user's under that name (a name the user already has for one of their own
datapacks is refused). Either way it saves what the install record lists and
the installed version's own products, attributes and sets, read from the store, leaves the pack
installed as it was, moves the project onto the new save (recording the store and the pack it was
made from), and changes nothing in Commerce; `undo_last_save` goes back to the save before it. There is no automatic pack per demo.
Step 14 (2026-10-30): it takes `selections` too (`{kind: {field: [ids]}}`, the service's export
shape; kinds and fields in `src/features/data-installer/pickableKinds.ts`), only for a save with no
pack: a save from a pack takes everything the demo uses and is refused with `selections` (Add Unused
Items removed, 2026-11-10). A pick never joins the install record, so removing the pack leaves it.
With no pack named it reads the project's when Demo Builder installed it, else saves the
picks alone (send `saveAs`): a pack from a store Demo Builder did not fill, which the project then uses.
It answers `unnamed` (ids kept because the store could not name them) and `leftOut` (what the store
has, of products, gift cards, categories, cart rules, customers and companies, that the version
does not hold), both also in its message, and a version the install's own parsers would refuse is
not saved. `list_datapack_export_items` lists one kind of the project's store to pick from
(website-scoped where Commerce scopes it, less what the pack being saved holds, counted in
`inPackCount`), and `create_datapack` is the same save, sent `selections`, `saveAs` and
`confirm`. Both saves take `wholeKinds` beside `selections` (step-07 E2): data types saved whole, each
listed inside the save, so a whole type needs no ids; an unknown type is refused, and both are
refused with a datapack. The fields that name a pack (`datapackName`, `version`, `dataTypes`) are an ACO pack's
alone and refused on a save, and the name echo applies only to a call naming a pack. The Data
Installer service's own engine and export, and the Engine setting that chose them, were
deleted on 2026-11-06 with the setting (DI-12): the service had ignored the Commerce credentials a
caller sends since 2026-10-27. Agents cannot write into the Data Installer (D7, datapack-simplification
Phase 8): `copy_library_datapack_to_installer` was removed and `add_datapack_from_file` forces `target: "library"`
(`argDefaults`), as the screen hides both behind `INSTALLER_WRITES_SHOWN`. A pack only the Data Installer
holds is installed by Demo Builder. `delete_library_datapack` refuses a Demo Builder datapack ("Demo Builder
datapacks can't be deleted."), as the screen offers no Delete on one (step-07 A1), and takes `everyVersion`, as the screen's Delete
does for a datapack of saves, and `keepSettingsLayer`, which leaves the layer of the same version: the
file load's one Delete removes only what the load made (step-07 F2). `add_datapack_from_file` takes `saveAs`,
the screen's Keep Both for a file whose datapack is already in My Datapacks: a new datapack under that
name, the first left as it is (step-07 F1). The datapack tools' descriptions, narration and consent copy use the
Datapacks screen's words (Install, Uninstall, Switch, Save As New, Add from File, Delete, "Demo Builder
datapack"), and since step-07 A3 (owner answer Q5) so do the tool names: `install_datapack`,
`add_datapack_from_file`, `read_datapack_file`, `uninstall_datapack`, `create_datapack` and
`mark_demo_builder_datapack`, whose argument is `demoBuilder`. There are no aliases for the old names.
A creation install that does not end in success, a partly installed one included, is recorded on
the project (step-04 S7, `installFailure.ts`), and `get_datapack_import_target` answers
`installFailed: {shown, retries, agentDetail?}` while the project names that datapack (`shown` in plain
words; `agentDetail` the run's own words, when they differ from it, PL-124 DI-27). A later
`install_datapack` of it clears the record on success and adds one to `retries` on failure;
the project naming another datapack, or none, drops it. A project file never carries it.
A project's datapack records the store that holds it (`installer` or `library`): creation, a copy
and a project file install from that store, `configure_project` takes it as `datapack.store`, and
`create_project_from_file` answers `datapackNote` when the pack named can't be read (the pack it
was made from, or none, is installed instead) or a colleague's private pack is copied into your library first, as a pack of yours. `install_datapack` installs only the `dataTypes` named and
what they need, and leaves the rest of the pack alone; `validate_datapack_import` and
`preview_datapack_changes` decide it the same way. `uninstall_datapack` takes all the install record
lists, whichever `dataTypes` it is sent (it may be omitted), and its job reports the kinds on the
record; a pack the service installed has no record, and is answered with Clear Demo Data. Every removal path, `uninstall_datapack`
included, keeps a category or set the pack made that holds something it did not, and the
outcome's `note` says so ("Kept the set Racks: it holds 2 products you added.").

**An uninstall offers to remove everything (DI-40, 2026-12-04).** No removal deletes anything the pack
did not make unless the user agreed to it by name. Before anything is saved or removed, `uninstall_datapack`,
`install_datapack` when it switches to a different pack, `reset_project` and `delete_project` with
`removeData` look for what the user added that would keep part of the pack in Commerce: a company in its
shared catalog, a product or category in its category, a customer or cart rule on its customer group, a
product with its attribute set or attribute, a coupon on its cart rule, a buyer in its company
(`removalHolders.ts`, which asks the uninstall's own keep decision). Found any, the call answers
`code: ADDED_NEED_ANSWER` with each by kind and name in `data.added` (`added` on the project tools) and
removes nothing. Show the user every line: Commerce does not record who made a thing, so on a shared store one
may be a colleague's. Then call again with `added`:

- `remove`: exactly the list the agent was handed goes, then the whole pack. `added: "remove"` with no list
  handed to an agent is no answer, and answers the list. The list is checked against the store again before
  anything is deleted: what was added since is kept and said in the note, and a thing that no longer holds
  anything is left alone. What Commerce refuses to delete is said; uninstalling again finishes the job. The
  consent dialog names them.
- `keep`: nothing of theirs is deleted, and what they hold stays and is said, as before.

What goes is judged as Clear Demo Data judges it for the pack's websites (`holderFamilies.ts`): a company
with everyone in it, a product with the variants only it sells. Never offered, so always kept: what another
project's install record lists, what the store had before the pack, a company or customer of another
website or with an order there, a product or cart rule other websites also use, and Commerce's own groups and
public catalog. Nothing is asked before another version of the same pack, which takes on what stays.

**What an earlier pack left goes too.** A switch that kept something leaves it on the old pack's install
record, which the project no longer names. The next uninstall in that project takes that record in
(`takeInLeftovers`), with what holds it in the same question, and so do both Clears; a record from another
Commerce instance is left alone.

Products and categories that are only in the pack's shared catalog are never in the question (DI-25): a shared catalog of the pack's that the removal's own decision
says would go once emptied first has the products and categories the pack did not make taken out of
it through the catalog's unassign route, then goes, and the note says "Took 1 product out of the
shared catalog Gold; it stays in the store." (`catalogDetach.ts`). A catalog kept for any other reason
is left exactly as it was; an unassign Commerce refuses part of is put back, and only when that is
refused too does the note say what is no longer in the kept catalog. Review Records decides the same
way, writing nothing. Reset and Delete show the line too; Clear Demo Data and Clear Commerce Instance
show it without "it stays in the store", since the rest of a clearing may delete it. A
company assigned to the catalog is not unassigned (that moves it and its customers to General), and the pack's companies, customer groups and categories are still kept while
they hold anything it did not make and the user kept. A clearing takes out nothing its wipe deletes next. A `uninstall_datapack`
clears the project's datapack only when the removal finishes having taken everything out: one that
stops, or keeps a container holding the SC's things, leaves the project naming the pack, so the
next removal can finish the job (live, 2026-10-30). If the SC changed anything the pack made,
`uninstall_datapack` names the changes and removes nothing until `changes` answers: `keep` saves them
first, into the user's own pack or as a new one named by `saveAs` (the new version is what is then
removed; a failed save, code
`CHANGES_NOT_SAVED`, removes nothing), `drop` loses them. With `changes` omitted and
`demoBuilder.dataInstaller.changesOnRemoval` on `save`, it saves without asking; otherwise it refuses
with `CHANGES_NEED_ANSWER`. A pack the service installed has no record of changes, and is removed as
before. Both read the store with the project's own
credential, behind the same org guard as the import. Plan:
`.rptc/complete/datapack-engine/step-05-capture-and-repeat-installs.md`.

### Switching to another pack, or another version (walk F97, 2026-11-09)

No new tool. When the project uses a pack Demo Builder's engine installed, `install_datapack`
of **another pack** (a switch, the screen's Switch since step 03 S6, 2026-11-12) **or another
version** uninstalls it in the same job: the old pack is removed first, by its
install record, through the same removal `uninstall_datapack` runs (`engineRemoval.ts`), then the new one
installs. Before anything is removed the user's changes to the old pack are settled as
a project reset settles them (`settleChangesBeforeRemoval`, in `datapackSwitch.ts`): with no
answer they are saved into the user's own pack first; when the pack is not theirs the call answers
`code: CHANGES_NEED_ANSWER` with the sentence, removing and installing nothing, until `changes` is
`"keep"` with `saveAs` (a new pack of theirs) or `"drop"` (lost). Before that, a switch to a different
pack answers `ADDED_NEED_ANSWER` as `uninstall_datapack` does, until `added` answers. A save moves the record onto the version it made, so that version is
what is removed. The job record carries `replaces` (the pack replaced as the user knows it, "My Luma, Nov 9,
11:01 AM" or "Luma, eds-compatible"), `replacing` (where removing it stands) and, when the changes
were saved first, `savedAs` (where they went, "Nov 9, 1:56 PM"); a removal that fails installs
nothing, ends with `stoppedAt: "replacing"` and its `reason`, and leaves the project naming the old
pack. The project names the new pack once the old one is gone. Importing the same version again
uninstalls nothing and updates in place, as before.

Every job record also carries `purpose`, what the job is for, set where it starts (datapack
simplification step 03): `install`, `switch` (an install over another pack), `uninstall`,
`restore` or `undo` (Undo Last Save). A record written before the field existed has none; read it
as `uninstall` for a reset, `switch` when `replaces` is set without `replacesVersion`, else `install`.

### What is installed and what happened, from both engines (datapack-engine step 14, 2026-10-30)

`list_installed_datapacks` and `get_datapack_activity` used to read only the Data Installer
service, so a pack Demo Builder's engine installed was missing from both. Each now answers the
open project's own rows first (its install records, and its activity log
`.demo-builder/datapack-activity.jsonl`), then the service's, every row tagged
`source: "demo-builder" | "service"`. Ours carry `objectCount` (installed) or `outcome` and
`detail` (activity), and a removal stays in the activity after its record is gone. `limit` and
`skip` page across both as one list. A source that cannot be read costs only its rows and says why
(`serviceError`, `engineError`); with no rows of ours, a service refusal (sign-in, settings) comes
back exactly as before. Both stay reads. Details: `docs/systems/data-installer.md`.

### Customers and B2B through Demo Builder's engine (datapack-engine step 08, 2026-10-29)

No new tool. `install_datapack` now installs customer groups, customers, shared catalogs,
companies and the three shared-catalog assignment kinds (all fourteen of Bodea's kinds); its
answer stays a job id, and the outcome still reports kinds, never rows. `customers_export` (the
bulk import) is still refused, before anything is written. A company is made over REST with its
admin (the website's customer by that email, else one made and recorded) and sits in the public
catalog's group until an assignment moves it. Removal, reinstall and the preview keep a company,
shared catalog or customer group the pack made while it holds something the pack did not, and the
`note` says so ("Kept the company Altura: it holds 1 customer you added."). A kept company keeps
its admin, its shared catalog and that catalog's group with it, in the same line, and nothing
assigned to a kept catalog is unassigned: decided read-only before any write (live, 2026-10-30,
when unassigning first moved the SC's customer to group 1 and deleting the admin was refused). A customer row's
`password` is sent when the customer is made and nowhere else: never logged, never in the install
record, and never written into a saved pack, a copy between stores or a zip. Plan:
`.rptc/complete/datapack-engine/step-08-customers-b2b.md`.

### Cart rules, coupons and gift cards through Demo Builder's engine (datapack-engine step 11, 2026-10-30)

No new tool. `install_datapack` now installs `cart_rules`, `coupons` and `giftcards`; its
answer stays a job id. A rule is made on the install target's website whatever websites the pack
names, its customer groups and its conditions' categories, sets and option labels turned into this
store's ids; a coupon is made on the rule its pack row names by NAME, its code kept exactly; a
gift card is a product (`POST products`), its amounts sent once on every website. A rule or code
the store already has by that exact name is left alone and not recorded. Removal, reinstall and
the preview keep a rule the pack made while it holds a code the pack did not ("Kept the cart rule
… : it holds 1 coupon you added."). `customers_export` and the ACO kinds are still refused before
anything is written. Plan: `.rptc/complete/datapack-engine/step-11-later.md`.

`product_export` installs since 2026-11-06 (`productExportKind.ts`): the service's own import-form
kind, sent to Commerce's Import API with the service's substitutions (the target's website, store
view, and root category first in every category path). Unlike the service, its category paths are
made first by the categories kind so they are on the record, a SKU the store already has is left
alone, each product is read back by SKU (the import's count includes refused rows), and a row that
did not land is sent alone, stopping on its error, for Commerce's reason. All children go before
any parent, a hundred products to a call and parents twenty, a product's store-view rows in its own
call. Simple products go three calls at once; parents one call at a time, because with three at once
80 of Luma's 147 configurables were made with their children linked but no options (2026-11-06).
After the parents, each configurable is checked for its options; one without is imported again alone,
and named as skipped if it stays bare. Its products are fingerprinted as product records are, so a
reinstall brings an unchanged product up to the pack in one import call and keeps one edited in the
Admin. Removal takes the products back as any pack's.

The `products` kind goes the same way where it can (`productImportRows.ts`): each record is checked as
before, then converted to an import row if the import form carries it without loss (simple, virtual,
and a configurable whose children's values can be named); the rest (gift cards, bundles, grouped and
downloadable products, custom options, tier prices, values holding the import's separators) go by the
bulk queue. The pack itself is unchanged, so it stays in the Data Installer's form. Luma as product
records installs in about 6.5 minutes this way, against about 7.5 by the bulk queue alone.

Customers are made through the Import API too (`customerImport.ts`, `customer_composite`): a pack's
`customers`, the service's `customers_export` kind (its substitutions: website, store view, group by
code), and a company's admin. On the Tailspin ACCS sandbox every `POST customers`, the bulk route
included, is refused before anything is saved ("… company_id … The "%company_id%" value's type is
invalid"), whatever the body, while the same customer imports with its group and address
(2026-11-06); the cause is on the store's side and was not found. Each customer is pending first,
read back by email, recorded with the store's id, and a refused one is named in Commerce's words.

### Store configuration in a pack (datapack-engine step 09, 2026-10-30)

No new tool. `install_datapack` installs a pack's `store_config` rows (`{path, value, scope,
scope_code}`) last, through the setup guide's settings fix: store-wide (`default`) or for the
install target's website, whatever website the row names; a store-view row, a path outside the
allowed sections (below), or a path that holds no value anywhere is refused before anything is
written. The outcome's `note` names each setting set ("Set catalog/frontend/grid_per_page: 12 →
24."). `uninstall_datapack` puts each back first, keeping one the SC changed since ("Kept
catalog/frontend/grid_per_page as it is: it was changed after Demo Builder set it."), and the
`note` says which. `preview_datapack_changes` counts settings like any kind. Plan:
`.rptc/complete/datapack-engine/step-09-store-settings.md`.

The install record now keeps the website and store view the pack went to (`target`), and the
preview and "save store changes" read the store there, not at the project's website: a pack
installed to `tailspin_test_website` on a project whose website is Tailspin's was being read at
Tailspin's and called "changed in the Admin" (live, 2026-10-30). A record from before this has no
`target`; its settings are still read at the website each one names (`scopeCode`). Installing a
pack again into another website than its record names is refused ("… is installed on the website
tailspin_test_website. Remove it first, or install it there."), by `validate_datapack_import` too.

### A pack's settings layer (datapack-engine step 09, 2026-11-02)

No new tool. With Demo Builder's engine, `install_datapack` on a pack holding no `store_config`
also applies its settings layer: the newest library pack named `<pack>-settings` that holds only
`store_config`, written after the pack's data, on the pack's own record, when `dataTypes` names every
kind the pack holds or `store_config`; otherwise the layer is left as it is and the note says so.
`uninstall_datapack` takes both.
`validate_datapack_import` refuses a layer's path a pack may not set, as the install does before any
write; the allowed sections are `catalog/`, `sales/`, `checkout/`, `customer/`, `btob/` and
`cataloginventory/`, and `web/`, `admin/` and any path ending in password, secret, token or key stay
refused. `preview_datapack_changes` answers `settings`: `changes` by path with old and new value, and
`layer` naming where they come from. `get_datapack` answers `settingsLayer`. `save_datapack_zip`,
`read_datapack_file` and `add_datapack_from_file` carry it as the file's second section (`settingsLayer`
says what became of it); `save_store_changes_to_pack` writes settings to a layer beside the new
version (`settingsLayer`), and `delete_library_datapack` on that version takes it too. `find_datapacks`
lists layers as rows: only the screens hide them. Details: `docs/systems/data-installer.md`.

### A pack's own root category (datapack-engine step 12, 2026-10-30)

No new tool. A store shows only the categories under its root, and no API can change a store's
root (`POST/PUT /V1/store/storeGroups` answer 404 on ACCS). So `install_datapack`, for a pack
with a `root_category` of its own: when no other store shows the install target's store root, it
leaves the pack's root out and puts its categories under the store's root, and the outcome's `note`
says so. When another store shares that root (`tailspin_test_website` shows Tailspin's root 119), it
makes the pack's root and asks the user, mid-install, through `askDuringOperation` (a VS Code modal
under an agent): Open the Admin, I've done it, Skip for now. "I've done it" re-reads
`GET store/storeGroups`; "Skip for now" finishes with the step left open on the install record and
named in the `note` (Stores > All Stores > the store, Root Category: the pack's root). Running
`install_datapack` again re-checks it (a repeat install rewrites nothing unchanged) and marks it
done once set; the Data Installer's pack flyout shows the step with its own Check.
`preview_datapack_changes` answers `root`, the same sentence beforehand. Removal keeps the pack's
root while a store shows it as its root, saying to point that store back first. "Save store changes"
writes the pack's root back either way, so the saved version still installs as its own root
elsewhere. Plan: `.rptc/complete/datapack-engine/step-12-pack-categories-on-storefront.md`.

### Clearing a demo's websites (datapack-engine step 10, 2026-10-30; whole websites since 2026-11-13)

The unit is the **website**, always whole (datapack-simplification step 06): Clear Demo Data covers
every website the project uses, its own (`resolveInstallTarget`) and each website its install records
were installed to. Clear Commerce Instance clears the websites the SC ticks, whoever put the data
there (step 06 C4); its agent surface is `check_demo_data` with `websites` and `clear_commerce_instance`
(C6, below). `check_demo_data` takes `websites` three ways: omitted, this project's websites (Clear
Demo Data); `[]`, the instance's websites (`InstanceChoices`: each code and name with the local
projects on this instance using it); website codes, the instance check for those websites, its token
starting `instance-`, with `data.instance.projects` (`ClearProject`: each project's datapack
uninstalled first, or why it keeps its data).

`check_demo_data` (a read) answers one `ClearCheck` (`src/types/demoDataWipe.ts`): `data.websites`;
`data.rows`, one per data type, each with its count and what happens ("12 removed", "3 closed", "2
set back to the default value"); `data.records`, every record of each type by name, `removed` and
`kept` (with a `tree` for categories); `data.total`; and a `token`. The list is made as if this
project's datapack were already uninstalled (step 06 C3): `clear_demo_data` uninstalls it first, so
what it installed counts as removed, and `data.datapack` names it. What earlier packs left in this project
(a switch that kept something) counts as removed too (DI-40). Only a pack Demo Builder installed
(its install record is beside the project) is dropped this way and uninstalled; a pack the service
installed has no record, and what it put in is cleared with the rest; once a clearing ends with nothing
refused, every type read (by the list and again at run time) and nothing kept or only taken off a
website, the project stops naming it, and the note says so only when that save went through. Each record counts under its own type (a shared catalog's customer group under
customer groups, a company's customers under customers). Kept is what another project's install
records list on these websites, an instance-wide thing (company, catalog, group, attribute set,
attribute) any other project's records list, and anything a website not chosen uses; kept records
carry no reason. Orders already Canceled or Closed, and protected settings, are not listed; orders
Commerce can neither cancel nor refund (payment review) are named by the clearing's result
(`data.leftOpen`), not the check. A type Commerce did not answer is in `data.unread`, by
`classifyTransience`'s kind: `slow` (named by `data.problem`; check again, and the clearing waits),
`refused` (a 401, 403 or 404 from Commerce included) or `strange` (left alone; the clearing runs for
the rest). A type whose proof is unread is left too: categories when products or cart rules are,
catalogs, groups and attributes when cart rules are. A category a cart rule that stays tests is kept. The check failing as a whole
(signed out, offline) answers the failure codes the Datapacks failure treatment reads. The lists are
full, so a large store answers a long check.

`clear_demo_data` (confirm-gated) needs that token. It refuses while the list it names has a slow
type. When the list named a datapack it uninstalls it first, through the reset's own removal
(`removeProjectSampleDataOutcome`), the user's changes settled by `changes` and `saveAs` as
`reset_project` and `delete_project` read them (`datapackAnswerArgs.ts`): changes in a pack not the
user's with no answer answer `CHANGES_NEED_ANSWER` before anything runs, and nothing is cleared
(the window then asks "Save Your Changes First?"). The token is claimed for one run, and given back
when it stops before writing. A save or uninstall that
fails clears nothing, says why, and the project keeps naming its pack; the token stays, so a retry runs
it again. A full uninstall leaves the project naming no datapack; one that left part in Commerce on
purpose keeps the record, the clearing respects it, and the note says so. It then makes the list again
with the records as the removal left them and writes nothing more if the store would now clear
anything the list did not hold (a website setting the removal put back is allowed, `setBack`, and the note says when it was then
set to the default),
answering the new list instead; otherwise it closes off the orders by the one reset rule
shared with the ERP integration's reset (each noted first, its open returns closed; nothing invoiced
or shipped: cancelled; any other: invoiced in full and refunded with an offline credit memo), then
deletes companies, customers, products (or takes shared ones off these websites), cart rules (or takes
shared ones off), shared catalogs with their groups, customer groups, categories (the top ones, Commerce
taking those under them), attribute sets and attributes, and sets website settings to the default's
value. Its `note` starts with what became of the datapack, then says what it did and exactly what
Commerce refused; what it could not finish is noted beside the project, and a second clear picks it
up. Orders are never deleted. When the orders could not be read, the ERP step
is held and says why: the integration is asked only once every order is closed. Its consent dialog
names the websites the token's check covered, the datapack it uninstalls first, the answer about its
changes, and the shared-website warning (`shownClears.ts`). Cannot be undone, except the datapack,
which installing it again puts back. From the screen it runs in one progress window: "Uninstall
<Datapack>", then a row per data type; payment-review orders and list settings end it amber with
Open Commerce Admin. The Data Installer's "Clear Demo Data" is the human surface; no reset offers it
(owner, 2026-11-12), neither the buttons nor `reset_project`. Plans:
`.rptc/complete/datapack-engine/step-10-wipe.md`, `.rptc/complete/datapack-simplification/step-06.md`.

`clear_commerce_instance` (confirm-gated, step 06 C6) needs an instance check's token and
`understood: true` (the window's "I understand"; the handler requires it too). It takes each
project's answer about its changes by project path: `changes` (`keep` or `drop`) and `saveAs` (a
name), read by `instanceClearRequest` in `datapackAnswerArgs.ts` through the same `changesAnswer`
as reset, delete and `clear_demo_data`, so `drop` loses changes in the user's own pack too and
`keep` without a name is no answer. A project with unanswered changes in a pack not the user's
answers `CHANGES_NEED_ANSWER` naming it, before any removal or write. Then
`clear-commerce-instance` (`demoDataInstanceClear.ts`) uninstalls each listed datapack in turn and
clears, held to the list. Its consent dialog names the websites, each project whose datapack is
uninstalled first, each that keeps its datapack and data, each that loses its demo data with no
datapack, and the answers by project name (the instance check notes its projects by token,
`shownClears.ts`), and says it cannot be undone, except the datapacks. An instance check can be large:
every record of every chosen website by name (1,204 bytes on the C4 fixtures' 10 records); no
response ceiling is set until a live store is measured.

Every door (both tools and the Data Installer) reads every other project on this machine
(`readWipeClaims`, over `loadOtherProjects`). Another project using one of these websites is never a
refusal (P6-Q2, owner 2026-11-13): `data.warning` names it ("The project Tailspin also uses the website
tailspin. Clearing it also removes what was added there by hand for that project."), and the SC or the
agent's user may still clear. What another project's install records list on these websites is left.

**One action, ERP included** (owner, 2026-10-30). Every door also finds the ERP integration
serving the instance, from any local project (`findWipeErp`: the deployed ERP integration of a
project on the same Commerce instance, as the one-per-instance add refusal matches it). Orders of
chosen websites it sends to an ERP (`GET erp/settings?websites=`, `orders_send`) are
still the wipe's own: Commerce is the source system (owner, 2026-11-11), so `clear_demo_data`
closes them by the one reset rule like any other. `data.erp` carries one line ("The ERP
integration (Tailspin) serves these websites: its ERP is brought in line with Commerce after the
clearing."). After every Commerce write, the clearing asks the integration to bring its ERP in line
(`POST erp/close-orders` with the routed store codes, followed by its run id: with every order
already closed it writes nothing to their state, forgets them, and each ERP that held one removes
its sales orders for them), then fills the integration's ERPs from Commerce again (`fillEveryErp`).
The integration's order counts are never merged into the wipe's. A deployment whose `erp/status`
lacks `closesOrdersByStore`, or one that cannot be asked, is never called: `data.erp.held`
says why (with the update to run), and the orders are closed all the same. A held, failed or
partial ERP step is an ERP problem: the answer's `data.erp.broughtInLine` is false,
`data.erp.problem` says why, and the note says the ERP was not brought in line. Commerce's own
Admin website (`admin`, id 0) is never read as one of the websites.

### Waiting on a datapack job instead of polling it (owner, 2026-11-05)

No new tool. `install_datapack`, `uninstall_datapack` and `get_datapack_import_status` take
`waitSeconds`, at most 45 (`importJobWait.ts`). The call waits for the job to end. While it waits,
it sends each change of progress into the agent's chat as a phase line, for example "Installing the
datapack: 450 of 2,046 products". It answers when the job ends, or when the wait is up with
`outcome` still `watching`. The start and the removal then carry the job's record as `job`, so a
small pack needs one call. Without `waitSeconds` every call answers at once, as before.

`get_datapack_import_status` is live while a job runs: the watch writes each poll's per-type states
to the record it reads, and while products go in, Demo Builder's engine adds a count as `detail`.
Until 2026-11-05 the record said only `watching` until the job ended, while the window counted
products. Its note names at most ten skipped rows, in Commerce's words, and counts the rest
(`skippedLine`; the status's `skipped` list, paged by `skippedFrom`, names each with its reason and,
since walk F221, its `cause`): a 2,000-row skip would otherwise put about 180,000 characters into
every status read. The SC never reads that line: the window shows the same rows grouped by reason in
plain words (`plainRows.ts`). The watch now follows a job for up to an hour, up from ten minutes, because a 2,000-product
install can run past ten.

45 seconds, not the whole job: each agent client limits how long one call may run. The MCP client
library's default is 60 s (`DEFAULT_REQUEST_TIMEOUT_MSEC`), and a 60 s wait timed out against it on
2026-11-06, so the ceiling leaves room for the call's own start-up. The MCP "tasks" feature, where the client does the waiting, is the fuller
answer; it is a backlog question until Claude Code and Copilot support it.

### A datapack from a Commerce product export (owner, 2026-11-05)

`build_datapack_from_export` (local files only, no sign-in) reads a Commerce product export inside
the project (`exportPath`) and writes a datapack file there (`path`, as every file-writing tool names
its output; default the project folder). The export is the CSV System > Data Transfer > Export writes,
or the same table as JSON. The file holds products, gift cards, the categories they name, and stock
(`exportPack/`, `exportPackHandlers.ts`). An export defines no attributes, so `basePath` names a
datapack file (`save_datapack_zip` makes one): the new pack keeps that pack's attributes, attribute
sets, categories and other kinds, and replaces its products and stock. This is how Luma and Venia
were rebuilt on 2026-11-05. Without a base pack, categories hang from a root named `<displayName>
Catalog`, and products keep Commerce's own fields. The answer says what was left out:
`leftOutAttributes` and `unmatchedCategories` (each cut at 50 entries, with a count past that). SKUs
are kept exactly as exported: the storefront takes any SKU (`pdpPath.ts`, ADR-024). Values are
written the way the base pack's attributes take them: a multi-select's `|`-joined labels as a list,
a yes/no attribute's Yes or No as 1 or 0, and a label written with an HTML mark ("LumaTech&trade;")
as the option it names ("LumaTech", `exportOptions.ts`). Commerce refused all three as exported,
skipping 49, 76 and 86 Luma products in live installs on 2026-11-06. The pack is
checked with the install's own row checks and is not written if the install would refuse it.
The CSV reader is our own (`csvTable.ts`), not an npm package (PL-94). With `importForm` the products
go in Commerce's import form instead, the Data Installer's own `product_export` kind
(`exportImportForm.ts`): the export's rows as written, image columns and timestamps left out, option
labels fixed the same way. Such a pack installs through the Import API about twice as fast, and the
service installs it too; a reinstall leaves the products already there as they are.

### Checking an install against its pack (owner, 2026-11-06)

`verify_datapack_install` (a read) checks the project's store against a pack, for the products the
install record lists, or every product the pack holds when Demo Builder's engine has no record of
installing it (`installed: false`). Products the store had before the install (the record marks them
adopted) are left out and counted in `alreadyThere`, never as a difference (DI-19): the install left
them as they were. Records written before beta.153 do not list such products at all, which is why a
later check keeps to the record. Each product must be in the store; a configurable must
have options, on the attributes the pack names, and the children it names; each select or
multi-select value must be the option the pack names (by label, or the stored option's own id); and
the price must match when the pack gives one. Either pack form is read (`products` records or
`product_export` rows). It answers `verdict` (`matches` or `differs`), `checked`, `compared` (how many
values, prices and configurables it actually compared, so a match that compared nothing says so), and
five findings,
each a count and at most 20 examples: `missing`, `configurablesWithoutOptions`,
`configurablesDiffer`, `valuesDiffer`, `pricesDiffer` (`verifyInstall.ts`). It exists because two
installs reported success with nothing skipped while about 500 Luma products had the wrong size and
80 configurables had no options; both were found by hand. The store is opened without a recorder,
so not even the install record is touched.

Demo Builder's engine also runs the check at the end of every install that wrote products, with the
pack already in memory (about 16 s on Luma). It checks every product in the rows the install was
asked for, so a row the install skipped counts as `missing` (DI-19: two skipped Bodea products once
passed a check of the recorded 54), and leaves out products a reinstall kept because the SC
changed them, counting them as `leftOut`, and those the SC deleted, as `leftOutDeleted`, saying each
in its sentence: on 2026-11-06 "all match" over
1,948 products hid 100 whose values the install itself had blanked, which reads the same as an SC's
edit, so only the standalone tool, which checks those too, showed them. The last data type stays
in progress while it runs, so anything waiting on the install waits for it, though its seconds in
`timings` stop when its rows are in. Its answer is the outcome's `check`, which `get_datapack_import_status` returns, and the
note gains one sentence ("Checked 2,048 products against the datapack: all match."). A check that
cannot run never fails the install; the note says so. Measured 2026-11-06 on Luma, the standalone
tool takes about 29 s: 10 s reading the pack and opening the store, 15 s reading the products (50 SKUs
a call, five calls at once), 4 s comparing.

A reinstall's note also says what it took out because the pack no longer has it, counted by data type
("Took out 3 items the pack no longer has: products (2) and categories (1)."). Something Commerce will
not take out (400, 404, 409 or 422, the rule a refused row follows) stays in the store and on the
record, and the note names it with Commerce's reason; installing or removing again tries it again
(`removalRuns.ts`). A removal that leaves one sets `leftInStore`, as a kept container does. Both came
from one reinstall on 2026-11-06: assignments recorded by the set's id never matched the pack's rows,
so 40 attributes left their sets with nothing in the note to say so, and one Commerce refused stopped
the install part-way.

### Sharing a library pack (owner, 2026-10-30)

`share_datapack` (confirm-gated; the consent names the pack and whether it is shared) shares every
version of one of the SC's own library packs with everyone the library admits, or stops sharing it
(`shared: false`), through the library's owner-only `update-datapack-metadata` (`shared`). It answers
`{datapackName, shared, versions}`. The flyout of the SC's own pack offers the same action, reading
Share or Stop sharing, and the pack's card adds the Community tag when it is. A project file names its pack by
reference, so `export_project_settings` and `export_demo_bundle` (with its setup part) answer
`packNote` when the project's pack is the SC's own private library pack: "Your teammates can't use
this pack's data. Share it? …"; a person exporting from the projects list or the dashboard is asked
the same question once, with Share, and declining exports anyway.

### Team packs (beta.153, 2026-11-03)

`mark_demo_builder_datapack` (confirm-gated; the consent names the pack) marks every version of a store
pack as a team pack through the store's owner-only `update-datapack-metadata` (`team`). It does not
unmark: `demoBuilder: false` is refused with "Demo Builder datapacks can't be unmarked by an agent."
(owner, 2026-11-14), because a marked pack cannot be deleted and unmarking would reopen that. The
refusal is the tool's `preflight`, so the handler never runs. No screen marks or unmarks a pack (owner,
2026-11-18, walk F226): the mark makes a pack look official to every SC. A team pack is in every SC's default
list with no tag; any other shared pack is Community, which `find_datapacks` lists unless `includeCommunity` is false. It
answers `{datapackName, team, versions}`.

### Undo Last Save (Phase 2, 2026-11-12)

`undo_last_save` (confirm-gated; the consent names the pack) takes the project's datapack back to
the save before its newest. It works only on the pack the open project uses, when that pack is one
of the SC's own in the library (not a team pack), the project is on its newest save, Demo Builder's
engine installed it, and there is an earlier save; otherwise it refuses and nothing changes ("There
is no earlier save to go back to."). Without `confirm` it answers what it would do. It is one job,
started the way `install_datapack` starts one (`startDatapackImport`, `importStart.ts`): the
newest save is uninstalled by its install record and the save before it installed, onto the
website and store view the install record names, with the SC's unsaved changes dropped and never
saved. Only once that job ends in success is the newest save deleted from the library with its
settings layer (`runAndWatch`'s `afterSuccess`, then `deleteVersionWithLayer`); a job that fails or
stops deletes nothing and the project keeps naming the newest save. A save another local project
still names is kept. It answers as `install_datapack` does: `{activationId}`, and `job` with
`waitSeconds`.

### Restore (Phase 3/5, 2026-11-12; points since step-07 U1, 2026-11-14)

`restore_datapack` (confirm-gated; the consent names the pack and the point) puts Commerce back to a
previous state of the datapack the project uses, losing what was changed in the Admin since. A Demo
Builder datapack, a colleague's, a Data Installer pack or a named version goes back to the version
installed, as it ships; a newer version is `update_datapack`'s. One of the SC's own library
datapacks goes back to `to: 'lastSaved'` (the save installed, throwing away unsaved edits) or `to:
'original'` (its first save, which the save trim keeps for good, `saveTrim.ts`); a call that names
no `to` starts nothing, even confirmed, and answers the question, so the consent never stands for a
point nobody chose. `to: 'original'` over unsaved edits
needs `changes`: `keep` saves them into the datapack first (a new last save), `drop` loses them;
without it nothing starts (`CHANGES_NEED_ANSWER`). `to` on a datapack that is not the SC's own is
refused. It refuses, changing nothing, when the pack named is not the project's, when Demo Builder
has no install record of it, or when the project names no Commerce instance. It checks first with
the preview's own read (`previewChanges`): without `confirm` it starts nothing and answers
`{upToDate, displayName}` when nothing would change, else the question the screen shows,
`{asks, displayName, own?: {lastSaved?, original}, changes?}`. With `confirm` it is one job, started
as `install_datapack` starts one (`startDatapackImport`, `restoreDatapack.ts`): the pack
installed is uninstalled by its install record and the point installed onto the website and store
view that record names. A same-version restore is a real replace (the start's `restore` option).
The row's gate means an agent always sends `confirm`. It answers `{activationId, target}`, and
`job` with `waitSeconds`.

### Update (step-07 U1, 2026-11-14)

`update_datapack` (confirm-gated; the consent names the pack and the data types) writes what a newer
version of the project's datapack changed, keeping every record the SC edited in the Admin since the
install. The newer version is the library's newest save of the datapack, the SC's own or a Demo
Builder one (`newerVersion`, the rule the card's amber dot shares); with none, it finishes data
types an earlier update left out (`behind` on the install record). It checks first, against the
version installed's record (`previewChanges` with `recordOf`), writing nothing: with nothing to
write it answers `{upToDate, displayName}`, with `movesTo` when a newer version changed nothing here,
and only a confirmed call then moves the record and the project onto it (the new record written, the
project saved, the old record forgotten, in that order). Without `confirm` it answers what changed, `{changes, displayName, target}`, a
row per data type with added, updated and removed counts, at most three record names each (the
screen's `records` asks for every name). With `confirm` it is one job through
`startDatapackImport` with nothing uninstalled and nothing saved: the newer version is written over
the installed one in place. The installed version's record is copied onto the newer version before
the start (`copyInstallRecord`), the project names the newer version once the job is accepted, and
only then is the old record forgotten; a start refused or thrown forgets the copy. A stale record of
the newer version is refused, never adopted. Only what changed is written and the SC's edits stay.
An update job that does not end in success puts its types back on the note, so Update offers them
again (and the run window's Retry repeats the update with the same types). `dataTypes` picks
which types (default every type that changed; a type that did not change is refused); the rest are
noted on the record and stay on the older version, and the card keeps its dot. It answers
`{activationId, target}`, and `job` with `waitSeconds`.

### Renaming a library pack, and a pack shared in a file (datapack-engine step 07, 2026-10-29)

`rename_datapack` (confirm-gated) gives every version of one of the SC's own library packs a new
display name through the library's `update-datapack-metadata`; the pack's `datapackName` never
changes, and no project is written. It answers `{datapackName, displayName, versions}`. The Data Installer
screen's pack flyout offers the same Rename. Exporting a project whose pack is in the library
(the save dialog, `export_project_settings`, or a demo bundle with its setup part) remembers that
it went out in a file, on this machine; `delete_library_datapack` then carries one sentence, as
`sharedInFile` without confirm and as `warning` with it: "You shared this pack in a project file
on 27 October. Anyone who hasn't created that project yet will get Bodea instead." The pack it was
made from is named as the store lists it, never by its id. Plan:
`.rptc/complete/datapack-engine/step-07-demo-packs.md`.

### What a creation or reset left to finish (PL-101, 2026-11-17)

A run that cannot finish everything itself leaves the project's Finish Setup steps: Republish
the Code (`republish-code`) when the live site may not serve the code yet, and Set the Root
Category (`pack-root-category`) when the datapack's root is not the store's. Three tools dispatch
into the same handlers as the dashboard's Finish Setup guide (`finishSetupHandlers.ts`), and
each answers `{items}`, the steps as the guide lists them. `get_finish_setup` reads them as
saved and runs no check. `set_finish_setup_step` marks one `done`, `dismissed` (Skip) or `open`
(Undo Skip), and changes only the project's record. `check_finish_setup` runs the checks (one
step with `stepId`, else every step not skipped): it reads the repository and the live site, or
the store through the project's credential, publishes nothing, and saves what each found. It is
declared a write for that save, as `check_setup_steps` is. None of the three is gated: nothing
outside Demo Builder changes.

Since 2026-12-11 there is a third kind of step, and the Republish step covers more. Repair the
Site Configuration (`site-config`) is left when a creation or reset could not write the site
configuration; `refused` on it means the write got a 403, so the SC needs an admin role in Site
Access first. Its check reads the site configuration back and looks for the overlay the
storefront needs. Republish the Code (`republish-code`) also carries `settings` when the
storefront's config.json was not published; it is then titled Republish the Storefront, and its
check compares the live config.json with the one the project renders now. Both are settled by
the fixes themselves, below every door, so an agent's run writes and clears them exactly as a
button's does: `repair_site_configuration` marks `site-config` from its read-back
(`repairSiteConfigForProject`), and every settings republish (`republish`, `deploy_mesh`, an
integration's add or redeploy, Configure's save) writes or clears the settings part in
`republishStorefrontConfig`. Before any of that is recorded, a creation or reset tries the
failed write once more itself (a 403 excepted), so the SC is left only what a second try could
not fix (PL-101).

### Integrations live in Adobe workspaces of their own (AB-23)

Since 2026-09-21 every integration an SC adds gets an Adobe workspace of its own,
inside the project's Adobe project. One add is one workspace: the ERP and its
integration share one. The mesh is the exception: it stays in the project's own
workspace (Production), where the storefront calls it. An integration added before
this has no workspace of its own and lives in the project's.

What an agent needs to know to act on the right one:

| Question | Where the answer is |
|---|---|
| Which workspace is this integration in? | `get_project` → `appBuilderComponents[id].workspace` (`id`, `name`, `title`); absent means the project's. The project's AGENTS.md lists them too |
| What is deployed there? | `list_runtime_packages` with `componentId` |
| Code it left behind (an action moved or renamed, a timer and its rule dropped) | Every deploy deletes it. For older leftovers, or when a deploy warned it could not: `delete_undeclared_runtime_code` with `componentId` (confirm-gated) |
| Give one integration an Adobe API | `add_console_apis` / `set_console_apis` with `componentId`. Without it the API goes on the project's workspace, which that integration never uses |
| What APIs does it have? | `list_console_apis` with `componentId` |

`deploy_integration`, `redeploy_integration` and `remove_integration` find the
workspace themselves. Removing an integration also deletes its workspace, once
nothing else in the project uses it. What Runtime refuses to delete is tried again after
10, 30 and 60 seconds. In a workspace of the integration's own, anything still there goes
with the workspace: Adobe deletes a deleted workspace's Runtime namespace about 11 minutes
later (measured 2026-09-27), and the extension checks with the namespace's old key until
Runtime refuses it, warning if that has not happened after 20 minutes. `data.workspaces`
says which workspaces went. In a workspace something that stays still uses, leftovers or a
namespace that cannot be checked stop the removal and keep the record, the folder and the
workspace: `remove_integration` answers `COMPONENT_REMOVAL_STOPPED` with what is left;
calling it again resumes at the undeploy, and `force: true` finishes regardless.

`set_project_destination` moves integrations by what it changes:

- **Another workspace of the same Adobe project** — an integration with its own
  workspace stays where it is; only what lives in the project's workspace moves.
- **A different Adobe project** — each integration with its own workspace is removed
  from the old Adobe project (Commerce changes undone, uninstalled, its workspace
  deleted) and added again in the new one, with its files on disk kept. This deletes
  live resources, so the SC confirms it in a modal first; a decline answers
  `cancelled: true` and changes nothing.

A workspace's name is what Console shows on its box: the letters and digits of its
title (`NorthwindERP`), numbered `NorthwindERP1`, `NorthwindERP2` when the name is taken.
Adobe refuses a space in a workspace name; it accepts a dash, but the workspace's Runtime
namespace then refuses every deploy ("Non-standard namespace formats are not supported
after aio-cli v10", measured 2026-09-22). Adobe never renames a workspace, so a name is
fixed when the workspace is made.

---

## 11. Security model

The agent surface is powerful, so it's deliberately constrained:

- **Socket file permissions are the access control.** The socket directory is
  `0700` and the socket is `0600` — only the local OS user can connect. There is
  no network listener and no token.
- **Argument values are never logged.** `withToolLogging` logs the tool name and
  the *keys* of the argument object only. Some args carry secrets (e.g.
  `update_project_config.content` is `.env` contents).
- **Path-traversal guards.** File-based tools resolve project names through
  `resolveProjectPath` + `assertInsideProject` (realpath-canonicalized) so a
  crafted name can't escape the projects directory.
- **`.env` content is allowlist-validated** (`validateEnvContent`) before being
  written — defense-in-depth against injecting executable content.
- **Bounded responses.** `read_page` caps its reads at 30 KB, since
  the output is paid for as context tokens. `get_block_authoring_shape` splits
  index from detail for the same reason: the index carries the storefront's block
  folders the DA.live block list takes (block names only, `listableBlockIds`) and
  their titles (100 at most), never tables or markup. It exists because
  deriving block shapes from block JS by hand measured ~121,000 tokens for eight
  blocks.

  One block's detail comes from sources every storefront has (EDS-71 step 5; it
  read `component-definition.json` until Adobe deleted that file from its
  templates): the tables on the block's example page in the site's DA.live block
  list, one per style variant (4 at most, each clipped at 1,500 characters), with
  rows and columns counted; else, when the page is missing, unreadable, or one
  Demo Builder generated, the rows, columns and variants the block's code reads
  (`analyzeBlockCode`, as DA.live's Import Blocks reads them), with `examplePage`
  saying why. The block's `README.md` is added, clipped at 1,200 characters.

  The block list follows the storefront's code. `promote_block_to_library` gives a
  block its example page and title; `remove_block_from_library` removes its page
  and row (a DA.live failure throws here, before anything has changed), then deletes
  the block's code (`blocks/<id>/`) and pushes the deletion; a failure from then on
  is reported per step, never thrown. Restoring the code and running Refresh Blocks
  undoes a removal.

  Drafting examples (EDS-71 step 4c): `list_blocks_needing_examples` lists the blocks
  whose example page is Demo Builder's placeholder or old stub, or missing (never one the
  palette leaves out, `commerce-pages.json`, step 4d; promote refuses those), each with
  its title, code shape and a README excerpt clipped at 400 characters, 10 per call by
  default and 25 at most. Signed in to DA.live it reads each page; signed out it
  answers the list the last block list build recorded on the project
  (`metadata.blocksNeedingExamples`, the dashboard's Draft Examples count) and says
  so in `note`. `promote_block_to_library` takes a whole example page (several named
  examples, each a heading over the block's table) and an optional `description`,
  written after each example as the `library-metadata` table DA.live shows behind an
  info button; a written page takes the block off that record. The generated
  `draft-block-examples` skill carries the loop.
- **No secret leakage to child processes.** Where the extension spawns other MCP
  servers to introspect them, it uses an env allowlist.

### The three-leg agent-operation surface (consent · visibility · sign-in)

One design, three legs (`.rptc/complete/2026-08-23-mcp-destructive-ops-native-consent.md`),
all wired at tool-registration level in `inExtensionMcpServer.ts` and implemented
extension-side in `agentOperationNotifier.ts`:

- **Destructive calls need consent** (2026-08-24). Any call carrying
  `confirm: true` — the surface's own destructive marker, checked by the
  descriptor registrar and every direct destructive tool — is first asked about
  IN THE CHAT by MCP elicitation (`consentViaChat.ts`); anything but an explicit
  accept is a refusal, unless it came back faster than a person could answer
  (`FASTEST_PERSON_ANSWER_MS`, one second). Only when the client cannot be asked
  (no elicitation capability, a failed or timed-out ask, or that instant decline)
  does it fall back to a MODAL VS Code dialog in the window that owns the socket
  (`createAgentConsentGate`, injected as `consentGate`). Per agent: interactive
  Claude Code renders the ask (measured 2026-08-25); headless `claude -p`
  (2026-08-28), `copilot -p` (2026-10-06) and a T3 Code session (2026-12-10, in
  1 ms) all declare elicitation and decline at once without showing anything.
  Until AI-99 that decline was final, so with consent on no agent write could
  run from those clients at all; it now reaches the modal, which a person in the
  window can answer and which times out into a refusal when nobody does (below).
  So a headless destructive call with consent on now waits up to that timeout
  before refusing, where it used to refuse at once: the outcome with nobody
  there is the same refusal, only later, and Debug Logs say "declined by the
  chat client without asking". Turn `requireAgentConsent` off for unattended
  runs, as before. VS Code's chat renders the ask in the panel (read in the
  1.140 source). Interactive Copilot CLI and the VS Code panel are not yet
  watched live with a destructive call (ADR-025). This converts the
  agent-supplied honor-system parameter into consent that survives a
  harness-side tool allowlist. A decline answers a prose refusal (the
  operation never ran); the handler and the progress notification are never
  reached. `demoBuilder.ai.requireAgentConsent` (default on, read live per
  call) is the headless escape hatch. The dialog shows scalar argument
  values — informed consent needs them — with secret-shaped keys masked and
  long values elided; the keys-only rule remains for logging. An UNANSWERED
  dialog times out (`TIMEOUTS.LONG`) into a "nobody answered" refusal rather
  than blocking the agent forever — before 2026-08-27 a headless call whose
  dialog nobody saw hung indefinitely with no log line (AI-5), and the wait
  now also announces itself in Debug Logs before the dialog opens.
- **Mutating calls are visible** (2026-08-23). Every tool whose name is not
  declared `readOnlyHint: false` (see the dry-run section below — this was an
  allowlist over tool NAMES until 2026-08-25) runs inside
  a `withProgress` notification (`createAgentOperationNotifier`, injected as
  `longRunningNotifier`), and the OUTCOME lands in the window — status bar on
  success, warning toast on failure — because the agent's own report may
  never reach the user (disconnected client, closed chat).
- **Sign-in needs a human, once, at the start.** DA.live has no headless
  grant; `sign_in(provider:"dalive")` opens the native prompts, raises a
  status-bar attention line, and returns IMMEDIATELY with instructions to
  poll `get_auth_status` — an agent client must never sit blocked on a human
  (observed live 2026-08-23 as a silent 60s timeout). Generated AGENTS.md
  (v20) tells agents to front-load `get_auth_status` so the one human touch
  happens at flow start, not as a mid-pipeline stall.
- **DA.live status means "works now".** `get_auth_status`'s `dalive` entry asks IMS
  (`validate_token`) about the stored token, the same reader the wizard's indicator and
  the session guard use (`DaLiveAuthService.checkSignIn`). `authenticated` is `'unknown'`
  when IMS cannot be reached: neither signed in nor out.
- **`sign_in(provider:"adobe")` is the one Sign In.** It runs `signInToAdobe`
  (`features/authentication/handlers/signInToAdobe.ts`) in its agent mode, the same
  function a screen's Sign In button and the palette's Sign In command run in person
  mode; it never forces. `tests/templates/spine-chokepoints.test.ts` pins that only it,
  the in-flow guard (`ensureAdobeIOAuth`) and the org switch start an Adobe sign-in.
- **`sign_in(provider:"github")` signs in, or switches the account.** It answers the
  account it ended on (`login`, and whether it `changed`). `switchAccount: true` runs the
  same change-account flow as the GitHub card's Change. github.com signs in whoever the
  browser is signed in as, so the SC signs in there as the right account first.
- **A company-managed GitHub account can't create a storefront.** GitHub refuses to let one
  generate from a public template. `get_auth_status` shows `github.enterpriseManaged: true`,
  and `create_project` answers `{ needsAuth: 'github', enterpriseManaged: true, login,
  needsUser, next }` before it creates anything (`companyManagedAccount.ts`). Signing in again
  without `switchAccount` brings the same account back.
- **A forced Adobe sign-in signs out of DA.live** (measured 2026-10-28). When an agent's
  `sign_in(provider:"adobe")` falls back to the forced sign-in and that ends a working
  DA.live sign-in, the result carries `notices` and `next` instead of a dialog; any other
  agent call that forces one says it in the narration (`daLiveSignedOutNotice`).

### `get_current_project` answers with the project's STATE

It returned a name and a path in ~22 tokens until 2026-08-26. `agent-gap-scan`
measured **83% of its calls followed immediately by another of our reads** — it
told an agent WHERE it was and nothing it could act on, so the next step always
paid a second round trip. That is a shape problem, and no count of how often a
tool is called can see it.

`get_project_status` already returned a strict superset of those two fields for
24 more tokens, so two tools answered the same question two ways and the thinner
one was reached for 2.4x more often. They now share one payload
(`resolveProjectStatus`).

**Both names stay.** "Which project am I in" and "did `start_demo` take effect"
are different questions; an agent should not route the second through a tool
called *current project*. What they must not keep is two different answers.

The **null envelope** is why this is not an alias: `get_project_status` answers a
prose error when there is no current project, while `get_current_project`
answers `null` — a fact an agent can branch on rather than a failure it might
retry. And the shared resolver never throws: a `ServiceLocator` that is not
initialized degrades the mesh to `needs-auth`, because the moment orientation
matters most is exactly when activation may not have finished.

### The dry run — REMOVED 2026-08-26

`demoBuilder.ai.dryRun` made agent mutation impossible rather than discouraged:
while on, every tool that was not read-shaped stopped in `withToolLogging`
before its handler and answered what it WOULD have done. It left with the
prompt-evaluation surface (AI-3b) and is on `feature/evaluation-mode-dry-run`.

It was removed for being unused, not for being wrong. It defaulted OFF, so it
protected nobody unless switched on, and its status bar item showed
unconditionally — every user carried a permanent "Dry run off" indicator for a
mode nobody had turned on.

Two of its properties are worth keeping in mind if it returns, because both were
learned the hard way: it answered **data, not an error** (an error teaches an
agent to retry; data teaches it what would have happened), and it classified by
each tool's own **declaration** rather than its name — `check_github_app` is
read-shaped and fires a Helix code sync.

**Consent is a different thing and stays.** `demoBuilder.ai.requireAgentConsent`
defaults ON and asks before each destructive operation. It never depended on the
dry run.

### `evaluate_prompt` — REMOVED 2026-08-26

The tool spawned a headless `claude -p` run with the dry run forced and answered
a summary of what a prompt would cost. It left with the prompt-evaluation
surface (AI-3b); the code is on `feature/evaluation-mode-dry-run`.

The agent dry run it forced went to the same branch — see the dry-run section
above. The **consent dialog** stays and is unrelated to both.

---

## 12. Client discovery & configuration

`src/features/project-creation/services/aiBundle/mcpConfigWriter.ts` writes the client
config when a project is created (and on "Regenerate AI files"):

- **`.mcp.json`** (project root) and **`.claude/mcp.json`** — the `demo-builder`
  entry:
  ```jsonc
  {
    "mcpServers": {
      "demo-builder": {
        "command": "/abs/path/to/node",
        "args": ["/abs/path/to/extension/dist/mcp-proxy.js"],
        "env": { "DEMO_BUILDER_MCP_SOCKET": "/tmp/demo-builder-mcp/<hash>.sock" }
      }
    }
  }
  ```
  The `node` path is resolved robustly (`which node` → `realpath`, handling
  fnm/nvm shims) because VS Code's `process.execPath` is the Electron binary, not
  a usable Node. The ai-defaults MCPs are appended per each entry's `requires`
  gate (aiToolingGate.ts): the Commerce Extensibility Developer Agent for any
  App Builder-adjacent project (EDS storefront, mesh, or attached App Builder
  component); Playwright and the Adobe dropins MCP (`@dropins/ai-tools`, formerly
  `@dropins/mcp` — drop-in component discovery/scaffolding/health tooling whose
  project-touching tools take an explicit `projectDir`) for EDS storefronts only.
  Anchored to the per-project isolated MCP tools dir
  (`<project>/.demo-builder-mcp/node_modules/`) — decoupled from the storefront's
  own `node_modules` so they install even when the storefront's `npm install` can't.
  They install into, and run from, Demo Builder's Node folder (`~/.demo-builder/node`)
  on Demo Builder's Node (`demoBuilderNode()`, generated from every component's own
  `engines.node` range, PR-1a): launched as `fnm exec --using=<major> node <script>` with
  the entry's `env.FNM_DIR` pointing at that folder, not on the PATH's Node (AI-13).
- **`.claude/settings.json`** — a `PostToolUse` git-sync hook for EDS projects
  (commit/push storefront edits the agent makes). Skipped if the path contains
  shell metacharacters. The extractor reads the tool-call JSON on **stdin** and
  takes `tool_input.file_path`; it once read a `$CLAUDE_TOOL_INPUT` env var Claude
  Code never sets, so the hook silently did nothing from beta.109 until the
  AI_CONTEXT_VERSION 6 fix. It commits and pushes only — publishing is
  `republish` / `sync_storefront`. It does nothing while a storefront update's clash
  is kept in the copy for fixing (`.git/demo-builder-kept-clash`, AI_CONTEXT_VERSION 42):
  the copy then holds the whole half-applied update, which `finish_storefront_update`
  pushes once the fix checks out. Since AI_CONTEXT_VERSION 74 (EDS-131) the hook decides
  only WHETHER to push; the push is `dist/storefront-push.js`, which goes through
  `syncStorefrontForAgent`, the entry point `sync_storefront` uses. Both bring the copy
  up to GitHub first, put back a Demo Builder code patch an `npm install` undid (when the
  file is exactly the unpatched original), and stop with the file named, discarding
  nothing, when a patched file has other changes too, GitHub's newer commits change a
  file that is changed locally, or the list of fixes cannot be read while a file a fix
  may target changed. The hook tells the agent through `additionalContext`
  (a fix put back) or stderr with exit 2 (nothing pushed).
- **`.claude/settings.json`** also carries a `PreToolUse` **aio-global guard**
  (AI_CONTEXT_VERSION 21) for every project that gets the App Builder tooling
  (`projectNeedsAppBuilderTooling`) and unconditionally for the home Chat. It
  blocks the commerce-extensibility MCP's `aio-configure-global`, `aio-app-use`
  and `aio-where` — the tools that write/read the `aio` CLI's
  process-global org selection, which the extension deliberately stopped using
  in favour of per-operation `withOrgContext` (`orgContextEnv.ts`). An unwrapped
  path once deployed a mesh into a DELETED project for two days. The command is
  static (`echo … >&2; exit 2` — no interpolated paths, nothing that can
  silently no-op) and its refusal names the Demo Builder tools that do the job.
  Both hook lists merge independently, so a user's own `PreToolUse` and
  `PostToolUse` entries survive a regenerate.
- All three are added to the project's **`.gitignore`** — they contain
  machine-specific absolute paths and must not be committed.

Additionally, every activation keeps a `demo-builder` entry in the user-scope config of
every agent that keeps one (`GLOBAL_MCP_CONFIGS`: `~/.claude.json` and
`~/.copilot/mcp-config.json`), through `keepToolsInEveryWindow`
(`src/commands/toolsInEveryWindow.ts`) and `ensureGlobalMcp`
(`src/features/project-creation/services/aiBundle/globalMcpRegistration.ts`) — same
command/args but **no** socket env, so the proxy discovers a running window at
launch (see §5). Always on, with no question and no command (AI-84, owner 2026-12-08):
an entry already pointing at this build is left alone, a failure is logged and shown
once. Uninstalling removes it: the `vscode:uninstall` script runs `dist/uninstall.js`
(`src/uninstall.ts`), a vscode-free bundle calling `unregisterGlobalMcp` in
`globalMcpEntries.ts`. Both directions merge-preserve everything else in the file and
refuse to overwrite a malformed one.

**Which agent reads what** (ADR-025). The window is homed at the projects root,
so its `.mcp.json` is the one every agent meets: VS Code's chat discovers it as a
workspace server (Copilot in VS Code, the default — no user-level file exists to
write), Copilot CLI reads it in a trusted folder, Claude Code reads it directly.
Cursor and Codex read `.mcp.json` natively too, so no per-tool config files are
written. Copilot hands our tools to the model deferred, behind `tool_search`, so
the 128-tools-per-request cap does not bind; see
[ai-agents.md](ai-agents.md).

---

## 13. Adding a new tool

**Invoke the `mcp-tool-authoring` skill.** It is the procedure, it is kept current,
and it carries things this section cannot: the three declarations every tool must
make (read-only annotation, narration phrase, consent copy and target), which tests
pin counts and will fail when you add one, and the trap that a stub server cannot
test registration at all — a raw JSON Schema passed as `inputSchema` once killed
registration for *every* tool while every suite stayed green.

This section used to restate the steps in shorter form. That is how a reader ends up
following an older procedure than the one being maintained: the skill gained the
three-declaration rule on 2026-08-25 and this list never did.

What belongs *here* rather than in the skill is why the surface is shaped this way —
§10 for the conventions a tool must satisfy, §8 for the headless context it runs in,
and §7 for the path a call actually takes.

---

## 14. Testing

Tools are tested without a real socket or SDK by using a tiny **`fakeServer`**:
an object with a `registerTool(name, schema, handler)` that just stores handlers
in a map, plus a `call(args)` that invokes the handler and JSON-parses the text
result. The underlying service is mocked; the test asserts the tool's gating
(confirm, auth handoff), argument shaping, and result. See
`tests/features/ai/server/*.test.ts` (e.g. `applyUpdatesTool.test.ts`,
`deleteProjectTool.test.ts`). The shared file-based tools have their own suites under
`tests/features/ai/mcpServer-*.test.ts`, and the socket server has
`tests/features/ai/server/inExtensionMcpServer.test.ts`.

---

## 15. File map

| File | Role |
|---|---|
| `src/features/ai/server/inExtensionMcpServer.ts` | The UDS server; per-connection `McpServer`; logging shim. |
| `src/core/utils/mcpSocketPath.ts` | Deterministic socket path from the projects root (`vscode`-free). |
| `src/mcp-proxy.ts` → `dist/mcp-proxy.js` | stdio↔UDS forwarder Claude Code spawns. |
| `src/mcp-server.ts` | Shared `registerProjectTools` (`vscode`-free registration facade). Standalone bootstrap retired. |
| `src/mcp/` | The file-tool implementations behind it: security guards, project/sync/block handlers, publish tails (`vscode`-free). |
| `src/features/ai/server/headlessHandlerContext.ts` | Builds a webview-less `HandlerContext`. |
| `src/features/ai/server/*Tools.ts`, `*Tool.ts`, `*Descriptors.ts` | The tool implementations and descriptor tables. |
| `src/features/project-creation/services/aiBundle/mcpConfigWriter.ts` | Writes `.mcp.json` / `.claude/mcp.json` / `.claude/settings.json`. |
| `src/extension.ts` (`startInExtensionMcpServer`) | Lifecycle + injects `registerExtraTools` + `ctxFactory`. |

---

## 16. See also

- `docs/architecture/adr/004-claude-code-harness.md` — the decision to use Claude
  Code (CLI) as the AI harness.
- `docs/architecture/overview.md` — where the MCP server sits in the whole system.
- `src/features/ai/README.md` — the `ai` feature (verification, inventory, server).
