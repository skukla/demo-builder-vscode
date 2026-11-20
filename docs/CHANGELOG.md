# Changelog

All notable changes to the Adobe Demo Builder VS Code Extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- **Creation pauses on a failed step instead of hiding it or starting over.** When any step fails while a project is created or edited, the wizard stops on that step and says why, with every earlier step kept. Retry, or Fix with AI and Check Again, run the step again and carry on from there once it passes. If that fails too, Skip This Step goes on without it (once the project's code is on disk), so a demo is never blocked. Cancel removes the project as before. The 30-minute limit does not count while the wizard waits for you. Storefront pages that could not be copied no longer fail silently.
- **Agents answer a paused creation.** When a step fails, `create_project` answers that the creation is paused, with the step, the reason and the answers. The agent fixes the cause and replies with the new `continue_project_creation` tool.
- **Agents can reset a storefront repo and choose a datapack when they create a project, as the wizard can.** `create_project` takes `resetExisting:true` to wipe an existing repository, make it again from the template and copy the site's content fresh, and `datapack` to name the datapack the new project installs.
- **A deleted project leaves the projects list at once, whoever deleted it.** A project an agent deleted stayed on the list until you pressed refresh.
- **The paused screen names the step that failed.** It used to show the step that last reported progress, which could be the one before.
- **Deleting one project opens a normal-size window.** The extra-wide window is kept for deleting several projects, whose table needs the room.
- **A run that ends cleanly ends in a small window.** Datapack installs, restores, updates and uninstalls stay small from start to finish. Resets, deletes, Updates and the dashboard's own runs end on a small result with the check, the outcome and how long it took. A result that has a list to read, such as a failure or a project with a note, keeps the larger window. One project's result no longer repeats its name and time in a row; what it has to say sits under the outcome.
- **The repository picker's reset warning is a banner, like warnings everywhere else.** It says what will happen in plain words, and a repository that isn't a storefront says to tick Reset to set it up.
- **Creating a project on a repository another project uses no longer changes that project's storefront.** The new project used to push its own Commerce settings into the shared repository, pointing the first project's live storefront away from its API mesh. The repository now keeps the settings it has.
- **Delete says when a datapack is in use, before it asks.** "Couldn't Delete" names the demos using it, with Uninstall when it's the open one. The delete question now names the datapack and says it will be deleted for good.
- **Sign out of Adobe from the Command Palette.** Demo Builder: Sign out of Adobe ends the Adobe sign-in, so you can start again from zero. Open screens that show your sign-in, such as the wizard and the dashboard, update at once, as they now do after you sign in from anywhere else.
- **Storefront category and product pages no longer go blank while they load.** They show a loading skeleton, in the storefront's own style, until the products arrive. Existing storefronts get it on their next update.
- **Commerce Admin opens in the Unified Shell.** Commerce as a Cloud Service projects now open Adobe's Unified Shell by default. It opens in your own browser, signed in. Each project can choose the Classic UI on Configure, under Commerce Admin, which still opens in a private window, and the `demoBuilder.commerce.adminExperience` setting changes the default.
- **Configure has fewer tabs.** The Project tab is gone: rename a project on the dashboard title or its card. Commerce Admin sits on the Commerce tab, and Authoring and Block Libraries share a Storefront tab.
- **Experience Workspace is the default for authoring.** Projects that never chose an authoring experience now open Experience Workspace. A project that chose DA.live Classic keeps it.

### Changed
- **AI agents' datapack tools are named for what the screen does.** `start_datapack_import` is now `install_datapack`, `load_datapack_zip` is `add_datapack_from_file`, `open_datapack_zip` is `read_datapack_file`, `reset_datapack` is `uninstall_datapack`, `start_datapack_export` is `create_datapack`, and `mark_team_datapack` is `mark_demo_builder_datapack` (its `team` input is now `demoBuilder`). The old names are removed, not kept as aliases. The agent's guide `import-datapack` is now `datapacks`: an existing project gets the new guide on its next start, and the old one is removed unless you edited it, in which case it is left and reported.
- **Update a datapack, keeping your edits.** When the library has a newer version of the datapack the demo uses (yours, or a Demo Builder one), its card wears an amber dot, "Newer version available", and its panel's main button is Update. Update shows what the newer version changes by type, each ticked, and writes only those changes; records you changed in the Admin stay as you left them (Review Records lists them under Kept). Untick a type to apply it later: the dot stays until it is in. An AI agent can do the same.
- **Restore goes back to your last save or the original.** Restore on a Demo Builder datapack puts it back as it ships. On your own datapack it goes back to your original, its first save, which is now kept for good beside your two newest saves; with unsaved changes it asks Last Saved or Original, and Original offers to save your changes first. Restore no longer installs a newer save: that is Update.
- **Save Changes counts what you added by hand.** Beside "4 changed", a data type now says "2 added" for records you added in the Admin since the install, which the save takes. Create Datapack goes on at once when a whole data type is ticked: the save reads it, not the Next button. An AI agent can send a whole data type the same way, and ask what was added before a save. Existing projects' AI skills update on the next start (`AI_CONTEXT_VERSION` 62 → 63).
- **An AI agent uses the Datapacks screen's words, and can do what the screen does.** It says Install, Uninstall, Switch, Save As New, Add from File and Demo Builder datapacks, and it can delete a datapack of saves whole, as the screen's Delete does. It can no longer write a datapack into the Data Installer, which our accounts cannot do (the screen hides that too). Existing projects' AI skills update on the next start (`AI_CONTEXT_VERSION` 61 → 62).
- **Datapack screens use the same words throughout.** Taking a datapack's data out of Commerce says Uninstall everywhere, including errors and an agent's request. Your own datapacks are My Datapacks, and sentences say Commerce, not "the store". Results name the datapack ("My Luma Saved"). The Activity tab shows a datapack by its name, a save by its date, and each operation as its button names it. Load from File no longer offers the Data Installer, which does not take our writes yet, and its window says what is in the file by name and date. The Uninstall result has one Close button, and Clear Demo Data drops its grey footnote.
- **Saving a demo's datapack says what it does.** Once a demo has a datapack, the Datapacks header and the datapack's own panel have the same button in place of Create Datapack. On your own datapack it is Save Changes, which saves a new version, with Save As New beside Save to start a second datapack. On a team datapack or a colleague's it is Save As New Datapack: it makes a datapack of yours, which the demo uses from then on, and leaves theirs unchanged. The window at the end says which datapack the demo now uses.
- **Saving a demo's datapack takes everything the demo uses, with nothing to tick.** Save Changes and Save As New Datapack save the datapack's data as it is now and whatever you added in the Admin, and leave out other demos' data on a shared Commerce instance. Add Unused Items, at the bottom left of the window, lists the customer groups, shared catalogs, attributes and attribute sets nothing in the demo uses yet, for one you made to use during the demo. Each window says what it saves in one line, and the result lists each data type with its count. Create Datapack, from nothing, still lets you choose what goes in.
- **Saving a datapack shows its progress as rows, as importing does.** A row for each data type with its own spinner; a clean save ends on a small window saying where it went. Saving from Luma is also much faster: a lookup every product made at once is now read once, and the products are read once rather than twice.
- **Your datapack is one thing, with a Version History.** A saved version is shown by when it was saved ("Nov 9, 9:15 AM"), never as a code. Your own datapack's card shows the save the demo uses, with no version picker; its earlier saves are under More, Version History, where Restore Version puts one back. Delete Datapack deletes the datapack whole, with its history. Save Changes shows only on the version the demo uses. Team datapacks keep their named versions, such as main.
- **Importing another datapack or version replaces the one the demo uses, and the window shows it as steps.** It used to install on top: products already in the store were left as they were, and the old datapack's data stayed with nothing pointing at it. Now the import window says what it replaces in one sentence, every data type starts ticked, and the run reads as the steps it takes, in order: Save Your Changes (when you chose to), Uninstall the Previous Version, Install, and Verify the Import, with the data types under Install. If you changed anything, the window first checks ("Checking for your changes"), then asks Save Your Changes First?, listing the changes by data type, with Import Without Saving apart on the left. The window opens at once, never closes on its own, keeps its height, and ends on Close. It no longer says it couldn't start while a save runs. Dry Run is an outlined button.
- **Uninstall is in the datapack's More menu, and every place that takes a datapack's data out says Uninstall.** On the datapack whose data is in this demo's store, Uninstall goes straight to its confirmation, which still checks for your changes first; you no longer open the import to find it. Project Reset, Reset Selected, Delete Project and Delete Selected offer Uninstall Datapack, where they said Remove Datapack or Remove Datapack Data. The library's Remove Datapack is now Delete Datapack, since it can't be undone and Uninstall can. Clear Demo Data is unchanged. While the datapack panel loads or works, its spinner shows one line.
- **Removing, saving and the check after an import wait less.** Removing a datapack's data decides what to keep several times faster: it asks Commerce about several containers at once, in place of one at a time (about 2 minutes 15 seconds for Luma before; not yet measured after). Saving changes no longer reads the store a second time to update the demo's record, and the check after a first install no longer reads every product again.
- **Importing over your changes reads Commerce once, not three times.** The check for your changes reads Commerce, and saving them and taking the old version out now use what it read, in place of reading the same things again. On Luma that is about a minute faster. The Uninstall step counts with a plain number, "2,062 of 2,197".
- **Each data type counts as it installs.** In the import window the data type in progress shows how far it has got on a second line under its name, "Installing 12 of 39", where most said Installing alone. Source Items are now called Stock Quantities: how many of each product are in each warehouse.
- **The import window ends small when nothing went wrong, and never jumps or wraps.** An import that finishes cleanly closes on a small window, "My Luma Imported", saying only where your changes were saved and that new products can take 20 minutes to show in search. One that finishes with a problem stays on its steps, as before. The Updates window and Reset Selected or Delete Selected end the same way. While it runs, step names are bold over a smaller grey line, the data types are smaller, and the one in progress says "Installing 1,200 of 2,046" or "Linking product options 2,044 of 2,046" on a second line, with room for that line kept so the window keeps its height. Six data types or fewer show in one column in a narrower window, and no line wraps or is cut short.
- **Datapack windows say less, and say it once.** A check that finds products differing shows once, on Verify, with how many: "Checked 2,048 products against the datapack: 3 differ". A save that fails before an import keeps its Save Your Changes step, red. Windows say Commerce, not "the store", and Uninstall wherever a datapack's data comes out. The reset's question names the datapack, "Uninstall My Luma Too?", never its id. Dry Run and Uninstall wait with the usual three lines. The import's clock runs from the press to the end.
- **Save Changes with nothing changed saves nothing.** Pressing it right after an import used to write a new version identical to the one in use, an extra entry in Version History. Now the save reads Commerce, finds nothing changed, writes nothing and says No Changes to Save. Save Changes is an outlined button beside Import, since whether anything changed is only known once it reads.
- **Deleting a project can remove its datapack's data, and no longer deletes datapacks.** When Demo Builder installed the project's datapack in Commerce, the delete question has a Uninstall Datapack box, unticked, and says the data stays in Commerce unless you uninstall it. Ticked, the data comes out first, with your changes saved first, as a reset does; if it does not all come out, nothing is deleted and the project is kept. Delete Selected has the same box, and asks for names on a second step for datapacks that aren't yours. The Delete Datapack box is gone from both: delete a datapack from the Datapacks library instead. Agents use `removeData` on `delete_project`; its `deletePack` was removed.
- **Demo Builder's datapacks say so.** Their cards carry a Demo Builder tag on the date's line, as yours say Mine and colleagues' say Community, and the Show list's choice for them is Demo Builder Datapacks. Every datapack date on a card or its panel reads one way, "Saved Nov 10, 9:15 AM". The amber dot on the demo's datapack means a newer version is available, exactly when Update would apply it.
- **The Updates window's button names no number when nothing is ticked.** It reads Apply Updates, greyed out, rather than Apply 0 Updates.
- **Block Libraries shows everything the storefront gets.** Demo Builder Blocks, which every storefront has, now shows as a locked, ticked card, as a package's own blocks already did. Custom Libraries always shows: "None added yet. Add them in Block Library Settings." when you have none, with the link in the sentence.
- **A colleague's demo that was reset is no longer offered as an ordinary update.** If the demo your storefront was copied from has been reset to its template since you last took it, the Updates window shows that update unticked and says the source was reset, because applying it would replace your storefront. Agents leave it out unless you ask for it.
- **Clear demo data leaves nothing behind that only the chosen stores use.** It now also removes their companies and the customers in them, shared catalogs with their customer groups, customer groups, attribute sets and attributes, and sets their websites' settings to the default's value. Anything another demo also uses stays, and the dialog names it and says why. Not yet proved on a live store.
- **A dialog that is waiting shows only its spinner.** Import, Export, Manage APIs, Add ERP, Simulate downtime and Clear demo data no longer show part of their form, or disabled buttons, while they load. A pack with one data type starts ticked.
- **The dashboard shows a status as a dot alone.** The word that sat beside it ("Needed", "Deploy failed") is now the hover text, and a card keeps its description with the dot beside its title.

- **Select All Data when creating a datapack.** A box at the top of the list of kinds ticks every item of every kind at once, and clears them all again; it shows a spinner while it reads the kinds you have not opened, and a kind that could not be read says so. Each kind's own Select All still works on its own.
- **A reset asks before it loses datapack changes.** When the demo's datapack isn't yours and has changes, the reset asks in its window, as the Datapacks screen does: a name to save them as, which is required, or Remove Without Saving. Leaving the name empty no longer loses them. The name starts empty there and on the Datapacks screen, as it does in Create Datapack.
- **Reset or delete several projects at once.** On the projects list, Select puts a checkbox on each project, with Select All; then Reset Selected or Delete Selected. One window asks once for all of them (for a delete, a table of what goes with each; for a reset, Uninstall Datapack; when a datapack being uninstalled has changes, Save Your Changes First? lists each one with a name to save it under, your own datapack's name for your own) and then runs them one at a time, a row each. A sign-in it needs is asked in the window, and one that fails doesn't stop the rest. Deleting never offers a GitHub repository or DA.live site another project on this computer still uses, and neither does the agent's delete.
- **Deleting a project always shows what goes with it.** With the cleanup setting on Delete all, the delete used to remove the GitHub repository and DA.live site without asking; it now shows them ticked, and you confirm or untick them. The options read Delete Repository, Delete DA.live Site and Delete Datapack.
- **Datapack progress counts as it goes.** Saving a datapack and clearing demo data show which data type they are on, as installing does ("3 of 12 data types: Product Attributes"), and each of the clearing's removal steps counts its items ("12 of 40 customers"). Clearing demo data's first step is "Verifying demo data", and the pack's name no longer repeats under the save's title.
- **Datapacks: Create Datapack and Save Changes.** Create Datapack asks for a name, then what to include, and makes a new datapack of yours that the demo then uses. The demo's datapack wears the blue check in the library, your own included. Open it and Save Changes adds a new version, shown only when the datapack is yours. Bodea and your colleagues' datapacks are never changed. There is no longer a datapack made for each demo without asking. When a team datapack the demo uses was updated since, its card shows an amber dot. Removing a pack with changes in it offers Save and Remove or Remove Without Saving, and asks for a name when the pack isn't yours, as does a project reset. Deleting a project offers its datapack only when it's yours and no other project uses it. With the Data Installer service's engine, Create Datapack exports to the shared catalog. ACO packs come with ACO support in a later release. The header's actions are quiet buttons with icons, and Clear demo data sits apart at the end.
- **A pack's side panel is quieter.** Import is the one button; Save as file, Share or Stop sharing, and Remove from library are in its ⋯ menu, with the same confirmations as before. A pack's one step in the Admin is one line, "1 step left in the Admin"; Show step opens it the way the demo setup guide shows a step, with Open the Admin and Check.

### Fixed
- **Meshes, ERPs and integrations update from releases.** Code reaches an SC when a version of it is released, as with the extension, not when it is pushed. The update row names the version it moves to, and updating fetches it and deploys it, so the live mesh cannot be left behind. Until now a mesh's version depended on how it was installed and on the update channel, and many projects were never offered a mesh update at all. Nothing to do for an existing project. (PL-88, PL-89)
- **A Headless storefront update keeps your edits.** It moves your folder to the new release in place, rather than replacing the folder. If you have changed a file, the update stops and names it, and nothing is touched. If GitHub cannot be reached, it says so and the demo stays as it was. (PL-89)
- **An EDS storefront has a version, and a fix alone can reach it.** The update row names the version it moves to, and a release that only carries new Demo Builder fixes is now offered and applied. A failed lookup can no longer hand a storefront code that has not been released. (PL-89)

- **Check on a pack's step in the Admin shows what it found.** Pressing Check showed nothing while Demo Builder went on to record the answer, seen only after closing and opening the panel again. It now waits long enough for the store to answer, and says plainly when no answer came back.

- **You are told when your AI finishes a storefront update.** After "Fix with AI", nothing said when the AI was done: the Updates window kept saying it was working on it. Now Demo Builder shows a notification when the AI finishes ("Tailspin's Adobe boilerplate update is live.", with an Open storefront button), or when it drops the fix (nothing changed, and the update is still offered). If the Updates window is still showing that run, the row turns to "Updated by your AI", the window's title follows, and "Your local copy" reads up to date when it is. While the AI works, the row no longer always says "nothing goes live until you approve it": with `demoBuilder.ai.requireAgentConsent` on it says your AI asks you first, and with it off it says the fix goes live as soon as your AI finishes. (EDS-56)

- **The Adobe boilerplate update applies to a storefront that has not been reset since beta.152.** Adobe's tested boilerplate deletes `scripts/delayed.js`, and a storefront not reset since beta.152 still had Demo Builder's Inspector loader and first-visit page script in that file, so the update stopped with "patch failed: scripts/delayed.js:1" and was offered again every time. The update now moves those two scripts to `head.html` and `404.html` first, as a reset does, and then applies Adobe's change. Any real clash with your own edits is then offered as a clash, with Fix with AI.

## [1.0.0-beta.152] - 2026-10-29

### Added

- **An update that clashes with your storefront's edits can be fixed with AI.** When a template update or the Adobe boilerplate update clashes with edits in the storefront (Tailspin's header, where Person B's quote icon and Adobe's accessibility change touch the same line), the Updates window now asks: "Fix with AI", "Leave it as it is", or, on a colleague's changes only, "Use the update". Fix with AI applies the update in the project's local copy of the storefront, keeps the clash there, and opens the AI you chose in settings (Copilot or Claude Code) on it, with the clashing file, what each side changed, and the instruction to fix only that file and not push. The AI finishes through Demo Builder's new `finish_storefront_update` tool, which checks the fix (no conflict markers left, the JavaScript and JSON parse, nothing else changed, the update still current), asks you before it pushes, pushes one commit and records the version; `leave:true` drops the fix instead. If the chat is closed first, the next Check for Updates shows a "Finish the Adobe boilerplate update" row in place of the update; applying it finishes the fix, or, if it is not ready, asks whether to Fix with AI again, Keep it for later, or Drop the fix. While a clash is waiting, Sync Storefront refuses, so a half-finished update never reaches the live site. A storefront built on Demo Builder's tested boilerplate, which was never asked before, now gets the first two choices. Agents get the same through `apply_updates` (`onClash`), and every clash is listed with its files under `categories.template.clashes` or `categories.boilerplate.clashes`. (EDS-57)
- **A colleague's storefront can get Adobe's tested boilerplate too.** A storefront added from a colleague's demo followed only the colleague's repository, so the boilerplate updates Demo Builder tests every day never reached it. When Demo Builder can tell which Adobe commit its code started from, Check for Updates now offers a second row under the project, "Adobe boilerplate, Tested version, updates the live site", beside "Changes from org-e/tailspin" (the colleague's own changes, which used to read "EDS template"). Applying it brings in Adobe's changes since that commit, up to the version our daily check approved, and keeps your edits and the colleague's; if anything clashes, it stops and names the files, and never resets. The starting commit comes from a saved demo package, or, for a repository made from Adobe's template (such as Person B's Tailspin), from matching its first commit to Adobe's history; it is kept up to date through a reset, the colleague's own update and "Save as demo package". Diagnostics says where a colleague's storefront's Adobe code started and whether a newer tested version waits, or why it is not offered. Agents get it through `apply_updates` (`categories.boilerplate`) and `get_storefront_report`. (EDS-56)
- **Several ERPs on one ERP integration.** The ERP integration is now added once; its card offers "Add another ERP", which asks for a name (new to the project) and adds a new mock ERP in an Adobe workspace of its own, deploys it, tells the integration about it and fills it from Commerce. Products go to it when their `erp_owner` attribute is its id (the integration's own ERP is `erp`, an added one is its component id, such as `demo-erp-2`). Load demo data and Reset records on the integration cover every ERP; on an ERP's own card, Load demo data and Open reach that ERP. Removing an added ERP takes it off the integration's list, deletes its records, undeploys it and deletes its workspace, and leaves the integration; removing the integration removes every ERP. Adding the ERP integration from the gallery a second time is refused with a pointer to "Add another ERP" (it used to add a numbered copy of the whole pair). Agents get `add_erp` (confirm-gated), an `erp` argument on the ERP tools, and `remove_integration` on an added ERP's id. The integration's setup checklist gains three steps: the `erp_owner` and `brand` product attributes (checked by Demo Builder), the "Partially Held" order status, and Payment on Account for the website.
- **ERP prices in each company's shared catalog.** Loading demo data into an ERP, resetting its records and adding another ERP now end by asking the ERP integration to publish that ERP's customer prices into each company's own shared catalog, so a company's buyers see their prices on the listing, the product page and the cart, and no ERP is called when a cart changes. The answer counts the prices written and removed; if publishing fails, the demo data still counts as loaded and the answer says so ("prices were not published: …. Load demo data again to retry."). An integration deployed before it could publish prices is filled as before, without a word. A publish that takes longer than a minute is followed to its end when the integration records price runs, so the result shows the real counts; against an integration that does not, the result says "Demo data loaded. Prices are still being published and will finish by themselves in a few minutes." as a plain note, not a warning (it used to warn about Adobe Runtime, a 60-second limit and a ledger). The setup step asking for a shared catalog per company now gives this as its reason, and the `load_erp_demo_data` and `reset_erp_records` agent tools say they publish prices.
- **A list view for the integrations screen.** The cards-or-rows toggle the projects list has, on the integrations screen too: the same names, statuses and actions as one row per integration. The choice is kept for the session; `demoBuilder.integrationsViewMode` sets the default.
- **An ERP's id names the ERP.** The id the ERP integration keys everything by — the `erp_owner` product attribute, the key map, every event, the Admin page's ERP switcher — is now the ERP's name slugged (`Northwind ERP` → `northwind`), chosen when the ERP is added and never changed by a rename. It used to be the literal `erp` for the integration's own ERP and a Demo Builder component id (`demo-erp-2`) for one added later. Existing ERPs get their id on their next deploy; reset, redeploy and load demo data once to move a project over. (AB-51)
- **Optional setup steps, starting with card payments.** The ERP integration's demo setup guide gains an optional step, "Switch on card payments for the storefront" (Payment Services, Commerce's own card payments), which Demo Builder checks at the project's website. An optional step is labelled Optional in the guide and, while open, is not counted as left to do on the card, in the flyout or in the progress modal. `get_setup_checklist` marks it `optional: true`.
- **Demo Builder works with Copilot.** The Chat button, the prompt library and every Demo Builder tool now work with GitHub Copilot, with nothing to install: by default Chat opens VS Code's own chat panel in agent mode with the prompt already sent, and the agent reaches all of Demo Builder's tools from there. A new setting, `demoBuilder.ai.engine` (Settings → AI Assistant), chooses the agent: Copilot in VS Code (the default) or Claude Code (the "Claude Code" terminal, for SCs on their own Claude subscription, unchanged). With Copilot in VS Code the sidebar's Chat is a plain button — the panel has its own New Chat and history; with Claude Code it keeps its menu. If Claude Code is chosen but not installed, a warning says so as soon as it is picked in Settings, with a "Use Copilot in VS Code" button, and Chat says so too; Demo Builder no longer offers to help install Claude Code. "Register Global MCP" now writes Copilot CLI's config as well as Claude Code's, so an SC who runs `copilot` in a terminal themselves gets the tools too. Demo Builder still asks in the chat before anything destructive, whichever agent is used. ([ADR-025](architecture/adr/025-demo-builder-serves-the-scs-agent.md), [AI agents](systems/ai-agents.md); AI-12)
- **Choose how much the agent may do without asking.** A new setting, `demoBuilder.ai.permissions`: Ask first (the default), Auto, or Full access, applied when Chat starts Claude Code in a terminal. Copilot in VS Code's chat uses VS Code's own permissions picker instead. Demo Builder's own question before a destructive operation is asked at every level. (AI-12)
- **Go back to an earlier AI chat.** The sidebar's Chat menu gains "Pick an earlier chat" (also "Demo Builder: Pick an Earlier AI Chat" in the palette). It opens the chosen agent's own list of past conversations — VS Code's agent sessions list, or Claude Code's list in the Claude Code tab — so a chat from earlier in the week is reachable, not just the most recent one. In a terminal agent with no past chats yet, it says so and opens nothing. (AI-4b)
- **Open AEM Assets from the dashboard.** The dashboard gains an "AEM Assets" tile, which opens Assets View on experience.adobe.com (where the DA.live picker's "Open in AEM Assets" goes) for the AEM author `demoBuilder.daLive.aemAuthorUrl` binds the Assets panel to, in the `demoBuilder.daLive.IMSOrgId` org. When no author is bound, a notification offers the setting. Agents get it as the `aemAssets` target of `open_url`, and `get_project_urls` reports it when the setting is set.
- **Category pages and a menu from the Commerce catalog.** When an Edge Delivery storefront has the Demo Builder Blocks library (off by default) and the product page overlay is on, every Commerce category with a url path gets a page at its own address (`/signs`, `/signs/danger-signs`), and the nav gets a catalog menu that lists the categories each shopper may see, read live from Commerce, each linking to its page. A page somebody wrote at a category's address, such as Tailspin's hand-built `/apparel`, stays and is served: Demo Builder lists those pages in `/authored-category-pages.json` before publishing anything, and the product page overlay leaves every listed page alone and makes the rest. Those made pages are filled from one page you can edit, `/categories/default`: setup writes a starter (a heading and the product list) when the site has none and never overwrites one, and Republish publishes every category page again, so a template edit, a renamed category or a page you just wrote at a category's address reaches the site. A category that already has a hand-built page somewhere else keeps it: the menu links there through a row in the nav's `catalog-menu` table, and the summary says so by name ("Signs uses your page at /safety-signage."). Republish takes down the pages of categories the store no longer has; reset puts everything back in the same order. Nothing is taken down when another local project publishes to the same repository, and the summary says which project. Without the product page overlay, or without the library, there are no category pages, no menu and no list; with the overlay off, the summary says why. On ACCS setup publishes the pages; on PaaS each made page waits for its first visit; ACO has none yet. Existing projects get this at their next reset or republish. Agents reach it through `reset_project` and `republish`, whose results include `categoryPages`. (EDS-24, EDS-61)
- **Add or remove block libraries on Configure.** Edge Delivery projects get a Block Libraries tab on Configure, just before Authoring, with the same cards as the wizard, including custom libraries from Settings (`demoBuilder.blockLibraries.custom`). A custom library added in Settings appears on the tab without reopening Configure. Before this, a library could only be added by reopening the whole wizard with Edit. Save records the choice, and the notice that follows names the work ("Block libraries: add X; remove Y.") with Republish and Later. Republish copies an added library's blocks into the storefront repository, deletes a removed one's, and then refreshes the DA.live block list. A removal deletes only blocks you have not changed. A block you edited, or one another chosen library also provides, stays where it is and is named. Later offers the same work again at the next Configure save. Agents can record a choice with `configure_project` and install with `apply_updates`, but cannot remove a library. (EDS-39)
- **Datapacks install with Demo Builder's own engine, and travel as zip files.** Demo Builder now installs a datapack into the project's Commerce store itself, over the project's own Commerce access, and removes it again from the record it keeps of what it created (`.demo-builder/datapacks/` in the project). This is the default; the Data Installer service still provides the catalog, and `demoBuilder.dataInstaller.engine` set to `service` brings back the service's install. A datapack can be saved as a zip file and loaded back from one (Load from file on the Data Installer screen); a loaded pack lands in your own library, installs from there, and can be deleted again. Demo Builder writes only for a sign-in in the store's own org, and sends the Data Installer service no Commerce secrets. Agents get `save_datapack_zip`, `load_datapack_zip`, `open_datapack_zip`, `copy_library_datapack_to_installer` and `delete_library_datapack`. (DI-5)
- **The ERP integration, the first pre-built integration in the catalog.** One tile in the Integrations gallery gives a project two things: an ERP modelled on SAP with its own screen, and an Adobe Commerce integration to it built on the Commerce integration starter kit. Adding the tile deploys the ERP first, then the integration; the ERP mirrors the instance's products and companies; orders get an ERP number, ERP price, stock and status changes land in Commerce, each company's ERP prices are published into its shared catalog, and a screen inside the Commerce Admin shows it. The ERP gets its own card beside the integration's, with an "ERP" badge, its own status, "Open", "Load demo data", "Reset records" and "Redeploy", and each card names the other; the screen counts them separately ("1 integration · 1 system") and the dashboard's Integrations tile includes the ERP's health. Removing either card removes both. First the integration undoes the credit limits, company blocks and ERP order numbers it set in Commerce, it is uninstalled from Commerce, and the ERP's records are deleted; only then are the two undeployed. If one of those steps fails, nothing is removed: the card reads "Removal stopped", says why, and offers "Remove anyway", which goes ahead and names what stays behind. Agents get the same choice through `remove_integration` with `force`. Agents get `get_erp_status` and `reset_erp_records`. Live acceptance on a Commerce instance is still to run.
- **Updating an installed integration.** Opening the integrations screen checks whether each deployed integration, and the ERP, has newer code on its GitHub branch or a version Commerce has not installed; a card that has reads "Update needed", and so does the dashboard's Integrations tile. Update now fetches the newer code (fast-forward only; it refuses and names the files when the folder holds your edits), installs its dependencies and redeploys, which upgrades the app in Commerce. It used to redeploy the folder unchanged. Agents get `update_integration` and `check_integration_updates`.
- **Reinstall in Commerce, when an upgrade is refused.** When Commerce will not upgrade an installed App Management integration in place, the integrations screen opens a confirmation offering to reinstall it: remove it from Commerce, then install the version already deployed. Until it is done, the card's menu offers "Reinstall in Commerce"; it appears nowhere else. Agents get `reinstall_integration`, which is confirm-gated and refused unless Commerce refused an upgrade.
### Changed
- **A category page nobody published opens on the first visit.** A shopper who opens a category's address before it is published (a category added in Commerce since the last republish, or one whose address looks like a product page, such as `/products/racks/servers`) now sees "Loading…" while the page is published, then the page, as product pages already did. If the store cannot be reached, the shopper lands on a search filtered to that category instead; an address shaped like a product page goes to the 404 page, as before. An address that is no category shows the storefront's own 404, as before; a path with a dot, an underscore or a capital is not checked at all. The script runs from the storefront's `404.html` (see Fixed). Existing storefronts get this at their next reset or update to the tested boilerplate. (EDS-61)
- **The catalog menu's nav line is "Commerce: All".** It was "Shop the catalog". Type "Commerce: All" for one menu entry per top-level category, or "Commerce: Signs and Labels" for one category and its sub-categories. A menu item that is just "Commerce" is left alone. Demo Builder writes the line your storefront's menu block reads, and rewrites an old line once the block is updated through Check for Updates.
- **A colleague's storefront gets Demo Builder's code fixes, automatically.** Our shipped brands carry a handful of fixes to Adobe's boilerplate; a storefront added from a colleague's demo used to get none of them unless you pressed "Apply fixes". Creation and every reset now put each of those fixes into any storefront whose code it fits, from the same list our brands use, and the "Apply fixes" offer is gone. A fix goes in only where the code it fixes is there exactly once, the fixes to one file go in together or not at all, and code someone changed is never written over. If our list of fixes can't be downloaded, the project shows Needs reset rather than looking up to date without them. On Tailspin this adds four: the AEM Assets image name, and the product teaser's link, import and image address. `reset_project` and `create_project` no longer take `applyFixes`, and `get_storefront_report` no longer lists fixes. (EDS-64)
- **`apply_updates` takes `onClash` instead of `resetTemplateOnConflict`.** `resetTemplateOnConflict` is removed. `onClash: 'stop'` (the default) changes nothing and names the files, `'keep'` keeps the clash in the local storefront copy for the agent to fix, and `'reset'` does what `resetTemplateOnConflict: true` did. (EDS-57)
- **Check for Updates lists what it found in a window on Your Projects, with every update already ticked.** Check for Updates still checks in its "Checking for updates" notification, and still says when everything is up to date. When something is waiting, it used to open VS Code's picker, a flat list where only the open project's updates were ticked and every other project's had to be ticked by hand, and its results arrived as a string of notifications. It now opens Your Projects with an Updates window: every update for the extension and each project, grouped under the project's name, with one Apply. Everything starts ticked except an integration update, which says it redeploys to Adobe and waits for you to tick it, since applying it changes the live deployment. A template or block library update says "Updates the live site", since it commits to the storefront's repository. On a project added from a colleague's demo, the template row is named after their repository ("Changes from org-e/tailspin"), since it brings in their changes rather than Adobe's tested template. The list keeps a set height and scrolls, and its bottom edge fades while there is more below. Each project starts closed, showing how many of its updates are ticked and how many are waiting for you; click its name to see them, or tick the box beside it to tick or untick them all at once. An integration in a project of another Adobe organization is listed but locked, saying to open that project. The run shows in the same progress window as Reset and Delete, and asks its questions there: whether to stop a running demo, whether to replace files a template update conflicts with, whether to replace a block library's blocks. When something did not apply, the list comes back afterwards saying what and why. The check at startup and every four hours no longer opens anything by itself: it says how many updates are waiting, and Review opens the window. The separate "Demo Builder X is available. Update Now?" message that appeared every four hours is gone; the extension's own update is the window's first row, and runs last. If you applied only some of the updates, the finished window says how many of the ones you left are still waiting, and Back to updates checks again and shows the list, ticked as before; when nothing is left, it says Demo Builder is up to date. Agents' `apply_updates` shares the window's check and apply, and after applying says how many updates the same check still finds (`remaining`). (PL-80)
- **Edit changes what a project is built from; Configure changes its settings.** The project name, the block libraries and the Commerce settings (connection, store codes, catalog) could be changed in both, and behaved differently depending on the screen: only Configure renames the project's folder, and only Configure removes an unticked library's blocks. In Edit they are now shown but can't be changed, with a note pointing to Configure. The Commerce settings and block libraries open again in Edit if you change the backend or the demo package, because that change resets them. Edit still changes the package, stack, backend, Adobe project, repository and site, integrations and datapack.
- **An Edit that changes nothing only saves, and one that adds or removes integrations does only that.** Finishing Edit without changing a choice used to rebuild the whole project: every integration and the mesh redeployed, the storefront republished, the datapack re-imported. Now the storefront step is skipped and Finish saves the project and stops. An Edit that only adds or removes integrations or the API Mesh also skips the storefront step, and Finish adds and removes just those, the same way the Integrations screen's Add and Remove do; a removal is asked about first, by name, and one that fails stops the Finish. Changing the datapack in Edit now does only that too: Finish first asks whether to remove the data the old pack imported (Reset's own question, with Keep Data adding the new pack alongside), then imports the new pack and, on an Edge Delivery storefront, writes the pages for its categories. When the old data was removed, the category pages Demo Builder wrote for it are taken out first, as Reset does, so no page is left for a category that no longer exists; a page you edited is left alone. Changing the package in Edit on an Edge Delivery storefront, keeping its stack and backend, now resets the storefront onto the new package with the dashboard's own Reset, after asking first; the warning says hand edits stay in the repository's history. The package's settings, add-ons and block libraries are recorded first, so the reset builds from them, and a package change can now clear the added demo a project was built from. Changing the stack or backend, or the package on a headless storefront, still rebuilds. Moving the project to another Adobe project or workspace in Edit (in the same org) now runs the Integrations screen's own move, asking its own question first when an integration has to leave the Adobe project; before, every integration was deployed again at the new destination and the old deployments were left running. Choosing no datapack in Edit now records that; before, the old choice stayed. In Edit, the Datapacks step no longer pre-selects the pack a demo asks for, since the project has already chosen. Before this, an integration unticked in Edit stayed deployed and was ticked again the next time, and every integration still ticked was deployed again. Any other change rebuilds as before. The last screen of an Edit now reads "Changes Saved" (and "Saving Changes Failed" or "Saving Changes Cancelled"), not "Project Created". (PL-75)
- **You name the ERP; the integration keeps the name "ERP Integration".** Adding the ERP integration used to name both after what you typed ("Tailspin" gave "Tailspin Integration" and "Tailspin ERP"), but one integration serves every ERP you add to it, so it no longer takes the first one's name. The Add dialog's field is now "ERP name" (placeholder "Acme ERP"), and the line under it says only "Can't be renamed once deployed." Projects made before keep their names. Agents' `add_integration` follows the same rule.
- **Change the ERP integration's names before the project is created.** In the wizard's Integrations step its card shows the names it was given ("ERP Integration", "Comes with Tailspin ERP"). The pencil renames the integration, as on the dashboard, and the card's **Settings** renames the ERP. A typo used to mean removing the integration and adding it again.
- **The Node note on a catalog tile no longer cuts off its description.** "Installs Node 24 on first use." is now a note of its own under the tile's description.
- **Type a repository name the way you would say it.** The new-repository field keeps what you type ("Kukla Tailspin") and shows the GitHub name beneath it ("Will be created as skukla/kukla-tailspin"), as the project-name field does. It used to rewrite the text under the cursor on every keystroke. A trailing space or dot is no longer carried into the name.
- **Export from this instance shows only with the Data Installer service's engine.** Exporting a store into a datapack is the service's job, and its export has not saved what it reads since August, into a catalog other teams share. With Demo Builder's engine, the default, the Data Installer screen no longer offers the link, and `start_datapack_export` refuses and names the setting that switches to the service. Save a pack as a zip file instead.
- **Export says where the file went.** The notice after exporting a project now names the file ("tailspin exported to ~/Downloads/tailspin.project.demo-builder.json") and offers **Open File** and **Reveal in Finder** (Reveal in File Explorer on Windows). It used to say only "tailspin exported."
- **The IMS Org badge says why your organization isn't confirmed.** It used to show a gray "Not checked" with "Sign in to check" whenever the org could not be confirmed, including when you were already signed in and Adobe simply had not answered yet. It now shows **Signed out** with **Sign in** when your Adobe session has ended, or **Not verified** with **Verify** when you are signed in but the org has not been confirmed. Verify re-runs the check with no sign-in. Both are yellow rather than gray, so they read as needing attention. A wrong org is still red, with the Switch IMS Org banner.
- **The project dashboard is two tiers instead of one row and a long More menu.** On top, **Open**: cards for what you use during a demo, each saying in one line where it goes: Open in Browser (or Start/Stop), Author Content, Manage Commerce and Integrations. Beneath, short lists lined up under the cards: **Storefront** (Edge Delivery projects: Republish, Sync Storefront, Refresh Blocks, Site Access), **Build** (Edit, Configure, Datapacks, AEM Assets, then Reset and Delete set apart at the foot — no menu at all) and **Share** (Export, Save as Package and, for a project built on an added demo, Change Source). Dev Console is no longer on the dashboard: Open on an integration's card goes to that integration's own workspace in the Developer Console, which the dashboard link never reached for an ERP added later. Only the main action is highlighted, and Integrations, Datapacks and Republish have their own icons. Integrations and Republish show their status only when something needs attention, as a dot and a word right beside the label ("Needed", "Deploy failed") — on the Integrations card, in place of its "Connected systems" line; a healthy project shows no green dot.
- **Settings sections say what they are for.** DA.live is now Content Authoring, Demos is Shared Demos, ACCS Discovery is Store Structure Detection, BYOM Overlay is Product Page Overlay, AI is AI Assistant and Data Installer is Sample Data. Sections are ordered by how often they are used, and the Content Authoring settings have plainer descriptions with the AEM environment first. Setting keys are unchanged, so saved values carry over.
- **An exported project never carries a credential.** Export from the projects list, Export from the dashboard, and the `export_project_settings` tool all write the same file, and it holds no Commerce password, client secret or API key. Before this, the two dashboard exports always wrote them, and the tool wrote them unless told not to. A colleague who imports the file types their own credentials in the Commerce area. Copy and Edit on the same machine are unchanged: they do not go through a file.
- **The exported file is named `<project>.project.demo-builder.json`**, and the save dialog calls it a "Demo Builder project". Files exported earlier still import: the reader goes by what is inside the file, not its name.
- **Export then import keeps the whole project.** The exported file now also carries the project's title, the Adobe org and workspace names, the Commerce connection, the discovered store structure, the datapack and saved AI prompts. Importing it opens the wizard with the integrations, the mesh, custom integration sources, API picks, the datapack and the store structure already chosen, as well as the package, stack, addons, block libraries and settings it kept before; the title comes along when the name is still free. Every import door (Import on the projects list, a demo bundle, the agent's `create_project_from_file`) reads the file the same way. Files exported earlier still import, with nothing they carried dropped.
- **The DA.live sign-in is kept encrypted.** The DA.live access token now lives in VS Code's SecretStorage, which the operating system's keychain protects, like the GitHub token and Commerce credentials already did. It used to sit in VS Code's plain, unencrypted extension state. A token saved by an earlier version is moved on the first start of this one, checked by reading it back, and only then removed from the old place, so nobody has to sign in again; if the keychain refuses it, the sign-in keeps working from the old place and the move is tried again on the next start. Sign out removes it from both. The copy at `~/.aem/da-token.json` for Adobe's da-auth-helper is unchanged.
- **Import and Copy ask for GitHub and DA.live as a new project does.** They used to open the wizard with the original project's repository and site selected and both sign-ins marked as done without checking either. The new project now gets its own repository and site, after the SC signs in. Edit is unchanged: it reopens the project's own storefront.

### Fixed
- **A project card says Resetting or Republishing while that runs, and nothing under it.** A card started from the projects list kept its old dot and still read "Deployed" or "Published" during a reset; it now shows only the work in flight.
- **A reset no longer reports files AEM never serves as missing from the live site.** A storefront's `.hlxignore` lists files AEM keeps off the site, such as the B2B template's `_*.json` block models, and the reset's check that the live site runs the new code reported them as "did not reach the live site". The check now reads the storefront's own `.hlxignore` and leaves those files out.
- **The Data Installer screen's loading spinner sits centred under its tabs.** It used to cover the whole window and sit low.
- **The Demo Inspector loads on B2B storefronts again.** It was started from `scripts/delayed.js`, which Adobe's B2B template removed on 2026-07-30, so on storefronts built on it (Bodea among them) it never loaded. Adobe's template now delays that loading until cookie consent, which it declines by default, so Demo Builder no longer relies on it. The loader now sits in the storefront's `head.html` and starts the Inspector 3 seconds after the page's sections have loaded, as before. A storefront that still has the old loader in `delayed.js` (Tailspin) loses it once `head.html` has the new one, so the Inspector never starts twice. A copy someone edited by hand is left alone. All of this happens at the next reset or update to the tested boilerplate. (EDS-61)
- **A product or category page opened a second time no longer shows "Page Not Found".** When the browser or the CDN served a cached 404 for a page that had just been published, the page stayed on "Page Not Found" (seen on scratch-1028). It now reloads once past the cache. While the page is published the browser tab reads "Loading…", not "Page not found". Afterwards the address bar loses the `pdpRetry` parameter the reload added, and keeps any others, such as the product list's page and sort. (EDS-61)
- **B2B storefronts publish a missing product or category page on its first visit again.** Adobe's B2B template removed `scripts/delayed.js` on 2026-07-30, which is where Demo Builder put the script that does this, so storefronts built on it since (Bodea among them) showed the plain 404 page instead. The script now sits at the end of the storefront's `404.html`, which every template has. It runs as soon as the missing page loads, with no wait for cookie consent. A storefront that still has the old copy in `delayed.js` (Tailspin) loses it once `404.html` has the new one, so it never runs twice. Both happen at the next reset or update to the tested boilerplate. A repository without `delayed.js` is no longer refused as "not a storefront" when you pick it. (EDS-61)
- **Deleting a storefront project stops if its pages can't be taken off the live site.** When the delete could not unpublish the pages (an expired DA.live sign-in is the usual cause), it used to carry on and delete the content, the repository and the project, leaving the site live with nothing left to take it down by. Now it stops there, keeps everything, and says to sign in to DA.live again and try again. The agent's `delete_project` and `cleanup_dalive_site` stop the same way [EDS-65].
- **You are told when signing in to Adobe again signs you out of DA.live.** A forced Adobe sign-in (Switch IMS Org, "Sign in again", or the retry a sign-in falls back to) ends the DA.live sign-in too. Demo Builder now checks right after, and when DA.live was working before and is not now, says "Signing in to Adobe again also signed you out of DA.live." with a button to sign in to DA.live. An agent's `sign_in` gets it in its result [PL-84].
- **The DA.live sign-in status means "works now".** It asks Adobe whether the stored DA.live sign-in is still accepted, so the wizard, the sign-in check before a reset or setup, and `get_auth_status` no longer say signed in over a sign-in Adobe has cancelled. When Adobe cannot be reached, `get_auth_status` says `unknown` [EDS-68].
- **Deleting a storefront stops when AEM refuses the sign-in.** A refusal while listing or removing the published pages used to read as "could not tell", and the delete went on to remove the DA.live content and settings. Now it stops, keeps everything, and says to sign in to DA.live again and delete again [EDS-69].
- **Deleting a storefront's repository removes its code from aem.live too.** AEM kept serving a deleted storefront's code (its `scripts/aem.js` still answered). The delete now lists the repository's files first and removes each from aem.live after the repository goes. With no working DA.live sign-in to do that with, the repository is kept instead: "The repository was kept so its site code can still be removed. Sign in to DA.live and delete again." [EDS-67].
- **The B2B checkout's "Your Cart" heading and Edit link no longer read "undefined".** Adobe's B2B template ships those two labels in `placeholders/checkout.json`, and Demo Builder's one-row placeholder file replaced them at creation and reset. Creation and reset now keep the template's labels. A storefront made before this is repaired by its next reset, or by its next template or Adobe boilerplate update from Check for Updates or `apply_updates`, which puts the template's labels back in the same commit (the result says so). Only Demo Builder's own placeholder file is replaced: a label file you or a colleague wrote is never touched.
- **An older storefront says it needs a reset.** Some changes to how Demo Builder builds a storefront reach an existing one only when it is reset: the not-found page's import map, which lacked dropins the site loads, so a missing page crashed on start-up with a "Configuration Error" (measured on Tailspin: 4 entries where head.html has 18); the product-link addresses the publishing service writes; the checkout labels above; and images and fonts written as exact bytes. A storefront built before any of them now shows **Needs reset** on its project card and in the list view, in place of "Deployed" or "Published" (a status that says something is broken still comes first; the card's menu has Reset), on its dashboard's Reset tile and in Diagnostics: "Demo Builder has fixes this storefront doesn't have yet." A storefront that is current shows nothing. Creation and reset record when a storefront was built; a project made before this uses its creation date. Agents read it as `storefrontNeedsReset` in `get_project_status` and `needsReset` in `get_storefront_report`. Creation, reset and an update to Demo Builder's tested boilerplate still put the not-found page and product-link fixes into the code they build, which matters when a reset copies a colleague's repository that still has the old code.
- **A project's local storefront copy keeps up with GitHub after an update.** Every storefront project keeps a copy of its code on your machine, and that copy is where AI agents edit. Template, Adobe boilerplate and block library updates commit straight to GitHub, so the copy fell behind (Tailspin's was 11 commits behind). After an update now, the copy is brought up to date. Nothing on your machine is ever lost: a local change GitHub already has is dropped, and if the copy holds any change or commit GitHub does not have, it is left exactly as it is and the Debug Logs say why. (EDS-57)
- **A template update no longer stops on Adobe's CI files.** A storefront repository made from Adobe's B2B template has none of Adobe's GitHub workflow files (the template deletes them when the repository is made), so an Adobe change that edited one stopped the whole update on a file the storefront does not have. The change from the start of August to today's tested version edits 14 of them. Template updates now leave `.github` out. (EDS-56)
- **Check for Updates no longer offers to sync someone else's repository.** For a project built from a colleague's demo, the template repository is the colleague's, and when it was a fork behind its parent, Check for Updates offered to merge the parent's changes into it: a write to a repository the SC does not own (it failed without push access, and went through with it). The fork sync is now offered only for a repository the signed-in GitHub account administers (owner or admin). Push access alone, which a colleague can give a collaborator, is not enough. A fork of your own, including a copy made when adding a demo before September 14, is still offered. The same holds for `apply_updates`.
- **A DA.live sign-in with a nearly expired token is refused, not stored.** The bookmarklet can copy a token with only minutes left. Sign-in stored it and said "Signed in", but everything that uses the token needs at least five minutes left, so it was treated as expired at once and the "Your DA.live sign-in has expired" question came straight back, however many times you signed in. Sign-in now refuses such a token and says how long it had: "This DA.live token expires in 3 minutes, too soon to use. Reload da.live so it signs you in again, then run the bookmarklet for a fresh token."
- **A block library or the Demo Inspector SDK is offered as an update only when its files changed.** Check for Updates offered "1 commit behind" for any new commit in the library's repository, even one that changed only its tests or build setup, so every project with the library was offered an update that would change nothing. It now looks at which files the new commits changed: a library update needs a changed block or one of its three component files, an SDK update a changed SDK script. When GitHub does not list the files, the update is still offered.
- **Screens and agents stop taking each other's project.** A screen opened for one project now keeps acting on it: if another project becomes current, its Start, Stop, Deploy Mesh, Configure and other buttons still act on the project the screen shows. An agent that creates a project, or picks one with `set_current_project`, works on that project without switching yours, and your screens stay where they are. An agent still following your project is told, in its next answer, when you open a different one. (AI-15) If that next call would change something, it does not run: the agent is told which two projects are involved, and changes the new one only by asking again. (AI-76)
- **An agent's project delete follows your cleanup setting.** With `demoBuilder.cleanupBehavior` set to delete everything, the delete button removes the project's GitHub repository and DA.live site too, but an agent's `delete_project` removed only the local project unless it asked for each one. It now does what the button does; an agent can still keep either by saying so. The confirmation dialog no longer says cloud resources stay. (AI-71)
- **The wizard's Welcome screen no longer keeps updating itself on an Edge Delivery project.** It rewrote the storefront settings on every render, which triggered the next one, without end; every Edit of an Edge Delivery project opens there. It now writes them once.
- **Edit keeps a project's own DA.live org.** Opening the Storefront area replaced it with the org from your last DA.live sign-in, one value for every project, so an Edit of a project in another namespace could save the wrong one. That org now only fills an empty one; signing in again still sets it.
- **Edit keeps a project's repository when GitHub's list doesn't show it.** The list has only repositories you own or were added to, so one you reach through an organization's team was missing, and the wizard cleared it; an Edit then set up the storefront with no repository. In Edit it is kept; Import and Copy still check it.
- **Going Back in Edit no longer drops the project's Adobe project and workspace.** Going back to Welcome or Prerequisites cleared both, and nothing chose them again, so the Edit's Finish saved the project with no Adobe project. In Edit they are kept now; changing the Adobe org at sign-in still clears them.
- **The agent no longer says `promote_block_to_library` saves a block for reuse.** Its description and the generated `sync-changes` skill called it "push back to source library". It adds a block to this site's own DA.live block library (the Insert Block list); it does not save the block for other projects, and a reset removes it with the rest of the code. Existing projects get the corrected skill at their next start.
- **Removing a mesh the demo needs says so.** When a project's demo package needs the API Mesh (CitiSignal on headless, BuildRight), the Integrations screen's Remove confirmation now says "This demo needs the API Mesh. Without it, the storefront won't work.", and `remove_integration` says the same in its answer. Removing it is still allowed: it can be added again.
- **Removing the API Mesh points the storefront away from it.** Removing a mesh that was made with the project, from the Integrations screen, deleted the mesh but did not republish an Edge Delivery storefront, so the storefront kept calling the deleted mesh; it is republished now. On a headless project, adding or removing the mesh now rewrites the frontend's `.env` with the new address (or none); it used to keep the old one, and the add warned "EDS metadata missing".
- **Configure saves only what you changed.** Save used to send back every value Configure had loaded, so a Configure window opened before a change made elsewhere put the old value back: a store view an agent had set, a rename made from the dashboard, an authoring choice flipped elsewhere, or the settings of an integration removed in the meantime. Save now sends only the values you changed and lays them over the project as it is at that moment, and reopening Configure always starts from the project as it is now. A reopened Configure starts on the Project tab. (PL-76)
- **An agent's settings change now takes effect like one made in Configure.** `configure_project` and Configure's Save now apply settings the same way. When an agent changed the store scope or another setting, the storefront tile used to stay green while the live storefront kept the old values, and the project's `.env` files were not rewritten. Now the storefront is marked out of date (the answer says to republish, after redeploying the mesh when that changed too) and the `.env` files are rewritten. On a PaaS project, `configure_project` and `create_project` wrote the store codes under the names only SaaS reads, so the scope looked set and nothing used it; they now write the names each backend reads. (PL-76)
- **A running demo is asked to restart after every change that needs it.** Configure's "Restart the demo to apply changes" prompt had no Later button, and once closed it stayed quiet until the demo was next started, so later saves said only "saved" while the demo kept its old settings. It now has Later and is offered again on the next save that changes a setting. When the mesh also needs redeploying, the button is now "Redeploy and Restart" and does both; it used to say "restart" and only redeploy. (PL-76)
- **Republishing from Configure updates the live storefront, or says it did not.** It now asks for the DA.live sign-in the CDN publish needs, as the dashboard's Republish does. When the change reaches GitHub but not the live storefront, it says so instead of "republished successfully". (PL-76)
- **Save is no longer disabled by a password Configure already holds.** A required password stored in the keychain shows "Saved — type to replace" and no error, but Save stayed disabled with nothing on screen to say why. It now counts as filled in. (PL-76)
- **Edit no longer forgets what the project had.** Saving an Edit rebuilt the project from the wizard's choices and kept only the few records it listed by name. Everything else was deleted from the project, including two that mattered: each integration's Adobe workspace, so every Edit created new workspaces and left the old ones deployed and untracked, and the record of which AI files you changed, so every Edit overwrote your edits to them. Edit now keeps everything the project recorded except what the rebuild makes fresh (installed components, versions and statuses). (PL-75)
- **A storefront copied from a colleague's demo arrives whole.** Its cart, checkout, search and wishlist pages, its order, return and B2B customer pages, its sheets (metadata, redirects, the label sheets) and its enrichment pages used to be left behind: they were in no index or list the copy read. The copy now reads the storefront's own code for every page and sheet it loads and copies each one the source has. Sheets are written as real sheets and published, a placeholder label file is written only where the source has no sheet (one stood in front of the real sheet at the same address), and pages under `/enrichment/` are now published, so the enrichment block has something to show. After publishing, the storefront is checked for everything the copy carried, and anything the source serves that the storefront does not is named in the reset dialog, the wizard's completion card, the Debug Logs and the agent's result. Reset brings an existing project up to this. (EDS-40)
- **An ERP on "everything" keeps the products no other ERP claims.** With two ERPs, the ERP on everything is the catch-all: a product tagged `erp_owner` for another ERP goes there, and every untagged product stays with it. Adding an ERP by attribute (the default) therefore changes no other rule, and the SC tags only the products of each additional ERP. Before, "Add another ERP" narrowed the first ERP to its own attribute, which would have left every untagged product with no ERP (182 of 321 on one store), and the narrowing depended on a store read the Add button did not wait for, so a quick click left the first ERP on everything and the integration refused an order as claimed by both. Now the add dialog, the fill, Load demo data, the ownership pass and `set_erp_settings` all decide ownership the same way the integration routes orders (a product rule first, then the ERP on everything, then website rules); only a new ERP split by website narrows an ERP on everything, to the websites left over, and the extension reads the store for that itself. When two rules both claim the same products, the answer says how many and which ERPs: their orders are refused until one rule changes. (AB-72)
- **Removing an added ERP takes it off the integration's record.** The ERP integration's record kept listing an ERP after it was removed (Demo Builder ignored the entry, but an ERP added later under the same id would have read as connected before its add finished). Removal now drops it in the same save, and a project that already carries such an entry loses it the next time it is saved. (AB-70)
- **An update whose deploy failed is finished by the next Update.** Update fetches the new code into the integration's folder before it deploys. When that deploy failed (an Adobe outage, say), the folder already held the new code, so the next Update answered "The integration is already up to date." and deployed nothing while the old code kept running. Demo Builder now records the commit each successful deploy shipped, and Update and the update check compare the folder with that: the card keeps reading **Update needed** until the new code is live, and the next Update deploys it, saying "Deployed <commit>, which an earlier update fetched but did not deploy." Integrations deployed before this keep working as before; they start recording on their next deploy, and an update that moves one records the commit it moved from first, so a failed deploy is still retried. Agents get the same answer from `update_integration` and `check_integration_updates`. (AB-71)
- **A block you removed from the DA.live block list stays removed.** Installing or updating a block library used to put back an entry you had deleted from the storefront's `component-definition.json`, `component-filters.json` or `component-models.json` when its block folder was gone too. Demo Builder now records which entries it added; one it added before that is now missing is left out, and the update names it ("Left out 1 block entry removed by hand: promo (component-definition.json)."). The same goes for a block folder you deleted (its files and entries are not copied back) and for an HTML example you stripped from an entry: both are left out and named on the same line. Agents see the same line under `addon.leftOut` from `apply_updates`. Projects installed before this have no record of entries or examples yet, so their next update adds what is missing as before and starts recording; they already record their block folders, so a deleted folder stays deleted from their next update. Those three files, and `component-definition.json` when an agent promotes or removes a block, are now written back in their own indentation instead of two spaces. (EDS-36)
- **Import from file and Copy from existing choose the project's backend.** The Commerce → Backend cards opened with neither PaaS nor ACCS / SaaS chosen, though the file named one, so Connection and Business Structure read Not set until it was picked again. Edit already chose it; the three doors now seed the project's choices from one function. (PL-56d)
- **Reset and delete now remove a storefront's product pages.** Product pages are made on the fly (by pre-warming, and by a shopper's first visit) and are not in DA.live, so a reset left every product page of the old catalog live, and deleting a storefront left them too. Reset now removes them before it loads the current catalog's pages, so it ends with only those. Delete (the button, `delete_project`, and `cleanup_dalive_site` with a repository) removes them with the rest of the storefront. Demo Builder asks Helix which product pages the site has published, so pages a shopper's visit made are found too. Only generated product pages are removed: the product template and any page authored in DA.live are left alone. If another project on this machine publishes to the same GitHub repository, nothing is removed and the result names it. If Helix removes the live copies but keeps the preview copies, or the pages cannot be listed, the result says so and is not reported as clean. Agents see the outcome as `productPages`. Not yet checked against a live storefront. (EDS-26)
- **Product images from AEM Assets load on the storefront again.** "Product Images from AEM Assets" has defaulted to Enabled since March, and Configure and the storefront's `.env` both said so, but the storefront's published `config.json` used only a value you had saved yourself. Every project that kept the default therefore published `commerce-assets-enabled: false`. The storefront then requested AEM images with Commerce-style resize options, AEM rejected every request (HTTP 400), and products showed broken images. `config.json` now falls back to the same default. Existing storefronts pick it up on their next Republish.
- **Projects an agent creates get the same defaults as the wizard.** The wizard fills in every setting that has a default — the brand's store codes, "Product Images from AEM Assets", the catalog endpoint — but only on its own screens, so a project made with `create_project` or `create_project_from_file` was saved without them. Project creation now fills the same defaults itself, by the same rule, for every path. Only settings that were never given a value are filled; one you cleared stays cleared.
- **Product pages open for every product, including ones whose SKU has an underscore.** Product addresses wrote the underscore in a coded form, and the publishing service quietly turns underscores into hyphens, so those pages went live at an address no link pointed to and shoppers saw "Page Not Found" (10 of 49 products on one storefront). Addresses are now written the way the publishing service writes them, and each product page carries its exact SKU inside the page, the way Adobe's own product-page tool does. Old links still reach the product. Existing storefronts get direct links after a storefront reset. ([ADR-024](architecture/adr/024-pdp-sku-in-the-page.md))

