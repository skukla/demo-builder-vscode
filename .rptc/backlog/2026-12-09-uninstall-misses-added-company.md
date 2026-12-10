---
id: DI-41
kind: fix
area: data-installer
needs: []
value: high
status: built
rechecked: 2026-12-09 pass (look at holderFamilies.company)
---

# Uninstall never offers to remove a company the SC put in the datapack's shared catalog

Filed 2026-12-09, from the agent's live run of beta.155 test 11.10 on the empty test website (develop
build, `requireAgentConsent` off).

## What happens

DI-40 says an uninstall names everything the SC added that keeps part of the datapack in Commerce, and
asks. A company the SC put in the datapack's shared catalog is never named, so the uninstall either asks
about the other things only, or does not ask at all and keeps the catalog and its customer group.

## Reproduction (through the tools)

1. Install a private copy of the B2B datapack (a shared catalog, its customer group, three companies) on
   the empty test website. The install ends with everything in and the check matching.
2. With `write_commerce_rest`: make a customer on the test website; make a company with that customer
   as its admin; `POST sharedCatalog/<the datapack's catalog>/assignCompanies` with that company; make a
   second customer and put them in the company (`PUT customers/<id>` with `company_attributes`). Make a
   product on the test website in one of the datapack's categories.
3. Read back: `sharedCatalog/<id>/companies` lists the company; `hierarchy/<company>` lists both
   customers; both customers are on the test website; the company's group is the catalog's group.
4. `uninstall_datapack` with `confirm: true`, no `added`. It answers `ADDED_NEED_ANSWER` with ONE line:
   "Product: <name>, in the category <category>". Expected per 11.10 step 4: also
   "Company: <name> (2 customers)". The same with a second call (fresh read: the debug log's "reusing
   what the changes check read" line was absent).
5. Delete the product, then `uninstall_datapack` again with no `added`. Expected: `ADDED_NEED_ANSWER`
   naming the company. Seen: no question; the uninstall ran, and its note said "Kept the shared catalog
   <name> and its customer group <name>: the shared catalog holds 1 company you added, and the customer
   group holds 2 customers and 1 company you added."

So the uninstall's own decision knows the company holds the catalog (the note says so), but the holder
list leaves it out. In `holderFamilies.ts`, `company()` returns nothing when `decideCompanies` does not put
it in `remove`; which of its "stays" reasons fired was not established (no log line names it).

The agent's 2026-12-04 run of the same steps, on the DI-40 branch before the merge, named the company.

## Not repeated on the next tries (same day)

It does not happen every time. Three later runs named the company correctly: a company made BEFORE the
install and put in the catalog after it (test 3.3), the same company before a switch (11.12), and a fresh
company made after the install exactly as in step 2 above, with a same-version reinstall before AND after
the company was made (11.10). So the reinstall is not the trigger.

What only the failing run had: the second customer was first POSTed with `company_attributes.company_id`
set (Commerce answered `company_id: 0`), then attached with a PUT; and a `preview_datapack_changes` with
`added: true` ran just before the reinstall. Neither turned out to be the cause. The plan then was a log line
in `holderFamilies.company()` naming which `decideCompanies` reason kept the company; reading the code
found the cause first (below).

## What it means for the SC

The "Remove Everything?" window does not offer the company, so the SC cannot finish the uninstall in one
go: the catalog and group stay until they move the company themselves.

## Cause, found in code (2026-12-09)

The `preview_datapack_changes` with `added: true` is the trigger. A changes check keeps every answer it
reads for five minutes (`commerceReadWindow.ts`), for the save and uninstall that follow it; the
uninstall's question opens Commerce to reuse it (`removalAdded.ts` `readAdded`). Only a write through
the project's own datapack client threw that away. The reinstall after the check sent nothing, and
`write_commerce_rest` writes through its own client, so the window survived step 2.

With `added: true` the check reads the website's customers (`demoUses.ts`, `readWebsiteCustomers`), the
same read `holderFamilies.company()` judges a company by (`decideCustomers`, `wipeCustomers.ts`). That
copy predates the company's customers, so `decideCompanies` found members on no chosen website and kept
the company (`stays`, its `!wholeCustomerIds.has(id)` reason), and the question left it out. The
uninstall's decision still named the company as holding the catalog (step 5), which fits a read of the
catalog's companies the check had not made, so read fresh; that read was not traced. The three later runs had no check with
`added: true` just before, so nothing stale was reused.

Not explained: the item says the second call in step 4 had no "reusing" line in Debug Logs. If it fell
inside the five minutes it should have logged one; that log was not kept, so this was not checked.

Fixed on `fix/di-41-uninstall-added-company`: the window also ends when the extension has sent any
write to Commerce since the check began (`storeWrites.ts` `storeWriteCount`, which `write_commerce_rest`
and the ERP calls already count). Release test 19.6 repeats the failing order.

## Shipped so far

- 2026-12-09  Built on fix/di-41-uninstall-added-company (49371f9fe), pushed, not merged. Cause: the changes check's kept reads survived write_commerce_rest.
- 2026-12-09  docs(plans): DI-41 and DI-42 re-tested live on the new build; DI-43 filed (`b9a83871a`)
- 2026-12-09  docs(backlog): note where DI-41 was built (`2502f7911`)
- 2026-12-09  docs(plans): beta.155 datapack tests run through the tools; DI-41 and DI-42 filed (`f3262463d`)
- 2026-12-10  docs(backlog): finished items tell their leftovers as history (`7de10f22f`)
