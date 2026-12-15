# beta.155 release tests

Backlog item: PL-133

Every test below shipped untested in beta.154, by the owner's decision of 2026-12-08 ("Cut now, rest
moves on"). They are walked after that release, on the released build or on develop, and marked here.
Each keeps its number, steps and agent notes from `.rptc/plans/beta-154-release-tests/overview.md`,
where its place now says it moved. The tests that passed stay in that plan.

Throwaway project for the next walk: "Delete Test 1208" (Starter, Edge Delivery + ACCS), made by the
agent on 2026-12-08. It is the project for 14.7 step 2, 17.1 step 4 and then 17.2, which deletes it.

Test 15.1 needs the pop-up links patch released from `eds-demo-patches` and the patch canary that
follows it green. That merge was done at the beta.154 cut.

## Rules for every live run

- Each run that writes to Commerce, GitHub or DA.live starts on the owner's go.
- Use a throwaway project. Never reset or delete Patch Canary B2B (`skukla/patch-canary-b2b`): the
  daily patch canary reads it and a reset removes the test page it needs (beta.153 F27).
- Back to zero after every run: delete the throwaway project with its repository and DA.live site.
- A failure is written here with what was seen, then fixed, then the test is walked again.

**The agent's writes need the owner at the VS Code window.** Every agent tool that writes asks in a
consent dialog there, and an unanswered dialog runs nothing (seen 2026-12-14). So the agent's live runs
happen while the owner is at that window, not while the owner is away. Reads need no one.

Mark each test's **Result** line: `passed 2026-MM-DD`, or `failed 2026-MM-DD: what happened`. Only the
owner passes a test. A line **Seen by the agent** says what an agent saw on the live system, for the owner
to confirm.

**Where the Commerce runs may go (owner, 2026-12-03):** the existing instance, the empty test website of the
project Scratch 1028 only, ending with it empty. Bodea itself must not be installed there: its
products, companies and groups are the ones the instance's own Bodea website uses.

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

**Seen by the agent 2026-12-14:** "Walk 155 A" made in the wizard on the empty test website (the wizard
has no authoring choice; DA.live Classic was set on Configure's Storefront tab after creation), with the
Demo Team library (Isle5 is not offered for Starter). blocks.json: 22 blocks, no Commerce page part, no
header, footer or modal; templates exactly the 2 expected; 0 blocks still on a placeholder. Catalog Menu's
example starts "How to use:". Author Content opened DA.live's document editor. The palette shows each
description in lower case: DA.live's own code lower-cases every library-metadata value
(adobe/da-live `blocks/edit/utils/helpers.js`, `getMetadata`), so not ours to fix.

**Result:** passed 2026-12-14, on Walk 155 A.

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

**Seen by the agent 2026-12-14:** On "Walk 155 A", list_blocks_needing_examples (from DA.live) gave 0.
commerce-cart refused with the same Cart Page reason; nothing written. The dashboard showed no count
("Every block has an example"). Wording finding: the refusal raised "Agent: Setting a block's example
failed." in the corner, calling an intended refusal a failure.

**Result:** passed 2026-12-14, on Walk 155 A.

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

**Seen by the agent 2026-12-14:** On "Walk 155 A", video again. The first remove_block_from_library
deleted the DA.live page and row and the local folder, but pushed nothing: the local copy was one
commit behind GitHub (a "sync config.json with mesh endpoint" commit pushed at 13:45 by the app, with the
same file left untracked locally), so the push was refused. The tool hid that, answering
`unpublish: failed` and "removed from ... skukla/walk-155-a". After the local copy was brought level
(identical config.json, nothing lost), a second remove pushed "AI: remove block video": repository 404,
live list 21 rows, example page 404. The owner saw it gone from the palette, and still gone after
Refresh Blocks. Folder restored from a copy, pushed with sync_storefront, then refresh_block_library:
22 rows with video, its example the library's own (not a placeholder), 0 needing examples.
The owner saw it back in the palette. Filed EDS-133 and EDS-134.

**Result:** passed 2026-12-14, on Walk 155 A (the remove needed the local copy brought level
first: EDS-133).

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

**Owner run 2026-12-14 on Walk 155 A, step 1:** unticked the Demo Team Block Collection and saved. The
window ran "Removing libraries from the site" and ended green, "Republished", with "Demo Team Block
Collection had no blocks left to remove." Nothing was removed: GitHub and the live list still had all
22 blocks, the Demo Team ones included. Cause: this storefront's creation ran twice (the first stopped
on a code publish timeout), and the second run recorded the libraries with no blocks and lost Demo Team
from the record, so removal had nothing it could prove was the library's. Filed as EDS-136. The save
left the local copy level with GitHub (EDS-133 did not recur here). Walk 1.4 again on a storefront
whose creation ran once, after EDS-136.