- **The agent's `republish` does what the dashboard's Republish does.** It republished the storefront's settings file alone, while the button publishes the settings, the code and every page; an agent reached the button's job only through `sync_content`. `republish` now runs the button's own publish and answers as the button does. (EDS-63)
- **Reset and creation check that the live site runs the new code.** AEM publishes a storefront's code from its own copy of the repository, which can lag the last few commits, so a reset could finish with the site on the old code while the card said the storefront was current (Tailspin, 2026-10-23: its not-found page, product links and smart-404 code). Both now compare the live site with the repository after the content copy, publish again any file that differs, and, if one still does not arrive, say so and keep the storefront marked **Needs reset**.
- **A reset says when it could not publish some pages.** "13 category pages couldn't be published; republish the storefront to try again" reached only the Debug Logs. A page step that leaves something undone is now a warning on the reset's last view, its notification and the agent's `caveats`; what the page steps did otherwise ("Removed 49 product pages") is a note on the last view. An agent's reset also now hears when the site configuration was not written or the mesh not redeployed, and a reset whose mesh redeploy fails still says when the site configuration was not written.
- **A Demo Builder fix that wraps the code it fixes is never applied twice.** A fix that adds a guard around the original lines keeps those lines, so applying it to code that already had it wrote the guard a second time. It is now recognised as already applied.
- **A reset no longer reports a colleague's empty `/metadata` and `/redirects` pages as missing.** The publish skips those names on purpose; the missing-pages check now does too.
- **Signing in to Adobe gives you the link and time to use it.** When no browser opened, the sign-in link was thrown away; it now appears as an "Open sign-in page" button. A sign-in waits 5 minutes rather than 1, Cancel stops it, and a sign-in that times out no longer keeps running in the background (nor does any other command that times out or is cancelled). With a progress window open, the sign-in is a step in that window instead of a notification on top of it.
- **The progress window's questions say what they ask.** Each question has its own heading ("Sign in to Adobe", "Resolve the conflicts", "Stop the demo to update it?") instead of "Waiting for you", a question offering its own Cancel no longer shows two, and the window names the project as you named it ("Resetting Tailspin", not "tailspin"). "Adobe I/O" is now "Adobe" in the sign-in messages.

