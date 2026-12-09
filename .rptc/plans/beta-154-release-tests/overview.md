# beta.154 release tests

Backlog item: PL-133

The last thing before beta.154 is cut. Every test here is walked live, on the normal build in the
owner's dev host, and marked with its result and date. The cut waits until every test is
**passed**, or the owner has moved it out by name.

Filed 2026-11-29, extended 2026-11-30 to cover everything on develop since beta.153. Build under
test: develop at `ce27bf2a2` (EDS-71 merged in `901fc15f2`). Section 10 is a placeholder for
an item still on a branch (DI-24 follow-ups): it is not on this build and is not walked until it
merges. Labels for section 1 read from the source on 2026-11-29: the dashboard's **Refresh Blocks** and **Draft Examples**
(`StorefrontZone.tsx`), the "How to use:" paragraph (`shippedBlockExamples.ts`), the promote refusal
(`commercePages.ts`, `blockToolHandlers.ts`).

## Rules for every live run

- Each run that writes to Commerce, GitHub or DA.live starts on the owner's go.
- Use a throwaway project. Never reset or delete Patch Canary B2B (`skukla/patch-canary-b2b`): the
  daily patch canary reads it and a reset removes the test page it needs (beta.153 F27).
- Back to zero after every run: delete the throwaway project with its repository and DA.live site.
- A failure is written here with what was seen, then fixed, then the test is walked again.

Mark each test's **Result** line: `passed 2026-MM-DD`, or `failed 2026-MM-DD: what happened`. Only the
owner passes a test. A line **Seen by the agent** says what an agent saw on the live system, for the owner
to confirm.

**Where the Commerce runs may go (owner, 2026-12-03):** the existing instance, the empty test website of the
project Scratch 1028 only, ending with it empty. Bodea itself must not be installed there: its
products, companies and groups are the ones the instance's own Bodea website uses. The agent used a
private copy of the datapack with its own names instead, and deleted it.

## Steps at the cut, beside `cut-release`

**Release the pop-up links fix (EDS-93; owner 2026-12-03: "Yes, with beta.154").** The patch
`modal-links-open` waits on the branch `fix/pop-up-links` of `skukla/eds-demo-patches`. Don't merge it
before the cut: a push to that repository's `main` that changes a patch list publishes a release by
itself, and that release reaches SCs at once.

1. Publish beta.154 as `cut-release` says.
2. The same day, merge `fix/pop-up-links` into `main` of `eds-demo-patches` and push.
3. Wait for its **LKG drift gate** run: green, and a new release published.
4. Wait for the **Patch canary** run that follows: `modal-links-open` says "works".
5. Walk test 15.1.

Why after the release and not before: only because the owner tied the two together. Nothing breaks
the other way round. Creation, reset and a storefront update put in every released patch that fits,
whether `demo-packages.json` names it or not (`storefrontRepairs.ts`, in beta.153 too). So after step 3
an SC still on beta.153 gets the fix as well.

## Found during the walk

| # | Seen in | What | Fix |
|---|---|---|---|
| W1 | 2.2 | The library's Bodea gives 42 of its 60 prices for customer groups as an amount where the original says percent off: a 7,500 rack costs 10. No other library datapack has such prices | DI-38: the library's Bodea is corrected (2026-12-04, with the owner's yes). Seen live with a private copy: 10 percent off |
| W2 | 2.1, installed again | Installing an unchanged B2B datapack again tries to delete its company admins. Commerce refused | DI-37 (`851d6f032`), seen live 2026-12-04: the second install sent nothing |
| W3 | 12.3 | Clear Demo Data listed an attribute as removed, left it, and said Done | DI-35 (`eaee1a1f5`), seen live 2026-12-04: the attribute went and was counted |
| W4 | before 2.1 | The preview counts companies, customer groups and shared catalogs the store already has as new | DI-36 (`2857a24ac`), seen live 2026-12-04 on an instance that has Bodea |
| W6 | 11.3 | Uninstalling again after an uninstall that kept something asks to save "12 items changed since install": the first uninstall took them out itself | DI-39 (`01dee9aac`), seen live 2026-12-04: no question, and the rest went |
| W7 | 14.5 | After **All Projects**, the Prompt Library named the last project with an API Mesh as open: working out the mesh status for the projects list opened each project. In beta.153 too | The list saves without opening. Seen live by the owner, 2026-12-04 |
| W8 | applying an update, 2026-12-05 | "Replace the Blocks?" took the whole tall Updates window for two lines and hid the list. Every question in that window with a heading did this since 4 November | The owner chose a mockup: the Updates window's four questions sit under their row with the list in view (sign-ins still take the window). "Stop the Demo" sits at the top of the list, since no row has started yet |
| W9 | applying an update, 2026-12-05 | A library update's success note said "Bodea Blocks in bodea:" twice (the folder name, under a row that already names both) and listed file paths | Under its row the note is one count: "8 blocks and 2 files brought up to date." Blocks and files left alone are still named. An agent still gets the file names |
| W5 | 14.4 | The test said no cloud calls, but every headless demo needs an API Mesh, so an Adobe workspace | The test is corrected |

## 1. The DA.live block library without Universal Editor (EDS-71)

Plan: `.rptc/plans/block-library-without-universal-editor/overview.md` (this section is its step 9).
Part A runs now, with the B2B hold still in place. Part B needs step 8 first (the hold lifted in
`eds-demo-patches`, released, canary green), which is a cloud change on the owner's go.

### Part A: with the hold in place

#### 1.1 A new storefront's palette

1. Create a throwaway project: **Starter (B2B + B2C)**, Edge Delivery + ACCS, authoring
   **DA.live Classic**, and tick the **Isle5** block library.
2. When it finishes, open the site in DA.live, open a page, and open the block palette.
3. Expect Adobe's blocks (hero, cards and the rest the storefront has code for) and the libraries'
   blocks, each with an example, not a blank table.
4. Expect **none** of the Commerce page parts: no Cart, Checkout, Account, Orders, Returns,
   Company or Purchase Order blocks, and no header, footer or modal.
5. Expect the Templates list to show only Adobe's two templates (Product Details Page Template,
   Category Page Template).
6. Open **Catalog Menu** (Demo Builder Blocks) and **Product Recommendations** (Isle5). Expect a
   paragraph starting "**How to use:**" on each example.
7. Open an existing storefront page from DA.live's file list. Expect DA.live's own document editor,
   not the Universal Editor.

