# Agent alerts — the definitive list

Every message Demo Builder shows a human because an AI agent is doing something.
Five surfaces, and nothing else may be added without appearing here.

Written 2026-08-25, after four passes of DERIVING this text from tool names and
agent-facing descriptions each produced something a producer should not have been
shown. The rule that came out of it: **alert text is authored, never transformed.**

## The five surfaces

| # | Surface | When | Text comes from |
|---|---|---|---|
| 1 | Modal consent dialog | Before a call that cannot be undone or reaches beyond this machine | `agentAlertCopy` — authored |
| 2 | Progress notification (VS Code) | While any tool that writes runs | `toolNarration` — authored |
| 3 | Chat progress line | While any tool that writes runs, plus each phase | `toolNarration` + the operation's own phase strings |
| 4 | Status bar | On success | `toolNarration` — authored |
| 5 | Warning toast | On failure | `toolNarration` + the error |

**All five are authored now.** An earlier version of this page said surfaces 2–5
merely name an operation the user already asked for, so a humanised tool name was
the right content. A narration audit on 2026-08-25 disproved it: deriving the
text from `deploy_mesh` produced "Deploy mesh…", a button label sitting above the
status lines beneath it, and about ten tools got wording that was not English —
"Set project pinned…", "Set setting…" (a tool that changes no setting), and
"Republish…", which never said republish WHAT.

So the rule at the top of this page applies to every surface, not just the
question. Phrases live in `toolNarration.ts`, one per tool including reads, in
the progressive form, written from each tool's DESCRIPTION rather than its name.
There is no fallback: a tool without a phrase says nothing.

## 1. The consent dialog

**Fires when both are true:** the agent passed `confirm: true`, AND the tool is in
`AGENT_ALERT_COPY`.

Membership is the copy table itself, so a dialog with no authored words is not
expressible. Pinned by a test.

**The criterion for membership:** the operation cannot be undone by another call,
or it reaches beyond this machine — a live site, a shared library, a shared Adobe
project, another person's access.

Not "is it a write". Not "did the agent say confirm". Both of those were tried:
keying on `confirm` alone put a modal on `open_url` (opens a browser tab) while
`remove_integration` and `uninstall_datapack` raised nothing.

### The list

Deleting things
- `delete_project` · `delete_github_repo` · `delete_adobe_project` · `delete_page`
- `cleanup_dalive_site` · `remove_block_from_library` · `remove_integration`
- `remove_custom_block_library` (the blocks it added leave the storefront and DA.live)

Replacing or wiping
- `reset_project` · `uninstall_datapack` · `migrate_storefront_name` · `reset_erp_records`
- `forget_added_demo` (with `deleteRepository` it deletes the repository made from a zip)
- `remove_demo_package` (takes the description file colleagues add the demo from out of the repository)

Reaching other people
- `set_site_admin` · `republish` · `rename_adobe_project`
- `write_page` (replaces a page in the DA.live source the live site is built from; the dialog shows whether it also publishes) · `publish_page` (puts a page live) — both since 2026-10-04
- `install_datapack` · `create_datapack`

### Deliberately NOT on it

`open_url`, `open_view`, `sign_in`, `create_project`, `create_project_from_file`, `copy_project`, `apply_updates`,
`promote_block_to_library`, `repair_site_configuration`.

All of these raised a dialog before 2026-08-25. They are recoverable, additive, or
trivially reversible, and a prompt on a cheap mutation trains people to click
Allow without reading — which costs more than it saves.

## What this protects, and what it does NOT

**Demo Builder's consent gate covers Demo Builder's tools.** Nothing else.

When an agent deletes a project, republishes a storefront or resets a datapack
through this extension, the gate fires. When the same agent runs a shell command,
writes a file or edits code with Claude Code's OWN tools, **this extension never
sees it** — no dialog, no chat prompt, no log entry of ours.

That is not a bug and it is not fixable from here. Consent fires inside our tool
calls, so it can only ever see calls made to us. `tech-case-studio` sees
everything because it DRIVES the Claude process and intercepts its permission
system (`--permission-prompt-tool stdio`); our extension launches `claude` into a
terminal and steps back. Two architectures, and the mechanism available depends
on which one you are.

Claude Code has its own permission checks for those tools. **Whether they fire is
the producer's setting, not ours** — and it was measured on 2026-08-24 that this
machine runs `defaultMode: auto` with no allowlist, so they do not. The owner
confirmed on 2026-08-25 that this stays: the interruption cost is real.

So state it plainly rather than let the dialogs imply otherwise: **the gate makes
Demo Builder's own destructive operations safe. It does not make an agent safe.**

Comparison and what follows from it:
`.rptc/research/consent-in-the-chat/compared-with-tech-case-studio.md`.