### Removed
- **The Storefront Report.** Its dashboard tile, its window and the **Demo Builder: Storefront Report** command are removed. What it said is in Diagnostics (where the storefront comes from, what it is built on, what Demo Builder wrote, links to pages that don't exist), and agents still get it from `get_storefront_report`. Where the copied content has links to missing pages, the "Project Created" screen says how many in one line, and a reset's last view names each with the page it is on; `reset_project` answers them as `brokenLinks`. Needs reset stays on the Reset tile, and Adobe updates on Check for Updates. (EDS-64)
- **The agent tool `sync_content`.** Its job, publishing the whole storefront, is now `republish`'s, which matches the dashboard button's name. (EDS-63)
- **The `demoBuilder.appBuilderComponents.custom` setting.** It promised that GitHub repos listed there would appear in the integration catalog, but nothing ever read it, so filling it in did nothing. Adding a custom integration from a GitHub URL in the Add Integration modal still works for each project; remembering those repos for future projects is tracked as AB-68.
- **The `includeSecrets` option on `export_project_settings`, and the `includesSecrets` line in the exported file.** There is no way to ask for credentials in an export, so there is nothing for the file to claim about them. Older files that carry the line still import.

## [1.0.0-beta.151] - 2026-10-27

A hotfix on beta.150, whose Data Installer fix did not reach most people.

### Fixed
- **Datapacks load from the Data Installer, every time.** beta.150 named your Adobe organization from a short-lived memory that is empty after a reload or a fresh sign-in, so the service often refused the request ("missing x-gw-ims-org-id header"). Demo Builder now reads the organization that runs the service from its address, finds it among your own Adobe organizations, and names that one. If your Adobe account is not in that organization, the Datapacks step says so plainly.

## [1.0.0-beta.150] - 2026-10-27

A hotfix on beta.149: datapacks work again now that the Data Installer service has moved, and the dashboard's Adobe sign-in opens the browser again.

**After updating:** the Data Installer's old address no longer answers. Set `demoBuilder.dataInstaller.apiBaseUrl` (VS Code Settings, search "Data Installer") to the service's new address, which you can get from the Demo Builder team, then reload the window.

### Fixed
- **Datapacks load from the moved Data Installer service.** Its new deployment checks every request at Adobe's gateway, which wants your Adobe organization named alongside your sign-in. Demo Builder now sends it, so the Datapacks step and the Data Installer screen list the catalog again instead of a sign-in error.
- **A sign-in the Data Installer refuses no longer asks you to sign in.** You were already signed in, so signing in again changed nothing. The step now says "The Data Installer didn't accept your sign-in", shows the service's own words, and points at the address setting.
- **Every Datapacks failure says you can go on without one.** When the catalog cannot load, the step now always says "You can create this project without a datapack." Continue always worked; nothing on screen said so.
- **"Sign in to check" on the project dashboard opens the browser.** When Adobe had rejected your saved sign-in before its expiry, the link reused it: no browser, and the IMS Org badge stayed on "Not Checked". It now always asks for a fresh sign-in.

## [1.0.0-beta.149] - 2026-09-30

One thing, released on its own so a colleague can use it this week: letting
someone read your storefront's authored content on DA.live from inside Demo Builder.

### Added
- **Let a colleague read your storefront's content.** "Add a demo someone shared" copies a storefront from the public CDN, so it sees only what was published — never the block library under `.da/`, never an unpublished page. Read access to the authored site is what unlocks those, and DA.live had no in-app way to grant it. "Manage Site Access" now manages two things: who administers the site's configuration (as before) and who may **read its authored content** on DA.live — one row in your org's permissions sheet, added or removed from the same list, and verified by re-reading. When no project is open, the command asks for the DA.live organization and site, so the person sharing need not have built the storefront with Demo Builder. An org whose permissions sheet is empty first gets your own write rows, so a grant can never lock you out. Agents get `get_content_access` and `set_content_reader` (confirm-gated). Read-only: the reader's project copies into their own site and never writes to yours.

## [1.0.0-beta.148] - 2026-09-23

Demos become shareable: a storefront a colleague built can be added to your own
Welcome step and turned into a project, and one of yours can be handed to them as
a link or a file.

### Added
- **Add a demo someone shared.** A new card on the wizard's Welcome step takes a colleague's storefront — by link to their repository, or as a zip — reads it to see what it is, and offers it alongside the shipped brands. Creating a project from it works exactly like picking a brand: the same three store codes are prefilled, the same steps follow. Once added it can be reset, updated, repointed at a different repository, or forgotten, and an agent can do all of that too.
- **Save your storefront as a demo package.** In the dashboard's Export dialog, "Storefront as demo package" writes a description file into your own storefront repository and puts the card on your own Add a demo list, so you can reuse it without pasting your own link. The link is how a colleague gets the same card. Removing the package takes the card away and leaves the repository alone.
- **A long integration operation shows its progress in a modal**, naming the step it is on and roughly how long that step takes. "Run in background" hands it to a notification with the same title, so it stays visible once you look away. Every step is written to the Debug Logs with its duration.
- **Rename an Adobe I/O project** from the project picker, or with the `rename_adobe_project` agent tool.
- **Sign in to GitHub from the command palette.** GitHub auth is VS Code's and was adopted silently, which left no way in when the stored token went stale — a colleague's public demo refused to import for exactly that reason.
- **`delete_adobe_workspace` for agents**, which closes the last gap where something could be created and not removed.

### Changed
- **The "Custom (B2B + B2C)" demo is now "Starter (B2B + B2C)".** Same boilerplate, same B2B features; the old name read as build-it-yourself beside the coming "Add a demo" card. Existing projects built on it keep working.
- **The CitiSignal headless storefront builds from its `main` branch.** Its source repository now uses `main` like every other storefront source; `master` stays in place at the same commit, so earlier versions of the extension keep working until it is removed.

### Fixed
- **An update is no longer refused because of a file the extension itself rewrote.** Deploying a plain App Builder app — the ERP that comes with the ERP integration — rewrites its `app.config.yaml` to keep its Runtime packages apart, which re-saves the file and drops its comments. The next update then reported "The integration folder has changes of its own (app.config.yaml)" and stopped, blaming an edit nobody made. That file now counts as the extension's, like `package-lock.json`: it is put back before the update and written again by the deploy that follows.
- **The Adobe API list stops making you wait.** It now loads when the dashboard opens, survives a window reload, retries itself when Adobe is slow instead of leaving the dialog empty, and never blocks once it is loaded. `list_console_apis` can also be scoped to a single integration.
- **Two Adobe sign-ins can no longer run at once**, and whether one worked is judged by whether you end up signed in rather than by what the CLI printed.
- **Removing an integration really undeploys it**, and says so plainly when it cannot tell. The remove dialog names the card and says what will happen before you confirm.
- **A failed App Builder deploy keeps Adobe's whole error** and writes the CLI's own output to the Debug Logs, instead of a one-line summary that dropped the reason.
- **A colleague's PUBLIC demo can be read without a credential**, and when it genuinely fails the message says what failed rather than blaming your sign-in.
- **A failed agent tool call reports that it failed.** Some returned a result that read as success.
- **A new storefront repository no longer mails a failed "Build workflow run" for every push.** A storefront carries its author's GitHub workflows, and setup and reset push a commit per file, so each push ran them in the new repository and each run failed. Demo Builder now turns GitHub Actions off on every repository it creates, before pushing anything; the workflow files stay, and the SC can turn Actions back on in the repository's settings. Repositories created before this keep Actions on.
- **A failed template update says which step failed, in plain words.** It used to hand over git's own output, such as `Failed to push: remote: error: GH006: Protected branch update failed`. It now names the step ("Could not push the update to GitHub.") and points to the Debug Logs, which still hold git's output. Resetting an existing repository in the project wizard now runs the same reset as Check for Updates, so it reports failures the same way; its separate copy was removed.
- **A template update no longer overwrites your edits when the merge conflicts.** Updating a storefront from its template used to fall back to a full reset whenever the merge hit a conflict, replacing exactly the files you had changed and telling you afterwards. It now stops, names the conflicting files, and leaves the storefront untouched. Check Updates offers "Reset to template" as a separate choice in that dialog; the `apply_updates` agent tool resets only when called with `resetTemplateOnConflict:true`. Updates also work now for storefronts whose repository does not share history with its template, such as one GitHub generated from the template: the update used to report success, change nothing, and offer itself again forever. It now applies what the template changed since the version the storefront last recorded. A storefront with no recorded version is asked to reset to its template once, so updates have a starting point.
- **"Check for Updates" no longer offers a reset storefront updates it already has.** A reset rebuilt the repository from a newer revision of the template but kept the commit recorded at creation, so the update check compared against a commit the repository no longer matched. Reset now records the exact template commit it rebuilt from — the verified last-known-good for thin-layer storefronts, the template's latest commit otherwise — and a failed reset leaves the record alone. Storefronts reset before this keep the old record until their next reset.
- **Resetting a storefront no longer corrupts its images, fonts and favicon.** Reset rebuilt the repository from an archive of the template but read every file as text, so binary files were written back garbled and scripts lost their executable bit. Binary files now go up as exact bytes and every file keeps its mode. The same code pins a new thin-layer storefront at creation, which is fixed too. Repositories reset before this still hold the corrupted files until their next reset.
- **The home Chat no longer pushes agent edits into a shared repository.** Its automatic commit-and-push ran in any git clone under the projects folder that had a remote. A headless storefront, an API Mesh or an App Builder app is a clone of its source, so an agent's edit there was committed and pushed to that source (`skukla/citisignal-nextjs`, or a colleague's repository) with no confirmation, wherever the SC had write access. It now pushes only a project's own Edge Delivery storefront repository, as its manifest records it. The fix reaches existing installs the next time the extension starts.
- **Updating a component no longer deletes most of its files.** Unpacking a release moved the files out of the archive's wrapper folder and then deleted every folder, not only the wrapper, along with every dotfile. A headless storefront or API Mesh kept `package.json` and lost `app/`, `src/` and `.gitignore`, and the update still reported success.

## [1.0.0-beta.147] - 2026-09-23

### Fixed
- **The extension package is small again.** beta.146 shipped at 41.2 MB against beta.145's 7.7 MB: the release-cut sweep copies the whole repository into a sandbox to mutate it, and the packaging step minutes later swept that copy into the VSIX — 8,836 files that are not the extension. The sandbox directory is now excluded from packaging.
- **"You hold no admin role on this site" now tells you how to fix it yourself.** Every message about this refusal used to point at AEM's setup page, which can only grant anything when AEM Code Sync opens it during a GitHub App install — opened from Demo Builder it could not load the site or add anyone. That link is gone, and in its place is a fix you can do: set your Adobe address as your primary email on GitHub, uninstall the AEM Code Sync app completely, then install it again and re-grant every repository. Removing and re-adding a single repository reports the same success and does **not** grant the role, which is what made this look unfixable. The instruction is identical on all four screens that report the refusal, and Manage Site Access now opens the GitHub page where the app is uninstalled. An agent whose repair is refused gets the same hand-off.
- **Manage Site Access warns when your GitHub primary email would send the role to the wrong address.** The role goes to whichever address is primary when AEM Code Sync is installed, so reinstalling with the wrong one grants it to the wrong one. When your primary email is not the address Demo Builder signs in to Adobe with, it says so — before the reinstall, not after — and offers the GitHub page where you change it.

## [1.0.0-beta.146] - 2026-09-10

The styling layer is the headline: the CSS reset and every design token had not been
shipping since April, and a large share of the stylesheets were rules nothing
referenced. Both are fixed, and the whole cascade is now declared and enforced.

### Fixed
- **Design tokens and the CSS reset ship again.** They silently stopped reaching the webview bundles in April; every surface now gets the reset and the full token set it was written against.
- **The cascade order was backwards** — the reset sat above vendor styles instead of below them, so Spectrum's own rules lost arguments they should have won.
- **Dashboard tile labels no longer break mid-word.** "Republish", "Integrations" and "Datapacks" were splitting across lines: Spectrum's button-label padding was eating 19px of a 96px tile.
- **The API Mesh drawer uses one label scale.** The Commerce scope sub-labels (Website / Store / Store view) were a size smaller than every other label beside them.
- **Reset does the same thing from both doors** — resetting an EDS project from the dashboard did less than from the projects list.
- **"No skills yet" no longer prints above a full list of skills.**
- **The wizard's Connection view no longer crashes** when handed a hand-built context.
- **A background token check can no longer open a browser window** on its own.
- **A component update that rolled back cleanly no longer reports "rollback failed".**
- **A stored `false` or `0` is no longer read as blank** and overwritten by its default.
- **`deactivate()` runs its cleanup** — it was throwing past every guard it was meant to reach.
- **A DA.live token that states no expiry is refused on every path.**
- **An unknown content-patch ID is reported** instead of passing silently when it matches no page.
- **The integrations tile ranks every mesh state** it can be handed.
- **The sidebar handshake gets the same time budget the other seven panels get.**
- **Prerequisite and component lookups are cached per session**, not rebuilt on every message.

### Added
- **"Sign in to GitHub" in the command palette.** GitHub sign-in is VS Code's, and Demo Builder adopted it silently, so the only way to fix a stale one was the project wizard's Storefront step. Now `Demo Builder: Sign in to GitHub` signs in from anywhere: it says who you are already signed in as and offers to sign in again, and when the stored token is one GitHub no longer accepts it goes straight to a fresh sign-in. Adobe and DA.live already had theirs.
- **Eventing.** I/O Events provider lifecycle — create, list and delete, scoped to the project — with a new Eventing section on the dashboard.
- **App Builder removal verifies the Runtime namespace** afterwards, so a removal that left code deployed is reported rather than claimed as success.
- **Adobe org-services fetch retries once** on a fast failure.
- **Token-first theming guidance** in the AI skills: a theme is a bounded set of token choices, not a free-form edit.

### Changed
- **The VSIX is dramatically smaller** — it was shipping 144MB of mutation-testing reports (775 files, now 67); a separate packaging fix stopped another 329MB of developer tooling going out with it.
- **Agent-facing MCP tools answer instead of erroring** when a credential is missing, and `check_mesh` / `delete_mesh` no longer block on a notification an agent cannot click. Unattended teardown works, with standing consent honoured ahead of the chat prompt.
- **`get_auth_status` reporting GitHub `false` no longer reads as signed out** — VS Code owns GitHub auth and the extension adopts it on demand.

### Internal
Of 1,620 commits, 774 are tests, 367 documentation and 172 refactors. The CSS work sits on a new architecture (ADR-017 §7, ADR-018): every rule lives in a declared cascade layer, a stylesheet lives with the feature that owns it, and both are held by shrink-only ratchets. Several hundred dead rules and selectors were deleted.

## [1.0.0-beta.145] - 2026-08-28

### Added
- **Commerce Integration Starter Kit, end to end.** "Build Custom" now offers Adobe's Commerce Integration Starter Kit as a starting point beside the blank app. Deploying it does the whole job automatically: workspace credentials are created and injected, the required Adobe APIs are subscribed, the app is installed into your configured Commerce instance and associated with it — with automatic retries for the platform's own race conditions. Removing the integration now uninstalls it from Commerce first, so event registrations and configuration don't pile up as residue.
- **Install state you can see and act on.** An App Management integration's drawer shows whether it's installed into Commerce, with an "Install into Commerce" retry that doesn't redeploy, and an "Open Commerce Admin" link. Agents get the same powers (`get_integration_install_status`, `install_integration`).
- **Name your integrations.** Every integration — pre-built or custom — takes an optional display name at pick time; naming is a convenience, never a requirement.
- **Sign in to Adobe / Sign in to DA.live** from the Command Palette.
- **The agent activity record.** A new "Demo Builder: Agent Activity" output channel shows one plain line per agent action as it happens; the record is kept per session (last 10) and agents can answer "what did you do?" via `get_agent_trace`. Every agent call carries a short tag (`#47`) stamped on its Debug Logs lines, so a failing call filters straight to exactly its own log story. Argument values are never recorded or written to disk.
- **Sessions act on the project they sit in.** A chat opened inside a project directory operates on that project — and can never hijack the dashboard's selected project. The home chat is unchanged.
- **Agents can query Commerce directly** (`run_commerce_query`, `get_commerce_endpoints`) instead of assembling curl commands.
- **Claude Code disk-footprint report** in Diagnostics: how much disk the AI tooling's own data uses, stated plainly, with no cleanup button.

### Fixed
- **Generated agent skills actually register now.** They were written in a file layout Claude Code never recognizes, so agents could only read them as plain files; existing projects are migrated automatically.
- **No more surprise Adobe sign-in prompts.** An expired session refreshes silently in the background where possible; when a prompt is genuinely needed, it says so and times out cleanly instead of hanging the operation.
- **Notifications behave.** One notification per operation, single-line messages, no stuck "Checking requirements…" cards.
- **Mixed-Node projects pass prerequisites consistently.** A stack whose components use different Node versions no longer passes the check screen and then blocks on Continue over a version nothing required.
- **Out-of-date Adobe CLI heals in place.** A deploy that fails on a stale CLI offers a one-click update-and-retry inside the same operation.
- A deleted Adobe Console project now produces a diagnosis instead of a bare 404; settings lookups accept the key names a person would type; derived Adobe entity names respect Console's length limit.

### Changed
- **Config-value changes route through the structured configuration tool** for agents (it validates, refuses secrets by design, and marks dependent components stale); the raw file-write tool remains for whole-file work and says so.
- **The AI measurement battery reached full coverage**: every promised skill is proven to load (34/34), safe write-tools run against a disposable scratch project, and the whole sweep is one command at release cuts. Every deliberately-unexercised tool now carries a written reason.
- Internal quality held by ratchet: two full deduplication sweeps this cycle, zero import cycles, duplication at its recorded floor.

### Removed

- **`get_block_source` — the first tool deleted on measured evidence.** It read
  a local block's files with an index/detail split and size caps; a local agent
  does the same job with `ls` and `Read`, with fewer limits. Zero calls in the
  recorded corpus, zero non-MCP callers, and it lost its one battery audition to
  `ls` with a good answer. The two tools whose error messages routed agents to
  it now point at the storefront checkout. (`get_block_authoring_shape` is
  unrelated and stays — registry knowledge, not file reading.)

### Fixed

- **`get_component_config` masks secrets, which is now its whole point.** It
  returned `.env` files and manifests VERBATIM — the same transcript leak
  `stripManifestSecrets` exists to prevent, one tool over. Secret values are now
  masked (keys stay visible), manifests go through the same strip `get_project`
  uses, and a manifest that fails to parse is refused rather than returned raw.
  The description says why an agent should prefer it over reading `.env`
  natively: credentials never enter the transcript.

### Fixed

- **Storefronts no longer carry seven skills for a job they are not doing
  (`AI_CONTEXT_VERSION` 25 → 26).** One predicate gated both the MCP server and
  the skill set. It is right for the server — an EDS storefront really does call
  `search-commerce-docs` — and wrong for the skills: Adobe ships one skill set
  per project template, and the integration starter kit's set teaches an agent
  to build back-office App Builder integrations. Its architect skill opens *"You
  are an Expert Adobe Commerce Solutions Architect specializing in ... the Adobe
  Commerce Integration Starter Kit"*, which is a false statement about a
  storefront with no App Builder app anywhere. Every EDS project received it.
  The skills now follow `projectBuildsAppBuilderApps` — a mesh or an attached
  App Builder component — while the MCP server keeps the wider gate it needs.
  Projects that already received the bundle are reconciled on the next
  activation sweep: removal goes file by file through the ADR-013 seam, so a
  skill you have edited is kept and reported rather than deleted.
- **Attaching or removing an integration now re-derives the skill set.** Which
  skills a project gets follows what it builds, so composition changing is
  exactly when that answer changes — and nothing re-asked it. The activation
  sweep rewrites content only when `AI_CONTEXT_VERSION` moves, and the freshness
  badge fires only when a PACKAGE is missing, which adding an integration to a
  storefront never produces (`commerce-extensibility` was already installed for
  the storefront). So an integration arrived with none of the skills written for
  building one. The inverse was broken for longer: removing the last App Builder
  component left its skills behind forever. Best-effort — a deploy that landed is
  never reported as failed because a markdown file could not be rewritten.

### Removed

- **The prompt-evaluation surface moved to `feature/prompt-workbench`.** The
  Prompt Workbench, the agent trace view, the `evaluate_prompt` MCP tool and the
  `Simulate a Prompt (Quick)` / `Prompt Workbench` / `Show What The Agent Just
  Did` commands are off `develop` pending a decision on whether to keep them
  (backlog `AI-3b`). 33 files and ~6,400 lines; nobody had opened the panel since
  it shipped, and unfinished work should not sit in the mainline switched off.
  Also removes ten types it left orphaned, the `evaluationHistory` field on
  project state (nothing wrote it), and the short-lived
  `demoBuilder.ai.enableEvaluationTools` setting, which existed only to hide the
  commands and has nothing left to hide.
- **The agent dry run went too** (`demoBuilder.ai.dryRun`, `Toggle Agent Dry
  Run`). It was kept in the first pass for not depending on the workbench, which
  is not a reason to keep something — being used is, and it was not. It defaulted
  OFF so it protected nobody unless switched on, and its status bar item showed
  unconditionally, giving every user a permanent "Dry run off" indicator for a
  mode nobody had turned on.
- **What stayed:** the **consent dialog** for destructive agent operations
  (`demoBuilder.ai.requireAgentConsent`), which defaults ON and is therefore
  doing work for every user right now. The tool-trace recorder also stays wired:
  nothing reads it today, and it is what `AI-2` needs.

### Fixed

- **The six storefront skills have never installed, silently
  (`AI_CONTEXT_VERSION` 24 → 25).** `aem-block-developer`, `aem-content-modeler`,
  `aem-dropin-developer`, `aem-project-manager`, `aem-researcher` and
  `aem-tester` were declared on the EDS storefront component via
  `aiSkillBundle`, which resolved the bundle inside the **storefront checkout** —
  a directory that has never contained a `skills/` folder, because the storefront
  IS `@adobe/aem-boilerplate-commerce`. The copy hit ENOENT and skipped by
  design, so every project ever created shipped without them and nothing
  reported it. Adobe ships all of its starter-kit bundles inside the one
  `@adobe-commerce/commerce-extensibility-tools` package we already install, so
  the bundle now reads from the isolated `.demo-builder-mcp/` tools dir like the
  `integration-starter-kit` bundle beside it. The dead `aiSkillBundle` config
  field, its type, and its lookup helper are removed rather than left pointing at
  a path that cannot work. Existing projects pick the skills up on the next
  activation sweep. The suites passed throughout: the fixture named the
  storefront path and the `readdir` mock answered whatever it was handed, so the
  new test asserts the source path itself.