**Result:** failed 2026-12-14: unticking a library removed none of its blocks, and the window said
"Republished" (EDS-136).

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

**Seen by the agent 2026-12-14 on Walk 155 A:** reset_project ran (owner allowed it): 3471 files reset,
blocks re-installed from 2 libraries, 115 content files copied, 71 pages published, block list built
with 22 blocks, 12 pages from before the reset taken off. The published list afterwards is the same 22
blocks as after creation (1.1). The two test pages of 15.1 answer 404. Nothing had been promoted, so no
example to lose. Two faults on the way: the project's library record still names no blocks for either
library (a reset does not repair EDS-136), and the local copy stood 12 commits behind GitHub
afterwards (added to EDS-133).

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

#### 2.2 Tier prices for all groups, and the orange ending

Agent run 2026-12-09: installed a private copy of the B2B datapack, every name renamed, on the empty test website (`install_datapack`, all 14 data types). Every row went in, so the install ended a plain success and the orange ending was not seen. The check matched all 56 products. The tier prices are on the products as the datapack has them, ALL GROUPS included (one product read back: an ALL GROUPS price at quantity 10 beside its two group prices).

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

#### 2.4 The preview knows what the store already has (DI-36)

Agent run 2026-12-09: with two Carvello products and its `winter_tire` attribute made by hand first, `preview_datapack_changes` counted those 2 products and `winter_tire` under `inStore` and left them out of what it adds. Step 4: the install said "2 products were already in your store, so they were left as they are. Uninstall leaves them there." Their names and prices read back unchanged. It said nothing about `winter_tire`, which it also left unchanged. Not set up: companies, groups and catalogs the store already had (the only store with them holds the real Bodea website's records), so step 3's "Adds nothing new" was not seen.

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

Agent run 2026-12-09: steps 1 to 4 through the tools, with two Carvello products made by hand first. The install said up front that the 2 products stay as they were. `uninstall_datapack` ended "Left 2 products your store had before the datapack. Clear Demo Data can remove them." The log says it took back everything else, with no refusal. The two products were then deleted by hand, since Clear was not run (see 4.1).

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

#### 3.3 Uninstall twice, with a shared catalog kept the first time (DI-39)

Agent run 2026-12-09: all five steps through the tools, with the private copy and a company of my own. Step 2: on the first try the uninstall did not ask and kept the catalog and group (DI-41, see 11.10); on the next try it asked about my company first (DI-40), and answered keep it ended "Kept the shared catalog ZT Platinum Buyer and its customer group ZT Platinum Buyer: the shared catalog holds 1 company you added ...". Step 3: `preview_datapack_changes` showed no changes to answer. Step 4: with my company back in the default catalog, the uninstall went straight on; catalog and group gone, my company still there. Step 5: after renaming the kept catalog, the uninstall asked about my company (DI-40), then, answered keep, "2 items changed since install: the customer group ZT Platinum Buyer, and the shared catalog ZT Platinum Buyer", and nothing else. It names them by the datapack's name, not the new one.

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

Agent run 2026-12-09: steps 1 to 3, read-only. With the private copy installed and a buyer of my own in its company ZT Altura, `check_demo_data` listed the company and my buyer as removed. Steps 4 and 5 not run: a Clear on the empty test website also brings another project's ERP in line with Commerce and fills it again (`check_demo_data` says so), which this run was not to touch. The company and buyer went through the uninstall instead (11.6).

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

Agent run 2026-12-09: not run. Both clears also bring another project's ERP in line with Commerce and fill it again (see 4.1), which this run was not to touch.

**Seen by the agent 2026-12-04, Clear Demo Data only:** it uninstalled first, then cleared the rest, with no
refusal. It left one listed attribute behind (W3).

1. With Bodea installed, run **Clear Demo Data**. Confirm.
2. Expect the datapack uninstalled first, then the rest cleared, and no refusal caused by the
   uninstall's own changes (a website value that differs from the default again is expected).
3. Run **Clear Commerce Instance** on the same kind of store and expect the same.

**Result:**

#### 4.3 A Clear that stops offers Clear Again (DI-21)

Agent run 2026-12-09: not run, for the reason in 4.2. The Clear Again button is the owner's to see.

1. Make a Clear stop after the uninstall (add a product by hand in Commerce Admin while the Clear
   window is open, then confirm).
2. Expect a message like "Bodea was uninstalled, but the rest of the demo data wasn't cleared.
   Clear it again to finish." No talk of lists or counts.
3. Expect the button **Clear Again**, not Retry. Press it. Expect the Clear window to open afresh
   with the current list. Confirm and expect a clean finish.
4. Expect the reason to be in the Debug Logs only.

**Result:**

#### 4.4 Clear removes what the store had before the datapack (DI-35)

Agent run 2026-12-09: steps 1 and 2 through the tools: `winter_tire` made by hand, Carvello installed, and `check_demo_data` listed `winter_tire` among the attributes to remove (with the two products made by hand in 3.1). Steps 3 to 5 not run (a Clear, see 4.2). The uninstall left `winter_tire` in the store, as it should, but its note named only the 2 products; the attribute was deleted by hand.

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

## 8. A removed Commerce credential never leaves the machine (DI-6)

#### 8.1 Export strips it

1. Take an older project whose `.env` still holds `ACCS_OAUTH_CLIENT_SECRET` (add a dummy value
   `fake-test-pw-not-a-secret` to a throwaway project's `.env`).
2. Export the project's settings. Expect the file to have no such key and no value.
3. Reload the window. Expect the dummy gone from the project's files (the activation sweep).
4. Delete the project. Expect it gone from SecretStorage too (the agent's `get_project` never shows
   it, at any point).

**Seen by the agent 2026-12-14:** the export (Share Demo, setup only) held neither the key nor the
value, while 4 other ACCS lines were there. After the window reload, no project file held the dummy.
`get_project` did not show it. Step 4's delete waits for 17.2.

**Result:** passed 2026-12-14 (step 4 with the delete in 17.2; the agent never saw the dummy).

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

Agent run 2026-12-09: the branch is merged (`fix/di-24-followups` is on develop), so this section is no longer a placeholder. Read-only part only: with the private copy installed and my buyer in its company, `check_demo_data` for the website planned to uninstall this project's datapack first, and listed the company and my buyer as removed. The clear itself not run (see 4.2).

1. With a datapack that kept a record (for example the SC's buyer in its company), run **Clear
   Commerce Instance**.
2. Expect a second uninstall pass for that datapack, then the wipe. Expect the datapack's company
   and the buyer gone at the end.

**Result:**

#### 10.2 A refused uninstall inside Clear offers Clear Again

Agent run 2026-12-09: not run (a Clear, see 4.2). The button itself is the owner's to see.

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

#### 11.4 Reset does the same

Agent run 2026-12-09: not run. `reset_project` on the project bound to the empty test website also resets that project's live storefront, and this run had no throwaway project of its own there. With DI-41 open, a reset that should stop and ask could go straight through.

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

Agent run 2026-12-09: not run (the Delete window is the owner's, and it would delete the project the website is bound to).

1. Repeat step 1 of 11.4. On the projects list, pick **Delete** for the project and tick **Uninstall
   Datapack**.
2. Expect the project deleted, and its row to say the same "Took …" line as in 11.4.
3. In Commerce Admin, expect the catalog gone, and your product and category still there.

**Result:**

#### 11.6 What still stays

Agent run 2026-12-09: all three steps through the tools. With my buyer in ZT Altura, the uninstall answered `ADDED_NEED_ANSWER` with one line, "Customer: <my buyer>, in the company ZT Altura". Answered keep: "Kept the company ZT Altura, its admin ..., its shared catalog ZT Platinum Buyer and that catalog's customer group ZT Platinum Buyer: it holds 1 customer you added." After I deleted my buyer, the next uninstall went straight on; company, catalog and group gone.

1. Install the datapack again. In Commerce Admin, add your own buyer to the datapack's company.
2. Pick **Uninstall**. Since DI-40 expect "Remove Everything?" naming your buyer. Press **Keep These**. Expect
   the result to name the company as kept, and the buyer still in it.
3. Back to zero: delete your buyer in Commerce Admin, then uninstall again. Expect "Uninstalled", and the
   company gone.

**Result:**

#### 11.9 To your own copy and back

Agent run 2026-12-09: all four steps through the tools. A product made on the website before the install, assigned to the copy's catalog, then Save As. Switching to the first datapack said "Took 1 product out of the shared catalog ZT Platinum Buyer; it stays in the store." and the product stayed. Switching to my save: nothing skipped, and the product was in the catalog again with the datapack's own 56. The uninstall said "Left 1 product your store had before the datapack. Clear Demo Data can remove it." with no "Took … out" line, though the product was in the catalog it removed. The save was then deleted from the library.

1. Install the B2B datapack, assign the store's own product to its catalog, and save it as a new datapack.
   Your product and its place in the catalog are now part of your copy.
2. Switch to the first datapack. Expect "Took 1 product out of the shared catalog <name>; it stays in the
   store." Expect your product still in the store, and not in the catalog.
3. Switch to your copy. Expect nothing skipped, and your product in the catalog again with the datapack's
   own products, categories and companies.
4. Uninstall it, and delete the copy from the library.

**Result:**

#### 11.10 Uninstall offers to remove everything, and does it (DI-40)

Agent run 2026-12-09: steps 1 to 7 through the tools, with the private copy. Step 2: the second install added nothing and gave no "Took out" line. Step 4, first try: the answer named only the product (Agent found, below). Step 4 again with a fresh company: "Company: ZT Own Company Two (2 customers)" and "Product: ZT Own Product, in the category ZT Racks", nothing else, nothing deleted. Step 5: with a late product in ZT Racks, `added: "remove"` took the company, its customers, the first product and the rest of the datapack; the late product stayed, and the note said "Kept 3 items that hold what you added: the category ZT Racks, the category ZT Servers and Racks and the category ZT Products." Step 6: it named only the late product; answered remove. Step 7: every list as at the start, and `get_datapack_import_target` names no datapack.

Agent found: on the first try, with my company in the copy's catalog, the question left the company out, and once my product was deleted the uninstall ran without asking at all, keeping the catalog and group "because the shared catalog holds 1 company you added". Three later tries named the company correctly. Filed as DI-41.

Agent run 2026-12-09 (build d4902e72c): run again in the order that failed, as 19.6 describes, with a fresh private copy. Step 4 named "Company: ZT Own Company Three (2 customers)" and "Product: ZT Own Product, in the category ZT Racks", nothing else, nothing deleted. Step 5 (late product in ZT Racks, `added: "remove"`): the company, both customers, the first product and the rest of the copy went; the late product stayed; the note said "Kept 3 items that hold what you added: the category ZT Racks, the category ZT Servers and Racks and the category ZT Products." Step 6 named only the late product; answered remove. Step 7: companies, customer groups, shared catalogs, attribute sets, the website's customers and products, the root's categories and the copy's attributes all as at the start; `get_datapack_import_target` names no datapack.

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

#### 11.12 A switch that kept something, finished by a later uninstall (DI-40)

Agent run 2026-12-09: steps 1 to 4 through the tools, with Carvello as the other datapack. Step 2: `ADDED_NEED_ANSWER` naming my company; nothing uninstalled or installed. Step 3: the switch was done and the note named the kept catalog ZT Platinum Buyer and its group. Step 4: the Carvello uninstall named my company (its words say "keeps part of Carvello", though the catalog is the first datapack's); remove took both datapacks, the catalog, the group and my company, and the lists matched the start. Steps 5 and 6 not run (6 is a Clear, see 4.2).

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

Agent run 2026-12-09: not run, for the reason in 11.4: a reset of the bound project resets its live storefront if the question is missed. Steps 2 and 3 are the owner's windows.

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

#### 12.2 Carvello over a store the Data Installer filled

Agent run 2026-12-09: not run. Step 1 needs the Data Installer service to install Carvello; no tool installs through the service itself (`install_datapack` reads Demo Builder's own copy first). Close to step 2, seen in 2.4: Carvello installed from the library over a `winter_tire` made by hand finished with no row skipped, and `winter_tire` read back unchanged.

**Not run:** the Data Installer service was not used. 12.3 was run over an attribute made by hand the way
the service makes it.

1. Install Carvello with the Data Installer service, into the same store.
2. Install Carvello from My Datapacks. Expect it to finish. Before this fix it stopped at
   Attributes over the option "string".
3. Expect no row "not added" because of an attribute or an option. Expect the products the store
   already had to be counted apart.
4. In Commerce Admin, open Winter Tire? Expect it unchanged.

**Result:**

## 13. Screens with the chat open (PL-123, DI-33)

On develop. Look only, no cloud calls, except 13.2. Walk with the chat panel open beside the editor,
then drag the editor between narrow (about 700 pixels) and wide. The pictures these are checked
against came from a test browser on a Mac, so check a real window, and a Windows one if there is one.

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

## 14. The colleague reports fixed for beta.154

Built 2026-12-03 on `fix/beta-154-sc-reports`. Labels read from the source on that day.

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

**Result:** passed 2026-12-14, on Delete Test 1208. Found on the way: an open Configure screen kept
showing the library after the agent removed it, until reopened (AI-101); the agent's tool refused the
bare name "no-such-blocks" and took "skukla/no-such-blocks" (AI-102); the failed row's red line repeats
the library's name; the Updates window's Apply count includes ticked rows scrolled out of view.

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

**Seen by the agent 2026-12-14, new storefront only (Walk 155 A, made today):** wrote and published
`/modals/size-guide` and a test page `/modal-link-test` with two links, rather than editing the home
page. In a test browser: the size guide link opened a pop-up with the page's heading and sentence, the
URL stayed on the test page, X closed it, and a second click opened it again (step 4). The link to
`/modals/no-such-page` opened that address as a normal page, the storefront's "Page not found" (step 7).
Steps 1, 5 and 6 (a storefront from before the patch) can no longer be set up: every new storefront
now gets the patch. The test page link for the owner: `main--walk-155-a--skukla.aem.live/modal-link-test`.

**Result:** passed 2026-12-14, on Walk 155 A (the new storefront half; the old one can no longer be
made). The owner saw the size guide in a pop-up and the missing page as the storefront's 404.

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

## 14, continued: tests added to section 14 after section 16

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

**Step 2 passed 2026-12-14:** the agent's delete of Delete Test 1208 was refused in the consent dialog;
the window said nothing and the project stayed. Step 3 still open (needs a headless project).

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

**Seen by the agent 2026-12-14 (step 4):** reset_project on Delete Test 1208, then `/sitemap.json`:
the same 70 paths as before the reset, none French, no address on the template's site, all 70 answer
200 (control 404).

**Result:** passed 2026-12-14.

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

**Seen by the agent 2026-12-14:** the owner deleted Delete Test 1208 from its dashboard with repository
and DA.live site; the window showed "Deleting the site configuration (8 of 9)" and ended "Deleted".
Afterwards: GitHub repository gone (control: another repository exists), live home page 404, the
configuration service 404 for the site as for a made-up name (control: an existing site 401), local
folder gone. Wording note: the step line said "Usually a few seconds" beside a 3 minute 17 second timer
that counts the whole delete.

**Result:** passed 2026-12-14.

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

## 19. Four bug fixes merged on 9 December (AI-77, DI-9, EDS-40, AB-99)

Added 2026-12-09 when they merged to develop. None has been seen live.

#### 19.1 Ask First asks (AI-77)

Use case: an SC who wants to approve each action opens a project's AI chat in Claude Code with Ask First.

1. Open a project with the AI permission set to Ask First, and open it in Claude Code.
2. Ask it to do something that changes a file. Expect Claude Code to ask before acting.

**Result:**

#### 19.2 Categories that share a web address name (DI-9)

Agent run 2026-12-09: with the private copy installed, a category made by hand straight under ZT Products with the same url key as the copy's ZT Racks (`zt-racks`), and a product in it. Step 1: the save wrote that product's category as the plain key `zt-racks`, not a path (Agent found, below). Step 2: reinstalling the save sent nothing and left the product where it was. Step 3: the uninstall left my category and product ("your store had before the datapack") and kept the datapack's ZT Products that holds them, with no question; after deleting them by hand, a second uninstall emptied the website. Then the save installed into the empty website said "The url key zt-racks names 2 categories (ZT Racks Too, ZT Racks), so everything linking it went into ZT Racks Too": right this time only by the order Commerce listed them. Uninstalled after; website empty.

Agent found: the save does not write a url key two categories share as a path. Filed as DI-42.

Agent run 2026-12-09 (build d4902e72c): same setup, with the hand-made ZT Racks Too also put in the shared catalog ZT Platinum Buyer. Step 1: the save wrote my product's category as `zt-products/zt-racks` and each catalog entry for either category as its full path. Step 2: reinstalling the save changed nothing and checked 56 products as matching; my product stayed in ZT Racks Too. But it said "1 category and 1 product were already in your store, so they were left as they are. Uninstall leaves them there." Step 3: the uninstall left my category and product and kept ZT Products that holds them, without asking (Agent found, below). After deleting both by hand, the next uninstall called them "changed since install"; with `changes: "drop"` it emptied the website, though its note still said it "Left 1 category and 1 product".

Agent found: after a Save, reinstalling the save treats what the save took in as the store's own, so the uninstall keeps it and the website is not back to empty. Filed as DI-43.

Agent run 2026-12-09 (build 6a5419526): the same run as 19.7 steps 2 to 4 below (a fresh private copy of the B2B datapack; ZT Racks Too made by hand under ZT Products with url key `zt-racks`, a product in it, the category put in ZT Platinum Buyer). Step 1: the save wrote my product's category as `zt-products/zt-racks` and the catalog entries as full paths. Step 2: installing the save checked 57 products as matching, every kind took under 6 seconds, and there was no "already in your store" line. Step 3: the uninstall asked first (`ADDED_NEED_ANSWER` naming the category and the product); answered remove, it ended with no note at all, and the website was empty (check_demo_data 0 rows; REST reads found no ZT categories, products, companies, catalogs, groups, attribute sets or attributes, and no customers on the website).

Use case: an SC saves and reinstalls a datapack whose store has two categories with the same url key
under one top category. On the empty test website only.

1. Save the datapack. Expect the shared key saved as a path (for example `racks/racks`).
2. Reinstall it. Expect nothing sent, and products in the right categories.
3. Uninstall it. Expect the website back to empty.

**Result:**

#### 19.3 A reset that keeps the content keeps its label sheets (EDS-40)

Use case: an SC resets a storefront whose demo source cannot be reached, and expects the storefront's
own on-screen text to stay.

1. Reset such a project. Expect no stub file where the project's DA.live content has a label sheet,
   and those sheets showing their own text on the live site.
2. Check one page right after the publish. Expect no stale "not found" from the cache.

**Result:**

#### 19.4 A failed mesh delete stops (AB-99)

Use case: an SC removes an API Mesh that Adobe refuses to delete, and must not be told it is gone.

1. Remove a mesh whose delete fails. Expect the removal to stop and offer **Remove Anyway**, not
   "removed".
2. Remove a project whose mesh is already gone in Adobe. Expect it treated as removed.

**Result:**

#### 19.5 A save of a shared category key, on a build that has the fix (DI-42)

Added 2026-12-09. The 19.2 run that found DI-42 ran on a build from before the DI-9 fix (the running
server answered `develop@4c101e230`, built 8 December). On a faithful test store the save writes the
path. A pack built from an export over a base pack now writes the path too.

Use case: the same as 19.2, run again on a build that holds DI-9. On the empty test website only.

1. Before anything, check which build answers (`mcp-live-probe info`). Expect a build that holds
   the DI-9 merge (`1ef3c0b17`) or later.
2. Repeat 19.2 step 1. Expect the SC's product's category saved as a path (for example
   `zt-products/zt-racks`), and each shared-catalog entry with that key as a path.
3. Install the save into the empty website. Expect no "names 2 categories" line.

Agent run 2026-12-09 (build d4902e72c): step 1, the live probe answered `develop@d4902e72c`, which holds the DI-9 merge. Step 2: the save wrote my product's category as `zt-products/zt-racks`; the shared-catalog entries were `zt-products/zt-racks` (ZT Platinum Buyer) and `zt-products/zt-servers-and-racks/zt-racks` (the other two). Step 3: installed into the empty website with no "names 2 categories" line, 57 products matching; my product went into ZT Racks Too, ZT Platinum Buyer got ZT Racks Too and the other catalogs got ZT Racks, as the save says. Uninstalled after; website empty.

**Result:**

#### 19.6 Uninstall names a company added right after a changes check (DI-41)

Added 2026-12-09. The cause, found in code: the changes check keeps what it read for five minutes, for
the save and uninstall after it. A write made with `write_commerce_rest` did not throw that away, so the
uninstall judged the new company against the customer list the check read before its customers
existed. Any write the extension sends to Commerce now throws it away.

Use case: the same as 11.10, in the order that failed. On the empty test website only, with a private
copy of the B2B datapack.

1. `install_datapack`, then `preview_datapack_changes` with `added: true`, then `install_datapack` again
   (nothing sent).
2. Within five minutes, do 11.10 step 3 with `write_commerce_rest`.
3. `uninstall_datapack` with `confirm: true` and no `added`. Expect `ADDED_NEED_ANSWER` naming
   "Company: <name> (2 customers)" and the product, and no "reusing what the changes check read" line in
   Debug Logs for it.
4. Finish as 11.10 steps 5 to 7. Expect the website back to its start.

Agent run 2026-12-09 (build d4902e72c): step 1 as written (the second install sent nothing). Step 2: within about a minute of the changes check, a customer, a company with it as admin, the company put in ZT Platinum Buyer, a second customer in the company, and a product in ZT Racks, all through `write_commerce_rest`. Step 3: `ADDED_NEED_ANSWER` with exactly "Company: ZT Own Company Three (2 customers)" and "Product: ZT Own Product, in the category ZT Racks"; nothing deleted. Debug Logs had no "reusing what the changes check read" line for that uninstall (the only ones were for the install right after the check, before the writes). Step 4: as recorded under 11.10; the website ended as at the start. One aside: Adobe sign-in had lapsed between the install and the changes check; a plain `sign_in` brought it back with no prompt.

**Result:**

#### 19.7 Uninstall asks about what the SC saved into their pack (DI-43)

Added 2026-12-09. The cause, proven by a test: installing a save again found the SC's own saved
category and product in Commerce and recorded them as "the store had it before", so the uninstall
neither removed them nor asked. A reinstall over a record a finished install or a save left now leaves
them as the SC's additions. The "Left N" line also counted items deleted since; it now counts only
what is still there.

Use case: the same as 19.2, run on a build that holds this fix. On the empty test website only, with a
private copy of the B2B datapack.

1. Check which build answers (`mcp-live-probe info`). Expect a build that holds the DI-43 fix.
2. Repeat the DI-43 item's reproduction steps 1 to 3: install the copy, add a category under a datapack
   category and a product in it with `write_commerce_rest`, put the category in a shared catalog, then
   `save_store_changes_to_pack`.
3. `install_datapack` the save. Expect no "already in your store" line.
4. `uninstall_datapack` the save with `confirm: true` and no `added`. Expect `ADDED_NEED_ANSWER` naming
   the category and the product. Answer remove. Expect the website back to empty, no "your store had
   before the datapack" line, and `get_datapack_import_target` naming no datapack.
5. A datapack Create made keeps what the store had. On the same empty website, add a parent category
   and a child category under it with `write_commerce_rest`, then `create_datapack` from the child alone.
   `install_datapack` that new datapack, then `uninstall_datapack` it with `confirm: true`. Expect no
   `ADDED_NEED_ANSWER`, both categories still in the store, and no question offering the parent.
   Afterwards delete the two categories by hand to leave the website empty.

A record started before beta.153 (20 November 2026) keeps the old rule: what a reinstall finds counts
as "the store had it before". No live step shows this; the suite proves it
(`engine-saveThenUninstall.test.ts`).

Agent run 2026-12-09 (build 6a5419526): step 1, the live probe answered `develop@6a5419526`, which holds the DI-43 fix. Step 2: installed a fresh private copy of the B2B datapack (56 products matching); with `write_commerce_rest` made ZT Racks Too under ZT Products (url key `zt-racks`), a product on the empty test website in it alone, and put the category in ZT Platinum Buyer; `save_store_changes_to_pack` made a new save holding both. Step 3: installing the save said nothing about "already in your store" (57 products matching). Step 4: the uninstall answered `ADDED_NEED_ANSWER` with "Product: ZT Own Product, in the category ZT Racks Too" and "Category: ZT Racks Too, in the category ZT Products"; with `added: "remove"` it ended with no note, so no "your store had before the datapack" line, `get_datapack_import_target` named no datapack, and the website was empty. Step 5: made ZT Parent Cat and ZT Child Cat under it by hand, `create_datapack` from the child alone (the save held both, the parent as what the child needs), installed it ("2 categories were already in your store, so they were left as they are. Uninstall leaves them there."), then uninstalled it: no `ADDED_NEED_ANSWER`, no question about the parent, both categories still in the store, note "Left 2 categories your store had before the datapack." Deleted both by hand after. Website empty at the end; the copy, the saves and the Create datapack deleted from My Datapacks; local zip files removed.

**Result:**

## 20. A template update says who GitHub refused (EDS-129)

Added 2026-12-09 from an SC's report. Before this fix, a template update whose GitHub sign-in could not
write to the storefront ran to the very end, then failed with only "Could not push the update to
GitHub." Now it checks first and names the signed-in account and the repository.

Use case: an SC whose storefront repository belongs to a different GitHub account than the one Demo
Builder is signed in with runs a template update and needs to know why it failed and what to do.

Starting state: a storefront project with a template update offered, and Demo Builder signed in to
GitHub with an account that has read access but not write access to that storefront's repository (a
second GitHub account, or a collaborator set to Read). Change nothing else.

1. Open Updates and apply the template update for that project.
2. Expect it to stop at once, before any copying: "GitHub is signed in as <account>, which cannot write
   to <owner>/<repo>." followed by the two ways out (sign in to GitHub in VS Code as an account that can
   write to it, or give this account write access on github.com) and "Nothing was changed."
3. Give the account write access (or sign in with the owner) and apply the update again. Expect it to
   finish.

**Result:**

## 21. An update that worked stays green when the local copy is left (EDS-130)

Added 2026-12-09 from an SC's report. Before this fix, an update that reached GitHub showed an orange
warning on its row when the storefront's copy on the SC's computer had a changed file, which read as a
failed update.

Use case: an SC whose local storefront copy has a changed file applies a storefront update and needs to
see that the update worked, and to bring the local copy up to date without losing anything by surprise.

Starting state: a storefront project with a storefront update offered. In its local copy, edit a file
such as `scripts/aem.js` and leave the change uncommitted.

1. Open Your Projects, then Updates, and apply the storefront update for that project.
2. Expect the update row green, a grey note under it ("The storefront's copy on this computer was not
   refreshed because a file there was changed. The storefront itself is updated.") and a Replace Changed
   File button.
3. Press the button. Expect a dialog titled "Replace the changed file with GitHub's version?" naming
   `scripts/aem.js`. Press Cancel and confirm the file still holds your edit.
4. Press the button again and choose Replace File. Expect the note to go away and the file to match
   GitHub.

**Result:**

## 22. An agent's push keeps Demo Builder's fixes (EDS-131)

Added 2026-12-09 from an SC's report. An `npm install` in the storefront's local copy puts Adobe's
original files back over Demo Builder's fixes. Before this fix, an agent's next push could send those
originals to GitHub and take a fix off the live site. Now every push first brings the local copy up to
GitHub and puts an undone fix back; anything else in the way stops the push and names the file.

Use case: an SC who ran `npm install` in their storefront asks an agent to change the storefront, and
needs the change to go live without losing a Demo Builder fix.

Starting state: a storefront project whose local copy matches GitHub (`git status` clean). In a
terminal in that copy, run `npm install`, then `git status`. It should list
`scripts/__dropins__/tools/lib/aem/assets.js` as changed. If nothing changed, say so: tests 22.1 to
22.3 then cannot run as written.

**Corrected 2026-12-14: use `npm run install:dropins`, not `npm install`.** Adobe's template now has
an `.npmrc` with `ignore-scripts=true`, so `npm install` copies no dropin files and changes nothing.
Its README tells people to run `npm run install:dropins` afterwards, and that is the command that
copies Adobe's originals over the fixes. Wherever 22.x says `npm install`, run that.

**Blocked 2026-12-14 (agent, on Walk 155 A):** the storefront does not have the fix this test
protects. `npm install` changed nothing (the `.npmrc` above); `npm run install:dropins` re-copied the
dropins and still changed nothing, because the committed `assets.js` is Adobe's own file. Adobe's
template moved to new minified names, the patch `aem-assets-sku-sanitization` no longer matches, and
creation skipped it without a word. The drift gate is green only because the `b2b` ledger is held at
an older template commit. Filed as EDS-135. Walk 22 again once a storefront made after that fix has
the patch in `assets.js` (`git show HEAD:scripts/__dropins__/tools/lib/aem/assets.js | grep -c
sanitizedAlias` gives 1).

### 22.1 Sync Storefront puts the fix back

1. On the project's dashboard, press Sync Storefront.
2. Expect: "Storefront is already up to date — nothing to commit. Demo Builder put its fix back in
   scripts/__dropins__/tools/lib/aem/assets.js: the local copy had Adobe's original file again, which an
   npm install does. Nothing anyone wrote was changed." Then `git status` in the copy is clean.

**Result:**

### 22.2 An agent's edit lands with the fix kept

1. Run `npm install` in the copy again.
2. Ask the project's agent to make a small visible change to one block's CSS and push it.
3. Expect the change on the live site, and on GitHub `scripts/__dropins__/tools/lib/aem/assets.js` still
   matches the version before `npm install` (no change to it in the new commit).

**Result:**

### 22.3 A hand-edited fixed file stops the push

1. Run `npm install` in the copy again, then add a comment line to
   `scripts/__dropins__/tools/lib/aem/assets.js`.
2. Ask the agent to sync the storefront.
3. Expect it to report: "Nothing was pushed: scripts/__dropins__/tools/lib/aem/assets.js in the local
   copy is missing a Demo Builder fix and has other changes too. …" and the file still holds your
   comment.
4. Clean up: `git checkout -- scripts/__dropins__/tools/lib/aem/assets.js`.

**Result:**

## 23. The Bodea home page shows one banner per shopper (EDS-132)

Added 2026-12-10. Before this fix, the Bodea home page showed no banner at all to a guest on a first
visit. The storefront had no customer group for a guest until a cart existed, so the guest banner stayed
hidden. Bodea 1.0.0-beta.5 places a guest who is not signed in in the guest group straight away. New
Bodea projects read it, because Demo Builder reads Bodea's files at its newest release; an existing
project gets it on a reset.

Use case: an SC demoing Bodea opens the home page as a guest, then signs in as a company buyer, and
needs each audience to see its own banner, never both and never none.

Starting state: a Bodea storefront made or reset after 2026-12-10, and a company buyer's sign-in for it.
Use a private browser window so no cart or cookie is left over.

1. Open the home page as a guest. Expect one banner, the guest one, and no Enterprise Platform banner.
2. Reload. Expect the same.
3. Sign in as the company buyer and go back to the home page. Expect one banner, Enterprise Platform,
   and not the guest one.
4. Sign out and go back to the home page. Expect the guest banner only.

**Seen by the agent:** in a browser with the fix loaded by hand on 2026-12-10, a fresh guest saw only the
guest banner, before and after a reload, and a simulated signed-in shopper saw only Enterprise Platform.
A real sign-in and sign-out was not tried.

**Not walkable yet (agent, 2026-12-14):** the only Bodea project here, the owner's own, was last
changed on 5 December, so it does not have the fix. It needs a reset (a cloud write, on the owner's go)
or a new throwaway Bodea project.

**Result:**