**Seen by the agent 2026-12-07:** Project "Walk 154 A" (Starter, Edge Delivery + ACCS) made through the
agent's create_project, which has no authoring or library choice, so not "DA.live Classic" by name and
no Isle5 at creation. Isle5 cannot go on a Starter storefront at all on this build (block-libraries.json
lists it only for the hidden Isle5 package), yet configure_project accepted `isle5` without a word and
apply_updates then said "up to date". The Demo Team library (offered for Starter) was used instead:
apply_updates added its 9 blocks to the repository, but the published palette stayed at 13 blocks until
refresh_block_library ran. After that: 22 blocks (Adobe's, Catalog Menu, the Demo Team ones), 0 still on
a placeholder, no Commerce page part, no header, footer or modal; templates exactly the 2 expected.
Catalog Menu's example starts "**How to use:**". Product Recommendations is Adobe's block here (no Isle5)
and has no "How to use:" paragraph. Step 7 (which editor opens) is for the owner's eyes.

**Result:**

#### 1.2 Draft Examples and promote

1. On the project dashboard, look at **Draft Examples**. Its dot is amber only while some block
   still has a placeholder example. Note the count if it shows one.
2. If it shows a count: press it, let the agent draft one block's example, look at the page it
   shows you, and let it save. Expect that block's example in the palette after a reload, and the
   count one lower.
3. Ask the agent: "Promote commerce-cart to the block library." Expect a refusal that says
   commerce-cart is not offered in the block palette because it is one of the blocks that make up
   the Cart Page (/cart).
4. Ask the agent: "Which blocks need an example?" Expect no Commerce page parts in its answer.

**Seen by the agent 2026-12-07:** On "Walk 154 A", list_blocks_needing_examples (read from DA.live) gave
0 blocks, so there was no count and step 2 had nothing to draft. Promoting commerce-cart was refused:
"commerce-cart" is not offered in the block palette: it is one of the blocks that make up the Cart Page
(/cart); an author never places it alone. Nothing was written. The dashboard's Draft Examples dot (step 1)
is for the owner's eyes; by the tool it should be grey with no count.

**Result:**

#### 1.3 Remove a block, then bring it back

1. Ask the agent to remove one library block you can spare (for example Isle5's **Blog Tiles**).
   Confirm when it asks.
2. Expect the block gone from the palette after a reload, and its folder gone from the repository's
   `blocks/`.
3. Press **Refresh Blocks**. Expect the block still gone (the list follows the code).
4. Put the block's folder back (the agent can restore it from the library), then **Refresh Blocks**.
   Expect it back in the palette with its example.

**Seen by the agent 2026-12-07:** On "Walk 154 A", with no Isle5, the Demo Team library's **video**
block stood in for Blog Tiles. remove_block_from_library answered code folder deleted, example page
deleted, sheet row removed, unpublished; `blocks/video` was gone from GitHub (404). But the published
block list (`/.da/library/blocks.json` on aem.live and aem.page) still listed video, 22 rows, about a
minute later: the removal does not republish the list. Whether DA.live's palette showed it in that
window is for the owner's eyes. After refresh_block_library: 21 rows, no video. Folder put back (the 3
files as the library install wrote them, pushed with sync_storefront), then refresh_block_library: 22
rows with video, and its example page holds the library's example.

**Result:**

#### 1.4 Add and remove a library

1. In **Configure**, untick **Isle5** and save. Expect Isle5's blocks to leave the palette, and
   Adobe's and Demo Builder Blocks' to stay.
2. Tick it again and save. Expect Isle5's blocks back, with examples.

**Seen by the agent 2026-12-07:** Not walkable through the agent. configure_project with the Demo Team
library unticked answered "applied" and apply_updates then said "up to date": no block left the
repository or the list. Taking a catalog library's blocks out is reached only from the Configure
screen's Save (`configureBlockLibraryWork.ts`; the agent's remove_custom_block_library covers custom
libraries only). So an agent cannot remove a catalog library from a storefront. The selection was put
back. Ticking a library through the agent did add its blocks (apply_updates installed 9 Demo Team blocks,
see 1.1), but they reached the palette only after Refresh Blocks. Steps 1 and 2 are for the owner, in
Configure, on a storefront that has a library to untick (Isle5 can't go on a Starter one).

**Result:**

#### 1.5 Reset

1. Reset the throwaway project.
2. Expect the palette as after creation (1.1, steps 3 to 6). A block promoted in 1.2 loses its
   example, since a reset puts the code back as the template had it.

**Seen by the agent 2026-12-07:** reset_project on "Walk 154 A": 3471 files reset, blocks re-installed
from 2 libraries (Demo Builder Blocks and Demo Team), 116 content files copied, 72 pages published,
block list built with 22 blocks, 4 pages from before the reset taken off the live site. After it the
published list is the same 22 blocks as before the reset (Adobe's, Catalog Menu, the Demo Team ones,
video included), no Commerce page part, no header, footer or modal, and the same 2 templates. Nothing had
been promoted in 1.2, so there was no promoted example to lose.

**Result:**

### Part B: after the hold is lifted (step 8)

#### 1.6 The template update takes Adobe's deletion

1. Before step 8, create a second throwaway B2B storefront (it is built from the held template,
   which still has the three Universal Editor files).
2. After step 8, open **Updates** on it. Expect a storefront template update.
3. Apply it. Expect it to finish without stopping on `component-definition.json`,
   `component-models.json` or `component-filters.json`, and those three files gone from the
   repository.
4. Open DA.live's block palette. Expect it unchanged from before the update.

**Result:**

#### 1.7 A new storefront from Adobe's current template

1. After step 8, create a third throwaway B2B storefront.
2. Expect the same palette as 1.1, steps 3 to 6, from a template with no Universal Editor files.

**Result:**

#### 1.8 The patch canary stays green

1. The day after step 8, open the latest patch canary run in `skukla/eds-demo-patches`. Expect it
   green.

**Result:**

## 2. Installing a datapack that has a company and tier prices (DI-22)

Labels read from source 2026-11-30: **Install** (`importResult.ts`), the window's "Verify
Installation" row (`importSteps.ts`), the screen title **Datapacks** (`DataInstallerScreen.tsx`).
Starts on the owner's go. Writes to Commerce. Ends back at zero (test 3.1's Uninstall, then Clear
Demo Data if anything stays).

#### 2.1 Bodea installs through B2B Companies

**Seen by the agent 2026-12-04:** a private copy of Bodea installed to the end. The 3 companies have an
admin with a customer group each. Installing it again found W2.

1. In a throwaway project on a Commerce backend with B2B, open **Datapacks** and install Bodea.
2. Expect the install to get past B2B Companies. Before this fix it stopped there, because the
   company admin was made with no customer group.
3. In Commerce Admin, open the company's admin customer. Expect a customer group (the public
   catalog's group, else General).

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 2.2 Tier prices for all groups, and the orange ending

**Seen by the agent 2026-12-04:** one customer was not added, and the note says why (the datapack names a
customer group it does not have). Prices went in as the datapack has them, which found W1. The orange
ending itself needs the owner's eyes.

1. Still on the Bodea install: open Review Records for Products. Expect the tier prices that apply
   to ALL GROUPS present on the products, not skipped.
2. If any rows were not added, expect the install to end orange, not a plain "Installed". Each data
   type's row says how many were not added and why, in plain words.
3. If every row went in, expect a plain "Installed", and a note here that the orange ending was not
   seen.

**Result:**

#### 2.3 Installing the same B2B datapack again (DI-37)

**Seen by the agent 2026-12-04:** as written, through the tools. The second install took 2 seconds.

Needs a datapack whose companies' admins are not among its customers, installed by Demo Builder.

1. Ask the agent for `preview_datapack_changes` on the datapack just installed. Expect nothing to update,
   add, remove or keep, and no company admin named.
2. Install it again. Expect "Up to Date" in the window. Through the agent, expect no line about customers
   that weren't removed.
3. In Commerce Admin, expect each company to have its admin still.
4. Uninstall it. Expect the companies and their admins gone.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 2.4 The preview knows what the store already has (DI-36)

**Seen by the agent 2026-12-04:** step 2 only, through the tool: 3 companies, 2 groups, 2 shared catalogs and
168 catalog products counted as already there. Nothing was installed there.

1. On an instance that already holds a datapack's companies, customer groups and shared catalogs, put there
   by something other than this project, open **Install** for that datapack (do not press it).
2. Expect the table to leave out what the store has. `preview_datapack_changes` counts it under `inStore`.
3. If the store has all of it, expect "Adds nothing new to the store. The demo starts using ..." and no
   table.
4. Install it. Expect the result to say the same records were already in the store and were left as
   they are.

**Result:**

## 3. Uninstall and Verify say what they left (DI-19, DI-20)

Labels read from source 2026-11-30: **Uninstall** (`packMenu.ts`), "Verify Installation"
(`importSteps.ts`), "Uninstalled" (`importResult.ts`). Starts on the owner's go. Writes to Commerce.
Ends back at zero.

#### 3.1 Uninstall when the store already had some of the datapack's products

**Seen by the agent 2026-12-04:** with 2 of Carvello's products made by hand first, the install said "2
products were already in your store, so they were left as they are. Uninstall leaves them there." Their
names and prices were unchanged. Uninstalled through Clear Demo Data, not through Uninstall.

1. In a store that already has a few of the datapack's SKUs (made by hand before the install),
   install the datapack. Expect the install to say up front that those records stay as they were.
2. Open the datapack's menu and pick **Uninstall**. Confirm.
3. Expect the result to say how many records it left because the store had them first, and that
   Clear Demo Data can remove them.
4. Expect the log not to say it took everything back when Commerce refused some removals.

**Result:**

#### 3.2 Verify counts what it should