### Added

- **The Prompt Workbench has a door.** The extension contributes no menus for
  `showEvaluationWorkbench` / `showAgentTrace`, so the panel was reachable only
  by typing a command name. The sidebar's Prompts tile becomes a menu —
  **Pick a prompt** / **Prompt workbench** — following the Chat tile's
  precedent, and a saved prompt's kebab gains **Open in workbench** beside its
  launch. A third flat tile was measured and rejected: by the sidebar's own
  derivation a seventh tile needs 596px against a 600px wrap breakpoint, and the
  earlier third-tile attempt was withdrawn for exactly this.
- **The bundle now ANNOUNCES that tool (`AI_CONTEXT_VERSION` 22 → 23).** A
  "Querying Commerce" section in the generated `AGENTS.md` names
  `get_commerce_endpoints` and warns that a Catalog Service query with the wrong
  store scope returns an EMPTY result and no error — the "why is phones empty?"
  failure, against a catalog that was not empty. The same survey is why: agents
  called 20 of 104 tools, overwhelmingly the ones the bundle NAMES, so a tool
  nobody is told about is a tool nobody calls. It points at the TOOL rather than
  baking values in — the endpoint, the mesh and the scope all change between
  regenerations, and a confidently stale endpoint is worse than none. Existing
  projects pick it up on the next activation sweep.
- **`get_commerce_endpoints` — the Commerce connection facts, as a tool.** Where
  to send a query and what to send with it: the backend's GraphQL endpoint,
  Catalog Service, the deployed mesh, the `Magento-*` headers and the store scope
  they select. A survey of 48 sessions run inside demo projects found 77% of tool
  calls answering four orientation questions while the one long session of real
  Commerce work issued **28 hand-assembled `curl`s** — nothing on a 104-tool
  surface answered "what is this project's GraphQL endpoint". Headers come from
  `generateHeaders`, the same function that writes the storefront's `config.json`,
  so an agent and the site it is debugging cannot query two different stores.
  Reports the mesh and the direct endpoint separately, plus which one the
  storefront uses. Returns nothing the registry marks `secret: true`, asserted by
  a test.
- **The agent's own reply.** The run's JSON carries a `result` string beside the
  cost fields and it was being discarded. Capturing it is what turns the panel
  from a log of tool calls into a conversation. Left out of the agent-facing
  summary deliberately — unbounded prose against a bounded response.

### Changed

- **The workbench reads like a chat, not a log.** It rendered the trace as a
  numbered list of RAW TOOL NAMES (`1. get_current_project — 5ms`) while
  `toolNarration.ts` held 103 authored plain-English phrases for those exact
  tools and neither view imported it. Now: a "You" turn, phase bands in the
  tool's own words, a "Claude" reply, and the numbers once at the end. A phase is
  a run of consecutive calls to ONE tool — the strictest rule, chosen so the
  label is never wrong about what it contains — and a band says failed or
  simulated **without being opened**. Tool names and argument names survive one
  level down, for the reader who asks. Both views share the renderer
  (`Transcript.tsx` over the pure `transcriptPhases.ts`) so they cannot drift.
- **The composer moved to the bottom**, one box, and the panel's saved-prompt
  Picker was deleted. It duplicated the Prompt Library's whole job. Each surface
  does one thing: the library PICKS, the terminal RUNS, the workbench MEASURES.
- **"Try it out" is gone from the product.** The action is **Simulate**, which is
  the word every blocked step already used ("simulated — nothing changed") and
  which pairs against the one control that does not: "Run this for real in the
  chat". The command palette entry is now **Demo Builder: Prompt Workbench**.

### Fixed

- **Two stale layout claims in the sidebar.** `utilities.css` and
  `sidebar/CLAUDE.md` both still derived the tile-wrap threshold from a
  `padding-top: 80px` that was replaced by centring long ago, quoting 572px where
  the current layout measures 524px. Found while checking whether a seventh tile
  fits; the answer depended on the number being right.

## [1.0.0-beta.144] - 2026-08-25

### Added

- **Live narration of agent work in the chat.** Every non-read MCP tool announces
  itself and streams its phases as it runs, attributed to this server
  (`Demo Builder · Extracting configuration…`). The phase strings already existed
  and reached only the VS Code notification; `core/utils/agentPhaseChannel`
  (AsyncLocalStorage, same shape as `withOrgContext`) carries them without
  threading a reporter through ~60 handler signatures. Verified before building:
  Claude Code supplies a `progressToken` and its terminal renders the `message`
  field live.

### Changed

- **The consent dialog fires on the OPERATION, not the agent's assertion.**
  Keying on `confirm: true` alone put a modal on `open_url` while
  `remove_integration` and `reset_datapack` raised nothing. Membership now lives
  in `agentAlertCopy`, so a dialog with no authored words is not expressible.
  Seven tools stopped prompting; `remove_block_from_library` and others started.
- **Consent copy is AUTHORED, never derived.** Four passes at transforming the
  agent-facing description (first sentence, asides stripped, keys relabelled,
  acronyms fixed) each produced text a producer should not have been shown. Full
  rationale and the five alert surfaces: `docs/systems/agent-alerts.md`.
- **`start_demo` / `stop_demo` / `restart_demo` refuse on EDS projects** with a
  reason and a redirect. The dashboard had always hidden the control; the MCP
  surface offered it to every project and reported a no-op as success.

### Fixed

- **Write tools reject unknown arguments.** Only `configure_project` used zod
  `.strict()`; every other tool passed a raw shape, which the MCP SDK STRIPS — so
  `{scope, stroeScope}` reached the handler as `{scope}` and answered "ok".
  Applied at the one registration seam. `confirm`/`confirmName` are always
  tolerated so the consent affordance cannot be rejected.
- **`get_site_access`, `set_site_admin`, `repair_site_configuration` refuse
  non-EDS projects**, matching `storefrontTools`, which already did.


## [1.0.0-beta.143] - 2026-08-24

### Added

- **New Chat — the only way off a resumed conversation.** The AI zone's Chat tile
  is a `MenuTrigger` offering **Continue chat** / **New chat**; also
  `demoBuilder.newAiChat` in the palette. Every launch previously passed
  `claude --continue` (true as soon as the projects root holds one transcript),
  and a resumed conversation never re-reads `AGENTS.md` — so it kept whatever
  generated guidance it was born with, however many `AI_CONTEXT_VERSION` bumps
  ago. New Chat disposes the live terminal and spawns a replacement in the same
  editor group without `--continue`; the old conversation stays reachable via
  `claude --resume`.

### Changed

- **The re-home preamble states the active project instead of ordering a lookup.**
  It carried the same self-inflicted `get_current_project` instruction as
  `AGENTS.md`, on the path that actually runs. Rebuilt from the pointer on every
  launch, so it has no staleness window. Verified end to end in a real New Chat
  conversation: the agent opened with "Working on bodea…" before any tool call,
  then routed `ToolSearch → get_project` — against `ToolSearch →
  get_current_project → get_project_urls` for the same shape beforehand.
- **Sidebar layout.** Tiles wrap 2-up below 600px of panel height (stacked, six
  tiles need ~524px and Logs was clipped at zoom; wrapped, ~308px); content is
  centred via `justify-content: safe center` rather than a hardcoded 80px offset;
  `.sidebar-provider` owns its height instead of `min-height: 100vh`, which
  painted the background for exactly one viewport.
- **Documentation fixes with teeth.** `.rptc/CLAUDE.md` documented the jest
  redirect order that leaves the results file EMPTY (`2>&1 > file`), so a
  `grep -c FAIL` on it returns a clean-looking zero — 4 of 6 measured sessions
  copied it. Corrected, and `rules/11-jest-redirect.rule` now blocks the form.
  `docs/architecture/error-handling.md` named a component deleted in `44f74d2d7`.

## [1.0.0-beta.142] - 2026-08-24

### Added

- **PreToolUse `aio`-global guard in the generated bundle.** App Builder-adjacent
  projects ship a hook blocking the Commerce extensibility MCP's
  `aio-configure-global` / `aio-app-use` / `aio-where`. Those read and write the
  `aio` CLI's process-global org selection, which the extension deliberately
  stopped using in favour of per-operation `withOrgContext` targeting; one
  unwrapped write once deployed a mesh into a deleted project for two days.
  Enforced rather than advised, because we install the tool that causes it.
  `AI_CONTEXT_VERSION` 21.

### Changed

- **The home Chat is told which project is active instead of asking.** The
  generated instructions ordered an agent to call `get_current_project` before
  any project task, and it obeyed on nearly every run — a full model turn spent
  learning something the extension already knew. The active project is now stated
  at chat launch, in both the home `AGENTS.md` (read by cold starts) and the
  re-home preamble (read by resumed conversations, which is almost all of them).
  Resolved fresh on every launch, so it cannot go stale across a project switch;
  with no project selected the original "ask first" wording is kept.
  Measured A/B against a live server: the lookup occurred in 3 of 5 control runs
  and 0 of 5 after, zero errors either arm. `AI_CONTEXT_VERSION` 22.

## [1.0.0-beta.141] - 2026-08-24

### Changed

- **Manifest write-back migration (phase 1).** Project manifests carrying
  legacy formats are rewritten to the current format once at startup, stamped
  with `formatVersion`; the activation sweep is idempotent and joins the
  sequenced upkeep chain. Rollback floor: beta.127. Phase 2 (retiring the
  old-format readers) follows once the beta group confirms this version.
- **Structural cleanup wave.** Feature import cycles 15 → 1; product-catalog
  config moved to `features/components`; dead barrels, orphaned files, and an
  unreachable paste-token auth chain deleted; the four longest functions
  decomposed in place; EDS/AI service directories regrouped into per-domain
  folders. Full suite green and unchanged throughout.

### Removed

- Legacy DA.live paste-token flow (without org verification) — unreachable
  from any UI; the org-verified flow is untouched.

## [1.0.0-beta.140] - 2026-08-24

### Added

- **Destructive agent operations now ask you first.** When an AI agent calls a
  destructive Demo Builder tool (publish, delete, reset — anything invoked
  with `confirm: true`), VS Code raises a modal consent dialog in the window
  that owns the agent connection, showing what the agent wants to do and with
  which arguments (secrets masked). Declining tells the agent the operation
  did not run. This protects you even when the agent's own tool permissions
  are allowlisted; the new `demoBuilder.ai.requireAgentConsent` setting
  (default on) is the escape hatch for unattended use.
- **Agent-triggered operations are visible.** Every mutating MCP tool call now
  runs inside a progress notification — the same surface its dashboard button
  shows — and the outcome lands in the window (status bar on success, warning
  toast on failure). Previously a two-minute agent-triggered library refresh
  could mutate the live site with zero VS Code surface.
- **Third-party AI tooling is now opt-out.** A new
  `demoBuilder.ai.enableThirdPartyTools` setting (default on) gates the
  Playwright browser-automation MCP and the skills that drive it — turning it
  off removes the tool, its config entries, and its dependent skills
  atomically, and the AI Capabilities modal now states *why* an absent skill
  is absent. Tool installation shows npm's real progress instead of a guessed
  duration, and a pre-check warns when no automation-capable browser exists.
- **Content patches now have a drift signal.** A patch that fails to apply on
  three consecutive creates/resets is called out as likely obsolete in the
  report toast and logs, instead of silently sitting in the ledger until
  someone reads the fine print.

### Changed

- **Agent sign-in no longer stalls the agent.** `sign_in` for DA.live opens
  the native prompts and returns immediately with instructions to poll auth
  status — previously the agent's client sat blocked (often to a 60-second
  timeout) while the prompts waited in a window nobody was watching. A
  status-bar line now points you at the prompts, and the generated agent
  guidance (AGENTS.md v20, refreshed automatically) tells agents to check
  auth up front so the one human step happens at the start of a flow, not the
  middle.
- **Large internal restructuring, no behavior change.** The four largest
  source files (the Adobe entity fetcher, the MCP project-tool module, the
  Helix service, and the wizard's mesh state handling) were decomposed into
  single-responsibility modules. Every existing test passed untouched across
  all four cuts; this is groundwork, not a feature.

### Removed

- **Two stale CitiSignal content patches retired** (a heading reorder and a
  hardcoded category id, both absorbed upstream by the content source). The
  patch-report toast also stops promising that the drift gate would have
  caught them — it wouldn't have (it reads code ledgers only), which is
  exactly the gap the new consecutive-miss signal closes.

## [1.0.0-beta.139] - 2026-08-23

**Update promptly if you are on beta.138** — it shipped a regression that
refuses project reset and block-library refresh on most projects.

### Fixed

- **Reset and Refresh Block Library work again.** beta.138 began slimming
  project manifests (dropping a DA.live site name that merely duplicates the
  repo name), and three readers missed the memo — reset and refresh refused
  every migrated project with "DA.live configuration missing", project
  deletion would have silently skipped the DA.live site cleanup, and
  config generation could produce empty site coordinates. All three now fall
  back to the repo name. Caught by a live run within hours of the release.
- **The reset datapack prompt is a real yes/no.** Its "Cancel" button read as
  "abort the whole reset" when it actually meant "keep the data and
  continue". The buttons are now Remove Datapack / Keep Data, and Escape
  takes the safe branch.
- **Project-load warnings tell the truth, once.** Store-view manifests
  warned "is_active must be boolean" on every load — Commerce's API sends
  integers, and the declared type was wrong, not your data. Fixed at the
  type, and manifest shape warnings now print once per issue per session
  instead of a wall of repeats.

### Changed

- **The EDS content pipeline is a declarative step list.** The shared spine
  of create, reset, and refresh-block-library was one orchestrator with 27
  branching paths; each step now declares its own condition and error
  behavior, and the orchestrator is a loop. Validated live on all three
  paths against real cloud resources before merging.
- **Publishing the block library reports what it is doing** — how many
  paths, then the verification pass — instead of a bare spinner with a
  static time estimate.

## [1.0.0-beta.138] - 2026-08-23


### Added

- **Stale product pages now land on the storefront's native 404.** A product
  page that was published and later lost its SKU (deleted in Commerce, changed
  catalog) kept serving from the CDN and rendered an empty product block — no
  title, no price, no image. Storefronts created or reset from this build carry
  a small guard: when Commerce returns no data for the SKU, the shopper is
  redirected to the storefront's native 404 page instead. Proven live end to
  end before shipping.
- **Renaming a demo keeps its Adobe I/O project title in sync.** When the
  remote Console project's title still matches the demo's old identity, a demo
  rename now updates it too (best-effort, title only). A shared Console
  project you selected yourself is never renamed.
- **EDS contract drift checker** (`npm run eds:drift`, maintainers): the four
  external contracts that have each already broken a release — Helix status
  semantics, Config Service site keying + admin roster, DA.live site-scope
  config, and the aem.live path-encoding rule — are pinned as runnable checks.
- **Generated AI guidance routes typography through the shipped type scale.**
  AI-authored storefront blocks kept inventing font sizes; the generated
  agent guidance now carries the standing rule (use `font: var(--type-…)`)
  and the scraping skills follow it — retune the scale once, every block
  follows. Existing projects pick this up automatically (AI bundle v18).

### Fixed

- **Repair Site Configuration now heals a legacy site name before repairing.**
  On a project whose DA.live site name predates the name unification, repair
  used to re-register the broken name — the one state it existed to fix. It
  now runs the same rename migration a project reset runs, first; a failed
  migration stops the repair instead of repairing into the broken state. With
  every path healing before registering, the legacy lookup-key machinery is
  retired outright.
- **Hand-picked integrations now show on the wizard's Review screen.** Review
  read a legacy field the wizard always leaves empty while the real selection
  sat two lines away; it now resolves names through the same code the
  builder's summary column uses.
- **A removed component's configuration copies die with it.** Removing a mesh
  or integration left its stored env values behind, and the config generator
  could prefer that stale copy over the backend's fresh one on the next
  publish — the same failure shape as the wrong-website bug fixed in an
  earlier build, still open for eleven other settings. Removal now deletes
  the copies, and existing projects are swept clean on load.
- **Patch pinning is safe to turn on.** The storefront patch system reads two
  things from its patches repo — the patch ledger and the verified-canonical
  pointer — and they resolved through different rules, so cutting the repo's
  first release would have applied release-day patches to a daily-advancing
  canonical. Both now resolve through one shared rule.

### Changed

- **The extension's MCP server binds exactly one socket** (the projects-root
  path). The dual-listen workaround from beta.115 is retired: nothing targets
  a workspace-folder socket in the always-root window model, and each
  secondary bind left behind a dead socket file that could divert resolution.

### Removed

- The unused webpack devDependencies (the build has been esbuild throughout)
  and a callerless mesh staleness-detector service class.

## [1.0.0-beta.137] - 2026-08-23

### Fixed

- **A refused DA.live credential is no longer misreported as a missing
  permission.** Before a storefront pipeline starts, the extension probes the
  DA.live admin server: a 401 indicts the credential (sign in again — with
  prompt copy that says so), while a 403 is a genuine permission fact.
  Previously a refused credential surfaced as a permission problem that no
  permission grant could fix.
- **A package that requires an API Mesh can no longer be built without one.**
  The required mesh row in the wizard is locked (no Remove action, a
  "Required by this package" subline), the toggle refuses, and Continue holds
  until the mesh is selected. Closes the silent failure where a
  mesh-requiring storefront was created meshless and rendered empty product
  blocks.
- **Two VS Code windows no longer silently trade the AI's connection.** The
  in-extension MCP server uses first-window-wins socket binding: a window
  that finds another already serving leaves it in place and says so, instead
  of silently taking the socket. `reset_eds_project` also names its target
  project in the confirmation gate and every result.
- **"No index was found" now comes with its real remedy — and Republish can
  retry pre-warming.** Catalog pre-warming on a demo instance often fails
  because Live Search hibernates search data (documented policy: 45 days with
  an empty catalog, or 90 unqueried for testing environments) and importing
  products does not wake it. The log now says exactly that and names the fix —
  a cheap first try (edit any product attribute in the Admin, which can
  trigger index creation) and, failing that, an Adobe support request titled
  "Reactivate Live Search" with the environment ID — instead of a bare
  failure line. And once the index is back,
  the dashboard's Republish (and the AI's `sync_content`) now re-runs
  pre-warming, so the heavyweight Reset is no longer the only retry; Republish
  also refreshes previously pre-warmed product pages, which the content
  publish alone never touched.
