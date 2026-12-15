---
id: AI-103
kind: fix
area: ai
needs: []
value: med
status: backlog
---

# Agent consent messages are far too long

Filed 2026-12-14, from the beta.155 walk. The owner, on the reset dialog: "This messaging is far too
verbose. How can it be aligned to our standard?"

The standard is in `src/features/ai/server/agentAlertCopy.ts` itself: `consequence` is ONE plain
sentence saying what changes. Measured 2026-12-14: 32 of 46 entries are over 160 characters or more
than one sentence. Longest: install_datapack, reset_project, save_store_changes_to_pack,
prepare_commerce_store, delete_project, create_datapack.

The reset dialog also:
- describes both a storefront and a headless reset, whichever the project is;
- refers to "Uninstall Datapack below", a line that is not shown unless the agent asked for it;
- names the project by its folder (`delete-test-1208`), not its name (`currentProjectLine` in
  `agentOperationNotifier.ts`), against the names-not-codes rule.

Proposed, for the owner to approve before it ships:
- one short sentence per entry; a datapack choice stays on its own `choices` line, only when made;
- reset's sentence chosen by the project's kind;
- the project's title on the Project line;
- a test that fails on a consequence longer than one short sentence.

Owner's decision pending: recommended doing it after the walk, with AI-101 and AI-102, showing the
rewritten messages for approval first.