**Seen by the agent 2026-12-04:** 49 checked, 2 counted apart as already there. After one price was
changed by hand, the check named that product with both prices, and Uninstall refused until told what
to do with the change.

1. After the install in 3.1, read the "Verify Installation" row. Expect products the store had
   before to be left out of the check and counted apart ("already in your store weren't checked").
2. Change one product the datapack made, in Commerce Admin. Run the check again. Expect the row to
   name that product, how it differs, and a next step.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 3.3 Uninstall twice, with a shared catalog kept the first time (DI-39)

**Seen by the agent 2026-12-04:** steps 1, 2 and 4, through the tools. Step 5 is not run.

Needs a B2B datapack with a shared catalog that holds companies, categories and products.

1. Install it. In Commerce Admin, put a company of your own in the datapack's shared catalog.
2. Uninstall. Expect the result to say the shared catalog and its customer group were kept, and why.
3. Ask the agent for the changes, or open **Uninstall** again. Expect no question about changes.
4. In Commerce Admin, move your company back to the Default catalog. Uninstall again. Expect it to go
   straight on and leave nothing of the datapack. Your company is still there.
5. Do 1 and 2 again, then rename the kept catalog in Commerce Admin. Uninstall. Expect the question, naming
   the shared catalog (and its customer group, which Commerce renames with it), and nothing else.

**Result:**

## 4. Clear Demo Data and Clear Commerce Instance (DI-21, DI-24)

Labels read from source 2026-11-30: **Clear Demo Data**, **Clear Commerce Instance**
(`CatalogHeaderActions.tsx`, `clearDemoDataWords.ts`), **Clear Again** (`useClearDemoData.tsx`),
"Clearing Demo Data" and "Clearing Commerce Instance" (run titles). Starts on the owner's go. Writes
to Commerce. Ends back at zero.

#### 4.1 Clear removes the SC's buyer from the datapack's company (DI-24)

**Seen by the agent 2026-12-04, through the tool, not the window:** the list named the company and the
buyer, both went, and the instance was as before.

1. In a throwaway project with Bodea installed, in Commerce Admin add a buyer of your own to the
   datapack's company.
2. In **Datapacks**, open **Clear** and pick **Clear Demo Data**. Read the list.
3. Expect the list to name the company and your buyer as going. Confirm.
4. Expect the company and your buyer gone from Commerce, not left behind.
5. Expect the result to name anything that stayed, in plain lines, never "on purpose" or "the
   project still names it".

**Result:**

#### 4.2 Clear after its own uninstall (DI-21)

**Seen by the agent 2026-12-04, Clear Demo Data only:** it uninstalled first, then cleared the rest, with no
refusal. It left one listed attribute behind (W3).

1. With Bodea installed, run **Clear Demo Data**. Confirm.
2. Expect the datapack uninstalled first, then the rest cleared, and no refusal caused by the
   uninstall's own changes (a website value that differs from the default again is expected).
3. Run **Clear Commerce Instance** on the same kind of store and expect the same.

**Result:**

#### 4.3 A Clear that stops offers Clear Again (DI-21)

1. Make a Clear stop after the uninstall (add a product by hand in Commerce Admin while the Clear
   window is open, then confirm).
2. Expect a message like "Bodea was uninstalled, but the rest of the demo data wasn't cleared.
   Clear it again to finish." No talk of lists or counts.
3. Expect the button **Clear Again**, not Retry. Press it. Expect the Clear window to open afresh
   with the current list. Confirm and expect a clean finish.
4. Expect the reason to be in the Debug Logs only.

**Result:**

#### 4.4 Clear removes what the store had before the datapack (DI-35)

**Seen by the agent 2026-12-04:** steps 1 to 4, through the tools. Step 5 is not run.

1. On the test website, make the yes/no attribute `winter_tire` in Commerce Admin, then install Carvello.
2. Run `check_demo_data` (or open **Clear Demo Data**). Expect `winter_tire` in the list of attributes.
3. Clear. Expect the result to count the attribute, and the Attributes row to say Done.
4. In Commerce Admin, expect `winter_tire` to be gone. A new check lists nothing.
5. Make it again, install Carvello again, and put `winter_tire` in an attribute set of your own after the
   list is shown and before you confirm. Expect the Attributes row in orange, saying 1 of the attributes
   couldn't be removed, and the attribute still in the store.

**Result:**

## 5. The Updates window through a long integration step

Labels read from source 2026-11-30: **Check for Updates** (command title in `package.json`),
"Updating integrations" and "Usually 1–2 minutes each" (`updateStages.ts`). Starts on the owner's
go. Writes to Adobe. An update cannot be undone: use a throwaway project and delete it after
(rule 3 at the top).

#### 5.1 The window keeps moving

1. In a throwaway project with two integrations that have an update waiting, run **Check for
   Updates** and apply the integration updates.
2. During "Updating integrations", expect the bar to move on as each app starts, not sit still for
   the whole step.
3. Expect the running row to show "Usually 1–2 minutes each" with the run's clock beside it, even
   when only one integration is updating.

**Result:**

#### 5.2 A template update survives the template deleting files (EDS-71)

Walked as test 1.6. Nothing more here.

**Result:**

## 6. Reset and Delete for one or several projects (PL-98)

