---
name: mcp-live-probe
description: Talk to the RUNNING in-extension MCP server over its Unix socket — read serverInfo to learn which BUILD is answering, list/inspect tools, and call one to see its real response and token cost. Use when adding or auditing an MCP tool, measuring response size, verifying a tool against live data instead of fixtures, or when a tool "should" work but doesn't. Also the tree-provenance check before quoting any tool-surface number.
---

# Probing the live MCP server

**Tests prove a tool matches its fixtures. Only this proves it matches reality.**

Three bugs in one session (2026-08-16) passed jest, `tsc`, `typecheck:tests` and eslint, and
were caught only by calling the running server:

| Bug | What the offline checks saw |
|---|---|
| `list_content` returned `/skukla/demo-builder-test/apparel`, a path no sibling tool accepts | A fixture with a site-only prefix, and code that agreed with it |
| `get_block_authoring_shape` read only `unsafeHTML` — present on 4 of 78 real blocks | A fixture built from what the promote flow writes |
| `read_published_page` reported `bytes` that were UTF-16 code units | Nothing. Only a diff against `curl` exposed it |

The first two are one failure: **an invented fixture plus code written to match it.** Both suites
went green. No typechecker can see it — a made-up shape is still valid JSON.

## Use it

The probe is the toolbox tool `mcp_probe`: call it through `run_tool`, one word per argument.
A hand-typed `node …/probe.mjs` is refused by the hook router (reflect proposal R-287).

```
run_tool ["mcp_probe", "info"]                            which BUILD is serving + tool count + tree provenance
run_tool ["mcp_probe", "wait", "<commit>"]                after a reload: wait until a server (or that build) answers
run_tool ["mcp_probe", "list", "<pattern>"]               tool names + descriptions, optionally filtered
run_tool ["mcp_probe", "schema", "<tool>"]                the tool's inputSchema as the agent sees it
run_tool ["mcp_probe", "call", "<tool>", "<json args>"]   call it; prints byte size and ~token cost
```