## Where the question appears

**The chat first, the VS Code modal as the floor.** The modal opens in the VS
Code window; the producer is watching the terminal Claude session the extension
launched. A blocking prompt nobody is looking at is worse than no prompt.

MCP's elicitation lets a server ask the user directly, and Claude Code declares
the capability. So `consentViaChat.ts` asks there, and falls back to the modal
when it cannot.

**The rule is deliberately blunt: anything that is not an explicit `accept` is a
refusal**, except a no faster than a person could answer (below). A server
cannot tell "nobody was there to ask" from "the user said no" by the payload —
both arrive as `cancel`, measured 2026-08-25. The spec defines three
actions, but only `cancel` has ever been observed here, so branching on the
difference would be a guess dressed as a fact.

**A client that cannot be ASKED is a different thing from a no.** No elicitation
capability, a failed request, or a timeout is `unavailable`, and that falls
through to the modal. So is a no that comes back faster than a person could
read the prompt (`FASTEST_PERSON_ANSWER_MS`, one second): some clients declare
elicitation and then decline every ask without showing it (headless `claude -p`
in 12 ms; a T3 Code session in 1 ms, 2026-12-10). Read as a refusal, that
blocked every agent write while consent was on (AI-99). Only a no is timed; an
accept is never downgraded. The invariant that holds throughout: **no call is ever
allowed without an explicit accept from somewhere.** The modal cannot auto-allow
either, so falling back never weakens the gate.

Both surfaces render the SAME authored text, built once in `consentText.ts`. Two
surfaces phrasing one question differently is how they drift, and the one that
drifts is whichever nobody is watching.

## "Don't ask again this session"

A single storefront flow raises the same prompt several times, and someone who
clicks Allow four times has stopped reading by the fourth. That is worse than not
asking — the gate becomes a formality.

So the dialog offers a third button, **"Allow for the rest of this session"**,
and it is offered PER TOOL rather than for the surface. A blanket grant would
switch the gate off exactly when the agent is doing most, and
`demoBuilder.ai.requireAgentConsent` already exists as the deliberate way to run
unattended.

**Which tools qualify is authored, not inferred** — `sessionGrant` on each
`AGENT_ALERT_COPY` entry, required so every entry decides. A tool must pass both
of these tests:

1. **Repeating it is recoverable.** Anything whose consequence says "can't be
   undone" fails immediately.
2. **It does not reach another person.** `set_site_admin` passes the first test —
   access can be re-granted — and fails this one: a standing grant would let an
   agent change someone else's access repeatedly on one approval.

Reading all sixteen consequences on 2026-08-25 left exactly **two**: `republish`
and `sync_content`. Both fire repeatedly inside one flow and both are undone by
running them again. (`sync_content` was removed on 2026-10-23, its job now
`republish`'s, EDS-63, which leaves `republish` the one tool with a grant.) `evaluate_prompt` was refused despite changing nothing — it
SPENDS, and money does not come back. (That tool left with the
prompt-evaluation surface on 2026-08-26, AI-3b. The reasoning is kept because
the rule it produced still governs the entries that remain: a grant is for
harmless and frequent, never for expensive.)

If a future entry makes it three, be suspicious. A grant removes friction from
something harmless and frequent; it is not a way to reduce prompts in general.

Grants live in module state and **die with the window**. That is what the word
session means, and a grant that survived a reload would be a preference the user
never set, hiding somewhere they cannot see it.

`agentSessionGrants.test.ts` asserts the qualifying set against the AUTHORED
copy, so a new entry that opts an irreversible tool into grants fails at the
point the claim is made rather than in review.

## Writing the copy

`action` completes "Agent: ___?" — a verb phrase, no full stop. Every agent notification opens with the same "Agent:" (`agentNotice.ts`).
`consequence` is ONE sentence saying what changes.

- Say what changes, not what the tool is. The reader already wants the thing;
  they are deciding whether they want it NOW, to THIS.
- Name the blast radius in plain words. "This can't be undone", not
  "(irreversible)".
- No tool names, no field names, no protocol tokens, no emphasis capitals.
- Assume the title said the verb. The sentence adds the consequence.

## What NOT to do, and why

- **Do not show the agent-facing `description`.** It is tuned for routing and
  cross-references (`select_org first`, `Requires confirm:true`) and reads as
  shouting and jargon to a human. It is still passed to the gate so the signature
  is stable; it is deliberately not rendered.
- **Do not transform text into copy.** Every regex tried here split a set down the
  middle: stripping parentheticals deletes `(irreversible)` along with
  `(select_org first)`; lowercasing shouted words turns DA.live into da.live.
- **Do not add a sixth surface** without adding it to this file first.
