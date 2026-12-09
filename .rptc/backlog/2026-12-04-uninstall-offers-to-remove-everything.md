---
id: DI-40
kind: feature
area: data-installer
needs: []
value: high
status: shipped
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

## Built (2026-12-04)

Run live through the agent's tools on the empty test website: uninstall, keep, and a switch, each ending with
the store as it was. Not run live: the windows, Reset and Delete, and Clear after a switch (only its list was
read). Those are 11.10 to 11.13 in `.rptc/plans/beta-154-release-tests/overview.md`.

**The question**, "Remove Everything?": "These keep part of Bodea in Commerce. Remove Everything deletes them
too, for good." over one line each, such as "Company: Acme Industrial (3 customers)" and "Product: Acme Test
Rack, in the category Racks". Keep These, Cancel, and a red Remove Everything. When the SC also changed the
datapack's records, "Save Your Changes First?" comes after it.

- **Where:** Uninstall and Switch on the Datapacks screen, Reset and Delete with Uninstall Datapack, the
  wizard's Edit, Configure's Uninstall First. VS Code's own dialog (Edit, Configure) cannot scroll: past 15
  things it offers only to keep them and names the Datapacks screen. With nobody to ask they are kept.
- **An agent** is answered `ADDED_NEED_ANSWER` with the list, and passes `added: "remove"` or `"keep"`. `remove`
  counts only for a list an agent was handed.
- **Finding them:** `removalHolders.ts` asks the uninstall's own keep decision (`decideRemovals`), as if each
  thing found were gone, until nothing new comes up. What would free nothing is left out.
- **Deleting them:** exactly the agreed list, checked against the store again, through the clearing's own run
  (`runWipe`). Then the uninstall runs as always. What was added since, or what Commerce refuses, keeps its
  part and is said. Uninstalling again finishes the job. Found live and fixed: an agreed product stayed when
  another product was added to its category after the question. What was agreed to now always goes.
- **Earlier datapacks:** the next uninstall in the project, and both Clears, also finish what an earlier
  datapack's record still lists. A record from another Commerce instance is left alone.
- **No Commerce route is new.**

### Never offered, so it stays and is said

- What another project on this machine installed, and what the store had before the datapack.
- A company with a customer on another website, or with an order there. A customer of another website.
- A product or cart rule that another website also uses, and a product on no website.
- Commerce's own customer groups, the public catalog and the Default attribute set.
- A shared catalog someone else put on the datapack's customer group, and a category a cart rule that stays
  names. The datapack's root category while a store shows it.
- Anything that could not be read.

A company's orders on the datapack's own website do not keep it. They stay as they are.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