The JSON is ONE argument, with no shell quoting around it: `["mcp_probe", "call",
"get_current_project", "{}"]`. Flags: `--socket <path>` (when discovery is ambiguous),
`--full` (don't truncate), `--force <tool>` (permit that ONE non-read-only tool).

## Read `info` FIRST, every time

```
serving: feature/ai-surface-coverage@12cb63da+ built 2026-08-16T20:53:38.568Z from …/worktrees/feature/ai-surface-coverage
tools:   65
tree:    data-installer merged (6 datapack tools)
```

Three things it settles, each of which has produced a wrong answer before:

1. **Which build is answering.** The socket name is `sha256(projects-root)` — identical across
   windows — and the **last host to start silently rebinds it**. A probe at 15:42 and another at
   15:44 returned 52 tools then 58, because a different host took the socket in between. The
   `serverInfo.version` string (branch@commit + build time + worktree) is the only reliable
   answer; a trailing `+` means the build had uncommitted changes.
2. **Whether your change is even loaded.** If the timestamp predates your last `npm run compile`,
   you are testing the old build. **Extension-host changes need a WINDOW RELOAD** — call the
   `reload_window` MCP tool (confirm-gated), or press F5. Cmd+R reloads
   only the webview.
3. **Tree provenance**, in the SAME connection as the measurement. Never run it as a separate
   invocation: a different host can rebind between two connections, and then the provenance
   describes one build while the numbers describe another.

## When it times out: diagnose on the SECOND failure, never retry a third time

`timed out after 60s — is the host still running?` is not "try again". A dead socket file
produces exactly the same message as a host that is mid-startup, so retrying cannot tell them
apart — and each attempt costs a full minute. On 2026-08-17 this ran **six** times across a
dead socket. One command would have settled it after the second.

**Ask the socket, not the process table.** The only reliable question is whether anything
accepts a connection:

```bash
node -e "
const net=require('net');
const s=process.env.TMPDIR+'demo-builder-mcp/'+require('fs')
  .readdirSync(process.env.TMPDIR+'demo-builder-mcp').find(f=>f.endsWith('.sock'));
const c=net.connect(s);
const t=setTimeout(()=>{console.log('HALF-OPEN — listening but not answering');c.destroy();process.exit(0)},2500);
c.on('connect',()=>{console.log('LISTENING');clearTimeout(t);c.end();process.exit(0)});
c.on('error',e=>{console.log('DEAD:',e.code);clearTimeout(t);process.exit(0)});
"
```

| Result | Meaning |
|---|---|
| `LISTENING` but `info` still times out | Host is up; its **MCP server is wedged**. Restarting the host is the fix, not waiting |
| `HALF-OPEN` | Same — accepted the socket, never answered |
| `DEAD: ECONNREFUSED` | Stale socket file, no host. `rm` the socket, then relaunch (below) or ask for F5 |
| `DEAD: ENOENT` | No socket at all. No host has ever bound here |

**The dev host is CLI-launchable — a dead host is not owner-gated** (proven
2026-08-28, owner-authorized). **Launch VS CODE, not Cursor** (owner,
2026-08-28: "that's where the extension host lives" — the F5 flow and the
extension's home are VS Code; the first recipe here used Cursor only because
that session ran inside it). The failure modes worth not rediscovering:

- `--extensionDevelopmentPath` is SILENTLY dropped when an instance already
  owns the profile — you get a normal window at the folder, exit 0, no dev
  host, no socket (observed on Cursor; assume both editors).
- A separate instance needs its own `--user-data-dir`, and the path must be
  SHORT: the editor binds its own IPC socket inside it, and a unix socket
  path over 103 chars fails with `listen EINVAL` (a scratchpad path is too
  long).
- **A wedged instance holds the single-instance lock**: if a prior dev host
  crashed its extension host but the app processes survive, every relaunch
  against the same `--user-data-dir` silently no-ops. `pkill -9 -f <profile
  dirname>` first, then remove stale `*.sock` files, then launch.

The working recipe:

```bash
pkill -9 -f db-vsc 2>/dev/null; rm -f "$TMPDIR"/demo-builder-mcp/*.sock
mkdir -p /tmp/db-vsc && nohup "/Applications/Visual Studio Code.app/Contents/MacOS/Code" \
  --user-data-dir=/tmp/db-vsc \
  --extensionDevelopmentPath="$PWD" "$HOME/.demo-builder/projects" \
  > /tmp/db-vsc/launch.log 2>&1 &
# then run_tool ["mcp_probe", "wait"] (~30s to bind)
```

Caveat: the isolated data dir has FRESH SecretStorage and globalState — no
GitHub/DA.live/Adobe sessions, no current-project pointer. Fine for skill
measurement and unauthenticated reads; auth-dependent work still wants the
owner's own window.

**Do NOT diagnose this with `lsof` or `ps`.** Both produced confident wrong answers on
2026-08-17, and the wrong answer went into this skill before the connect test caught it:

- **`lsof <socket>` reported 0 holders while a server was listening.** On macOS it does not
  reliably show the listener for a unix domain socket. "0 holders" is not evidence of anything.
- **`ps aux | grep extensionDevelopmentPath` returned 0 while a host was running.** The editor
  here is **Cursor**, whose processes are `Cursor Helper (Plugin): extension-host` and whose
  argument is `extensionDevelopment`, not `…Path`. A case-insensitive `grep -ic extensiondevelopment`
  finds it; the original pattern never could.

Both failures are the same shape: a zero from a probe that cannot see the thing, read as a zero
from the thing being absent. That is why the connect test above is the primary — it asks the
resource itself rather than asking the OS about it.

**A rebuild is not a run.** `npm run compile` and the watch task refresh `dist/extension.js` and
start nothing — so the bundle timestamp keeps advancing while the probe keeps timing out, which
reads exactly like "my change isn't loading". Only **F5** launches the extension host that binds
the socket.

**A wrong-build answer counts as a failure too.** Between two timeouts, one probe answered from
`feature/bodea-template` — a sibling worktree's host had taken the socket. It was a real response
to a real server and would have described the wrong branch entirely. This is rule 1 of `info`
above, and it fires most often exactly when you are re-probing after a restart.

## Verifying a bundle without the probe

When you only want to know whether something compiled in, grep `dist/extension.js` for the
**tool-name string literal** — never an identifier:

```bash
grep -c '"read_page"' dist/extension.js        # 1  — string literals survive
grep -c 'registerContentAuthoringTools' dist/extension.js   # 0 — esbuild RENAMES identifiers
```

That zero looks exactly like a failed build. It cost a wrong "the build is broken" conclusion
until a negative control (`not_a_real_tool` → 0) and a positive one (`republish` → 1) showed
the check itself was wrong, not the build.

A fresh worktree has an **empty `dist/`** — nothing is built until `npm run compile` or F5's
`preLaunchTask`. See `worktree-setup`.

## Only read-only tools run without `--force`

`call` runs a tool unprompted only when the SERVER declares it read-only —
`annotations.readOnlyHint: true`, the same flag the Evaluation Mode dry run trusts and the
one `mcp-tool-authoring` makes every tool author. Everything else needs `--force`. `info`
prints which tools are gated (68 of 148 callable, 2026-09-30).

Until 2026-09-30 the gate was a NAME regex (`list_*`, `get_*`, `read_*`, `check_*`…), which
is the derivation the 2026-08-25 audit removed from the server, alive here: it refused
`run_commerce_rest` — a GET that declares itself read-only — on four of the session's calls.
The regex survives only as the fallback for a tool that declares nothing.

This guard exists because two standing rules collide badly: **never call a state-changing tool
merely to measure it**, and **some tools take no required arguments** — so an enumerate-and-call
sweep with `{}` fires them against live resources.

**It began as a denylist of destructive-sounding names, and that was wrong.** A review found it
let `sync_content` and `republish` straight through: both take zero arguments and both push to
the live public CDN, which is precisely the accident the guard existed to stop. `write_page`,
`publish_page` and `update_project_config` were open too. A denylist has to enumerate every
dangerous tool correctly, forever, including ones not written yet; an allowlist fails closed when
a new tool appears. Prefer the allowlist even though it is blunter — a false positive costs one
flag, a false negative costs a GitHub repo or a live storefront.

**`--force` names its tool, and that is not cosmetic.** It was a bare boolean until a script
looped over 17 supposedly-gated tools passing it blanket. Two of the 17 had no gate — the
classifier that produced the list had matched `confirm:true` inside an error MESSAGE
(`sign_in(provider:"github", confirm:true)`) rather than a gate declaration — and `republish` ran
against a live storefront, pushing a commit and publishing to the CDN. A blanket override is
precisely the shape that accident requires. `--force delete_page` unlocks `delete_page` and
nothing else.

Before any `--force` call, confirm with the user and use a resource you can afford to lose.

## Do not classify tools by reading their source

Three attempts at "which of these tools are gated?" produced three confident wrong answers in one
session: socket calls that failed into `{}` while the host was restarting (indistinguishable from
"declares no confirm"), a fixed-size text window that bled into the NEXT tool's registration, and
a regex that matched prose describing a gate as if it were one. A control caught the second and
missed the third, and on one occasion the CONTROL itself was wrong — `open_view` does have a gate.

If you need to know how a state-changing tool responds, drive its handler in a test with mocked
services. That runs the real shaping code, measures the real output, and cannot misclassify,
because it does not classify.

**Flags never consume the argument after them.** `--full` and `--force` are booleans;
`--socket` requires a value and errors without one. The first version consumed the next token
whenever it did not start with `--`, so `call delete_page --force '{"path":…}'` dropped the JSON
and called the tool with `{}`. A probe whose own parser silently changes what you called is worse
than no probe.

## Measuring response cost (this is phase 2's whole job)

`call` prints byte size and a ~4-bytes-per-token estimate. Real figures from this repo:

| Tool | Bytes |
|---|---|
| `get_block_authoring_shape` (one block) | 92 |
| `read_page` (a real home page) | 12,664 |
| `verify_ai_setup` | 18,778 — one call costs more than the entire tool catalogue |

Two rules the numbers teach: split an **index** from a **detail** call when the index is what
gets called repeatedly, and never let a tool return a payload the agent must then re-derive.

## Turning a live response into a fixture

**For anything crossing a network boundary — DA.live, Helix, GitHub, Adobe — copy the fixture
from a real response.** Do not compose it from what the writing side produces, which is the
mistake behind two of the three bugs above: the promote flow writes `unsafeHTML`, so a fixture
built from it described 4 of 78 blocks.

```
run_tool ["mcp_probe", "call", "list_content", "{}", "--full"]   then copy the real shape into the test
```

Then state in the test file *where the fixture came from*, so the next person does not
"simplify" it back to the invented shape.

## Verify

The probe fails loudly rather than silently: no socket directory, no sockets, or more than one
socket all exit non-zero with the reason. If `info` prints `(unknown …)` for the build, the
running host predates `cf5d7006` and you cannot tell which build is serving — restart it before
trusting anything else.

_If this skill was wrong or incomplete, fix it before closing the task._
