---
id: DI-40
kind: feature
area: data-installer
needs: []
value: high
status: active
---

# Uninstall offers to remove everything, and does it when the SC agrees

Owner, 2026-12-04: "My expectation would be that the uninstallation process would offer to take care of
everything for the end user, and if the end user agrees, then everything is removed." And: "I want it built
now so that uninstallation works as a user would expect it to." The owner wants it kept simple. For beta.154.

**Today** an uninstall never deletes what the datapack did not make (DI-25). A company the SC made and put
in the datapack's shared catalog keeps that catalog. The SC is told afterwards and is offered nothing.
After a switch to a different datapack it is worse: the kept catalog is on the old datapack's install
record, which no uninstall reads again, and Clear Demo Data leaves what a record lists (read in the code,
`wipeCatalogs.ts` and `wipeClaims.ts`, not run live).

## The rule

Before it removes anything, the uninstall finds what would keep part of the datapack in the store. Nothing
found: no extra question. Something found: one question names each thing, and the SC can remove it all or
keep it. The same wherever a datapack is uninstalled: Uninstall, a switch to a different datapack, Reset and
Delete, and for an agent, who must ask the SC.

## Take care of

- This replaces "detach, never delete" of 2026-11-30 only where the SC has agreed. Commerce does not record
  who made a thing, so on a shared store it may be a colleague's: the question names each one.
- Never offer what another project's install record lists.
- Records earlier datapacks left in the project are handled by the next uninstall too.
- It deletes real companies and customers, so it needs its own live cycle, with the owner's go.
