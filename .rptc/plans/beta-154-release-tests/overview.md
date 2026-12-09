# beta.154 release tests

Backlog item: PL-133

The last thing before beta.154 is cut. Every test here is walked live, on the normal build in the
owner's dev host, and marked with its result and date. The cut waits until every test is
**passed**, or the owner has moved it out by name.

**Owner, 2026-12-08: "Cut now, rest moves on."** Every test without a pass moved to
`.rptc/plans/beta-155-release-tests/overview.md` and shipped untested in beta.154. The pop-up links
merge (below) was done before the cut instead of after, on the same decision.

Filed 2026-11-29, extended 2026-11-30 to cover everything on develop since beta.153. Build under
test: develop at `ce27bf2a2` (EDS-71 merged in `901fc15f2`). Section 10 is a placeholder for
an item still on a branch (DI-24 follow-ups): it is not on this build and is not walked until it
merges. Labels for section 1 read from the source on 2026-11-29: the dashboard's **Refresh Blocks** and **Draft Examples**
(`StorefrontZone.tsx`), the "How to use:" paragraph (`shippedBlockExamples.ts`), the promote refusal
(`commercePages.ts`, `blockToolHandlers.ts`).

## Summary

One row per test, for the release check. A passed test keeps its result below; every other test moved
to `.rptc/plans/beta-155-release-tests/overview.md` by the owner's decision of 2026-12-08.

| Test | What | Result |
|---|---|---|
| 1.1 | A new storefront's palette | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.2 | Draft Examples and promote | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.3 | Remove a block, then bring it back | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.4 | Add and remove a library | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.5 | Reset | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.6 | The template update takes Adobe's deletion | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.7 | A new storefront from Adobe's current template | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 1.8 | The patch canary stays green | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 2.1 | Bodea installs through B2B Companies | passed (owner, 2026-12-07) |
| 2.2 | Tier prices for all groups, and the orange ending | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 2.3 | Installing the same B2B datapack again (DI-37) | passed (owner, 2026-12-07) |
| 2.4 | The preview knows what the store already has (DI-36) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 3.1 | Uninstall when the store already had some of the datapack's products | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 3.2 | Verify counts what it should | passed (owner, 2026-12-07) |
| 3.3 | Uninstall twice, with a shared catalog kept the first time (DI-39) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 4.1 | Clear removes the SC's buyer from the datapack's company (DI-24) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 4.2 | Clear after its own uninstall (DI-21) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 4.3 | A Clear that stops offers Clear Again (DI-21) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 4.4 | Clear removes what the store had before the datapack (DI-35) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 5.1 | The window keeps moving | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 5.2 | A template update survives the template deleting files (EDS-71) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 6.1 | Reset one, then Delete several | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 7.1 | read_debug_logs takes several words | passed (owner, 2026-12-07) |
| 7.2 | list_github_repos says whose repositories | passed (owner, 2026-12-07) |
| 8.1 | Export strips it | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 9.1 | An ERP update reads the beta | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 9.2 | An ERP whose repository was made again still updates (AB-95) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 10.1 | Clear Commerce Instance clears a datapack that kept something | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 10.2 | A refused uninstall inside Clear offers Clear Again | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 10.3 | Reset and Delete use plain words | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.1 | Install, then install again | passed (owner, 2026-12-07) |
| 11.2 | Your product and category stay, the catalog goes | passed (owner, 2026-12-07) |
| 11.3 | A catalog that stays is left exactly as it was | passed (owner, 2026-12-07) |
| 11.4 | Reset does the same | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.5 | Delete says it too | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.6 | What still stays | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.7 | Another version of the same datapack leaves the catalog alone | passed (owner, 2026-12-07) |
| 11.8 | A switch to a different datapack clears the catalog away | passed (owner, 2026-12-07) |
| 11.9 | To your own copy and back | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.10 | Uninstall offers to remove everything, and does it (DI-40) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.11 | Keep These, then uninstall again (DI-40) | passed (owner, 2026-12-07) |
| 11.12 | A switch that kept something, finished by a later uninstall (DI-40) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 11.13 | Reset and Delete ask too (DI-40) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 12.1 | Carvello into an empty store, then again | passed (owner, 2026-12-07) |
| 12.2 | Carvello over a store the Data Installer filled | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 12.3 | The old form of the datapack, then uninstall | passed (owner, 2026-12-07) |
| 13.1 | The tabs take a second line | passed (owner, 2026-12-04) |
| 13.2 | A failed install's reason can be read (DI-33) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 13.3 | The dashboard keeps one row of tiles | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 13.4 | The Prompt Library with the chat open | passed (owner, 2026-12-04) |
| 14.1 | Opening Datapacks with the Data Installer turned off (DI-23) | passed (owner, 2026-12-04) |
| 14.2 | A custom block library whose repository is gone (EDS-85) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 14.3 | A GitHub account your company manages (AI-87) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 14.4 | An agent's project has a name with spaces (AI-86) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 14.5 | One prompt list for every project (AI-85) | passed (owner, 2026-12-08); step 5's headless half untested, see below |
| 15.1 | A new storefront, and one from before | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 16.1 | Untouched blocks are replaced, edited ones stay | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 16.2 | The same through the agent (EDS-112) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 16.3 | A brand's theme and other files (EDS-113) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 14.6 | Demo Builder's tools in every window (AI-84) | passed (owner, 2026-12-08); step 2 skipped by the owner, see below |
| 14.7 | An agent's call that did nothing does not say "done" (AI-91) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 14.8 | Deleting a project whose integration folder is gone (AB-97, AB-98) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 17.1 | A new storefront's sitemap is its own (EDS-75) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 17.2 | Deleting the storefront removes its site configuration (EDS-73) | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 18.1 | Delete, keeping the storefront | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 18.2 | Delete everything | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 18.3 | A shared Adobe workspace | moved out to beta-155 by the owner's decision, 2026-12-08 |
| 18.4 | Through the agent | moved out to beta-155 by the owner's decision, 2026-12-08 |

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 1.2 Draft Examples and promote

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 1.3 Remove a block, then bring it back

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 1.4 Add and remove a library

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 1.5 Reset

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