Labels read from source 2026-11-30: `batchWords.ts` (Reset, Delete, "Reset 1 Project", "Delete N
Projects", "Projects Reset", "Projects Deleted"). The three batch windows now share one question
table, so this is a regression check. Throwaway projects only (rule 2 at the top).

#### 6.1 Reset one, then Delete several

1. On the projects list, make three throwaway projects. Reset one. Expect a confirm titled with its
   name, a run window, and a final "<name> Reset".
2. Select two projects and Delete. Expect the confirm titled "Delete 2 Projects?" with a question
   table that reads the same as Reset's, a run window, and "Projects Deleted".
3. Delete the last one. Expect everything back at zero.

**Result:**

## 7. What an agent can do (AI-80, no id)

Tools read from `src/mcp-server.ts` and the tool descriptors 2026-11-30. Read-only, so no go needed.

#### 7.1 read_debug_logs takes several words

**Seen by the agent 2026-12-04:** one answer for two words, as expected.

1. Ask the agent: "Read the debug logs for 'mesh' and 'deploy' together." Expect lines that match
   either word, in one answer.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 7.2 list_github_repos says whose repositories

**Seen by the agent 2026-12-04:** each repository comes with its owner's name.

1. Ask the agent: "List my GitHub repositories." Expect the answer to name the account or
   organisation it listed.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

## 8. A removed Commerce credential never leaves the machine (DI-6)

#### 8.1 Export strips it

1. Take an older project whose `.env` still holds `ACCS_OAUTH_CLIENT_SECRET` (add a dummy value
   `fake-test-pw-not-a-secret` to a throwaway project's `.env`).
2. Export the project's settings. Expect the file to have no such key and no value.
3. Reload the window. Expect the dummy gone from the project's files (the activation sweep).
4. Delete the project. Expect it gone from SecretStorage too (the agent's `get_project` never shows
   it, at any point).

**Result:**

## 9. Releases of owned components (PL-89)

Not sure this is user-facing: the fix is that an owned repository whose latest release cannot be
read refuses, instead of reading its branch, and the ERP integration reads demo-erp's betas. Kept as
one short check. The owner may strike it.

#### 9.1 An ERP update reads the beta

1. In a project with the ERP integration, run **Check for Updates**.
2. Expect it to offer demo-erp's newest beta if there is one, and, if the release cannot be read,
   a refusal naming it rather than a silent update from the branch.

**Result:**

#### 9.2 An ERP whose repository was made again still updates (AB-95)

No real repository is touched. The folder is put at a commit that shares no history with GitHub, which
is what it holds after its repository was recreated. Use a throwaway project with the ERP integration
deployed and nothing edited in its folders. The agent does step 1.

1. In the project's `components/demo-erp` folder, put the folder at a commit with the same files and an
   older date, written down the way an update writes it:

   ```bash
   old=$(GIT_AUTHOR_DATE=2026-01-01T00:00:00Z GIT_COMMITTER_DATE=2026-01-01T00:00:00Z \
     git commit-tree -m old "HEAD^{tree}")
   git update-ref --create-reflog -m "reset: moving to FETCH_HEAD" HEAD "$old"
   ```

2. Open **Integrations**. Expect the ERP's card to say **Update needed**.
3. Choose **Update** on the card. Expect an ordinary update: no question, no refusal, and the card ends
   deployed. Before AB-95 it refused here.
4. Open the ERP. Expect its records as they were.

**Result:**

## 10. DI-24 follow-ups (PLACEHOLDER: on a branch, not on develop)

Do not walk until merged. The labels below are drafted from the plan, not read from source. Read
them from the code when it merges (`useClearDemoData.tsx`, `clearDemoDataWords.ts`,
`batchWords.ts`). Starts on the owner's go. Writes to Commerce. Ends back at zero.

#### 10.1 Clear Commerce Instance clears a datapack that kept something

1. With a datapack that kept a record (for example the SC's buyer in its company), run **Clear
   Commerce Instance**.
2. Expect a second uninstall pass for that datapack, then the wipe. Expect the datapack's company
   and the buyer gone at the end.

**Result:**

#### 10.2 A refused uninstall inside Clear offers Clear Again

1. Make the uninstall inside Clear refuse (change the store while the window is open).
2. Expect the button **Clear Again**, not "uninstall again". Press it and expect a clean finish.

**Result:**

#### 10.3 Reset and Delete use plain words

1. Run Reset on a project whose datapack removal fails or stops, then Delete on another.
2. Expect plain wording in the result. Expect none of Commerce's raw words (error codes, field
   names, "Unknown Error").

**Result:**

## 11. Uninstall takes your things out of the datapack's shared catalog (DI-25)

On develop since 2026-12-04. Starts on the owner's go. Writes to Commerce. Ends back at zero. The agent's
runs below were through the tools, on builds of its branch from before the merge.

What changes for the SC: you put a product or a category of your own in a shared catalog the datapack
made. Before, Uninstall kept that catalog. Now Uninstall takes your things out of it first, the catalog
goes, and your things stay in the store. A switch to a different datapack does the same. Another version
of the same datapack leaves the catalog, and your things in it, alone (owner, 2026-12-04).

Labels read from the source on 2026-12-03: **Uninstall** (`packMenu.ts`), "Uninstall <datapack>?" with
**Review Records** and a red **Uninstall** (`JobSummaryWindow.tsx`), the end "<datapack>" over
"Uninstalled" (`importResult.ts`), **Uninstall Datapack** (`datapackWords.ts`), and the "Took …" line
(`catalogDetach.ts`).

Needs a store with a product, a category and a company that were there before the datapack, and a B2B
datapack that makes a shared catalog. Below, "the catalog" is that shared catalog.

#### 11.1 Install, then install again

1. Ask the agent to install the datapack (`install_datapack`). Expect its check to say everything
   matches.
2. Ask it to preview installing the same datapack again (`preview_datapack_changes`). Expect nothing to
   add, update or remove.
3. Install it again. Expect no "Took out" line in the note and no `leftOut` in the check.

**Seen by the agent 2026-12-04:** as written. The second install was looked at in the preview only here.
11.7's second install took 2 seconds and sent nothing.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 11.2 Your product and category stay, the catalog goes

1. Have the agent read what the catalog holds (`run_commerce_rest`, `sharedCatalog/<id>/products` and
   `sharedCatalog/<id>/categories`). Note both lists here.
2. In Commerce Admin, assign your own product to the catalog. Then have the agent assign your own
   category by itself (`write_commerce_rest`, `POST sharedCatalog/<id>/assignCategories`). The category
   must hold a product that is not in the catalog.
3. Read both lists again. Note whether assigning the category also brought its products in.
4. Have the agent send the same category assignment again. Expect no error and the same lists.
5. Have the agent unassign the category (`unassignCategories`) and read both lists, then unassign it
   once more. Note whether products left with it, and what Commerce answers the second time. Then assign
   it again.
6. Open the datapack's menu in **Datapacks** and pick **Uninstall**. Expect "Uninstall <datapack>?" with
   nothing in it about your product or category. Open **Review Records**. Expect the catalog under what
   goes.
7. Press **Uninstall**. Expect "Uninstalled", with "Took 1 product and 1 category out of the shared
   catalog <name>; they stay in the store." If step 3 showed products coming in with the category, expect
   them counted too. Note how long the uninstall took.
8. In Commerce Admin, expect the catalog gone, and your product and your category still there.

**Seen by the agent 2026-12-04:** the product and the category were taken out, the catalog went and both
stayed. Assigning a category brings none of its products in, and unassigning it takes none out. Assigning
or unassigning twice answers `true` and changes nothing, and so does unassigning a product that is not
there. The uninstall took 55 seconds for 56 products.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 11.3 A catalog that stays is left exactly as it was

1. Install the datapack again. In Commerce Admin, assign your own product and your own company to the
   catalog.
2. Ask the agent to uninstall the datapack (`uninstall_datapack`). Since DI-40 expect it to name your company
   and ask first. Say to keep it (`added: "keep"`). Expect its note to name the catalog as
   kept, and no "Took … out of the shared catalog" line.
3. In Commerce Admin, expect the catalog still there with your product and your company in it.
4. Back to zero: take your company out of the catalog in Commerce Admin, then uninstall again. Expect
   "Took 1 product out of the shared catalog <name>; it stays in the store." and the catalog gone. Expect
   no question about changes before it (DI-39).

**Seen by the agent 2026-12-04:** as written. It found W6 the first time. With DI-39 in the build, the
second uninstall asked nothing, said the "Took …" line, and the catalog and its group were gone.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 11.4 Reset does the same

1. Install the datapack in a throwaway project, and assign your own product and category to the catalog.
2. Ask the agent to reset the project and uninstall its datapack (`reset_project` with `removeData`).
   Expect its answer to say "Its datapack was uninstalled. Took 1 product and 1 category out of the
   shared catalog <name>; they stay in the store."
3. In Commerce Admin, expect the catalog gone, and your product and category still there.
4. Repeat step 1. On the projects list, pick **Reset** for the project and tick **Uninstall Datapack**.
   Expect a green row that says "Took 1 product and 1 category out of the shared catalog <name>; they
   stay in the store."

**Seen by the agent 2026-12-04:** steps 1 to 3, with a product: "Its datapack was uninstalled. Took 1 product
out of the shared catalog …; it stays in the store." The storefront reset went through as well. Step 4, the
Reset window, is not run: it needs the owner at the screen.

**Result:**

#### 11.5 Delete says it too

1. Repeat step 1 of 11.4. On the projects list, pick **Delete** for the project and tick **Uninstall
   Datapack**.
2. Expect the project deleted, and its row to say the same "Took …" line as in 11.4.
3. In Commerce Admin, expect the catalog gone, and your product and category still there.

**Result:**

#### 11.6 What still stays

1. Install the datapack again. In Commerce Admin, add your own buyer to the datapack's company.
2. Pick **Uninstall**. Since DI-40 expect "Remove Everything?" naming your buyer. Press **Keep These**. Expect
   the result to name the company as kept, and the buyer still in it.
3. Back to zero: delete your buyer in Commerce Admin, then uninstall again. Expect "Uninstalled", and the
   company gone.

**Result:**

#### 11.7 Another version of the same datapack leaves the catalog alone

Needs a datapack of your own with two versions that both make the catalog: install the B2B datapack,
change the price of one of its products in Commerce Admin, save it as a new datapack (`save_store_changes_to_pack`
with a name), change the price again and save once more.

1. With the second version installed, assign the store's own product to the catalog in Commerce Admin.
   Have the agent read the catalog's id and its products.
2. Ask the agent to go back to the first version (`restore_datapack`, to the original). Expect the run to
   uninstall the datapack first, then install it.
3. Expect no "Kept …" and no "Took …" line about the shared catalog. Expect nothing skipped.
4. Read the catalog again. Expect the same id, your product still in it, and all the datapack's own
   products, categories and companies back in it.
5. Ask for the changes (`preview_datapack_changes`). Expect nothing to update, add, remove or keep. Install
   the same version again. Expect nothing written.
6. Uninstall it. Expect no question about changes, "Took 1 product out of the shared catalog <name>; it
   stays in the store.", and the catalog and its customer group gone. This is the step that shows the
   first version took the catalog over.

**Seen by the agent 2026-12-04:** all six steps. The same catalog id, the product still in it, and the
datapack's 56 products, 10 categories and 2 companies back. No "Kept" or "Took" line. The preview was empty,
installing again took 2 seconds and sent nothing. The uninstall said the "Took …" line and removed the
catalog and its group in 43 seconds.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 11.8 A switch to a different datapack clears the catalog away

1. Install the B2B datapack and assign the store's own product to its catalog.
2. In **Datapacks**, pick another datapack and press **Switch**. Expect "Switched", with "Took 1 product out
   of the shared catalog <name>; it stays in the store."
3. In Commerce Admin, expect the old catalog gone and your product still there.

**Seen by the agent 2026-12-04:** the switch said the "Took …" line, the old catalogs were gone, and the
product stayed.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 11.9 To your own copy and back

1. Install the B2B datapack, assign the store's own product to its catalog, and save it as a new datapack.
   Your product and its place in the catalog are now part of your copy.
2. Switch to the first datapack. Expect "Took 1 product out of the shared catalog <name>; it stays in the
   store." Expect your product still in the store, and not in the catalog.
3. Switch to your copy. Expect nothing skipped, and your product in the catalog again with the datapack's
   own products, categories and companies.
4. Uninstall it, and delete the copy from the library.

**Result:**

#### 11.10 Uninstall offers to remove everything, and does it (DI-40)

It deletes a real company, its customers and a product, so it starts on the owner's go, on the empty test
website only, with a private copy of the B2B datapack under its own names.

**Seen by the agent 2026-12-04:** the tools' cycle as expected, and the store back to its start, list by list.
The first run failed step 5: the agreed product stayed, because the late one kept the category anyway. Fixed and
run again: the agreed products went and only the late one stayed. Demo Builder's own dialog was not seen, since
this machine has it turned off. The screen part is the owner's.

The cycle through the tools, for the agent:

1. **The start.** Read and write down what the instance has (`run_commerce_rest`): companies, customer groups,
   shared catalogs, attribute sets, the test website's customers and products, and its root's categories.
2. `install_datapack`. Expect its check to say everything matches. `preview_datapack_changes`, then
   `install_datapack` again: nothing to add, update or remove, and no "Took out" line.
3. **Your things** (`write_commerce_rest`): a customer on the test website and a company with that customer as
   its admin. Put the company in the datapack's shared catalog. Add one more customer to the company. Add a
   product on the test website in one of the datapack's categories.
4. `uninstall_datapack` with `confirm: true` and no `added`. Expect `ADDED_NEED_ANSWER`. Expect `data.added` to
   have "Company: <name> (2 customers)" and "Product: <name>, in the category <category>", and nothing else.
   Expect nothing deleted. (The number is everyone in the company, its admin too.)
5. **Added since.** Put one more product in the same category, then `uninstall_datapack` with
   `added: "remove"`. Expect Demo Builder's own dialog to name the company and the first product. Expect both
   gone with the company's customers and the rest of the datapack, the late product still there, and the note to
   name the category it keeps.
6. `uninstall_datapack` again. Expect it to name only the late product. Answer `added: "remove"`.
7. **Back to the start.** Read the lists of step 1 again. Expect them the same, one by one. Expect
   `get_datapack_import_target` to name no datapack.

And on the screen, for the owner: repeat steps 2 and 3, open the datapack's menu in **Datapacks**, pick
**Uninstall**, then press **Uninstall**. Expect "Remove Everything?" with those two lines, **Keep These** at the
left, **Cancel** and a red **Remove Everything**. Press **Remove Everything**. Expect "Uninstalled" and nothing
kept.

**Result:**

#### 11.11 Keep These, then uninstall again (DI-40)

**Seen by the agent 2026-12-04:** all four steps as expected, and the store back to its start.

1. Do steps 2 and 3 of 11.10.
2. `uninstall_datapack` with `added: "keep"`. Expect no question. Expect the company, its customers and the
   product still there, and the note to name the shared catalog, its customer group and the category as kept.
   Expect the project still to name the datapack.
3. `uninstall_datapack` again with no `added`. Expect `ADDED_NEED_ANSWER` with the same two lines.
4. Call it with `added: "remove"`. Expect the store back to the lists of 11.10's step 1.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 11.12 A switch that kept something, finished by a later uninstall (DI-40)

**Seen by the agent 2026-12-04:** steps 1 to 5 as expected, with Carvello as the second datapack, and the store
back to its start each time. Step 6: the check listed all of both datapacks, the first one's catalog and group
too, and nothing else. The clear itself was not run, because it would also refill the project's ERP. The same
things were then taken out with the uninstall.

Needs a second datapack that is safe on the test website.

1. Install the B2B copy and put your company in its shared catalog, as in 11.10.
2. `install_datapack` with the other datapack and no `added`. Expect `ADDED_NEED_ANSWER` naming your company,
   and nothing uninstalled or installed.
3. Call it with `added: "keep"`. Expect the switch done, and the note to name the kept catalog.
4. `uninstall_datapack` for the other datapack, no `added`. Expect it to name your company: the first
   datapack's catalog is finished too. Call it with `added: "remove"`. Expect both datapacks gone, the first
   one's catalog and customer group with them, and the lists of 11.10's step 1 the same again.
5. Repeat steps 1 to 3. Delete your company yourself, then `uninstall_datapack` the other datapack. Expect no
   question, and the first datapack's catalog and group gone.
6. Repeat steps 1 to 3, then `check_demo_data`. Expect the first datapack's catalog under what goes. Clear, and
   expect the store back to the start.

**Result:**

#### 11.13 Reset and Delete ask too (DI-40)

1. Do steps 2 and 3 of 11.10 in a throwaway project. `reset_project` with `removeData` and no `added`. Expect
   `added` in its answer with the two lines, and nothing reset. Answer `added: "keep"`. Expect the reset done,
   and what stayed named.
2. On the projects list, pick **Reset** for it and tick **Uninstall Datapack**. At "Remove Everything?" press
   **Cancel**. Expect the row to say "You canceled the uninstall. Nothing was reset.", and nothing changed.
3. On the projects list, pick **Delete** for it and tick **Uninstall Datapack**. Expect "Remove Everything?" in
   the same window while it runs. Press **Remove Everything**. Expect the project deleted and the store back to
   the start.

**Result:**

## 12. A datapack over a store that already has its yes/no attributes (DI-32)

Labels as in sections 2 and 3. Needs the new Commerce instance, with nothing of Carvello in it. Starts
on the owner's go. Writes to Commerce. Ends back at zero, with the Data Installer's own data removed in
12.3.

Not checked live before this: that Commerce does not keep an option sent to a yes/no attribute, and that
the packs corrected in the library on 2026-12-03 install over a Data Installer store.

#### 12.1 Carvello into an empty store, then again

**Seen by the agent 2026-12-04:** all five steps as expected. 51 products match, the preview after it was
empty, the second install sent nothing, and the uninstall left the instance as it was.

1. Install Carvello from My Datapacks. Expect a plain "Installed", with no rows "not added".
2. In Commerce Admin, open the attribute **Winter Tire?** Expect a Yes/No attribute. Open a tire
   and expect its Winter Tire? value as the datapack has it.
3. Ask the agent to preview installing Carvello again (`preview_datapack_changes`). Expect nothing
   to add, update or remove, and no attribute options counted.
4. Install Carvello again. Expect "Installed", no "Took out" line, and nothing not added.
5. **Uninstall** it. Expect "Uninstalled", and Winter Tire? gone from Commerce Admin.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

#### 12.2 Carvello over a store the Data Installer filled

**Not run:** the Data Installer service was not used. 12.3 was run over an attribute made by hand the way
the service makes it.

1. Install Carvello with the Data Installer service, into the same store.
2. Install Carvello from My Datapacks. Expect it to finish. Before this fix it stopped at
   Attributes over the option "string".
3. Expect no row "not added" because of an attribute or an option. Expect the products the store
   already had to be counted apart.
4. In Commerce Admin, open Winter Tire? Expect it unchanged.

**Result:**

#### 12.3 The old form of the datapack, then uninstall

**Seen by the agent 2026-12-04:** the old form installed over a store that already had Winter Tire?, where
it stopped before the fix. Step 3: Commerce answered with an empty text, and the attribute still has Yes and
No only, so the cause is confirmed live. After the uninstall the attribute was still there. Step 5
found W3.

1. Add the copy of Carvello kept from before the correction as a datapack of its own (its attributes
   still have the option "string"), and install it over the same store.
2. Expect it to finish as 12.2 did, with no option counted in the preview.
3. Have the agent send the option "string" to Winter Tire? by itself (`write_commerce_rest`,
   `POST products/attributes/winter_tire/options`), then read the attribute's options. Expect Yes and
   No only. Note here what Commerce answered.
4. **Uninstall** both datapacks. Expect "Uninstalled", and Winter Tire? still in Commerce Admin,
   since the Data Installer made it.
5. Remove the Data Installer's data with **Clear Demo Data**. Expect the store back at zero.

**Result:** passed 2026-12-07 (from the agent's live run of 2026-12-04, read and passed by the owner)

## 13. Screens with the chat open (PL-123, DI-33)

On develop. Look only, no cloud calls, except 13.2. Walk with the chat panel open beside the editor,
then drag the editor between narrow (about 700 pixels) and wide. The pictures these are checked
against came from a test browser on a Mac, so check a real window, and a Windows one if there is one.

#### 13.1 The tabs take a second line

1. Start a new project and go to **Build Your Project** with an ACCS backend, so there are six
   Commerce tabs. Narrow the editor until they do not fit.
2. Expect the last tabs (Catalog, Datapacks) on a second line, all whole, and no scrollbar under the
   tabs. Expect the COMMERCE label beside the first line.
3. Widen the editor. Expect one line again, looking as before.
4. Open **Configure** on a project with a storefront and do the same. Expect Storefront always on
   screen.

Found by the owner on the way (2026-12-04): in a window about 540 pixels wide, **Final Review** cut off its
right-hand cards. Fixed the same day: one card per row below 680 pixels. Seen fixed by the owner after the
reload.

Reached: step 4 of 4, from the owner's pictures (2026-12-04). Configure on Scratch 1028: two tabs on each of
two lines, Storefront the last, all whole, no scrollbar, CONFIGURE beside the first. Steps 1 to 3 in **Edit Project**, which has three Commerce
tabs, not six (Edit leaves the rest to Configure). Each tab on its own line, whole, no scrollbar, COMMERCE
beside the first. Widened: one line again. Six tabs, in a new project, are not seen yet.

Also found there: in a window of about 1,050 pixels the strip behind the area's name stopped short of the
right edge (the column kept its 960 pixel cap). Fixed the same day, and confirmed
by the owner.

**Result:** passed 2026-12-04 (the owner was told it would be marked passed unless something looked wrong,
and went on). Six tabs, in a new project, are looked at with the throwaway project.

#### 13.2 A failed install's reason can be read (DI-33)

Starts on the owner's go. Writes to Commerce. Can be walked with any install that fails in this plan.

1. Install a datapack and make it stop part way (turn the network off while products install).
2. Expect the red reason under the data type that stopped, in lines as wide as its column, not one
   word per line. Expect the rest of the list still in the window.

**Result:**

#### 13.3 The dashboard keeps one row of tiles

Pictures to compare with: `dashboard-built-*.png` in `.rptc/plans/chat-open-layouts/`.

1. Open a storefront project's dashboard with the chat closed and the editor wide. Expect the Open row
   as it was in beta.153: icon beside the words, five tiles in one row.
2. Open the chat, and drag the editor slowly down to about 700 pixels. Expect the five tiles always in
   one row, in the same order. Expect each title whole, on one line. Expect no tile taller than an
   icon, a title and one more line.
3. Keep going until the second lines go away (under about 900 pixels). Hover **Manage Commerce**.
   Expect "The Commerce Admin" above it. Hover **Datapacks**. Expect the datapack's whole name.
4. Drag narrower than about 680 pixels. Expect the tiles to wrap, as they did in beta.153.
5. Open a local demo's dashboard, stopped, chat open, then chat closed at about 1280 pixels. Expect an
   empty place at the right end of the row, for Restart.
6. Start it. Expect Restart to appear, and the other tiles to keep their size and shape. Stop it, and
   expect the same the other way.
7. Make something due (change a setting so Integrations or Restart wears its dot). Expect the dot
   beside the icon, and its words on hover.

Reached: steps 1 to 4, from the owner's pictures (2026-12-04): five tiles in one row with whole titles at
three widths, then wrapped in two columns at the narrowest. The hover on Datapacks showed "None" and its
own words, and on Integrations "Connected systems" and its own words (Manage Commerce not pictured).
With the chat closed: icon beside the words, five in one row, second lines back. 5 and 6 wait for a demo
that runs on the Mac (every project here is a storefront on Edge Delivery); 7 is seen when a later test
makes something due.

**Result:**

#### 13.4 The Prompt Library with the chat open

1. Open the **Prompt Library** with the editor wide. Expect three cards across, as in beta.153.
2. Narrow the editor to about 700 pixels. Expect two cards across, and names that were cut before
   whole now.
3. Search for a prompt. Expect the same two columns.

Reached: step 3 of 3, from the owner's pictures (2026-12-04): three across, then a searched card at half
the narrower width with its whole name.

**Result:** passed 2026-12-04 (told the same way)

## 14. The colleague reports fixed for beta.154

Built 2026-12-03 on `fix/beta-154-sc-reports`. Labels read from the source on that day.

#### 14.1 Opening Datapacks with the Data Installer turned off (DI-23)

1. In VS Code's settings, switch off `demoBuilder.dataInstaller.enabled`.
2. Open **Datapacks**, then look at the **Demo Builder: Debug Logs** output.
3. Expect the datapacks listed as before, and no `[warning]` line that says "the Data Installer is
   turned off". A line with `[debug]` saying it is fine.
4. Switch the setting back.

The owner's pictures (2026-12-04): 13 datapacks, no error. The log: one line,
`[debug] [Data Installer] Refused: the Data Installer is turned off`, and no warning. Switched back on, the
Data Installer's 5 datapacks are listed again.

**Result:** passed 2026-12-04

#### 14.2 A custom block library whose repository is gone (EDS-85)

Use a throwaway storefront project. Applying writes to its GitHub repository, so this starts on the
owner's go.

1. In Settings, add a GitHub address that doesn't exist to `demoBuilder.blockLibraries.custom`, for
   example `https://github.com/skukla/no-such-blocks`. Tick it in the project's **Configure**, save, and
   answer **Later**.
2. Run **Check for Updates** on the project and apply everything. Expect that library's row to fail with
   "Its GitHub repository, skukla/no-such-blocks, can't be found, or has no main branch. Remove the
   library from this project in Configure, or get access to the repository.", and every other row to go
   ahead.
3. Take the address out of the setting and open **Configure**. Expect the library still listed and ticked.
4. Ask the agent: "Take the no-such-blocks library off this project." Expect VS Code to ask first, then
   the library gone from Configure, and Check for Updates no longer offering it.

**Result:**

#### 14.3 A GitHub account your company manages (AI-87)

Needs a company-managed GitHub account (its name ends in `_` and the company) and a personal one. Nothing
is created before step 4.

1. Sign in to github.com with the company-managed account, then connect Demo Builder to it from the
   wizard's GitHub card. Expect the card to say the company manages the account, so it can't create the
   storefront's repository.
2. Ask the agent: "Which GitHub account is Demo Builder using?" Expect the account's name, and that it is
   company-managed.
3. Ask the agent to create a storefront project. Expect it to stop before anything is created, name the
   account, and ask you to sign in to github.com with the personal one.
4. Do that, then let the agent go on. Expect VS Code to ask which account first, then the project created
   under the personal account.
5. Connect the company-managed account again. In the wizard, go past the card and choose **Create** for a
   new repository. Expect the refusal under the name, and **Switch GitHub Account** in Create's place.
   Press it. Expect the repository created under the account you switch to, with no second press.

**Result:**

#### 14.4 An agent's project has a name with spaces (AI-86)

Headless. Every headless demo needs an API Mesh, so select an Adobe workspace first, one whose mesh may be
replaced (the agent's `select_org`, `select_project`, `select_workspace`). Starts on the owner's go. Ends by
deleting the project.

**Seen by the agent 2026-12-04:** the name "Walk Demo 154" was accepted, and the creation stopped before
making anything, because no workspace was selected.

1. Ask the agent: "Create a headless project called Walk Demo 154." Expect it to go ahead with that name.
2. Expect the projects list to show "Walk Demo 154", and the project's folder to be `walk-demo-154`.
3. Ask the agent: "Which package does Walk Demo 154 use?" Expect an answer, not "no such project".
4. Ask the agent to delete Walk Demo 154. Expect VS Code to ask first, then the project gone.

**Result:**

#### 14.5 One prompt list for every project (AI-85)

With no project open the list holds the saved prompts only: "Draft Block Examples" comes with an open storefront project (step 5).

**Seen by the agent 2026-12-04:** after the update, a prompt saved in one project was in the list of
another, once, and gone from the project's file.

Look only, no cloud calls. Best on a machine that had beta.153 with prompts saved in two projects, one of
them pinned. Before the update, note the prompts in each project.

1. Install the release and reload. Close any open project, then run **Demo Builder: Manage AI Prompts**.
   Expect the **Prompt Library** to open with "No project open", holding the prompts of both projects,
   each once, the pinned ones first.
2. Add a prompt. Open a project, then the library again. Expect the new prompt there.
3. Edit a pinned prompt and save. Expect it still pinned. Unpin it. Expect it still in the list, further down.
4. Delete one that came from a project and reload the window. Expect it still gone.
5. Open a storefront project. Expect "Draft Block Examples" in the list, and not with a headless project.
6. Run **Export Project Settings** on a project and open the file. Expect no prompts in it.

**Result:** Passed by the owner, 2026-12-08. Step 5's headless half not tested (no headless project on
the machine). Found on the way: the Prompts button showed a quick pick instead of the library; the owner
asked for the library, fixed and merged the same day (`9305ac32f`).

## 15. Pop-up links on B2B storefronts (EDS-93)

Walked after the cut, once the patch's release is out (see "Steps at the cut"). Starts on the owner's
go. Writes to GitHub and DA.live. Ends with both throwaway projects deleted.

#### 15.1 A new storefront, and one from before

1. Before step 2 of "Steps at the cut", create a throwaway **Starter (B2B + B2C)** storefront: the old
   one.
2. After step 4, create a second one: the new one.
3. On each, add a page `/modals/size-guide` with a heading and a sentence in DA.live, and a link to
   `/modals/size-guide` on the home page. Publish both pages.
4. On the new one, click the link. Expect the page in a pop-up. Close it with the X and click again.
   Expect it to open again.
5. On the old one, click the link. Expect nothing: it does not have the fix yet.
6. Open **Updates**. Expect a storefront update for the old one, though Adobe's template has not moved.
   Apply it, wait for the site, and click the link. Expect the pop-up.
7. On either, change the link to a page that does not exist under `/modals/`. Expect the click to open
   that address as a normal page.

**Result:**

## 16. A block library's update replaces its blocks (EDS-91)

Use a throwaway **Bodea** storefront project. It writes to that project's GitHub repository, so it starts
on the owner's go. Ends with the project deleted.

#### 16.1 Untouched blocks are replaced, edited ones stay

1. Create the project. Then make it look like one an earlier Demo Builder had "updated": in its GitHub
   repository put `blocks/triptych`, `blocks/hero-5` and `blocks/hero-6` back to the files at commit
   `1a20868` of `skukla/bodea-source`, and change one color in `blocks/hero-6/hero-6.css`. Close the
   project and delete the `blocksCommit` line of Bodea Blocks from its `.demo-builder.json`.
2. Run **Check for Updates**. Expect Bodea Blocks offered, though its version has not moved.
3. Apply it. With the setting on **Ask First**, expect the question to say a block you edited stays as it
   is. Choose **Replace Blocks**.
4. Expect the report to say 2 blocks were replaced with the new version, and that 1 was left as it is:
   "hero-6 (changed since it was added)".
5. On GitHub, expect one new commit on `main`, "chore: update Bodea Blocks (2 blocks)", with files only
   under `blocks/triptych` and `blocks/hero-5`. Look at both blocks on the site.
6. Run **Check for Updates** again. Expect Bodea Blocks not offered.
7. Revert that commit on GitHub. Expect the two blocks back as they were: that is the undo.

#### 16.2 The same through the agent (EDS-112)

1. Delete the `blocksCommit` line again. Set **Block Libraries: Sync Behavior** to **Off**.
2. Ask the agent: "Apply the updates for this project." Expect VS Code to ask you first, saying library
   blocks and brand files you haven't changed are replaced. Confirm. Expect no commit on GitHub, and the agent to say
   Bodea Blocks was left alone because the setting is Off.
3. Set it to **Ask First** and ask again. Confirm. Expect no second question, 2 blocks replaced, and hero-6
   named as left because it was changed.

#### 16.3 A brand's theme and other files (EDS-113)

1. In the project's GitHub repository put `styles/bodea-theme.css` back to its file at `v1.0.0-beta.2` of
   `skukla/bodea-source`, change one line of `scripts/bodea-customer-group.js`, and delete
   `scripts/submit-json.js`.
2. Run **Check for Updates**. Expect Bodea Blocks offered, though no block is older.
3. Apply it and choose **Replace Blocks**. Expect "1 file brought up to date: styles/bodea-theme.css", and
   "Left 2 files as they are" naming the customer group script (changed) and submit-json (removed).
4. Expect one commit on `main`, "chore: update Bodea Blocks (1 file)". Look at the home page on a laptop
   screen: no sideways scroll, and every icon in the header.
5. Run **Check for Updates** again. Expect Bodea Blocks not offered.
6. On the owner's `bodea` project, after the owner's go: expect 8 blocks and 2 files,
   `styles/bodea-theme.css` and `scripts/submit-json.js` (it never had that one), and nothing left alone.
   This is what the read-only check on 3 December said.

**Result:**

### 14.6 Demo Builder's tools in every window (AI-84)

**Use case:** an SC working in some other folder asks Copilot or Claude about their demos, and Demo
Builder's tools are simply there. Nothing to turn on, no question asked (owner, 2026-12-08).

Needs a project. Look only, no cloud calls. Before starting, delete the `demo-builder` entry from
`~/.copilot/mcp-config.json` and `~/.claude.json` by hand, keeping everything else.

**Result:** Passed by the owner, 2026-12-08, except step 2 (skipped by the owner, not tested). Step 1:
entry removed from Copilot's file by the agent, re-added on reload, no question. Step 3: Diagnostics
line, no Turn On/Off commands. Step 4: Copilot's file untouched by a reload. Step 5: the uninstall
script removed only Demo Builder's entry from both files (6 and 9 others kept); a reload put it back.

1. Install the release and reload. Expect no question about AI tools. Expect `demo-builder` back in
   both files, pointing at this version's `dist/mcp-proxy.js`, and every other entry still there.
2. Open a second VS Code window on a folder that is not a Demo Builder project. Start a new Copilot
   chat in agent mode and ask for your projects. Expect them listed through Demo Builder.
3. Run **Demo Builder: Diagnostics**. Expect "Tools in every window's chats: claude, copilot", and no
   sentence naming a command to turn them on. Expect no Turn On or Turn Off AI Tools commands in the
   Command Palette.
4. Reload the window. Expect both files unchanged (the entry is already current).
5. Uninstall, checked by hand: in a terminal, run `node dist/uninstall.js` from the installed
   extension's folder (`~/.vscode/extensions/<publisher>.demo-builder-<version>`). Expect it to name
   both files, `demo-builder` gone from each, and everything else in them unchanged. A file that held
   only Demo Builder's entry is deleted instead (and `~/.copilot/` with it, when nothing else is
   there). Reload: expect the entry back.

### 14.7 An agent's call that did nothing does not say "done" (AI-91)

In Demo Builder's own window, with the AI chat open. Watch the window's notifications and status bar,
not the chat.

1. With no project open, ask the AI to start the demo. The window says starting it failed because no
   project is open. It does not say "done", and no question about creating a project opens.
2. Needs **Require Agent Consent** (`demoBuilder.ai.requireAgentConsent`) turned on, and a brand new
   throwaway project made for this test. Ask the AI to delete that project, and say no when it asks
   you to confirm. The window says nothing: no "failed" and no "done". The project is still there.
3. On a headless project, ask it to start the demo, then to stop it. Each ends with "done" once the
   demo is up, or down.
4. With updates waiting, ask it what updates there are. The window says nothing about applying them.

**Result so far (2026-12-08):** step 1 passed in substance: no "done" and no question about creating a
project; the window could not be put in the "no project open" state, so the failure named the current
project instead. Step 2 is waiting on a throwaway project (the first try found that Require Agent
Consent was off, and the delete went through unasked; consent is now on). Step 3 not yet run. Step 4
passed by the owner.

### 14.8 Deleting a project whose integration folder is gone (AB-97, AB-98)

Writes to Adobe, so it starts on the owner's go. A brand new throwaway project with one integration,
made for this test, ending deleted.

1. Delete the integration's folder on this computer (`components/<integration id>` inside the project's
   folder).
2. Ask the AI to delete the project. Expect it to stop and keep the project: the integration "was not
   undeployed: its folder on this computer is missing", its code "may still be in the Runtime namespace"
   (named). Not "done". Nothing is undeployed, and an Adobe workspace of the integration's own
   is kept too.
3. On the integration's card, press **Remove Anyway**. Expect it removed, with a warning that its
   Runtime cleanup did not finish and its code may still be in that namespace.
4. Ask the AI what is left in Runtime. Expect it to list that integration's package in the namespace.
   No tool deletes it: the undeclared-code tool only deletes what an app still declares, and nothing
   does now. Then delete the project and expect the delete to finish.
5. An API Mesh needs no folder: on a throwaway project with a mesh, delete the mesh's folder, then
   ask the AI to delete the project. Expect the mesh deleted anyway and the delete to finish, with
   nothing about Runtime said for the mesh. Afterwards, the mesh's workspace has no mesh.

**Result:**

## 17. Two bug fixes merged on 7 December (EDS-75, EDS-73)

Added 2026-12-07 when both merged (`8788537dd`, `0541d438b`). Neither has been seen live. Writes to
GitHub and DA.live, so it starts on the owner's go. Use one throwaway storefront project for both, and
end with it deleted.

#### 17.1 A new storefront's sitemap is its own (EDS-75)

1. Create a throwaway storefront project.
2. Open `/sitemap.json` on its live site (the `.aem.live` address on the dashboard).
3. Expect only the pages this storefront has, each at this site's address. No French pages and no
   address of the template's site.
4. Reset the storefront. Expect the same sitemap after it.

**Seen by the agent 2026-12-07:** "Walk 154 A" (Starter, Edge Delivery + ACCS). `/sitemap.json` on the
`.aem.live` site has 72 rows; the template's has 131, 60 of them French. Much better, but not clean:
(a) one French row is left, `/fr/` (the copy brought `/fr/index` into DA.live; it is not published and
answers 404); (b) one row still names the template's site: `/customer/sidebar-fragment`'s image is on
`main--boilerplate-b2b-accs--adobe-commerce.aem.live`, a different template host than the one the copy
replaced; (c) 7 of the 72 rows answer 404 on the live site (`/fr/`, `/customer/account/createpassword/`,
`/customer/account/confirm/`, `/customer/company/accept-invitation/`, `/sales/guest/view/`,
`/sales/order/view/`, `/docs/library/blocks/metadata`). Every other row is at this site's address.
After reset_project the sitemap is identical, the same 72 rows with the same three faults.

Reached: step 3 of 4. Throwaway "Delete Test 1208" (Starter, Edge Delivery + ACCS) created 2026-12-08 by
the agent; it is also the project for 14.7 step 2 and 17.2. Checked by the agent at the owner's request:
`/sitemap.json` has 70 rows, no French row, every address on this site (images included), and all 70
paths answer 200 (control: a made-up path answers 404). The three faults of 2026-12-07 are gone.

**Result:**

#### 17.2 Deleting the storefront removes its site configuration (EDS-73)

1. Delete the same project with its repository and DA.live site.
2. Expect the step **Deleting the site configuration** among the delete's steps, and the delete to end
   with nothing listed as left online under the project.
3. Ask the agent to check the site in AEM's configuration service for that repository. Expect it gone.

**Seen by the agent 2026-12-07:** delete_project on "Walk 154 A" with repository and DA.live site (it also
had an API Mesh, so this was 18.2 too). The answer: repository deleted, 498 code files taken off aem.live
(0 not removed, not still serving), `siteConfiguration: removed: true`, DA.live content deleted, 132
pages unpublished, "none of the 4 checked still answer", 2 product pages removed, and nothing left in
Adobe. The step's name in the window ("Deleting the site configuration") is for the owner's eyes; the
agent gets the field, not the step list. Checked afterwards: GitHub 404, the live home page and
`config.json` 404, and the configuration service answers 404 for `skukla/sites/walk-154-a` exactly as for
a made-up site name, while an existing site of the same owner answers 401 (the control).

**Result:**

## 18. Deleting a project removes its API Mesh and integrations (AB-87)

Added 2026-12-07 when it merged (`2e1070aab`). Not seen live. Writes to Adobe, GitHub and DA.live, so it
starts on the owner's go. Throwaway projects only; end with each deleted.

#### 18.1 Delete, keeping the storefront

1. Create an Edge Delivery project whose demo package needs the API Mesh. Check the mesh is deployed and
   the storefront loads.
2. In the projects list, delete it. Leave **Remove the API Mesh and Integrations** ticked. Untick the
   GitHub repository and the DA.live site.
3. Expect the row to say the demo needs the API Mesh and the storefront won't work without it.
4. Open the storefront's published `config.json`. Expect no mesh address in it.
5. In the Adobe Developer Console, expect the mesh gone from the workspace.

**Result:**

#### 18.2 Delete everything

1. Create a second throwaway project with the mesh. Delete it with the repository and site ticked.
2. Expect it to end with no mesh line and no republish error, and the mesh gone from the workspace.

**Seen by the agent 2026-12-07:** No shipped, visible Edge Delivery package needs the API Mesh on this
build (Starter, CitiSignal and Bodea all say `requiresMesh: false` for Edge Delivery; only the hidden
BuildRight does), so "a project whose package needs the mesh" can't be made. Used "Walk 154 A" (Starter)
with the EDS ACCS API Mesh added (add_integration) in a throwaway Adobe project of the agent's own;
check_mesh said deployed and the published `config.json` named its address. delete_project with
repository and site: `adobe: removed ["EDS ACCS API Mesh"], left []`, no warnings, no republish error (the
storefront was taken down, so nothing was republished). check_mesh on that workspace afterwards: no
mesh. The window's own wording is for the owner, in the projects list.

**Result:**

#### 18.3 A shared Adobe workspace

1. Have two local projects on one Adobe workspace, one of them with an integration in its own workspace.
   Delete that one.
2. Expect its own integration removed, and the row to name only the mesh as kept because the other
   project uses its Adobe workspace. Expect the mesh still in Adobe.

**Result:**

#### 18.4 Through the agent

1. Ask the agent to delete a project with a mesh, keeping its repository. Expect the answer to carry the
   same mesh line and the storefront republished.
2. Sign out of Adobe and ask it to delete another. Expect nothing deleted and a reply saying to sign in
   first.

**Result:**