- **The storefront's placeholder console errors are gone.** Every page load
  requested 16 optional UI-label sheets that don't exist, and the browser
  prints each failed request in red — harmless (labels fall back to built-in
  defaults) but it reads as breakage whenever devtools are open in a demo.
  Two-part fix: the reset-time code fetch that tried (and, for the b2b
  template, always failed — its source host doesn't exist) to download the
  sheets was deleted — label overrides are DA.live content and the content
  copy already carries them; and both creation and reset now commit tiny
  self-documenting stub sheets so every request answers 200 quietly. A brand
  that later authors real label sheets in DA.live automatically overrides the
  stubs.

- **The scraping skills warned about a Chromium download that never happens.**
  Measured: the Playwright MCP drives the machine's installed Google Chrome by
  default (verified on both shipped versions with the bundled-browser store
  empty), so machines with Chrome download nothing. The skills and config now
  say so, and name the real case — Chrome-less machines need a one-time ~150 MB
  install via the server's `install-browser` subcommand. AI bundle version
  16 → 17. Research context: Playwright stays bundled — Claude in Chrome
  cannot replace it (Claude-only, no headless mode, approval prompts), and two
  of the three agents that consume the generated `.mcp.json` (Cursor, Codex)
  could not use it at all.

## [1.0.0-beta.136] - 2026-08-22

A wide release: three campaigns land together — every extension↔webview message
now travels a declared shape, thirteen destructive actions are pinned to a
single implementation each, and the wizard's loading and progress surfaces
follow one contract. Plus a new MCP server for storefront work and a rebuilt
DA.live sign-in.

### Added

- **Adobe Commerce Dropins MCP for EDS storefronts.** Projects with an EDS
  storefront now get `@dropins/mcp` in their AI bundle — 21 tools covering
  drop-in discovery (slots, events, containers, design tokens, GraphQL queries),
  block scaffolding, health checks (`analyze_project`, `check_block_health`,
  `get_upgrade_diff`), and docs search. Verified live against a real storefront
  before shipping: every vendored dropin resolves in its registry. Existing
  projects will be offered **Regenerate AI files** on the dashboard (a real
  package download is needed).
- **Readable project titles.** A project can carry a display title while the
  slug stays under the hood. The title shows on the dashboard and in the
  wizard's edit mode, and everywhere a project can be named accepts one.
- **Honest AEM Code Sync verification.** The wizard now verifies Code Sync only
  where Adobe can actually answer, reports three clear outcomes instead of six,
  never claims "the App isn't installed" from a site check, and holds Continue
  until the install page has been opened when the App's presence is only
  inferred.
- **Live Datapack install progress.** The wizard title carries the count
  (`Installing Datapack (3/12)`) and the detail row names the data types
  installing right now; the reset notification composes the same data as a
  single line.
- **Friendly MCP names in the AI Capabilities modal.** Rows read
  `Adobe App Builder · 11 tools` instead of raw config ids.

### Changed

- **"Sample Data" is now "Datapacks"** on every user-facing surface — dashboard
  tile, wizard area, step copy, progress lines, reset dialog, credential notes.
- **DA.live sign-in: one interaction instead of four.** Your namespace is pinned
  the first time you sign in (a token expiring never clears it — only an
  explicit sign-out does), and the token is read from the clipboard where the
  da.live bookmarklet put it. The notification button is now **Continue**; the
  paste box appears only when the clipboard holds nothing usable.
- **One loading contract across the wizard.** Every loading state shows a step
  summary, a live-detail row (repo, site, page counts, libraries), and a time
  expectation. Two mislabelled progress messages were corrected along the way.
- **The Integrations empty screen matches the Projects first-run screen**, with
  tighter copy; both now ride one shared component.
- **Playwright MCP updates un-frozen.** `^0.0.75` was an exact pin (a caret on a
  0.0.x version allows nothing newer), so installs were stuck on 0.0.75. Now
  `~0.0.79`, which tracks patch releases.

### Fixed

- **Publishing to admin-protected sites.** The shared Helix client was missing
  its `Authorization` header on publish — found and fixed while consolidating
  the two parallel publish engines into one.
- **A token-shaped string was accepted as a DA.live credential.** Validation
  passed anything starting with `eyJ` whose payload it could not read — and
  base64 of any JSON begins `eyJ` and contains no `.`, so an encoded config
  file, a copied secret or any foreign JWT qualified. Every path that turns an
  untrusted string into a stored credential — the clipboard read and both
  webview sign-in handlers — now requires proof: the payload must parse, name
  DA.live's client, and carry a real expiry.
- **A token with no readable expiry could evict a working one.** Without an
  expiry the extension invented "24 hours from now", and the shared agent-token
  cache keeps whichever copy expires later — so the invented one displaced a
  real credential while the extension still reported itself signed in.
- **Closing the wizard during the DA.live re-auth pause** now cancels setup and
  offers cleanup instead of leaving the run in limbo.
- **Repos whose default branch is not `main` are refused with the reason**,
  instead of failing mysteriously later.
- **The Configure screen receives secret-field flags again**, and the
  dashboard's package-name subtitle is restored — both silently dropped at an
  untyped webview boundary and caught by the typing campaign.
- **First-frame loading blips.** Webviews show their loading state on the first
  frame, and the component registry is fetched once per webview, not once per
  mount.
- **`check-github-app` no longer trips the 30-second default message timeout.**
- **The wizard footer survives the Publish Storefront → Create Project
  handoff.**
- **Test runs can no longer write into real projects.** The activation sweep's
  project scanner bypassed the projects-root override, so a plain jest run swept
  the developer's real `~/.demo-builder/projects` and clobbered a real project's
  MCP config. The scanner now honors `DEMO_BUILDER_PROJECTS_DIR` and the test
  suite sandboxes it per run.

### Internal

- **Spine campaign complete: 13/13 destructive actions pinned to one
  implementation each** (`tests/templates/spine-chokepoints.test.ts`), via the
  new `call-path-audit` skill. Its three filed consolidations were executed in
  the same window: one Helix engine, every DA.live admin write on the shared
  retrying client (with page-level 429 tolerance), and one mesh
  create-or-update rule shared by both resets and headless deploy.
- **Every extension↔webview channel typed in both directions.** One declaration
  per wire shape; the fake MessageType protocol surface deleted; boundary-cast
  ratchet 40 → 31 with `as any` at 0, enforced by test.
- `edsHelpers.ts` (1228 lines, six unrelated responsibilities) split into six
  single-responsibility modules behind a re-export barrel; no consumer or test
  changed. Admin API key persistence lifted out of `helixService.ts` into
  `helixKeyStore.ts`, with its 88 existing tests passing untouched.
- AI bundle version 15 → 16.
- Release-cut passes: `rptc-hygiene-scan` ran (advisory findings only).
  `codebase-sweep` and `dream` were deliberately skipped this cut — this release
  contains the sweep campaign itself, so a re-sweep would re-measure what just
  shipped. The next cut should run both.

## [1.0.0-beta.135] - 2026-08-19

A companion to `.134`, from the same field session. Where `.134` made failures
audible, this one fixes the two that were **silently doing the wrong thing** — and
one of them had been publishing another project's products onto your storefront.

### ⚠️ If you took `.134`, read its action-required note first

`demoBuilder.daLive.aemAuthorUrl` still has no default. Until it is set, creating or
resetting a storefront writes no AEM Assets binding and will remove an existing one.
Nothing about that changed here.

### Fixed

- **Catalog pre-warming published the wrong project's products.** During project
  creation the new project does not exist yet, so the storefront setup path resolved
  "the current project" to **whatever was last open** — and pre-warmed that project's
  catalog onto the site being built. Measured: a Bodea storefront received 39
  CitiSignal product pages. It now refuses to pre-warm unless the project's recorded
  storefront repository matches the repository being set up, and fails closed when it
  cannot prove the match. If you had no other projects on disk, you never saw this —
  the same code silently skipped pre-warming entirely and looked clean.
- **Pre-warming ran before sample data was imported.** On a first create it could only
  ever enumerate an unseeded catalog; it now runs after the datapack lands, as a phase
  of its own. Reset was already correct and is unchanged.
- **`create_project` refused every EDS project.** The agent tool demanded an Adobe
  workspace "for API Mesh" regardless of whether the package used one — and every EDS
  package except BuildRight declares that it does not. It now asks first. The message
  was also wrong in a way that costs more than the block: it sent readers hunting a
  mesh the project had never had.
- **A refused DA.live session was reported as a missing admin role.** The two arrive
  as different HTTP statuses and were folded into one, so the extension told users to
  grant themselves a permission they already held — and then waited ~105 seconds for
  it to propagate. 401 and 403 are now distinguished: a refused session says sign in,
  and stops waiting.
- **A reset now reports the pages it could not unpublish.** The result was computed
  and then discarded, so a reset where every CDN delete was refused reported a clean
  run while the stale pages kept serving.
- **Catalog enumeration failures name the store scope they queried.** "No index was
  found for this request" said nothing about *which* of your store views was
  unindexed.

### Notes

`codebase-sweep` and `dream` were skipped for this cut — both are propose-only and
last ran at `.133`. The RPTC hygiene scan ran clean.


## [1.0.0-beta.134] - 2026-08-18

Five field-reported defects from one colleague's session, plus the settings failure that
had been hiding one of them since February.

Four of the five share a shape: the extension failed, fell back, or discarded a configured
value **without saying so**. The debug log a colleague sends back was silent on the one
thing that had gone wrong, so each report cost hours of guessing. Most of this release is
not new behaviour — it is making the existing behaviour audible.

### ⚠️ Action required — set your AEM Author environment

`demoBuilder.daLive.aemAuthorUrl` **no longer ships a default**. Until you set it, creating
or resetting a storefront writes no AEM Assets binding, and will **remove an existing one**
— the da.live Assets panel will disappear from that site. Set it to your AEM Author host as
a bare hostname (`author-pXXXXX-eYYYYY.adobeaemcloud.com`, no `https://`) and re-run.

The extension now warns loudly when it removes a binding for this reason, and names the
setting to fix it.

Why the default went away: it bound every user to one environment they might not be able to
reach, and reported success while doing it. A February rename of this setting orphaned each
user's own value, and the default silently absorbed the loss for six months.

### Fixed

- **Creating an Adobe I/O project now refreshes the list, with the new project selected.**
  The refresh was pushed to a listener that is guaranteed to be gone at that moment — the
  picker has been replaced by the create panel — so the list you came back to was the one
  from before the create. The same defect affected workspace creation and is fixed too.
- **The sample data catalog says why it refused, and offers the fix.** With
  `demoBuilder.dataInstaller.apiBaseUrl` unset, the catalog failed and the dashboard's
  Sample Data tile was hidden by the same condition — so the wizard pointed at a route that
  had been removed. Both surfaces now name the setting and offer an **Open Settings** button.
  Every refusal and every failed call is now logged; previously they returned in silence.
- **A failed component build now says what failed.** The build error was folded into a
  message, truncated to its first line, and then redacted away — which for an uncaught
  Node exception erased the entire reason, every time. Build failures now dump their real
  output before throwing, on both the deploy and update paths, and carry the exit code.
- **AEM Assets bindings name the environment they bound to.** The log said only that a
  binding was applied, which was true for every user and identified nothing.

### Changed

- **`demoBuilder.daLive.aemAuthorUrl` has no default.** See the action-required note above.
- **Clearing the setting now clears the binding.** Previously a stale binding stayed on the
  site permanently — a state the extension could create and never undo.
- **`Demo Builder: Diagnostics` lists settings the extension no longer reads.** A renamed
  setting silently discards your value; if the replacement has a default, nothing surfaces
  the substitution. This is derived from the manifest, so it needs no maintenance and will
  catch the next rename too.

### Notes

The `codebase-sweep` and `dream` passes were skipped for this cut — both ran hours earlier
at `.133` on the same day. The RPTC hygiene scan ran clean.


## [1.0.0-beta.133] - 2026-08-18

The big one is the **AI agent surface**. Until now an agent working in a Demo Builder
project could read a lot and change almost nothing — it could list and delete a DA.live
site but could not write a page, and it could not create a project, a repo, an Adobe
Console project or an integration at all. This release closes most of that gap: more than
thirty new agent tools spanning diagnosis, cloud resources, project lifecycle, content
authoring and settings, plus the guidance an agent needs to use them without guessing.

Also: **Commerce passwords and client secrets move out of project files and into the OS
keychain**, EDS publishing stops reporting success when nothing landed, and Adobe sign-in
errors say what actually went wrong.

### Added

- **An agent can now build and change a project, not just read one.** New tools cover
  creating a GitHub repo from a template, creating and deleting Adobe Console projects and
  workspaces, adding an integration, configuring a project in one call, renaming it, and
  setting its destination — each returning a structured result rather than a sentence to
  parse.
- **Six content-authoring tools.** An agent can write a page to DA.live, not only delete
  one. `get_block_authoring_shape` reads a block's real authoring table from
  `component-definition.json` instead of inferring it from the block's JavaScript, which
  was the step that used to go wrong silently.
- **Diagnosis tools that distinguish causes.** Repo readiness, GitHub App installation and
  store discovery each return a verdict — including an explicit *undetermined, and why*,
  which is a different answer from "not ready". `get_project_status` gives the whole
  picture in one call.
- **`check_prerequisites` and one-call selection validation.** An agent can check tooling
  and validate a component selection before starting work rather than discovering the
  problem halfway through.
- **Commerce credentials are stored in the OS keychain.** Passwords and client secrets no
  longer live in component `.env` files. The extension tells you when a credential is
  already handled, so you are not sent to look for something that is deliberately absent.
- **Publishing now tells you whether the CDN actually served it.** `republish` and
  `sync_content` report whether the new content was confirmed live or is still
  propagating — the answer was already being measured and then thrown away.

### Fixed

- **EDS publishing could report success when nothing reached the site.** The publish path
  now reports what Helix actually did, and the block library is published page by page
  with proof that each landed, rather than in a bulk call that could match nothing and
  still return OK.
- **A storefront sync that lost a race left you to fix it by hand.** When the extension's
  own config write moved the branch first, `sync_storefront` rejected the push and stopped.
  It now rebases and retries once, aborting cleanly on conflict so the checkout is exactly
  as it was found. A push blocked by a repository rule — a secret caught by push
  protection, typically — is no longer sent through that flow, where it reported "push
  failed after resolving conflicts" for conflicts that never existed.
- **`get_project` returned secret values to agents.** Secrets are now stripped on both the
  summary and full paths.
- **A path traversal in the content tools** that defeated their own site guard.
- **Adobe sign-in errors blamed the wrong thing.** A failed `aio` call now reports the
  CLI's own error instead of a parse failure, large CLI output is no longer truncated
  mid-message, and the token read no longer trusts a stale config.
- **"Couldn't verify" on AEM Code Sync** now offers to install the app instead, which is
  what was actually needed.
- **Removing an integration left it selected**, so it came back.
- **Sample data import targeted the wrong scope.** An omitted scope now falls back to the
  project's website and store view rather than the service's `base`/`default`, and
  selecting a data type selects what it depends on.
- **The Sample Data tile appeared for everyone**, including projects with no Data
  Installer API configured, where it opened a surface that refused them. It is now shown
  only when the feature can actually be used.
- **Two UI fixes:** the numbered-step badge takes its colour from your VS Code theme, and
  feedback views reserve space without capping it.

### Changed

- **Agent tool responses are much smaller.** The four largest were 78% of the entire read
  surface and are now 79% smaller; `list_adobe_projects` alone was 111KB for a single org,
  46% of it other people's account identifiers. Every tool is now audited against a
  recorded size ceiling.
- **Adobe I/O credentials are re-read on every token read**, so a session that changed
  underneath the extension is picked up instead of being reported as broken.


## [1.0.0-beta.132] - 2026-08-17

Adds the Data Installer — sample data for a Commerce instance, driven from inside the
extension instead of from the Commerce Admin or a colleague's shared credentials. Pick a
datapack when you build a project or install one later from the dashboard, watch it import,
and remove it again when you want the instance back. Also unhides the Bodea demo package, a
B2B data-center equipment brand.

### Added

- **Install sample data from a catalog of datapacks.** Browse curated packs (optionally including community ones), see what data types each carries by name rather than by code, and import into the Commerce instance your project already points at. Progress is live while it runs, and closing the modal does not stop the job — reopening picks a running import back up.
- **Choose your sample data while building the project.** The wizard's new Sample Data area records which pack the project is for. It never imports during the build itself and never blocks Continue; the catalog then marks that pack so the project and the instance agree on what is meant to be there.
- **Install, review and remove sample data from the dashboard.** A new Sample Data tile opens the catalog. A pack's card shows a check when its data is believed present, read from the instance rather than only from the project's own record, so a pack installed from the detail flyout is marked in the grid and an uninstalled one loses its mark.
- **Remove a datapack's data so an instance can be reused.** For putting a Commerce instance back before installing a different pack, with a confirmation that names exactly what is about to go and does not overstate what it can undo.
- **Try an import before committing to it.** Validate runs the same request as a dry run and reports what it would do, with no writes.
- **Target a specific website and store view.** Imports and removals send explicit scope rather than assuming the default, with a guardrail on tier prices, which behave differently across scopes.
- **Export a datapack from a Commerce instance.** Name a pack, choose data types, and capture what an instance already holds — the other direction of the same loop, for turning a hand-built demo into something repeatable.
- **Set up Commerce credentials automatically.** A console-free loop provisions the integration the Data Installer needs from the project's own Adobe binding, instead of sending you to the Commerce Admin to create one by hand. Where a shared Commerce credential is available the extension falls back to it, and Diagnostics now reports plainly whether that shared service will serve you.
- **An activity log for the instance you are working on.** Every import, export, removal and validation against your project's Commerce instance, filterable by operation. Scoped to your instance — unscoped it was the service's log for every user.
- **The Bodea demo package.** A B2B data-center equipment brand, previously hidden while its store scope and content were settled. Now selectable when you create a project.

### Changed

- **Resetting a project can now clear its sample data too.** Reset asks first, and removing the data is opt-in — decline and reset behaves exactly as it always has. The prompt appears before the reset runs rather than after, so nothing is done twice.
- **The Data Installer only offers what the extension can actually deliver.** Options that depended on credentials or a backend the project does not have are no longer presented and then refused.

### Fixed

- **Reset never offered to remove sample data, for any project.** The check read a field that is never saved to disk, so it was always empty and the prompt never appeared — for every project, not an unlucky subset. Three related failures had the same root cause: the removal could not resolve credentials, it polled for status with a client that has no way to report status, and when it did run it announced itself as an install.
- **The Data Installer's staleness check had been silently inert.** It ran, found nothing, and reported success regardless.
- **Bodea projects pointed at the wrong store scope**, and could not inherit the AEM Assets setting the other packages get.
- **A project built on a hidden package could not see its own package.** Editing one showed an empty selection rather than the package it was created from.
- **API Mesh deletion targeted the wrong workspace.** It deleted against the currently selected workspace rather than the one it was asked to delete from.
- **A refused DA.live credential is no longer reported as a permissions problem.** A token can be locally valid and still refused, and every downstream error then told you that you lacked an admin role. Re-authenticating was always the fix; now it says so.
- **A refused Adobe API subscription is no longer silent.**
- **The AI agent surface reads the current project from disk**, so an agent and the UI can no longer disagree about which project is open. Agent tools that publish to a live site are now gated, and the mesh check tool works again.
- **Assorted Data Installer interface fixes** — the scope pickers show a real loading state and Start waits for it, the spinners sit under their own labels, both target labels read the same way, datapack tiles show a pointer on hover, the removal confirmation is readable, and a drawer footer has one separator instead of two.

## [1.0.0-beta.131] - 2026-08-16

Your project's AI files stop nagging you, and stop overwriting your edits. Until now every
extension update that changed the AI bundle raised a dashboard warning asking you to
regenerate, and regenerating rewrote every generated file including ones you had
customized.

### Changed

- **Routine AI-bundle updates now repair themselves silently.** When an update changes the generated skills or `AGENTS.md`, the extension refreshes them in the background at startup — no badge, no prompt. The only remaining interruption is a tool package that genuinely needs downloading, and that message now names the packages.
- **Your edits to generated files survive a refresh.** The extension records what it wrote, so it can tell its own output from something you changed. An edited file is kept, and the AI Capabilities panel marks which files were left alone. **One-time exception:** the first launch after installing this version has no record to compare against, so it refreshes the existing files and starts recording from there — back up hand-edits to `AGENTS.md` or skill files before updating. Protected from the second launch onward.
- **Skills now match the tools you actually have.** Three skills instructed the agent to drive a Playwright browser that is not guaranteed to be installed; those are written only when the tool is present.

### Fixed

- **Two background startup passes no longer overwrite each other's work.** The AI-bundle refresh and the storefront publish-key renewal both run at startup and both rewrite the same project file. Running concurrently, whichever finished second worked from a copy loaded before the first one saved and silently discarded its changes. Left unfixed this would have defeated the edit protection above entirely — the record of what the extension wrote would never have persisted, so every launch would have overwritten your edits rather than just the first. They now run one after the other.
- **A failed regeneration says so.** Errors during "Regenerate AI files" were swallowed; the modal now surfaces them, and a partial failure is recorded rather than reported as success.
- **The freshness check watches project composition, not just a version number.** Adding a component that qualifies your project for extra AI tooling now flags the missing packages instead of going unnoticed until something fails.

## [1.0.0-beta.130] - 2026-08-15

Repairs product-page publishing on Edge Delivery storefronts. Pinning a site
administrator during storefront setup closed the AEM admin API to anonymous callers,
which silently broke catalog pre-warming, the self-healing that publishes a product page
on first visit, and the reset of large storefronts. All verified against live storefronts.

### Added

- **Diagnostics reports whether the shared publishing service can read your site's key.** It already counted the keys on the site, which cannot see whether the service holds a working copy. The two are now reported separately, because their disagreement is the diagnosis: a registration that never arrived, or a service redeployed with a different encryption key, which makes every stored key unreadable. Both previously surfaced only as product pages returning 404, days later.

### Fixed

- **Catalog pre-warming works again on new storefronts.** Pre-warming published anonymously, so every storefront created after site-admin pinning landed reported `0/39 succeeded` and left every product page unpublished. It now publishes through the authenticated path, and a real reset pre-warms all 39 of 39.
- **Product pages added after setup can publish themselves again.** A product added after a storefront was built used to 404 forever: the page was never pre-published, and the browser-side fallback that would have published it had no credentials. The shared publishing service now holds a per-site key, so a first visit publishes the page and it resolves. Sales consultants add products to demos routinely, so this is a main path rather than an edge case.
- **Resetting a storefront no longer breaks that self-healing.** Every reset, repair, edit and rename rewrites the site configuration, and the publishing key lives inside that document — so the write destroyed it. Two of the four paths re-created it and two did not, meaning a reset, the very thing you run to REPAIR a storefront, quietly left product pages unable to publish. Re-creating the key now happens as part of the write itself, so no path can skip it.
- **Publish keys no longer expire without warning.** They carry roughly a one-year lifetime and nothing renewed them, so a storefront that simply ran would lose product-page publishing about a year after it was created — staggered per site, with no symptom beyond pages returning 404. Keys are now refreshed on a 30-day cycle.
- **Resetting a large storefront no longer times out.** The reset sent every file in one request, which exceeded GitHub's limit on big templates (notably B2B) and failed outright. It now sends the tree in batches — 3,344 files across 14 requests in about 17 seconds.
- **Storefront sync reads your DA.live sign-in properly.** It was looking for a stored credential that nothing ever wrote, so it behaved as though you were signed out.
- **Diagnostics no longer blames your GitHub credential for the admin lock.** On a storefront with a site administrator configured, AEM returning 401 to a GitHub token is the expected state. The report said the credential was being refused, sending people to fix something that was not broken.
- **Publish keys are created with the right role, and can be revoked.** They were requested with administrator rather than publish rights, and their identifiers were not URL-encoded, so revoking the previous key failed.
- **Placeholder-sheet failures are reported instead of dropped.** A reset attempted 17 fetches that could all fail silently; the log now says so once, names the host, and states the consequence — dropin labels fall back to their defaults and the storefront still renders.

### Changed

- **The DA.live sign-in is registered once at startup** rather than passed down through each layer that needs it. Two places were constructing services without it, which made publishing fail on any storefront with a site administrator configured and left the CDN serving a stale configuration.

## [1.0.0-beta.129] - 2026-08-15

### Added

- **You can now see and fix who administers a storefront's configuration.** A new command, **Demo Builder: Manage Site Access**, lists the people holding the Configuration Service admin role on the current project's site, and lets anyone who already holds it add or remove others. Every change is confirmed by reading the list back — a change that does not show up is reported as unverified, never as success. Removing the last admin is refused outright, because nobody could grant it back. When you hold no role yourself the command says so, names the org admins who can grant it when that list is readable, and otherwise opens the AEM setup flow and waits for access to actually change hands — reporting "still refused" if it never does.

- **New storefronts pin their admin role instead of inheriting it.** The role used to exist only as a side effect of whoever installed the AEM Code Sync GitHub App — which is why an older site can refuse its own owner. Registration now records it explicitly, merging into any existing admins rather than replacing them.

  Recording an admin also restricts the site's administrative API to named admins, so every publish, preview and cache purge now presents your DA.live session. Storefronts that already had admins — set up through the AEM tool before this release — were affected by the same rule and work again. Your public storefront was never involved; this applies to the administrative API only.

- **Setup, edit, and reset state your access position up front.** Whether the Configuration Service accepts your identity was previously discovered only when a write failed late in the run, so a debug log sent for help was silent about the one fact that explained it. Each run now says so early, and a refusal names the consequence: product pages will not load until access is granted.

- **Diagnostics names who can grant access.** The report lists the org's configuration admins, and says plainly when the roster itself is unreadable — which means there is nobody to ask, and the AEM setup flow is the way in. Addresses are masked there and in the exportable debug log, since both are meant to be pasted into tickets; **Manage Site Access** shows them in full.

- **You can now retry a refused site registration on its own.** A new command, **Demo Builder: Repair Site Configuration**, re-runs the one write that failed and then republishes the storefront, the same republish saving a configuration performs. Previously the only routes back were a full setup run or a storefront reset, which rewrites the repository and the DA.live content to the template — both far more than one failed write deserves, and Sync Storefront never touched the Configuration Service at all. So the natural sequence — get the admin role, then finish the job — had no path through the app. Whether the fix actually took is read back from Adobe rather than assumed: a write Adobe accepted that leaves no overlay in place is reported as unverified, not as success. When you still hold no role, the command says so and offers **Manage Site Access** or the AEM setup flow instead of failing.

### Fixed

- **Editing a project no longer resets its Commerce store scope to the demo package's codes.** Opening the edit wizard applied the selected package's default store codes *over* the project's saved website/store/store view, so a project configured for its own website republished a `config.json` querying a scope its Commerce instance does not have — Catalog Service answers "No index was found" and no product renders anywhere. Package defaults now only fill blanks; your saved Business Structure selection survives every edit. Switching demo packages still adopts the new package's codes — that reset now happens only on the switch itself.

- **The IMS Org badge no longer dead-ends when your account reaches no organization.** A valid token whose org exposes no Developer Console access returned an empty org list, which the dashboard read as "couldn't check" — a gray badge whose "Sign in to check" action runs a *non-forced* login that silently reuses the same browser session and changes nothing, forever. An empty list is a real answer: the badge now shows the org-mismatch warning, whose forced "Switch IMS Org" sign-in opens the account/org chooser — the only login that can actually land you somewhere else.

- **A Configuration Service 403 now says what actually fixes it.** When the BYOM overlay registration is refused with "not authorized", the warning used to prescribe a storefront reset — which repeats the same request with the same identity and is refused identically. The role is minted when the AEM Code Sync GitHub App is first installed, so an older site can refuse even its own owner. The message now names **Manage Site Access** — which shows who holds the role and opens the AEM setup tool — and **Repair Site Configuration** for retrying the write once you have it, and says plainly that resetting will fail again. The warning carries both as buttons.

- **Diagnostics now prints the org count beside "Can List Orgs".** "Yes" only proves the command ran — an empty org list still printed Yes, hiding exactly the finding that explains a gray IMS Org badge. The line now reads "Yes (N orgs)".

- **Editing a storefront no longer wipes everyone's site-access grants.** Saving a changed configuration deletes the site registration and writes it back, and the access list is stored underneath it — so every admin on the site disappeared, silently, on an ordinary edit. Verified against a throwaway site: two grants in, delete, re-register, and the access list came back empty. Grants are now captured before the delete and handed back after.

  Both ways this can still go wrong now say so instead of failing quietly. If the current administrators cannot be read, the save is refused rather than risking them. If they are read but cannot be written back, the save — and a storefront reset, and **Repair Site Configuration** — reports which grants were lost — they have to be re-added by someone who still holds the role, because the same role is required to grant it.

- **The Code Sync step now looks like the rest of the wizard, and can be completed from it.** It showed a single line of status text in an otherwise empty panel, using neither of the conventions the other steps use. It now shows the standard spinner while checking, a large green confirmation once verified, and the install instructions with **Install App** and **Check Again** when the app is missing — and it distinguishes "we couldn't check" from "it isn't installed", which are different problems with different fixes.

  Those instructions previously appeared only for a repository the extension had just created. If you picked an existing repository that lacked the app, the step refused to let you continue and offered no way to fix it. The instructions and both buttons now work for either kind of repository.

  The instructions are also written once now. The wizard step and the recovery panel shown when a run stops mid-way had drifted into two different scripts with two different button names for the same GitHub screens — so following one and then meeting the other told you to press buttons that were not there. Both read from the same source.

- **Editing a project no longer reports AEM Code Sync as unverified.** Recording a site administrator — which setup now does for every project — restricts that site's administrative API to named admins, and the Code Sync check was still identifying itself with only its GitHub credential. Adobe refused it, and because a refusal says nothing about whether the app is installed, the wizard showed "Registering…" indefinitely on a repository that had been registered for months. Worse, saving that edit aborted storefront setup with "Couldn't verify AEM Code Sync". The check now presents your DA.live session, and falls back to the previous behaviour when there isn't one.

- **The Configuration Service retry now actually runs.** beta.127 announced that a storefront reset retries this write when Adobe is still propagating a newly granted admin role. It never did for a site that already exists — which is every reset and every edit — because the retry was decided from the first response, and an existing site always answers "already exists" before the real refusal arrives on the follow-up write. The retry now judges the outcome it actually got.

- **A storefront reset that could not write the site configuration no longer reports success.** The reset replaces your repository early and writes the site configuration near the end. When that write failed, the explanation went out on the progress line — which the remaining steps overwrote within seconds — and the run finished by announcing that the reset succeeded. Your repository had been rewritten, product pages would not load, and nothing said so. The reset still completes its other work, but now ends with a warning that stays on screen and names **Repair Site Configuration**.

- **Your email address no longer reaches the debug log.** When registering a storefront was refused, the message carried a setup link with your Adobe address in it, and that whole link was written to the log — the one people export and paste into support tickets. The address was percent-encoded inside the URL, so it slipped past the masking that covers addresses everywhere else. The link still works in the notification and in your browser; only the logged copy is masked.

- **An expired DA.live session no longer tells you to reset the storefront.** When the session died just before the site configuration was written, a storefront reset reported the generic "reset to register it" advice — repeating the same write with the same dead session. It now says the session expired, finishes the reset rather than abandoning a storefront whose files have already been replaced, and points at **Repair Site Configuration** for the one step that was missed.

- **A 401 from Adobe no longer blames GitHub.** Every one of these refusals told you to check your write access to the repository, which sent people to the one place that could not explain it. The message now names the likelier cause — a site whose access is restricted to named admins, which needs a signed-in DA.live session — and points at **Demo Builder: Manage Site Access**. Bulk preview and bulk publish are also reported separately now; a preview failure used to be logged as a publish failure.

- **A storefront with the PDP handler already installed no longer reports an error.** The installer reported "not installed" when it found its work already done, so a healthy storefront printed "the smart-404 handler was not installed" and an otherwise clean run finished *with errors*.

- **The wizard's Integrations step now shows the same cards as the Integrations page.** It rendered its own row layout, which repeated the deploy destination on every row — always the same Adobe project and workspace — and reached rename through a separate dialog. It now uses the card the dashboard uses: the destination is stated once above the list, and a name is edited in place. Pre-deploy the card shows where the integration came from and how many APIs it will provision, since there is no deploy status to report yet; the names of those APIs are behind Manage APIs, one click away.

- **The AI Capabilities modal stops cutting its list off.** With 21 skills the list ended mid-group and the rest sat below a fold that macOS overlay scrollbars never advertise — the heading said 21 and you could see 11. The skill groups now run in two columns and the scroll region paints a persistent scrollbar. The "View Skills" link also stops moving as the badge beside it changes.

- **Skills are grouped by who wrote them, not where they sit on disk.** The modal filed `diagnose-demo` under "Custom" as though you had written it, and listed App Builder skills under "Adobe AEM". Two lists described the same filenames and had drifted apart; there is now one list, and a filename without matching content is a build error rather than a silent misfile.

- **A stale global MCP entry no longer blocks adding any MCP server.** Claude Code showed `[Conflicting scopes]` and refused, because the global entry still pointed at a retired server path from an older extension version while the project entry pointed at the current one — with sign-in stored per endpoint, so authenticating to one did not carry to the other. Drift detection now checks and repairs the global entry instead of skipping it.

- **The extension download is 7 MB instead of 24 MB.** A test-tooling cache moved inside the repository three days ago and nothing excluded it from packaging, so the build carried 5,027 cache files — 98% of the extension by file count — with no effect except size. The package now contains 82 files.

## [1.0.0-beta.128] - 2026-08-11

### Added

- **`get_store_structure` MCP tool.** Agents can now see the websites, store groups and store views a project's Commerce backend actually has — plus an `ok` / `missing` / `not-configured` verdict for each store-scope code the project is configured for. A project pointing at a website that does not exist used to look like every other failure; now it says so. PaaS uses the project's saved admin credentials; ACCS proxies through the configured discovery service and only prompts for Adobe sign-in when the read actually needs a token.

- **A `diagnose-demo` skill in every generated project.** Of the twelve skills shipped into a project's AI bundle, none covered diagnosis — every one told an agent how to *do* something. This one routes a symptom to the check that answers it, and carries the two traps that read as false negatives: pushing is not publishing, and `deploy_mesh` does not regenerate `.env` (only a Configure save does), so deploying first redeploys the old configuration and reports success. AGENTS.md now points at it before anything gets edited.

> **This release bumps `AI_CONTEXT_VERSION`, so every existing project will prompt you to regenerate its AI files.** That is intended — the new skill only reaches a project that regenerates.

### Fixed

- **A secret-free settings export was not secret-free.** `export_project_settings` with `includeSecrets: false` promised "a secret-free copy" and delivered a file containing your Commerce admin password and API keys, stamped `includesSecrets: false`. The flag was only ever used to write the label. It now actually removes them. Filtering on the field type would not have been enough — exactly one catalog field is typed as a password while all three API keys are typed as text, so a type-based filter would have stripped the password and shipped three keys in a file that claimed to have none.

- **GitHub write failures now say what was blocked.** When GitHub refuses a write, the message named no file — and the storefront pipeline writes eight of them, so there was no way to tell which. It now names the file, names the detected secret type, and states that nothing was written. The full response body, including the bypass id, goes to the Debug Logs channel.

- **A blocked push no longer sends you round in circles.** GitHub prints `! [remote rejected] … (push declined due to repository rule violations)` when a ruleset refuses a push. That contains the word "rejected", so it was reported as an ordinary out-of-date branch and you were told to pull and rebase — advice that can never clear a ruleset rejection.

- **Storefront diagnostics stopped blaming healthy storefronts.** The PDP probe asks your live storefront whether a product page renders, but picked the product using the project file rather than the configuration the storefront is actually serving. When those disagreed on store scope, it asked for a product outside the storefront's own scope and reported a broken storefront that was working. It now samples from the served configuration, and reports a genuine mismatch only when the project claims it is published yet the CDN serves something else.

- **Commerce store scope has one home again.** Website, store and store view were written into several components at once, so one fact had several copies and only some were updated on a change. A stale copy could win, which is how a project moved to a new website kept deploying against the old one — with both the storefront republish and the mesh deploy reporting success. The value is now written once, and existing projects have their duplicates cleaned up on load.

- **Four labels are back on the type scale.** The destination line, an integration row and two flow notices each sat half a pixel off every other label.

### Changed

- **Adobe project and workspace creation no longer sends a `who_created` value.** Adobe stamps that field with the calling user's identity and discarded what was sent. Sending it implied control over a field that decides whether you can later delete the project.

## [1.0.0-beta.127] - 2026-08-11

The largest release so far — 484 commits. `.126` was a diagnostics hotfix cut from `.125`,
so everything built on `develop` since early July arrives here at once.

**Two things to know before you upgrade.**

1. **Every existing project will flag its AI files as out of date and offer to regenerate.**
   That is expected, and you should accept it. This release adds an AI-context freshness
   check, and the regenerate is the only thing that replaces the broken git-sync hook
   described under Fixed. Skipping it leaves the dead hook in place.
2. **If you use Claude to edit a storefront, those edits have not been reaching GitHub.**
   Details under Fixed. Regenerating the AI files repairs it.

---

### Added

- **"Build Your Project" — the wizard is now one guided step.** Backend, storefront and
  integrations are configured inside a single step with three areas (Commerce, Storefront,
  Integrations), each with its own sub-step rail and a running summary of what you have
  chosen. Continue advances an area only once it is genuinely complete. This replaces the
  architecture modal and the long flat step list; the brand card on the welcome screen now
  only picks a demo package.

- **A project can hold many App Builder integrations, each with a name you choose.**
  Previously a project had at most one custom app. Add pre-built catalog entries or an
  AI-built blank shell, name each one, and deploy, redeploy, rename or remove them
  independently. The API Mesh is now one integration among them rather than a special case.

- **A dedicated Integrations surface.** A card grid with a detail flyout, per-card actions,
  live endpoint links, deploy state, and the list of Adobe APIs each integration uses.

- **Create Adobe I/O projects and workspaces without leaving the extension.** The wizard can
  provision a Console project and a Stage workspace inline, using the same browse-or-create
  interaction as GitHub repo selection.

- **Delete Adobe I/O Console projects from the picker** — restricted to projects you created,
  and it says what blocked the delete when something does.

- **Change where a project deploys.** Pick a different Adobe project or workspace and the
  existing integrations move with it. The move is all-or-nothing, so a partial failure
  cannot leave integrations split across two workspaces.

- **Per-integration Adobe API attribution.** The extension now records which integration asked
  for which Console API, so Manage APIs edits one integration at a time, and a project-level
  union view cleans up orphaned picks.

- **One coordinated set of checks when a project opens.** Org context, mesh verification, AI
  verification and MCP health now run through a single orchestrator and report on one channel.
  Two rules it enforces: no surprise side effects (nothing launches a browser on its own — a
  signed-out check degrades to "sign in to check"), and no silent failures.

- **New agent tools (MCP).** `rename_project`, `get_project_urls`, `deploy_integration`,
  `redeploy_integration`, `remove_integration`, `deploy_mesh`, `refresh_block_library`,
  `export_project_settings` (settings to a file, secrets never on the wire), plus
  `list_console_apis` / `add_console_apis` so an agent can request the Adobe APIs it needs.
  A global entry point with socket discovery means these work from any directory.

- **Storefront repos are checked before they are used.** The extension classifies whether a
  repository is ready to become a storefront, gates selection on what the repo actually
  contains, and verifies AEM Code Sync is installed *before* the first write rather than
  half-way through the pipeline.

- **DA.live organization is now a picker driven by your GitHub namespaces** — your personal
  login plus any GitHub organizations you belong to. The free-text field, the default-org
  setting and the pre-authentication gate are gone.

- **Rename a project in place** on the project card or the dashboard title, with live name
  normalization.

- **Open the Commerce Admin Panel** from the dashboard and from project cards.

- **Commerce configuration is split into Connection and Business Structure**, which also
  fixes a PaaS deadlock where required Catalog fields sat inside a step locked by a verdict
  that included those same fields.

- **Diagnostics** gains a probe for whether your credential can actually reach the site
  configuration service.

### Changed

- **Project cards answer two questions, one line each:** is the demo running, and is what is
  deployed current. The per-component mesh line and integration count are gone; that detail
  lives on the Integrations surface.

- **Status is placed by what it is about.** Environment health (AI Ready, IMS Org) sits in the
  dashboard header band; the state of a specific artifact appears on the button that fixes it,
  wearing an amber dot and a tooltip explaining why.

- **Page content is left-aligned by default** on a unified 960px content width, and the
  Integrations dashboard now matches the project dashboard exactly — same grid, same card
  metrics, same filter behaviour.

- **"App Builder app" is called an "integration"** throughout the interface.

- **Adobe API Mesh access is enabled for you.** Where the extension previously showed
  hand-written Console instructions when the API Mesh API was missing, it now subscribes the
  API as a visible step during creation and deploy.

### Fixed

- **The AI git-sync hook now actually runs — and AI-authored storefront edits now reach
  GitHub.** Every EDS project generated since beta.109 shipped a `PostToolUse` hook meant to
  commit and push storefront edits automatically. It read the edited file path from a
  `$CLAUDE_TOOL_INPUT` environment variable that Claude Code never sets — it delivers the
  tool call on stdin — so the path was always empty and the hook did nothing. Worse, the
  generated `sync-changes` skill told agents the hook handled commit and push, so agents
  skipped `sync_storefront` too. Block changes stayed on disk, never reached GitHub, and
  never published, with nothing reporting it at either end. **Existing projects must
  regenerate their AI files to get a working hook.**

- **Republishing a storefront now clears its "Republish needed" state.** The flag was updated
  in memory and never written to disk, so reopening the dashboard showed amber again after a
  successful republish.

- **A saved Commerce scope change now reaches the storefront**, and a PaaS storefront no
  longer silently keeps serving the old backend.

- **Adobe operations run against the right organization.** A broad correctness pass through
  the org-context handling: entity lookups, workspace listing, developer-permission probes and
  mesh reads no longer fall back to a stale CLI selection, and an org mismatch offers "Switch
  IMS Org" instead of failing opaquely. Background reads are SDK-only, so a cosmetic fetch can
  never pop a browser window.

- **Deploy state is honest.** A failed deploy is persisted with the reason, so the dashboard
  stops reporting "Mesh Deployed" for something that failed; a stale deployment says it needs
  an update rather than appearing current; and a mesh deploy retries create-as-update (and
  update-as-create) when the workspace and the remote disagree.

- **A 404 on a product page names both possible causes** instead of only the alarming one, and
  diagnostics no longer reports a PDP prerender that never happened.

- **Long Adobe operations tell you what they are doing.** Progress notifications open before
  the guards run rather than after, name the thing being fetched, and stop claiming causes the
  extension cannot actually determine.

- Dozens of interface fixes across the wizard, modals and dashboard: content clipping at
  narrow and zoomed viewports, the integrations grid collapsing to one column, API lists
  reordering while you select from them, modals resizing as you type, and loading states
  landing in the wrong place.

### Removed

- The architecture modal and the project rename dialogs, both replaced by in-place interaction.
- The manual API Mesh setup instructions and their error dialog — the extension subscribes the
  API itself.
- The `demoBuilder.daLive.defaultOrg` setting, superseded by the GitHub-namespace picker.

## [1.0.0-beta.126] - 2026-08-07

Released from `hotfix/beta.126-storefront-diagnostics`, branched off `.125` — none of
the work on `develop` shipped in it. Diagnostics only: nothing about project or
storefront setup changes.

### Added

- **Diagnostics now reports what your storefront is actually SERVING.** Until now the
  only evidence was the setup log from the run that CREATED the site, which records
  what was attempted, not what is live today. The report gains a **Storefront
  delivery** section: whether the site answers, whether the smart-404 handler and the
  eager PDP redirect are still installed, and whether a product page resolves. Every
  check is a read — it cannot alter your storefront. Answering "are PDPs set up
  correctly?" no longer needs a reset to find out.

### Fixed

- **Diagnostics said you were signed out when you were signed in.** It read the Adobe
  credential from a location the current CLI no longer uses, so a valid session
  reported `Authenticated: No`. It now checks both locations.

## [1.0.0-beta.125] - 2026-08-06

### Fixed

- **AEM Code Sync is now checked when you select an existing repository, not midway
  through setup.** New repositories were always gated on the App being installed;
  existing ones were not, so the only check ran after fstab, block libraries,
  smart-404 and Quick Edit had already been written to your repository. You now find
  out before anything is modified.

- **The wizard no longer appears to continue after installing the App.** It advanced to
  the code-sync step and then reported that setup could not resume. It now says what
  happened and offers Retry, which re-runs setup for real (about 24 seconds).

- **Setup stops before touching your repository when the App is missing.** The
  pipeline's own Code Sync check ran after it had already reset the repository to the
  template and pushed fstab, block libraries, and the smart-404 and Quick Edit
  scripts. It now runs before the first write, so a blocked run leaves your
  repository exactly as it was.

### Removed

- The unimplemented storefront-setup resume handler. It always answered "Resume not yet
  supported" while the install dialog posted to it. Retry is the working path.

## [1.0.0-beta.124] - 2026-08-06

Released from `hotfix/beta.124-storefront-complete-honesty`, branched off `.123` — none
of the work on `develop` shipped in it. Listed here so this branch's history does not
skip a published version.

### Fixed

- **Storefront setup no longer reports "Complete" when product detail pages cannot work.**
  Forward-ported to `develop` in the same change.

### Added

- **Edits survive closing the editor.** When you edit a project and close the wizard
  before finishing the rebuild, your in-progress changes (selections across
  integrations, storefront, and components) are now saved as a reversible per-project
  draft and restored the next time you open the editor, with an "unsaved changes
  restored" indicator and a **Discard** action that reverts to the project's
  last-saved state. The draft clears automatically once a rebuild succeeds; closing,
  canceling, or a failed rebuild all keep it. Edit mode only. Secrets (component
  passwords, API keys) are never written to the draft — those fields re-seed from the
  saved project.
- **More agent tools (MCP).** `get_project_urls` returns the project's useful URLs
  as data — local storefront, EDS live site + DA.live authoring, Commerce admin, and
  the Developer Console deep link — so an agent can answer "what's the URL" without a
  browser opening. `deploy_integration` / `redeploy_integration` / `remove_integration`
  let an agent deploy, redeploy, or remove one App Builder integration by id
  (remove is confirm-gated — it undeploys remotely). `deploy_mesh` deploys or
  redeploys the current project's API Mesh, and `refresh_block_library` rebuilds an
  EDS project's DA.live authoring block library from its component definition — each
  running the same core as its dashboard button, so the agent gets the real result.
  `export_project_settings` writes a project's settings (with secrets, by default) to
  a file inside the project — the secrets land on disk, never in the agent's reply,
  which returns only the path.
- **Rebuilt wizard Integrations area.** The center column now shows only your configured integrations — one summary row each — plus an **Add Integration** button. Adding is one guided modal journey: pick the kind (API Mesh · Pre-built integration · Build custom · Import a repo), sign in and choose the shared Adobe project/workspace the first time anything needs it (later adds just show "Deploys to …" with Change), and add. API Mesh and pre-built integrations finish right there — their APIs are fixed, shown on the row, and enabled on your workspace when the project builds. Adding your own GitHub repo adds one more step: an **API Access** picker of your org's Adobe APIs (required ones granted automatically) to choose any extra APIs the app needs. Rows show setup state, destination, and the APIs in use by name; the project summary column now lists every integration. Editing an existing project seeds the rows from the project, including custom integrations and previously added APIs, which formerly vanished on edit.
- **Build as many custom integrations as you need — each with a name.** **Build custom** now starts by asking for the integration's name; each one becomes its own instance, cloned from the `app-builder-shell` template into `components/<id>/` with its own OpenWhisk package, so a project can carry several AI-built integrations side by side (an ERP connector and a Firefly integration, say). The id derives from the name, is checked for collisions, and never changes; the display name can be renamed later from the integration's row in the wizard or on the dashboard. Editing a project now preserves custom and AI-built integrations — and the extra Adobe APIs you picked — across a reload (previously the picked APIs were silently unsubscribed on the next redeploy). The project's AI context regenerates so agents can address each integration individually (`AI_CONTEXT_VERSION` 4 — existing projects will see a one-time Regenerate prompt).
- **Manage APIs from the dashboard.** Deployed App Builder integrations gain a "Manage APIs" action that lists your org's Adobe APIs — always-on ones (the baseline + the integration's required APIs) locked, the ones you've added checked and removable. Check to add, uncheck to remove; Apply reconciles the workspace credential's subscriptions to match (the subscribe PUT drops anything you unchecked, and the always-on set is always re-included so it can't be removed).
- **Manage Commerce.** A new dashboard tile and a project-card menu item open the project's Commerce Admin Panel. SaaS (ACCS) projects derive the URL automatically from the tenant endpoint; PaaS projects supply it via the new optional **Admin Panel URL** field on the Configure screen (`ADOBE_COMMERCE_ADMIN_URL`, which also overrides the derived URL when set). Clicking without a resolvable URL prompts with an "Open Configure" shortcut.

### Changed

- **Rename projects in place.** Hover a project's name — on its card (or row) in the projects list, or in the project dashboard title — and a pencil appears; click it, type, press Enter. The name is normalized as you type (spaces become hyphens, lowercased), matching how project creation names projects. Errors (name taken, invalid characters, demo running) show inline next to the field. The Rename menu items and their dialogs are gone: one rename affordance, where the name lives.
- **Simpler action names.** The authoring action is now **Author Content** everywhere (previously "Author in DA.live Classic" / "Author in Experience Workspace" — your configured authoring experience still decides where it opens), and the Commerce admin action is **Manage Commerce** (previously "Admin Panel" / "Open Admin Panel").
- **Clearer API Access step when adding an integration.** The step no longer enables APIs while you're still choosing them — it just lets you *select*. The **Included** panel lists everything always-on for the integration — its required APIs, the baseline I/O Management API, and a project's existing API Mesh — as facts, rendered instantly so a slow or timed-out API list can't blank the screen; APIs you pick appear there too under **Added**, each with an × to remove before you commit. The browsable list on the left holds the optional APIs you can add, cleaned up to match the Adobe Developer Console: **product-family filter chips** ("Filter by product") narrow a de-duplicated list to Experience Cloud, Adobe Experience Platform, and so on, with deprecated/duplicate/unusable entries removed and machine-only codes hidden. Gating is accurate and delineated — APIs that need a **product profile** and APIs that **require Adobe review** are shown disabled under their own headings instead of appearing pickable and then failing. Required APIs use short, stable names (no raw SDK code flashing to a long name mid-load). Everything included or added is subscribed when the integration deploys, not mid-selection. The org-API list also gets a much longer timeout so large orgs finish loading.

### Fixed

- **Business Structure no longer goes blank for a mistyped ACCS endpoint.** Store detection keys on the ACCS GraphQL endpoint's path, so an endpoint without the `/graphql` suffix (e.g. the bare instance URL) silently disabled detection and left the Business Structure step empty with no explanation. The endpoint field on the Connection step now validates that it ends in `/graphql` and blocks Continue with a guiding message, so you're told up front instead of landing on a blank screen.
- **Deleted-product pages show the real 404 instead of an empty product page.** When a shopper opens a product URL whose SKU no longer exists in Commerce, the storefront now lands on its own **native /404** rather than a blank product-details block. Two layers cooperate: the shared `prepublish-pdp` action checks Commerce before publishing and refuses to publish a page for a missing SKU (so no empty page gets cached), and the storefront's smart-404 snippet redirects to `/404` when publishing is refused. The existence check fails open — an infra hiccup never turns a real product into a 404. Existing storefronts pick up the updated snippet on their next reset (the installer now re-vendors the snippet in place instead of skipping when an older copy is present). Note: a product deleted *after* its page was already published/pre-warmed still serves the cached page until unpublished — tracked separately.
## [1.0.0-beta.123] - 2026-07-29

### Added

- **Diagnostics now says why the Configuration Service refused a write.** When registering a storefront's site config fails with "forbidden", the report tests the same credential against DA.live and interprets the two answers together. If DA.live accepts it and the Configuration Service does not, the credential is fine and the *account* is unauthorized — the admin role is granted to whoever installs the AEM Code Sync GitHub App on the repo, so a storefront set up by a teammate leaves you with no role on it. The report names that, and prints Adobe's own reason and invocation ID for support. Read-only: it never writes a site config.

## [1.0.0-beta.122] - 2026-07-29

### Fixed

- **Storefront setup no longer reports a working AEM Code Sync app as missing.** When the AEM admin API refused a credential (HTTP 401) or was unreachable, the check read that as "app not installed" and stopped setup — repeatedly, on repos where code sync was live and syncing. The check now distinguishes three states: installed, not installed, and *undetermined*. An undetermined result says what AEM actually returned and never offers an install that could not fix it.
- **The guided Code Sync install stays on screen.** Selecting a repo without the app showed the install steps and then replaced them with "Storefront Setup Failed" a moment later, leaving no way forward. A missing app is now treated as a pause with a remedy in progress: the dialog stays, and "Check Installation" resumes setup where it left off.
- **Editing an existing project applies its code patches again.** Package settings live in the demo package, but edit mode rebuilt the project config from saved metadata, which does not carry them — so republishing an existing storefront silently skipped every patch, including the SKU-encoding patches that product detail page routing depends on. Those settings are now restored from the package on every run.
- **Smart 404 handling survives a concurrent write.** Installing the product-detail 404 handler could fail when another setup step had just written the same file, and the failure was skipped past quietly. The write now retries once against the current file.
- **AI tools work without a folder open.** The in-extension MCP server refused to start unless a workspace folder was open, which is not how the extension's windows work — so agent tools were unavailable and diagnostics reported the server unreachable.
- **Configuration Service failures say what Adobe said.** Site registration errors now carry Adobe's own reason and its invocation ID, instead of a generic message that pointed at the wrong subsystem.
- **Diagnostics reports "Browser Launch" correctly on macOS**, and no longer pads the summary with the full MCP tool list, which made pasted reports get silently truncated mid-line.

### Added

- **Copy Report on the diagnostics notification.** One click puts the current run's summary on the clipboard — curated, and carrying credential *types* and status codes but never a credential.
- **GitHub / AEM credential check in Diagnostics.** Tests the same credential against GitHub and against the AEM admin API and states which one refused it, so a permission problem can be told apart from a rejected credential without a round trip.

### Changed

- **Code patches may only target `blocks/` and `scripts/` JavaScript files.** Anything else is refused before the file is read.
- **Patch definitions are fetched from the latest published release** rather than from the tip of the branch. Until a release exists the previous behavior continues, with a warning in the logs.


## [1.0.0-beta.121] - 2026-06-19

### Added

- **B2B + B2C from one storefront.** The CitiSignal demo and the unbranded **Custom (B2B + B2C)** base now serve both B2C and B2B shoppers from a single storefront, by customer type at login — company accounts, quotes, purchase orders, and requisition lists appear for B2B (company) users while B2C shoppers get the standard experience. The generated storefront `config.json` now enables the B2B drop-ins (`commerce-b2b-enabled` / `commerce-companies-enabled`), and create/reset follow content references so the B2B account menu (e.g. the `/customer/nav` fragment) is copied rather than silently dropped.
- **Proactive org-mismatch detection on the project dashboard** — a decoupled, self-healing status badge and banner with forced-switch recovery.
- **AI chat re-homes to the active project** when you continue a previous Claude session, so it operates on the current project after you've switched.

### Changed

- **Adobe org context is now targeted per operation instead of through a shared global.** Every `aio` call (project/workspace listing, mesh deploy, project reset) targets its org/project/workspace via per-invocation environment variables, so the extension no longer mutates `aio console`'s process-global selection. Concurrent demos, your own terminal, and AI agents working in different orgs no longer clobber one another's CLI context. A single `ensureOrgContext` helper resolves the target; a wrong org surfaces as an actionable **Switch IMS Org** recovery (and to MCP agents as a typed, non-retryable `ORG_MISMATCH` they stop and ask on) instead of an opaque 403 or a "run `aio console org select` in your terminal" dead-end.
- **Streamlined demo picker.** Consolidated to a single unbranded base — **Custom (B2B + B2C)** — and hid Isle5 and BuildRight for now (existing projects on those packages are unaffected). The separate `citisignal-b2b` package is gone; CitiSignal is now one hybrid storefront.
- **Org switching is sign-in-driven** — switch Adobe orgs by clicking the existing token; a browser re-login is reserved for switching Adobe *accounts*.

### Fixed

- **B2B account navigation renders.** The "My Account" nav was empty on B2B storefronts because the generated config didn't enable B2B; it now does.
- **Project rename keeps AI/MCP paths in sync** — renaming a project regenerates its AI context files so the MCP server paths follow the new project location.
- **EDS reset gates on Adobe org context** with the same inline **Switch IMS Org** recovery used elsewhere, so a reset can't run against the wrong org.
- **Store-discovery credentials** are passed in the request payload.
- **The PaaS GraphQL endpoint renders as a connection field** (no layout jump).
- **Adobe SDK entity fetch is bounded by a timeout with a CLI fallback**, so a slow SDK init can't hang organization loading.

### Removed

- **The integration-service / `appBuilderApps` mechanism** — unused; superseded by the planned App Builder attach feature.
- **The bespoke org-context correction variants** — `selectOrganization` / `selectProject` / `selectWorkspace`, `autoSelectOrganizationIfNeeded`, and `validateAndClearInvalidOrgContext` — replaced by the single per-invocation targeting model (no soft deprecation).

## [1.0.0-beta.120] - 2026-06-12

### Fixed

- **Silent BYOM overlay registration failures now surface a warning.** When a storefront's BYOM `content.overlay` fails to register with the AEM Configuration Service during create or reset, the extension now logs an error and (in the UI) shows a warning telling the user to reset the storefront. Previously this failed silently, producing storefronts whose product detail pages showed "Product not available" — Helix fell back to the da.live content source (which 401s) with no indication of the cause. The reset path surfaces through its existing progress channel so the in-extension MCP reset tool stays toast-free.
- **Storefront reset now retries the Configuration Service write on a 403** (AEM Code Sync admin-role propagation), matching the create path's backoff. Reset is the path used to repair a broken storefront, so a transient propagation 403 there previously dropped the overlay with no retry. The backoff is now a single shared constant across create and reset.

## [1.0.0-beta.119] - 2026-06-12

### Added

- **CitiSignal-branded storefront with B2B features (`citisignal-b2b` package).** Delivers a CitiSignal-branded EDS storefront that includes the B2B drop-ins (company management, company switcher, purchase order, quick order, quote management, requisition list). It is built on the coherent `boilerplate-b2b-template` base with the CitiSignal block library and content applied as the brand overlay — so the whole `@dropins` set ships from one release line and the page renders correctly.

### Removed

- **The feature-pack mechanism.** The additive feature-pack overlay (only ever `b2b-commerce`) is gone. A spike proved `@dropins/*` ship as one coordinated release set sharing internal chunks, so overlaying B2B drop-ins onto a non-B2B base produced a blank page. B2B now comes from the coherent base via the `citisignal-b2b` package, and the feature-pack selection step has been removed from the wizard.

## [1.0.0-beta.118] - 2026-06-12

### Fixed

- **Experience Workspace canvas opened an empty Outline ("No blocks").** The EW canvas URL used the doc path `/index.html`, but da.live appends `.html` itself when resolving the source doc — so it double-appended to `index.html.html` → 404, failing the editor doc session while the page still rendered. The path is now the extensionless `/index`, letting da.live resolve `index.html` and load the document model.

## [1.0.0-beta.117] - 2026-06-12

### Added

- **Per-project authoring experience — DA.live Classic or Experience Workspace.** SCs choose, per project, which AEM authoring experience a storefront uses. A new global setting `demoBuilder.daLive.authoringExperience` (default `da-live-classic`, preserving current behavior) sets the default for new projects; a per-project override on the EDS component metadata wins over it (resolver mirrors the BYOM-overlay precedence: per-project → global → DA.live Classic). The per-project choice is set in the project's **Configure** screen (an "Authoring Experience" radio group, EDS projects only); the "Author" button on the dashboard and projects list relabels to match ("Author in DA.live Classic" / "Author in Experience Workspace") and updates live after a save. Saving the choice persists it and re-applies the site-scoped DA `editor.path` row — the experience.adobe.com Universal Editor punch-out for DA.live Classic, the da.live canvas for Experience Workspace, or **clearing** the row when there is no punch-out to write (no `IMSOrgId`) so it can never go stale. DA.live Classic opens `https://da.live/#/<org>/<site>`; Experience Workspace opens the da.live-native canvas at `https://da.live/canvas#/<org>/<site>/index.html` (the `?nx=` branch is configurable via `demoBuilder.daLive.ewCanvasBranch`, default empty = production). Existing projects resolve to DA.live Classic, so their behavior is unchanged.

- **Quick Edit wiring for every EDS storefront.** A new brand-agnostic vendoring step (modeled on the PDP 404 handler) adds the Experience Workspace WYSIWYG dependency to every EDS project at create, reset, and on a Configure flip to Experience Workspace: in `scripts/scripts.js` it exports `loadPage`, adds the Sidekick `custom:quick-edit` listener + a `?quick-edit` dynamic-import branch, and guards the first-paint `waitForFirstImage` wait; it writes `tools/quick-edit/quick-edit.js` and adds the `quick-edit` Sidekick plugin to the generated `config.json`. Inert under DA.live Classic; powers the Experience Workspace Layout (WYSIWYG) view. Idempotent and non-fatal; an extension-side anchor-match test pins the `scripts.js` anchors to the canonical boilerplate.

- **Dashboard More menu with kebab actions.** Routine dashboard actions consolidate under a **More** tile grouped with Configure: Rename (dedicated dialog), Reset, Copy Path, Export, and Republish (EDS).

- **Logs toggle moved into the sidebar.** The Logs affordance — previously duplicated across the dashboard and wizard footers — is now a single Logs utility in the sidebar UtilityBar.

- **Reversible, lowercase-stable SKU encoding for PDP URLs.** Replaces the slash-only SKU patches with `encodeURIComponent`/`decodeURIComponent` across link producers, the consumer, and the two extension-side path builders, so prose-like SKUs (spaces, case, punctuation) survive the round-trip and the smart-404 lowercase redirect. See ADR 007.

### Fixed

- **Store-discovery cascade dropdowns follow the selected website.** Changing the Website now repopulates the Store and Store View dropdowns (and auto-selects when a website or store has a single child) instead of showing the previous website's children. The filters read the field value via the same accessor the pickers use.

- **Storefront re-prompts republish after every config change.** The republish prompt was suppressed after the first change; it now reappears whenever configuration changes leave the storefront stale.

- **Storefront sync surfaces merge conflicts and detects ACCS store-config drift.** Rebase conflicts now appear in Source Control, a pre-sync fast-forward makes them rare, and ACCS store-config changes are detected so the storefront republishes.

- **Deploy Mesh tile only shows when the project has a mesh.**

- **AI verification probes the in-extension MCP server directly.**

- **Experience Workspace canvas fixes.** Correct canvas URL (with the `ewCanvasBranch` setting), param-less default with a reserved store-detect layout, first-paint paint-before-wait in quick-edit mode, the Sidekick quick-edit listener wiring, and double-toast suppression on an authoring flip.

### Changed

- **DA `editor.path` now writes site-scoped.** The authoring punch-out path mapping moved from the org config (`/config/<org>`, via `applyOrgConfig`) to the per-site config (`/config/<org>/<site>`, via `applySiteConfig`) with a `/<org>/<site>` row key. Projects that share a DA org are now isolated: flipping one project's authoring experience no longer clobbers another site's `editor.path` row. Supersedes the beta.116 statement that `editor.path` stays org-scoped.

- **MCP tools install into a per-project isolated dir**, not the storefront.

- **Authoring-experience value renamed** `universal-editor` → `da-live-classic`; VS Code settings show friendly labels.

- **Removed the Components file browser** from the dashboard.

### Removed

- **`demoBuilder.daLive.editorPathPrefix` setting.** The real per-site `/<org>/<site>` `editor.path` key replaces the dummy left-hand prefix this setting supplied, leaving it with no readers.

## [1.0.0-beta.116] - 2026-06-11

### Fixed

- **AEM Assets binding now writes to the per-site DA.live config.** The `aem.repositoryId` binding that surfaces the AEM Assets panel in the DA.live Library was written to the org config (`/config/<org>`), but DA.live reads it from the per-site config (`/config/<org>/<site>`) — so first-time SCs got their block library (written site-scoped) but no AEM Assets panel (the binding landed org-scoped, where the per-site Library never reads it). The beta.115 401 fix made the org write *succeed*, which unmasked this scope mismatch. `applyDaLiveOrgConfigSettings` now writes `aem.repositoryId` site-scoped via the new `DaLiveContentOperations.applySiteConfig`; `editor.path` stays org-scoped (the Universal Editor punch-out path mapping). Both methods delegate to an extracted `writeMergedDataConfig` helper that preserves all existing config sheets (`library`, `permissions`) and keeps the first-time-user 401 write-access ownership probe (keyed on the org). Supersedes the beta.115 org-scoped behavior for `aem.repositoryId`; the beta.115 401 handling remains valid for `editor.path`, which still uses `applyOrgConfig`.

- **AI verification and store discovery now log to the established channels.** Both flows ran silently: the AI verification modal (verify → skills → MCP inspect) emitted nothing, and store discovery surfaced a `401` with no local trace of the token state. Added `[AI Verify]` logging (start, checks, skills, per-MCP status with the proxy stderr tail on timeout, plus the proxy target socket vs the server's bound socket for socket-mismatch diagnosis) and `[Store Discovery]` logging (IMS token validity/expiry — never the token value — and the resolved discovery service URL before the call). `writeSkillFiles`/`generateAIContextFiles` now report which files they wrote so "Regenerate AI files" logs its output. Also corrected stale references to the renamed log channels (`Demo Builder: Logs`/`Demo Builder: Debug` → `Demo Builder: User Logs`/`Demo Builder: Debug Logs`) across docs and one user-facing toast. Observability only — no flow behavior changed.

## [1.0.0-beta.115] - 2026-06-11

### Fixed

- **AEM Assets binding for first-time DA.live users.** DA.live returns HTTP `401` (not `404`) when `/config/<org>/` has never been written for a user — the existing 404-only handling branch in `applyOrgConfig` missed this, bailed out, and the AEM Assets binding (`aem.repositoryId`) never got written into the DA.live org config. Storefronts created by first-time DA.live SCs shipped without an AEM Assets entry in their DA.live Library, while SCs with prior DA.live presence saw it working (their GET returned 200, the read-modify-write succeeded). Adds a new branch in `daLiveContentOperations.applyOrgConfig`: when GET returns 401, probe write access via `HEAD /list/<org>/` first. If write access is confirmed, treat the 401 as first-time-owner and create the config sheet fresh. If write access is denied, refuse — protecting the existing "don't write skeleton config to an org someone else owns" safety property. The same `hasWriteAccess` helper used by the list-orgs handler moved from `handlers/edsDaLiveOrgHandlers.ts` to `services/daLiveOrgOperations.ts` so the cross-service call doesn't invert the layering. Field-verified by Avery's browser hitting `401` at the same endpoint; new SCs joining the team get AEM Assets in their DA.live Library on first storefront create going forward.

- **Discovery service errors preserve HTTP status code + response body.** Store discovery failures previously surfaced the service's `error` field verbatim — but that field reads "Token is invalid or expired" for many distinct underlying causes (token rejection, email-domain allowlist rejection, service-side bugs masquerading as auth). `fetchViaDiscoveryService` now captures status code, statusText, and the parsed-or-raw body into the surfaced error, formatted as `<status> <statusText> — <body>`. Field-confirmed by Avery whose local token check reported "valid for 21h 32m" milliseconds before the discovery service rejection — the contradiction was the diagnostic key; the new format makes the underlying cause selectable at log-read time (401 = token; 403 = allowlist; 5xx = service-side). Next field retry will tell us exactly which path is failing.

- **Discovery service error classifier uses structural checks instead of substring matches.** `discoverStoreStructure`'s catch block was classifying errors via `message.includes('abort'|'timeout'|'fetch failed'|'ECONNREFUSED')` — which collided with service-response error bodies that happened to contain those words and swallowed the HTTP status code the previous fix went out of its way to preserve. Now keys on `error.name === 'AbortError'` for abort/timeout and `error instanceof TypeError && error.message === 'fetch failed'` for network failures. The friendly-message paths (`"Connection timed out."`, `"Cannot reach the Commerce instance."`) still fire for real timeouts and network errors; service-response errors with sloppy bodies no longer get misclassified.

- **MCP server dual-listen — AI Verification works in both workspace modes.** Switching projects via the home grid reloads VS Code's workspace folder to the project folder, and the in-extension MCP server's socket path follows the workspace. A previous fix (beta.114's per-project `.mcp.json` writes `DEMO_BUILDER_MCP_SOCKET` keyed to `path.dirname(project.path)` — the projects-root socket) closed the case where the workspace was the projects root, but introduced a mismatch when the workspace is the project folder (which is exactly what `vscode.openFolder` produces during a home-grid project switch). The proxy targets the projects-root socket while the server listens on the project-folder socket; the proxy hits `ENOENT`, retries through its ~23s window, and the inspector's 15s budget fires first — surfacing as `demo-builder · timed out` in AI Verification. The in-extension server now listens on **both** the workspace-folder socket and the projects-root socket when they differ (single-binds when they match). Both sockets route into the same per-connection handler; the bound path is purely a discovery mechanism for the proxy. Tactical workaround for the workspace-reload model; the long-term fix (decouple project from workspace folder) is tracked in backlog with the dual-listen shim's cleanup obligation written into its acceptance criteria. Field-confirmed via Avery's AI Verification showing `demo-builder · timed out` alongside `commerce-extensibility · 11 tools` and `playwright · 23 tools` (which both succeeded — isolating the issue to demo-builder's socket routing).

## [1.0.0-beta.114] - 2026-06-10

### Fixed

- **Prerequisite check honors the user's optional-dependency picks.** `checkHandler.initializePrerequisiteCheck` previously built the project's component selection from `stack.dependencies + stack.optionalDependencies`, slamming all of the stack's optional deps (notably `eds-accs-mesh` for the `eds-accs` stack) into the selection regardless of what the user actually configured in the Architecture Modal. A stale comment ("prerequisites run before the Architecture Modal") was load-bearing for the original implementation, but the modal moved into WelcomeStep — by the time prerequisites runs, the user has already made a real opt-in choice. The handler now consumes a new `selectedOptionalDependencies` field on the `check-prerequisites` payload (forwarded from `usePrerequisiteState`) and uses it directly. A CitiSignal + EDS+ACCS demo without mesh no longer triggers the api-mesh prereq or surfaces App-Builder gating downstream. The `wizardHelpers.buildProjectConfig` path already used the user's actual selection; this aligns the prereq handler with the same source of truth.

- **Architecture Modal — cross-package optional-deps leak.** The modal-open handler (`useModalState.handleCardClick`) carried the existing `selectedOptionalDependencies` into modal state for the newly clicked package, even when the new package didn't require or offer the deps. Repro: pick Custom (mesh auto-added) → back out → pick CitiSignal → mesh quietly survives in the wizard state for a package that doesn't offer it. The handler now mirrors `handleStackSelect`'s clear-on-no-mesh behavior — sets modal optional deps to `[]` and propagates the cleared value to the parent via `onOptionalDependenciesChange`. Eliminates the silent inheritance.

- **Token validation timeout (`TIMEOUTS.QUICK` → new `TIMEOUTS.TOKEN_VALIDATION`).** The Adobe IMS token-read in `tokenManager.inspectToken` (`aio config get ims.contexts.cli.access_token --json`) was capped at 5s, which routinely failed on slow networks — the 3-attempt retry loop's exponential backoff exited cleanly but the timeout itself was too tight, producing a "token expired, please re-authenticate" cascade where the underlying token was valid the whole time. Bumped to 10s (matching the precedent set by the v1.5.0 `CONFIG_WRITE` bump). The retry loop is unchanged; worst-case bounded auth wall-clock now sits at ~33s, well inside the legitimate auth flow's wall-clock budget.

## [1.0.0-beta.113] - 2026-06-10

### Added

- **Thin-layer storefront cutover (ADR-006 — live for CitiSignal, custom, and b2b).** Reinstates the v1 template-patch system as a generic `codePatchRegistry` with definitions externalized to a `skukla/eds-demo-patches` repo (matching the precedent `contentPatchRegistry` set for content patches). Pipeline integration spans canonical-phase patches (pre-reset, via `fileOverrides` so they land in the same atomic Git Tree commit) and block-phase patches (post-install, via per-file commits with idempotent SHA threading). A unified `patchReportHelper` surfaces unapplied content + code patches in a single warning toast (`reportUnapplied`), replacing the silent debug-log path content patches used previously — CREATE, RESET, and IMPORT flows all surface the toast via `vscode.window.showWarningMessage`. The `EdsStorefrontMetadata.lkgSource` field marks a storefront as thin-layer; when present, the update checker reads the verified canonical SHA from the patches repo's `last-known-good` file (`lkgReader`) instead of comparing against the template's `main`. Storefronts pin to the LKG SHA at **both create and reset** via the new `lkgPinHelper.ts` (create path) and `buildArchiveUrl` SHA-vs-branch helper exported from `githubFileOperations` (reset path) — create and reset produce byte-identical thin-layer repos. **Multi-canonical support** via an optional `lkgFile` field on `CodePatchSource`: most ledgers share the patches-repo root `last-known-good` (citisignal and custom both track `hlxsites/aem-boilerplate-commerce`), while `b2b` tracks `adobe-commerce/boilerplate-b2b-template` and points at `b2b/last-known-good`. The drift gate in `skukla/eds-demo-patches` clones each unique canonical once per run and advances each LKG pointer independently. Three demo packages drive the pipeline today: CitiSignal (PaaS + ACCS), `custom` (PaaS + ACCS), and `b2b` (PaaS + ACCS).

- **`demoBuilder.byom.overlayUrl` setting — universal BYOM overlay registration.** Adds a workspace-level setting that, when populated, gets registered with the AEM Configuration Service as `content.overlay` whenever an EDS storefront is created or reset. The setting takes precedence over any `byomOverlayUrl` baked into `demo-packages.json`; storefronts without the setting configured behave as before. URL validation requires `https://` (or `http://` on a loopback host for local dev) and a 2048-character cap; rejected values log a fingerprint, never the raw URL, so a paste with a query-string secret doesn't leak. Wired into storefront create (`storefrontSetupHandlers`), reset (`edsResetUI`), and the AI reset tool (`edsResetTool`). Block library refresh is intentionally not wired — it runs the EDS content pipeline only, not the Configuration Service path. Companion work tracks separately as a `render-pdp` action in the shared `accs-discovery-service` App Builder app.

- **Wizard step-name tooltips in the collapsed timeline rail.** At narrow viewports (<=1280px) where the SETUP PROGRESS rail collapses to an icons-only column, each step now surfaces its name via a CSS-only `::after` tooltip. The current step's tooltip is persistent so "where am I in the wizard" is always answered without hover; other steps show their tooltip on pointer hover or keyboard focus. Tooltip styling uses Spectrum gray tokens (`gray-200` background / `gray-800` foreground / `gray-300` border) that invert correctly in both light and dark themes; offset, padding, and border-radius use Spectrum dimension tokens (`size-50` / `size-75` / `size-100`).

### Changed

- **Wizard `TwoColumnLayout` has a `rightMinWidth` floor and a vertical stacking breakpoint.** The primitive's right (summary) column gains a default 300px `min-width` so it stays legible while the left column gives up space first (the left's existing 800px `max-width`). At viewports <= 1180px the two columns stack vertically — summary slides under the active column — so the right column never falls below its floor. Affects `AdobeProjectStep`, `AdobeWorkspaceStep`, `ComponentConfigStep`, `GitHubRepoSelectionStep`, and the post-create `ConfigureScreen` uniformly (they all consume the same primitive).
- **Wizard SETUP PROGRESS rail collapses to icons at <=1280px viewport.** Frees ~224px for the main content column. Step labels move into the new tooltips. The rail's `overflow-y` is set to `visible` in collapsed mode so the tooltips escape the 56px column (otherwise the CSS-spec'd `overflow-x: auto` cascade would clip them at the rail's right edge).
- **Prerequisites step: tightened outer margins on the prereqs box** (`margin-top` 20px → 12px, `margin-bottom` 30px → 16px, both via Spectrum dimension tokens). Recovers 22px of vertical space so the Recheck button sits with visible breathing room above the wizard footer at common laptop window heights without falling below the scroll fold.

### Fixed

- **Wizard "Create Repository" button now pins to LKG on the create path** (ADR-006 Step 4b gap fix). The wizard's pre-create-repo button path (`usePreCreatedRepo` branch in `storefrontSetupPhase1.executePhaseGitHubRepo`) was the third of three Phase 1 branches and didn't call the LKG pin step — only the in-Phase-1 `executePhaseNewRepo` and the explicit-reset branch did. As a result, freshly-created b2b storefronts had only the 2 block-phase patches applied; the 3 canonical-phase SKU/slash patches (`product-link-sku-encoding`, `product-link-sku-slash-encoding`, `aem-assets-sku-sanitization`) silently no-op'd. The same gap also affected CitiSignal create flows (its canonical-phase patches were skipped too — masked by the larger block-phase coverage). The fix adds `pinIfThinLayer` to the pre-created branch and extracts an `announcePinAndComplete` helper so the two fresh-create branches share one pin + progress sequence. Regression coverage in `tests/features/eds/handlers/storefrontSetupPhase1-pin.test.ts`.

### Removed

- **Reverted: commerce-connect Slice 1 (PR #44).** The "Join shared storefront" / repoless satellite work merged on develop on 2026-06-09 was reverted on 2026-06-10 ahead of this release so a release build wouldn't carry an unfinished feature. The branch is preserved on origin as `claude/commerce-connect-slice-1-plan-bgVlb` (tip `bddc3aec`); restoring requires either `git checkout` the branch or `git revert` the revert commit (`6985e09b`). Net effect: 116 files reverted, including all `JoinStorefrontScreen`, `resolveJoinLink`, `storefront-share.json` marker, satellite phase machinery, and `JoinDescriptor` plumbing. No user impact (feature never reached a release).

## [1.0.0-beta.112] - 2026-06-07

### Added

- **In-extension MCP server with the full agent tool surface.** The standalone `dist/mcp-server.js` retires. A long-lived in-extension server now owns project state and a per-workspace Unix domain socket; per-project `.mcp.json` files install a thin stdio→UDS proxy that the agent spawns. The server exposes the agent's full project toolset — `list_projects`, `get_project`, `get_component_config`, `update_project_config`, `sync_storefront`, `list_blocks`, `get_block_source`, `promote_block_to_library`, `remove_block_from_library`, plus `get_current_project` — without the extension having to keep a sidecar process alive. Per-connection logging gives every spawned proxy its own log line so timeouts and disconnects are diagnosable. (#2)
- **Sidebar redesign — labeled-zone tiles, wizard timeline moved out.** UtilityBar reorganized into named zones (Quick Actions, Projects, AI). The wizard-step timeline that previously crowded the sidebar moves to the wizard surface itself. StatusDot now always renders so a tile never appears "empty" while data loads. (#3, #34, #35)
- **Always-root home Chat.** "Open AI" from the home grid opens Claude Code anchored at the projects root rather than the per-project workspace. Slice 2 retires the workspace-anchored launch path entirely for the home chat: the projects root is the durable, predictable workspace. Per-project launches still go through the pending-launch replay. (#36)
- **Home-level AI context.** `AGENTS.md`, `CLAUDE.md`, `.mcp.json`, `.claude/skills/`, and `.claude/settings.json` are now generated at the projects root the first time the home chat opens. The home context carries all skills (not a per-project subset) so a single home Chat can act across every project; the AGENTS.md template uses a `<project-name>` placeholder with an explicit "don't parrot the placeholder" instruction so Claude announces the real project from `get_current_project`.
- **Auto-commit/push storefront edits from the home Chat.** A PostToolUse hook in `.claude/settings.json` commits and pushes Edit/Write changes inside the storefront tree the moment they land. Parses tool-input with `node -e` instead of jq/python3/grep so the hook has no host dependency.
- **Per-step progress for "Regenerate AI files".** The AI Capabilities modal's regenerate action now reports `creationProgress` per step (install storefront deps → write AGENTS.md → write MCP config → write skills → finalize) with a determinate progress ring once a percentage is known. The pre-progress fallback uses neutral copy ("Checking AI setup…") so the same modal frame covers both verify-on-mount and click-to-regenerate without misleading users. (#39)
- **Collaborator-gated early-access update channel.** `Demo Builder: Check for Updates` gains an "Early Access" channel alongside Stable. Eligibility checks the user's collaborator status against the source repo before exposing pre-release builds, so the channel can ship publicly without leaking unreleased work to non-collaborators. (#41)
- **EDS site-scraping Phase 1 + capability discovery overhaul.** New scraping path collects deployable assets from an existing EDS site so a brand-new project can be seeded from a live demo. The AI capability discovery surface (formerly the AI tile) is reframed around what the AI can do in this project — MCP servers as the primary signal, skills as a collapsible summary — and lives behind the new "View AI Capabilities" link.
- **`remove_block_from_library` MCP tool.** Symmetric counterpart to `promote_block_to_library` — removes a block entry from `component-definition.json`, deletes its `.da/library/blocks/<id>.html` doc page, removes its row from `.da/library/blocks.json`, and republishes. Lets the agent walk back a custom block it added.
- **`promote_block_to_library` MCP tool (8th project tool).** Registers a custom block in DA.live's authoring picker so a block created via AI is immediately drag-and-droppable in the DA.live editor. Four sub-steps: append entry to `component-definition.json` (commit + push); upsert the doc page at `.da/library/blocks/<id>.html` (overwrite-always — supports AI variant iteration); append a row to `.da/library/blocks.json` (read-merge-rewrite — idempotent on `name` collision); publish via Helix Admin (preview + publish). Inputs validated by Zod: `projectName`, `blockId` (regex `^[a-zA-Z0-9_-]+$`), `title`, `unsafeHTML` (≤100K chars), and optional `description` (≤1,000 chars) — persisted to `component-definition.json::components[].description` and rendered as a picker-tile tooltip by the EDS authoring runtime. (#4)
- **`register-custom-block` skill** — 10th demo-builder skill. Instructs AI agents to call `promote_block_to_library` after writing block source files so the block appears in DA.live's picker. Linked from `commerce-block-mapper.md` and `header-nav-footer.md`.
- **"Refresh Block Library" dashboard action.** EDS-only kebab item under the More menu (between Components and Dev Console). Triggers `executeEdsPipeline({ includeBlockLibrary: true, skipContent: true, skipPublish: false, blockCollectionIds: [] })` — the empty array is load-bearing: it routes the rebuild to read `component-definition.json` from the USER's repo (not the template), so MCP-promoted blocks survive the destructive rebuild.
- **Public `appendBlockToLibrary`, `upsertBlockDocPage`, `ensureBlockDocPages` on `DaLiveContentOperations`.** `appendBlockToLibrary` does read-merge-rewrite of the library sheet (idempotent). `upsertBlockDocPage` (new) is overwrite-always — used by the MCP promote flow so AI variant edits land on the published page. `ensureBlockDocPages` (now public) stays non-destructive — used by the template rebuild path to preserve human-authored doc pages.
- **`ErrorCode.INVALID_OPERATION`** — surfaced when a project-shape-gated action runs against an inapplicable project (e.g., the EDS-only Refresh Block Library kebab item invoked on a non-EDS project).
- **In-place project Dashboard rendering.** Clicking a project from the home grid renders its Dashboard in the existing tab; the workspace is anchored only when the user takes an action that needs the per-project context. Combined with landing on the Dashboard after a workspace reload, this removes the long round-trip every project click used to incur. (#31)
- **Diagnostics in the palette + MCP tool surface in the report.** `Demo Builder: Diagnostics` is now a palette command, and its output enumerates the MCP servers, their tool counts, and per-server status — the same view available in the AI Capabilities modal — so a user can paste a diagnostics dump into a bug report without leaving the palette.
- **Explicit "Paste Token" notification for the DA.live token input.** The token entry box now opens only after an explicit notification action, so it never appears unprompted during unrelated EDS flows.
- **User-friendly handoff convention for agents.** A shared convention for how an agent should announce a handoff between skills (what it did, what it expects next) so chained agent runs read coherently.
- **CI: typecheck + lint + test workflow.** GitHub Actions runs typecheck, lint, and the Jest suite on every push/PR. Replaces the previous local-only gate.

### Changed

- **Drop the AI tile, promote "Author in DA.live" to Primary.** The dashboard's AI tile has been folded into the "View AI Capabilities" link in the status grid; the slot it freed promotes the more frequently used "Author in DA.live" action.
- **Adobe-setup StepLogger ID canonicalized to `adobe-auth`.** Wizard step IDs and log channel keys for the unified Adobe setup step now align so a single logging context covers the whole step.
- **Block library lifecycle documentation.** `src/features/eds/README.md` adds a "Block library lifecycle (post-setup)" subsection describing the three paths: initial destructive setup (`createBlockLibrary`), incremental promote via the MCP tool (`appendBlockToLibrary` + `upsertBlockDocPage`), and user-initiated destructive refresh via the dashboard kebab.
- **`upsertBlockDocPage` return type collapsed to `'written' | 'failed'`.** The previous `'created' | 'overwritten' | 'failed'` shape forced an extra DA.live HEAD round-trip on every promote call just to label the result. The MCP handler treated both as success and never surfaced the distinction, so the probe was pure overhead. The doc page is still overwritten unconditionally — only the return label changed.

### Fixed

- **Prompt Library: load merged prompt list on mount.** `AiOverviewScreen` previously seeded `userPrompts` from `project.aiPrompts` only — which is the per-project subset — so pinned (globalState) prompts were invisible until the user edited or added one. The screen now calls `list-ai-prompts` on mount and seeds from the merged response, matching the post-action behavior.
- **MCP socket points at the projects root, not the project path.** Under the always-root home Chat model, the in-extension MCP server listens on a socket keyed to the open workspace folder. Per-project `.mcp.json` files were keying the proxy socket to the per-project path instead, producing `demo-builder timed out` for every project loaded after a Chat reload. The writer now resolves the socket to `path.dirname(project.path)` so the proxy reaches the live server. Existing `.mcp.json` files written before this fix need to be regenerated via the "Regenerate AI files" action.
- **Home AGENTS.md no longer parrots a hardcoded project name.** The "Working on <project-name>…" example previously hardcoded a literal project name, which Claude was copying verbatim into responses ("Working on citisignal-b2b…" on every project). Replaced with a `<project-name>` placeholder and an explicit "do NOT parrot the placeholder" instruction; Claude now substitutes the actual name from `get_current_project`.
- **AI Capabilities modal: neutral loading copy.** The modal's busy-without-progress fallback previously read "Reinstalling storefront dependencies and rewriting AI files. This can take up to a minute." That copy fits the regenerate flow but the modal is also busy during the verify-ai-setup that runs on every dashboard mount — no install, no rewrites, no minute. Neutral copy ("Checking AI setup…") fits both; the per-step LoadingDisplay still surfaces once `creationProgress` arrives.
- **MCP proxy reconnect cascade no longer exhausts file descriptors.** The proxy was retrying connection at full speed when the server socket went away (extension reload, server restart), opening so many failed sockets that the host hit its EMFILE ulimit. Reconnect now backs off exponentially with a cap, and a single in-flight retry is enforced per proxy. (#40)
- **AI "Verifying" badge color matches transient-state convention.** Was rendered in the same color as "Ready", giving no signal that a verify was in flight. Now blue, matching the convention used elsewhere for transient/loading states. (#38)
- **Drop the redundant "AI Ready" label to "AI".** The status grid already shows a colored dot for health; the trailing " Ready" suffix on every row was noise. (#35)
- **StatusDot always renders.** Falls back to a default color when no status is set, and uses inline display so it never collapses to zero width in a narrow column. (#34)
- **AI Capabilities modal title.** Was using a placeholder string; now reads "AI Capabilities". (#30)
- **A pending Chat replay no longer suppresses the cold-start projects list.** The pending-launch replay handler was running before the projects list rendered, leaving the home grid blank on first open if a Chat launch was queued. The handler now defers until after the cold render. (#31)
- **MCP proxy stays connected across a VS Code reload.** The socket the proxy connected to was being held by the previous extension host process; the proxy now reconnects to the new server's socket after a reload window instead of failing the first request.
- **`crypto.randomBytes` for OAuth state (Node 18 compat).** `crypto.randomUUID` is available everywhere we target, but the DA.live OAuth flow runs in a context that occasionally lacks WebCrypto. `randomBytes(16).toString('hex')` is the safe replacement.
- **GitHub App installation verified before declaring code sync ready.** The setup flow was marking the AEM Code Sync step complete as soon as the OAuth flow finished, even if the App hadn't been installed on the target repo. Now probes for the installation before claiming success.
- **DA.live token recognized when obtained via the `da-auth` skill.** The token mirror now bridges both ways — extension-stored token reaches the skill cache, and a skill-acquired token reaches the extension. Resolves the "agent says signed in, extension says not" split.
- **DA.live and GitHub tokens resolved from the live session for promote/sync.** The MCP promote and storefront-sync paths were reading tokens from extension state only; now they fall back to the live Claude session's resolved tokens so an agent run that signed in mid-conversation doesn't have to wait for an extension restart.
- **DA.live agent sign-in opens a native token input (no webview).** The previous webview-based input collided with the chat surface; the native VS Code input box keeps focus and dismissal predictable.
- **`remove-custom-block` skill classified as demo-builder.** Was previously bucketed under "unknown" in the skill inspector because the skill frontmatter shape changed; classifier updated. (#29)
- **OAuth timeout timer cleared when the flow settles.** A success path was leaving the timer armed, which fired a spurious "OAuth timed out" later in the session.
- **Encode dots in cwd when probing the Claude Code session store.** Session-store filenames URL-encode the workspace path; dots in the path were being passed through and missing the right session.
- **Diagnostics "installed" check uses exit code, not just no-throw.** A non-zero exit with no thrown error was being treated as "installed" for a few tools; now requires exit code 0. Also runs `git`/`fnm` version checks through a shell so PATH resolution matches what the user sees in a terminal. (#26, #25)
- **Throttle update check; gate `claude --continue` on prior session.** Update checks no longer run on every activation tick (throttled to a sane interval). `claude --continue` is only invoked when a session for the current workspace actually exists; otherwise the launch falls through to a cold spawn instead of erroring.
- **Lint: consolidate duplicate imports, drop unused vars.** A pass over the lint report so the rules can stay strict in CI.

### Refactored

- **Soft-deprecation cleanup pass.** Removed deprecated `TokenManager.getAccessToken` (L4c), deprecated `ComponentInstance.endpoint` (`meshState` is now the sole source — L3.3), dead `ComponentHandler` class, deprecated `RawComponentRegistry.components` v2.0 field, deprecated `componentHasEnvVars` (callers migrated to `hasComponentEnvVars`), deprecated `createBundleUris`/`BundleUris` aliases, deprecated `getWebviewHTMLWithBundles` alias, empty deprecated `webviewHTMLBuilder` stub, deprecated `getProjectDirectory` (inlined into `getTerminalCwd`), zero-caller deprecated `resetViewModeOverride`, the unwired DA.live Org Config feature, deprecated `resetLogsViewState` (replaced by `sessionUIState.reset()`), deprecated `DebugLogger.toggle()`, mesh back-compat handler re-exports + dead static alias, deprecated `HandlerRegistryMap` type, deprecated `ErrorDisplay` component, legacy `WizardStep` union IDs with no real callers, write-only deprecated `existingRepoVerified` field, redundant `editMode` boolean (subsumed by `wizardMode`), the `method` option on `helix.callHelix` (always GET in practice), and a sweep of ts-prune-flagged dead exports.
- **Home context carries all skills for the single home Chat.** The skill writer for the home AGENTS.md no longer filters skills by per-project shape — the home Chat acts across all projects.
- **Parse hook tool-input with `node -e` instead of jq/python3/grep.** The PostToolUse git-sync hook had three forks of shell parsing for the same input; `node -e` is the one runtime the extension already guarantees.
- **Cyclomatic complexity reduced via helper extraction (EDS).** Several EDS pipeline functions were over the lint threshold; split into small named helpers without changing behavior.
- **Test SOPs: injection seams over leaf-module mocks.** Codified the project's testing standard — production code carries explicit injection seams; tests inject through them instead of `jest.mock`-ing leaf modules. Migrated the 6 `demo-packages.json` leaf mocks to the seam and emptied the allowlist.
- **Oversized test files split below the max-lines threshold.** `useDashboardStatus.test.ts` and several EDS/components/AI test files split into per-aspect files so the CI size check can stay strict. (#5)

### Security

- **`unsafeHTML` sanitization at the MCP boundary.** `promote_block_to_library` now runs AI-supplied `unsafeHTML` through `sanitize-html` before writing it to either `component-definition.json` or `.da/library/blocks/<id>.html`. Strips `<script>`, event handlers (`on*`), `javascript:` URLs, framing tags (`<iframe>`, `<object>`, `<embed>`), and disallowed schemes. Allowlist permits the EDS authoring block vocabulary plus `class`/`id`/`data-*`/`aria-*`. Defense-in-depth: the trust boundary intentionally extends to the AI for this tool, but the sanitizer blunts prompt-injection / confused-deputy paths from poisoning the user's published doc page and committed component definition.

## [1.0.0-beta.111] - 2026-05-28

### Added

- **Chat-first AI experience.** The Claude Code terminal opens as an editor tab next to Project Dashboard. A new wand icon in the sidebar `UtilityBar` is the single AI entry point: cold click launches the chat directly; with a chat alive, opens a QuickPick of the merged prompt list (pinned first) + "Manage prompts…". Selecting any prompt focuses the live terminal and injects via bracketed paste; "Manage prompts…" opens the Prompt Library. New commands: `demoBuilder.openAiExperience` and `demoBuilder.aiMenu`.
- **Prompt Library webview.** The former AI surface (`AiOverviewScreen`) repurposed as a roomy on-demand prompt-management surface, reached via the wand QuickPick's "Manage prompts…" row or the `Demo Builder: Manage AI Prompts` palette entry. Full multi-line CRUD via `PromptEditDialog`. Pinned prompts persist globally (`demoBuilder.ai.globalPrompts`) and appear in every project; unpinned prompts persist in the current project's `.demo-builder.json`. Pinning is a cross-scope move; listing returns the merged deduped collection.
- **Terminal prompt delivery.** On spawn, the prompt rides `claude --continue -- '<prompt>'` (race-free; auto-submits). On reuse, the prompt is injected into the live REPL via bracketed paste (CSI 200~/201~) — pre-fills the input for the user to send. Clipboard write remains the always-on fallback, with a once-ever tip toast explaining the contract.
- **Workspace-anchored project launches.** When the home-grid kebab "Open AI" or a Prompt Library prompt is clicked for a project that's NOT the current workspace, Demo Builder writes a pending-launch record (`PENDING_CLAUDE_LAUNCH_KEY`) and calls `vscode.openFolder`; an activation handler replays the launch against the now-anchored workspace so per-project skills / `.mcp.json` / `AGENTS.md` load correctly.
- **AI health/capability split on the Project Dashboard.** A passive "AI Ready" badge (driven by `verify-ai-setup`) communicates health only. A separate "View Skills (N)" link in the dashboard status grid opens the new `AiSkillsModal` — a lean name-only list of installed skills with a "Regenerate AI files" action. The dashboard "AI" tile now launches the chat surface, not the Prompt Library.
- **AI inventory backend.** Three `vscode-free` inspector services in `src/features/ai/` populate an `inventory` payload on `AiVerificationResult`:
  - `skillInspector` walks `.claude/skills/`, parses YAML frontmatter, classifies skills as `demo-builder`, `adobe`, or `unknown`.
  - `mcpInspector` spawns each `.claude/mcp.json` server via `@modelcontextprotocol/sdk` (stdio client) and returns its tool list. 5-minute TTL cache (success-only). 15s per-server timeout. SDK env allowlist (`PATH`, `HOME`, `USER`, `SHELL`, `TERM`, `LANG`, `TMPDIR`) — extension host secrets do NOT leak to spawned children.
  - `sessionMcpDetector` reads `~/.claude.json::claudeAiMcpEverConnected` cross-referenced with `~/.claude/mcp-needs-auth-cache.json` (best-effort; undocumented Claude Code internal state).
  - `gatherInventory(projectPath)` orchestrates the three via `Promise.allSettled` so one inspector failing degrades to an empty list with a matching `*Error` field for the UI.
  - `inspect-mcp` message handler forces a cache-clearing refresh (per-server or all).
- **AI context file generation at project creation.** At finalization (Phase 6), three writers generate AI agent context files for each project:
  - `AGENTS.md` (project root) — universal AI context (Claude/Copilot/Cursor/Gemini); 8 sections covering endpoints, storefront paths, block libraries, and example prompts.
  - `CLAUDE.md` (root + `.claude/`) — one-line `see @AGENTS.md` pointer files.
  - `.claude/mcp.json` and `.mcp.json` — Demo Builder MCP server entry.
  - `.claude/settings.json` — PostToolUse git-sync hook for EDS storefronts.
  - `.claude/skills/` — three Demo-Builder-specific lifecycle skills (`add-component.md`, `sync-changes.md`, `update-credentials.md`).
  - All three writers run concurrently via `Promise.allSettled`; failures are collected and thrown as a single combined message.
- **Standalone MCP server** (`dist/mcp-server.js`). Separate Node.js stdio process (no VS Code dependency) exposing 7 tools to AI agents: `list_projects`, `get_project`, `get_component_config`, `update_project_config`, `sync_storefront`, `list_blocks`, `get_block_source`. Discoverable via consent-gated `~/.claude.json` registration on extension activation, and via project-local `.mcp.json` written during project creation.
- **Adobe AEM skills auto-installed when EDS Storefront is chosen.** `skillsWriter.ts` copies `aem-block-developer`, `aem-content-modeler`, `aem-dropin-developer`, `aem-project-manager`, `aem-researcher`, `aem-tester` from `node_modules/@adobe-commerce/commerce-extensibility-tools/dist/` into `.claude/skills/aem-*` when the component declares an `aiSkillBundle` in its definition.
- **`AdobeMcpUpdateChecker`.** `Demo Builder: Check for Updates` now surfaces updates to `@adobe-commerce/commerce-extensibility-tools` alongside the existing fork / template / component / add-on sources. Applying the update runs `npm update` in the storefront and re-runs `generateAIContextFiles` so the skill bundle stays in sync.
- **Kebab "Copy prompt" item** on every prompt card in the Prompt Library. Dispatches the `copyAiPrompt` handler, which writes the prompt body to the clipboard and shows a brief confirmation toast. Logs the prompt name only — never the body.
- **Store discovery cascade auto-selection.** When website/storeGroup/storeView discovery returns a single deterministic option at any level, the wizard auto-selects it and advances to the next level. EDS handler refactor consolidates the discovery flow into a single `handleDiscoverStoreStructure` handler.
- **ADR-004: Claude Code (CLI) as the AI Harness** (`docs/architecture/adr/004-claude-code-harness.md`). Documents the harness decision and three amendments: workspace anchoring (2026-05-24b), terminal prompt delivery via launch arg (2026-05-26), and extension-surface retirement (2026-05-27).

### Removed

- **Extension surface for Claude Code.** `demoBuilder.ai.surface` and `demoBuilder.ai.dockToRight` settings removed. The wand QuickPick requires inserting prompts into the LIVE chat; the Claude Code VS Code extension's URI handler opens a new chat on every launch, with no public API to inject into the running one — that contract can't work with a per-launch-new-chat surface. The terminal surface is now the only path. Also removed: the `vscode://anthropic.claude-code/open` URI launch, `claudeCode.preferredLocation` synchronization, every once-ever flag/dialog tied to the extension surface (extension-detected offer, mismatch warning, sessions-browser auto-open, first-launch dialog, dock-to-right offer), the `handleBrowseClaudeSessions` and `handleMarkSessionsBrowserAutoShown` handlers, and the `migrateHarnessSetting` migration code. `verify-ai-setup` no longer carries `extensionInstalled`, `onboardingCompleted`, `sessionsBrowserAutoShown`, or `surface` fields. `resetAiOnboardingState` clears the legacy flag/setting keys so users upgrading from any prior Demo Builder version don't carry dead state forward.
- **Dormant VS Code chat participant.** `vscodeChatParticipant.ts` and its tests deleted.
- **External MCP entries from generated configs.** Adobe-hosted MCPs (DA.live, Commerce, AEM Content) live at Claude Code's session level via its catalog; Demo Builder's per-project entries duplicated those (with worse, unauthenticated versions) and were not loading.
- **`.cursor/mcp.json` and `.codex/mcp.json`** generation. Cursor and Codex read `.mcp.json` natively.
- **Skill templates trimmed from 13 to 3.** Removed `add-block`, `add-custom-block`, `configure-eds`, `create-block`, `edit-block-library`, `modify-content`, `update-styles`, `use-aem-content-mcp`, `use-commerce-dev-mcp`, `use-da-live-mcp`. EDS storefront skills now come from Adobe's `@adobe-commerce/commerce-extensibility-tools` package.
- **Unused `helixToken` plumbing.** Removed once the only consumer (aem-eds MCP entry) was removed.
- **Settings hard-deleted**: `demoBuilder.ai.externalMcpServers`, `demoBuilder.ai.mcpConfigTargets`, `demoBuilder.ai.includeBoilerplateSkills` (no soft deprecation).

### Changed

- **`AGENTS.md` replaces `.claude/CLAUDE.md`** as the primary AI context file — universal across Claude / Copilot / Cursor / Gemini. Root `CLAUDE.md` and `.claude/CLAUDE.md` become one-line `see @AGENTS.md` pointer files.
- **`BaseCommand.createTerminal(name, cwd?, location?)`** extended with an optional third `location` argument so callers can request editor-area terminals (used by the chat-first flow). Backward-compatible — existing call sites without `location` keep panel placement.

### Refactored

- **Shared sanitization module.** `sanitizeTemplateValue`, `sanitizeGithubSlug`, and `sanitizeUrl` extracted from `aiContextWriter.ts` and `skillsWriter.ts` into `src/features/project-creation/services/sanitization.ts`.
- **Oversized AI test file splits.** `AiOverviewScreen.test.tsx`, `aiHandlers.test.ts`, and `mcpServer.test.ts` split along describe boundaries using a `*.testUtils` + per-aspect-sibling pattern. The 7 remaining non-AI oversized test files are tracked in `.rptc/backlog/2026-05-27-oversized-test-file-splits.md`.

### Security

- **`sanitizeUrl` protocol + bracket validation.** `aiContextWriter.ts` validates Commerce and MCP endpoint URLs against an `https://` allowlist before interpolating them into Markdown output. Non-https values (e.g. `javascript:`) are replaced with `[invalid URL]`. URLs that pass the `https://` check are additionally stripped of `]()` characters to prevent Markdown link injection.
- **Full symlink-resistant path traversal protection in MCP server.** `assertInsideProject` canonicalizes both `projectPath` and the resolved path via `fs.realpath` before the prefix check. Prevents symlink-based escapes from the project directory; fixes legitimate access failures on macOS where `/tmp/proj` resolves to `/private/tmp/proj`.

### Migration Notes

- **Existing projects.** Open the project, then trigger `Regenerate AI files` (reached from the dashboard's `AiSkillsModal` via the "View Skills" link, or the palette) to migrate to the new shape (AGENTS.md + pointer files + slim MCP config + 3 lifecycle skills + Adobe AEM bundle if applicable). Demo Builder does not delete legacy AI files — remove `.cursor/mcp.json`, `.codex/mcp.json`, and any dropped skill files from `.claude/skills/` manually.

### Known Limitations

- **MCP config files contain machine-specific paths.** `.claude/mcp.json` and `.mcp.json` hold absolute paths to the Demo Builder MCP server binary. These files are automatically added to `.gitignore`. No credentials are written to these files — only machine paths.
- ~~**PostToolUse hook env var unverified.**~~ Confirmed wrong and fixed in [Unreleased] — the variable is never set, so the hook silently did nothing from this release until then.

## [1.0.0-beta.110] - 2026-04-14

### Changed
- **Build: webpack → esbuild for webview bundles**: Replaces webpack's 4-bundle code-split output (runtime + vendors + common + feature) with a single self-contained esbuild IIFE bundle per webview entry point. VSIX size drops from 15.3 MB to 5.8 MB (62% reduction, 528 files → 68 files).

## [1.0.0-beta.109] - 2026-04-13

### Fixed
- **Config Service lookup key**: `buildSiteConfigParams` now uses DA.live org/site as the Configuration Service lookup key instead of GitHub repo identifiers. The da.live editor resolves preview URLs from the DA.live site path; using GitHub identifiers caused "invalid fstab" errors when the site name differed from the repo name.
- **fstab input validation**: `generateFstabContent` validates `daLiveOrg` and `daLiveSite` for characters unsafe in URL path segments (newlines, whitespace, colons) before constructing the mountpoint URL.
- **EDS Reset bounded loop**: Replaced `while(true)` with `while(pipelineAttempt <= MAX_REAUTH_ATTEMPTS)` to make the DA.live re-auth retry bound explicit.

### Security
- **SSRF protection in useAutoStoreDetect**: URL protocol is validated to `http:` or `https:` before forwarding `baseUrl` to store discovery, preventing Server-Side Request Forgery via `file://`, `ftp://`, or other non-HTTP schemes in component config fields.
- **SSRF protection in extractResetParams**: `repoOwner`, `repoName`, `daLiveOrg`, and `daLiveSite` are validated against the slug allowlist (`^[a-zA-Z0-9_-]+$`) before they reach Helix Admin API and DA.live URL construction. Invalid slugs return `CONFIG_INVALID` without making any outbound request.

### Refactored
- **EDS Reset static imports**: Removed all 24 dynamic `await import()` calls in `edsResetService.ts`, replacing them with static top-level imports for tree-shaking and load-time consistency.
- **EDS Reset helper extraction**: Decomposed oversized functions in `edsResetService.ts` into focused private helpers: `reinstallBlockLibraries`, `collectLibrarySources`, `installWithBlockLibraries`, `installInspectorOnly`, `publishConfigAndRegisterSite`, `handlePipelineAuthRetry`, `runContentPipeline`, `finalizeReset`, and `assertValidGitHubSlug`.
- **EDS Reset mesh helpers extracted**: `redeployApiMesh` and `deployMeshAndPersist` moved to `edsResetMeshHelper.ts`, keeping `edsResetService.ts` within a manageable size and isolating the Adobe I/O auth re-validation logic.
- **EDS Reset params extracted**: `EdsResetParams`, `EdsResetProgress`, `EdsResetResult`, `ExtractParamsResult`, `assertValidGitHubSlug`, and `extractResetParams` moved to `edsResetParams.ts`. Re-exported from `edsResetService.ts` for backward compatibility.
- **EDS Reset repo helpers extracted**: `resetRepoToTemplate`, `reinstallBlockLibraries`, `collectLibrarySources`, `installWithBlockLibraries`, `installInspectorOnly`, and `fetchPlaceholderFiles` moved to `edsResetRepoHelper.ts`. Brings `edsResetService.ts` to ~330 lines.
- **`mapPipelineProgress` extracted**: Inline progress-mapping callback in `runContentPipeline` extracted to a named function.
- **`handleResetError` extracted**: Catch block in `executeEdsReset` extracted to a named function, trimming the function under 50 lines.
- **ArchitectureModal Extraction**: Extracted step content into `ArchitectureStepContent` and `BlockLibrariesStepContent` sub-components. Extracted modal state management into `useModalState` hook. Generalized step navigation from hardcoded 2-step to computed N-step sequence.
- **useComponentConfig Narrow Interface**: Replaced `WizardState` dependency with specific props (`selectedStack`, `componentConfigs`, `packageConfigDefaults`), making the hook reusable outside the wizard context.
- **Prop Grouping**: Grouped related props into domain-specific objects (ArchitectureStepContent) to reduce prop drilling.
- **BlockLibrariesStepContent prop rename**: Event handler props renamed from `handle*` to `on*` convention (`onBlockLibraryToggle`, `onCustomLibraryToggle`, `onOpenCustomSettings`).

### Added
- **storeFieldHelpers**: Shared helpers (`isWebsiteCodeField`, `isStoreCodeField`, `CONNECTION_FIELDS`, `STORE_GROUP_IDS`) for routing store config field rendering across components.
- **useAutoStoreDetect**: Hook that watches connection fields and triggers store discovery automatically when all required fields are filled.
- **`storeDiscoveryData` on `WizardState`**: New optional field (`storeDiscoveryData?: CommerceStoreStructure`) persists the discovered store structure (websites, store groups, store views) across wizard steps.
- **`currentComponentConfigs` on `SharedState`**: New optional field (`currentComponentConfigs?: ComponentConfigs`) syncs user-entered component config values from the webview to the extension host, enabling credential access during store discovery without re-passing them in each postMessage payload.
- **Customer Group removed from `optionalEnvVars`**: Removed `ACCS_CUSTOMER_GROUP` and `ADOBE_COMMERCE_CUSTOMER_GROUP` from component service group `optionalEnvVars` lists. The storefront auth dropin manages customer group headers at runtime.

### Changed
- **Connect Commerce wizard step**: Replaces "Settings Collection" with a simplified single-column layout and progressive disclosure. Repositioned after Adobe auth steps so Commerce connection happens right after workspace selection. Shows for all flows (no longer conditional on `showWhenNoStack`).

## [1.0.0-beta.108] - 2026-03-25

### Changed
- **AEM Assets Enabled by Default**: EDS storefronts now default to AEM Assets enabled (`commerce-assets-enabled: true`). All demo backends have AEM Assets integration configured; users can disable in Configure if needed.
- **Customer Group Field**: Removed auto-populated default hash from `ACCS_CUSTOMER_GROUP` and `ADOBE_COMMERCE_CUSTOMER_GROUP`. The storefront auth dropin handles customer group headers automatically at runtime. Field remains optional for B2B Shared Catalog edge cases.

### Added
- **Multi-Site Research Documentation**: Comprehensive design research for multi-site storefront feature including repoless architecture, Commerce store structure discovery, per-site configuration, and content data management (`docs/research/`).

## [1.0.0-beta.107] - 2026-03-24

### Added
- **Optional API Mesh**: API Mesh is now optional and driven by demo package configuration. Each package declares `requiresMesh` (true/false/'optional'). Storefronts can override at the storefront level.
- **Mesh Toggle in Architecture Modal**: Custom projects show an "Include API Mesh" toggle. Curated packages respect their definition without user choice.
- **Conditional Wizard Steps**: Adobe Auth, I/O Project, and Workspace steps are hidden when no mesh is selected. Timeline updates live as the user toggles mesh.
- **Merged Config Generator**: `mergeComponentConfigs()` replaces component-specific lookups. The config generator no longer knows which component owns which env var.
- **Tests for Mesh Resolution**: 8 tests for `getResolvedMeshRequirement`, 8 tests for `mergeComponentConfigs`.

### Changed
- **Progress Step Refactoring**: Deployment phases split from 5 → 7 (repository, storefront-code, code-sync, site-config, content, block-library, publish). Reset steps expanded from 6-7 → 11-12.
- **Wizard Step Rename**: "Deploy Mesh" → "Create Project" throughout the wizard.
- **Review Step Layout**: Project Configuration spans full width when no Adobe I/O section.
- **Storefront Setup Payload**: Now includes explicit `dependencies` field for mesh-aware auth decisions.

### Fixed
- **Inspector Tagging**: Fixed `SDK_CONFIG is not defined` — was referencing wrong constant (`SDK_SOURCE`).
- **Block Doc Page 404s**: Downgraded from warning to debug level (expected for blocks without CDN doc pages).
- **ConfigService 409**: Logged at info level instead of error (handled scenario: delete + re-create).
- **Phase 5 Config Sync**: Removed `meshState.endpoint` guard that blocked config.json push for meshless projects.
- **Review Step Continue**: Adobe I/O selections only required when mesh is in dependencies.
- **BrandGallery Truthy Bug**: `pkg.requiresMesh` used strict `=== true` instead of truthy check that matched `'optional'`.
- **Stack Change Propagation**: `handleStackSelect` now propagates optional deps immediately for live timeline updates.

## [1.0.0-beta.106] - 2026-03-18

### Added
- **Custom Block Library Docs**: Documentation for creating standalone block libraries compatible with the Demo Builder (`docs/systems/custom-block-libraries.md`)

### Fixed
- **Folder Mapping Re-Auth**: 401 responses from the Configuration Service now throw `DaLiveAuthError`, triggering the existing mid-pipeline re-auth prompt instead of silently skipping folder mapping. Non-auth failures are logged at error level with a visible UI warning about product detail page impact.
- **CLI Warning Stripping**: `aio` CLI upgrade warnings mixed into stdout no longer break JSON parsing. Uses JSON-character filtering to keep only parsable content, with stderr fallback for CLI versions that write JSON to stderr.
- **Org Mismatch Detection**: When the CLI org context doesn't match the authenticated org (causing 403 on project listing), the error message now tells the user to run `aio console org select` instead of showing the generic "Failed to load projects."
- **Case-Insensitive Org Matching**: Organization name resolution now uses case-insensitive, whitespace-trimmed matching with ID fallback, preventing silent fallback to a broken org context.
- **Inspector SDK Lint Errors**: Vendored `scripts/demo-inspector-sdk/` files are now added to `.eslintignore` during storefront setup, preventing GitHub Actions build failures.
- **Custom Block Library Settings Sync**: Adding a custom block library via VS Code settings while the Architecture Modal is open now immediately shows the new library without needing to close and re-open the modal.

## [1.0.0-beta.100] - 2025-03-13

### Added
- **Upstream Sync System**: Detect and sync forked source repos with their upstream via GitHub merge-upstream API
- **Add-on Update Detection**: Block library and Demo Inspector SDK commit-SHA comparison against source HEAD
- **B2B Feature Packs**: Bundle blocks, config flags, initializers, and dependencies into installable feature packs
- **B2B Commerce Demo Package**: New B2B demo package with addon and config flag injection
- **Isle5 Demo Package**: Branded demo package with native block library
- **Demo Inspector SDK Vendoring**: Vendor SDK files and tagging script into storefront at project creation
- **Block Library Selection UX**: Multi-step architecture modal for selecting block libraries during project creation
- **Global Block Library Selection**: Dynamic block discovery with settings-based custom library support
- **Config-Driven Block Collections**: Block collection source and handler extraction driven by configuration
- **DA.live Bookmarklet Setup**: New command for DA.live bookmarklet setup with extracted `openUrl` utility
- **Content Patches**: ACCS content patch to replace Orchard7 with Orchard1-1 on index page
- **Auth Route Stub Pages**: Create stub pages for auth routes missing from source content
- **Column-Based Brand Tiles**: Column layout with compact expansion and settings sync for brand selection

### Changed
- **Block Library Sources**: Switched Isle5 source from fork to upstream repo; renamed library IDs for clarity
- **Authentication Performance**: Update `console.where` cache instead of clearing after entity selection
- **Projects Dashboard**: Sort projects alphabetically for deterministic grid ordering
- **Update Pipeline**: Shared `githubApiClient` module centralizes GitHub API calls across all update services
- **Update Pipeline**: Removed dead code and simplified update service internals

### Fixed
- **EDS Content Copy**: Filter CDN doc page copy to installed blocks only; fall back to CDN index when DA.live list API returns 0 files
- **EDS Content Enumeration**: Enumerate content via DA.live list API to include nav/footer fragments
- **EDS Block Installation**: Preserve template blocks during block library installation; merge component-models.json and component-filters.json
- **EDS Block Deduplication**: Deduplicate blocks across multiple block libraries
- **EDS Rate Limits**: Batch preview DELETEs and handle 429 rate limits from Helix Admin API
- **EDS Auth Recovery**: Add DA.live re-auth recovery to EDS reset pipeline and DaLiveAuthError recovery to phases 2-3
- **EDS DA.live Token**: Use DA.live token for all DA.live API calls in content setup
- **EDS Helix DELETE**: Use DA.live Bearer token for DELETE operations to bypass "source exists" restriction
- **EDS Patch Fetches**: Deduplicate concurrent external patch fetches
- **EDS Navigation**: Patch nav registration link to match create-account path
- **EDS DA.live Org**: Sync DA.live default org into input field on async arrival
- **EDS Block Doc Pages**: Add section wrapper to block doc pages and always overwrite; copy pages from content sources for Custom projects
- **EDS CDN Probe**: Probe customer auth pages in CDN fallback content copy
- **EDS Mid-Pipeline Auth**: Add mid-pipeline auth guard for mesh redeployment and fix config service registration
- **Updates**: Decouple npm install from buildScript gate and check extraction exit code
- **Updates**: Add repoUrl fallback for components not in components.json
- **Brand Tiles**: Preserve JSON config order for brand tiles instead of alphabetical sort
- **B2B**: Rename B2B brand card to "B2B Boilerplate"

### Security
- **Helix API Keys**: Migrate from globalState to SecretStorage

### Refactored
- **Authentication**: Decompose entity services, simplify perf tracking, consolidate DaLiveAuth; consolidate auth guards and remove dead code
- **EDS**: Remove bulk unpublish dead code and simplify to page-by-page DELETE; remove unused selectedAddons parameter
- **Inspector**: Remove git submodule infrastructure (dead code after inspector removal); remove demo inspector from extension and clean up stale docs
- **ESLint**: Resolve all ESLint errors and warnings across codebase

### Performance
- **EDS Unpublish**: Batch Helix live partition unpublish with concurrency 5

### Fixed (Prior Unreleased)
- **Prerequisites Node.js Installation**: Fixed fnm list ENOENT errors by adding shell context to all fnm list commands
- **Prerequisites UI**: Added milestone substep display showing "(Step X of Y)" for multi-step operations with progress milestones
- **Authentication Flow**: Fixed fnm ENOENT errors during environment setup when VS Code launched from Dock (non-terminal launch)
- **Adobe CLI Commands**: Fixed all aio commands (auth, config, org/project selection, mesh deployment) failing with ENOENT when VS Code launched from Dock

## [1.3.0] - 2025-01-10

### Added
- **Enhanced Debugging System**: 
  - New diagnostics command (`Demo Builder: Diagnostics`) for comprehensive system analysis
  - Dual output channel architecture: "Demo Builder: User Logs" for user messages, "Demo Builder: Debug Logs" for detailed diagnostics
  - Command execution logging with stdout, stderr, exit codes, and timing information
  - Environment variable and PATH logging for troubleshooting platform-specific issues
  - Export debug log capability for sharing diagnostic reports
- **Adobe Authentication Debugging**:
  - Detailed logging of `aio config` commands and responses
  - Token expiry parsing with step-by-step debugging
  - Browser launch command tracing with environment context

### Changed
- **Adobe Setup UX Improvements**:
  - Workspace selection now auto-advances to next step (consistent with project selection behavior)
  - Authentication success message always displays for 2 seconds on initial load
  - Removed redundant "Loading your projects..." text from authentication success screen
  - Redesigned "Ready to proceed" section to match UI consistency (removed green background)
- **Unified Logging System**:
  - Consolidated from 4 output channels to 2 clean channels
  - Logger class now wraps DebugLogger for backward compatibility
  - ErrorLogger uses unified DebugLogger while maintaining status bar features
  - viewStatus command uses main logger instead of creating separate channel

### Fixed
- **Adobe Setup Flow Issues**:
  - Fixed inconsistent auto-advance behavior between project and workspace selection
  - Fixed authentication success message not showing when already authenticated on initial load
  - Eliminated double-loader display after authentication success
  - Fixed "Ready to proceed" styling to be consistent with rest of UI
- **Logging System Issues**:
  - Eliminated duplicate "Demo Builder" output channels
  - Fixed ErrorLogger creating redundant output channel
  - Resolved Logger class initialization issues

## [1.2.0] - 2025-01-09

### Added
- **Unified Progress Tracking System**: Real-time progress bars during prerequisite installation with different strategies:
  - Exact progress parsing for fnm (shows actual download percentages)
  - Milestone-based progress for brew and npm installations
  - Synthetic time-based progress for operations without output
  - Immediate completion for fast operations
- **Comprehensive Documentation System**: 
  - Created detailed prerequisites system documentation (`docs/systems/prerequisites-system.md`)
  - Added documentation index (`docs/README.md`) for better navigation
  - Organized docs into architecture/, systems/, development/ directories
- **Build Automation**: 
  - Added `postinstall` script for automatic compilation after `npm install`
  - New `npm run setup` command combining install and compile steps
  - Ensures consistent builds across different development environments
- **Centralized CSS System**: Created `utilities.css` with 850+ lines of reusable CSS classes for React Spectrum components
- **Class Name Utilities**: Added `classNames.ts` utility module with `cn()` function for composing CSS classes
- **Per-Node-Version Prerequisites**: Support for installing prerequisites in specific Node.js versions
- **Prerequisite Continuation**: Ability to continue prerequisite checking from a specific index after installation
- **Version-to-Component Mapping**: Shows which components require which Node.js versions during prerequisite checking
- **Enhanced Sub-Prerequisites Display**: Sub-prerequisites (plugins) now only appear when actively checking or completed
- **Graph-Based Dependency Architecture**: Documented future architecture for flexible entity relationships (see `docs/architecture/graph-based-dependencies.md`)

### Changed
- **Complete Style Migration**: Migrated all 118+ inline `UNSAFE_style` declarations to `UNSAFE_className` with CSS classes
- **Prerequisite Status Messages**: Changed initial status from "Checking version..." to "Waiting..." for unchecked prerequisites
- **Sub-Prerequisites UI**: Removed bullet points from sub-prerequisites, maintaining indentation for hierarchy
- **Improved Scrolling**: Better auto-scroll behavior during prerequisite checking with proper alignment
- **Prerequisites JSON Structure**: Enhanced with `perNodeVersion`, `plugins`, and component requirements support
- **Documentation Structure**: Reorganized all documentation for better discoverability and maintenance

### Fixed
- **Progress Bar Display**: Fixed unified progress data not being passed to UI state, preventing progress bars from showing
- **Prerequisite Check Flow**: Fixed issue where Git prerequisite showed "Checking version" while waiting
- **Plugin Display Logic**: Fixed premature display of "not installed" status for unchecked plugins
- **Scroll Positioning**: Fixed last prerequisite item visibility during checking
- **fnm Shell Configuration**: Automatically configures shell profile after fnm installation (adds to .zshrc/.bashrc)
- **Cross-System Consistency**: Fixed issues where extension wouldn't work on different systems due to missing build artifacts

### Technical Improvements
- **Maintainability**: All styles now centralized in CSS files rather than scattered inline styles
- **Performance**: CSS classes cached by browser, reducing re-render overhead
- **Type Safety**: Added TypeScript interfaces for prerequisite plugins and enhanced checking
- **Code Organization**: Created dedicated utilities directory for shared functions

## [1.0.0] - Previous Release

Initial release of Adobe Demo Builder VS Code Extension.