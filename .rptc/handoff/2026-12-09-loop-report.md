# Loop report, 2026-12-09 (evening, two hours)

## The takeaway

Four small fixes are done, checked and pushed on the branch `loop/2026-12-09-backlog`.
Nothing went to develop. Three are closed. The fourth (the project name) is done up to a
product choice that is yours. One decision to make: merge the branch.

## Shipped

**A project name that starts with a number now says why the number was left out.**
Picking a demo whose title starts with digits (like "1028-2 Scratch") used to drop the
digits with no word. The name field now says "Names start with a letter, so 1028-2 was
left out." If the whole title was digits, the same sentence shows as the field's error.
Source: `src/features/project-creation/ui/steps/editLocks.ts`. Item stays open; see your
decisions.

**`create_project` lists every missing input at once.** An agent creating a project used
to learn about one missing input per try. Now one refusal names them all: name, package,
stack, the storefront inputs, the Commerce address, and the Adobe organization when one
still has to be picked. Source: `src/features/ai/server/createProjectInputs.ts`. The review
found five real gaps in the first version (one rule in two places, an untested path, wrong
schema text); all fixed before commit.

**Updating an ERP together with its integration keeps the ERP's own error text.** The
combined update used to keep only the last step's details, so when the ERP step had
something to say, it was lost. Source: `src/features/app-builder/services/integrationPairUpdate.ts`.

**The tool catalog no longer cuts long tool descriptions.** `docs/systems/mcp-tools.md`
read each description with a 200-character limit, so long ones were cut off. It now reads
them whole. The review caught one row printing raw code; fixed. Regenerated: 191 tools,
none without a description.

Every change: its own tests, a review on Opus, the full checks passing, then commit and
push. The scans for duplicate and dead code ran on the source changes and found two
needlessly public names, now private.

## Handed off

The project-name item's second step: whether a name may start with a digit at all. That
is a product choice, so it waits for you.

## Filed

The record scan found older rot, none from tonight: four line citations past the end of
their files, and eight finished items that still describe leftover work with no item of
their own. Left as found; the scan proposes, it does not fix.

## Corrected

One push was refused because half-done work had shifted line numbers that a test ledger
pins. Set the work aside, pushed, then fixed the ledger in the next commit.

## State of the machine

- Logging tonight's commits also logged 33 older commits onto their items. No item changed
  status from that.
- The develop branch has one local commit (the note on the ERP live check) not pushed yet.
- A keep-awake timer is running and ends on its own.

## Your decisions

1. Merge `loop/2026-12-09-backlog` into develop? (Recommended: yes.)
2. Should a project name be allowed to start with a digit? (Recommended: no; tonight's
   message covers it.)