### Part B: after the hold is lifted (step 8)

#### 1.6 The template update takes Adobe's deletion

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 1.7 A new storefront from Adobe's current template

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 1.8 The patch canary stays green

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 3. Uninstall and Verify say what they left (DI-19, DI-20)

Labels read from source 2026-11-30: **Uninstall** (`packMenu.ts`), "Verify Installation"
(`importSteps.ts`), "Uninstalled" (`importResult.ts`). Starts on the owner's go. Writes to Commerce.
Ends back at zero.

#### 3.1 Uninstall when the store already had some of the datapack's products

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 4. Clear Demo Data and Clear Commerce Instance (DI-21, DI-24)

Labels read from source 2026-11-30: **Clear Demo Data**, **Clear Commerce Instance**
(`CatalogHeaderActions.tsx`, `clearDemoDataWords.ts`), **Clear Again** (`useClearDemoData.tsx`),
"Clearing Demo Data" and "Clearing Commerce Instance" (run titles). Starts on the owner's go. Writes
to Commerce. Ends back at zero.

#### 4.1 Clear removes the SC's buyer from the datapack's company (DI-24)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 4.2 Clear after its own uninstall (DI-21)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 4.3 A Clear that stops offers Clear Again (DI-21)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 4.4 Clear removes what the store had before the datapack (DI-35)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 5. The Updates window through a long integration step

Labels read from source 2026-11-30: **Check for Updates** (command title in `package.json`),
"Updating integrations" and "Usually 1–2 minutes each" (`updateStages.ts`). Starts on the owner's
go. Writes to Adobe. An update cannot be undone: use a throwaway project and delete it after
(rule 3 at the top).

#### 5.1 The window keeps moving

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 5.2 A template update survives the template deleting files (EDS-71)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 6. Reset and Delete for one or several projects (PL-98)

Labels read from source 2026-11-30: `batchWords.ts` (Reset, Delete, "Reset 1 Project", "Delete N
Projects", "Projects Reset", "Projects Deleted"). The three batch windows now share one question
table, so this is a regression check. Throwaway projects only (rule 2 at the top).

#### 6.1 Reset one, then Delete several

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 9. Releases of owned components (PL-89)

Not sure this is user-facing: the fix is that an owned repository whose latest release cannot be
read refuses, instead of reading its branch, and the ERP integration reads demo-erp's betas. Kept as
one short check. The owner may strike it.

#### 9.1 An ERP update reads the beta

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 9.2 An ERP whose repository was made again still updates (AB-95)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 10. DI-24 follow-ups (PLACEHOLDER: on a branch, not on develop)

Do not walk until merged. The labels below are drafted from the plan, not read from source. Read
them from the code when it merges (`useClearDemoData.tsx`, `clearDemoDataWords.ts`,
`batchWords.ts`). Starts on the owner's go. Writes to Commerce. Ends back at zero.

#### 10.1 Clear Commerce Instance clears a datapack that kept something

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 10.2 A refused uninstall inside Clear offers Clear Again

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 10.3 Reset and Delete use plain words

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 11.5 Delete says it too

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 11.6 What still stays

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 11.10 Uninstall offers to remove everything, and does it (DI-40)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 11.13 Reset and Delete ask too (DI-40)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 13.3 The dashboard keeps one row of tiles

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 14.3 A GitHub account your company manages (AI-87)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 14.4 An agent's project has a name with spaces (AI-86)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 16. A block library's update replaces its blocks (EDS-91)

Use a throwaway **Bodea** storefront project. It writes to that project's GitHub repository, so it starts
on the owner's go. Ends with the project deleted.

#### 16.1 Untouched blocks are replaced, edited ones stay

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 16.2 The same through the agent (EDS-112)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 16.3 A brand's theme and other files (EDS-113)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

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

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

### 14.8 Deleting a project whose integration folder is gone (AB-97, AB-98)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 17. Two bug fixes merged on 7 December (EDS-75, EDS-73)

Added 2026-12-07 when both merged (`8788537dd`, `0541d438b`). Neither has been seen live. Writes to
GitHub and DA.live, so it starts on the owner's go. Use one throwaway storefront project for both, and
end with it deleted.

#### 17.1 A new storefront's sitemap is its own (EDS-75)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 17.2 Deleting the storefront removes its site configuration (EDS-73)

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

## 18. Deleting a project removes its API Mesh and integrations (AB-87)

Added 2026-12-07 when it merged (`2e1070aab`). Not seen live. Writes to Adobe, GitHub and DA.live, so it
starts on the owner's go. Throwaway projects only; end with each deleted.

#### 18.1 Delete, keeping the storefront

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 18.2 Delete everything

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 18.3 A shared Adobe workspace

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.

#### 18.4 Through the agent

Moved to beta-155-release-tests: shipped untested by the owner's decision, 2026-12-08.
