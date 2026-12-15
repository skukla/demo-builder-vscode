# Agent consent wording: proposal (AI-103)

Draft for the owner's approval, 2026-12-14. Nothing here has shipped: no text in
`src/features/ai/server/agentAlertCopy.ts` or `agentOperationNotifier.ts` is changed until the
wording below is approved.

## The standard being applied

The file's own rule: `consequence` is ONE plain sentence saying what changes. Applied here as:

- One short sentence. Under about 120 characters, so it reads in one look in VS Code's dialog.
- What changes, not how the tool works. Everything else already has its own line: the target, and
  the choices line (Uninstall Datapack, Save Changes, and so on), shown only when the agent made
  that choice. So no consequence refers to a line "below".
- A warning is a word in the sentence ("Permanently"), not a second sentence ("This can't be
  undone.") — the dialog rules' own example.
- No tool names, argument names or codes (`onClash`, `deleteRepository`, `erp_owner`). Things are
  named as the SC sees them. Title Case only for names of things (My Datapacks, Welcome, Republish).
  No middle dots.

## The Project line

Today `currentProjectLine` (`agentOperationNotifier.ts`) prints the project's folder name
(`Project: delete-test-1208`). Proposed: the project's title, through the existing
`getProjectDisplayName` (`src/core/utils/projectDisplayName.ts`), which falls back to the folder
name when a project has no title. The same change belongs in `currentProjectName`, which feeds
the progress narration ("Adding Wingtip ERP to Tailspin").

## Reset, chosen by project kind

`reset_project`'s sentence becomes a function of the open project (`isEdsProject`):

- Storefront project: "Puts the storefront's code and content back to its template, losing what
  was customised."
- Headless project: "Deletes and reinstalls the project's components, losing what was customised."

The datapack part leaves the sentence: when the agent asked to uninstall it, the choices line
already says "Uninstall Datapack" (and the save answer under it).

## Every entry

| Tool | Current consequence | Proposed |
|---|---|---|
| `delete_project` | Removes the project from this machine, its GitHub repository and DA.live site if the agent asked or your cleanup setting deletes everything, and its datapack's data from Commerce only if the agent asked (Uninstall Datapack below), your changes in it saved first unless the agent was told to drop them. This can't be undone. | Permanently deletes the project from this computer, with its repository and site when your cleanup setting says so. |
| `delete_github_repo` | Deletes the repository and its history on GitHub. This can't be undone. | Permanently deletes the repository and its history on GitHub. |
| `delete_adobe_project` | Deletes the Adobe Developer Console project and everything inside it. Anyone else using it loses access. This can't be undone. | Permanently deletes the Adobe project and everything in it, for everyone who uses it. |
| `rename_adobe_project` | Changes the Adobe Developer Console project title for everyone who uses it. Rename it back to undo. | Changes the Adobe project's title for everyone who uses it. |
| `invoke_runtime_action` | Runs one deployed action in the project's Adobe I/O Runtime namespace with the payload given, as if Commerce or a timer had called it; the action may write to Commerce or the ERP. | Runs one deployed action as Commerce would, and it may change data in Commerce or the ERP. |
| `write_erp_rest` | Acts on the demo ERP the way its screens do; the ERP then sends the change to Commerce, where it lands on real products, companies or orders. | Changes the demo ERP, which then sends the change to Commerce. |
| `set_erp_settings` | Changes which products this ERP owns and, per website, its sales organisation on the deployed integration — it changes how orders and companies route to this ERP. | Changes which products and websites this ERP serves, and so where orders go. |
| `start_erp_downtime` | The demo ERP refuses every call until the time is up or the downtime is ended, so orders sent to it meanwhile wait and are sent again once it is back. | The demo ERP stops answering for a while, and orders wait until it is back. |
| `write_commerce_rest` | Sends this write to the project's live Commerce instance: it changes real store data, and a delete can't be undone. | Changes data in the live Commerce store, and a delete is permanent. |
| `delete_adobe_workspace` | Deletes the workspace and its credentials from the Adobe project. Anything deployed to it stops working, and this can't be undone. | Permanently deletes the workspace, and anything deployed to it stops working. |
| `cleanup_dalive_site` | Removes every page and asset from the DA.live site. This can't be undone. | Permanently removes every page and asset from the DA.live site. |
| `delete_page` | Unpublishes and removes the page; visitors stop seeing it at once. This can't be undone. | Permanently removes the page, and visitors stop seeing it at once. |
| `write_page` | Replaces the page's content on DA.live, which the live storefront is built from; when publishing, visitors see it at once. | Replaces the page's content, live at once when published. |
| `publish_page` | Puts the page's current DA.live content on the live storefront; visitors see it at once. | Puts the page live, and visitors see it at once. |
| `forget_added_demo` | Takes it off your Welcome step. With deleteRepository, also deletes the repository made from its zip file; projects built on it then lose reset and updates. | Takes the demo off your Welcome step. |
| `remove_demo_package` | Takes the description file out of your storefront repository and the card off your Welcome step; colleagues can no longer add it from its link. | Takes the demo off your Welcome step, and its link stops working for colleagues. |
| `apply_updates` | Rewrites the storefront's code, replaces library blocks and brand files you haven't changed, and redeploys components and integrations to their newer versions; with onClash reset, files that clash with your own edits are replaced. | Brings the storefront, blocks and integrations up to their newer versions, keeping your edits. |
| `finish_storefront_update` | Pushes the fixed update to the storefront's GitHub repository, which updates the live site; with leave, drops the fix in the local copy instead. | Pushes the fixed update to the storefront, which updates the live site. |
| `reset_project` | Puts the project back to its starting point: a storefront's code and content return to the original template, a headless project's components are deleted and installed again. Anything customised there is lost, and its datapack's data is removed from Commerce too if the agent asked (Uninstall Datapack below), your changes in it saved first unless the agent was told to drop them. | By project kind, see above. |
| `uninstall_datapack` | Deletes what this datapack put in Commerce and puts back any store configuration it changed. This can't be undone. | Permanently deletes this datapack's data from Commerce and restores the settings it changed. |
| `clear_demo_data` | Uninstalls this project's datapack first, when Demo Builder installed it (…). Then deletes what only this project's websites use (…). This can't be undone, except the datapack, which installing it again puts back. | Permanently deletes the demo data only this project's websites use, and closes their orders. |
| `clear_commerce_instance` | Uninstalls first the datapack of each project named below (…), then deletes everything on these websites that no kept project's datapack lists (…). This can't be undone, except the datapacks, which can be installed again from the library. | Permanently deletes the demo data on these websites for every project but those kept. |
| `reinstall_integration` | Removes the integration from Commerce and installs it again; its saved settings may reset to their defaults. | Reinstalls the integration in Commerce, which may reset its settings. |
| `delete_undeclared_runtime_code` | Deletes the Runtime actions in the integration's own packages that its config no longer declares, and the timers and rules that started them. Nothing it still uses is touched. | Deletes code the integration no longer uses, and nothing it still uses. |
| `save_app_to_github` | Creates a public repository on your GitHub account or organisation and pushes the app's files to it, leaving out secrets and build output; anyone can see it. | Puts the app in a new public GitHub repository that anyone can see. |
| `delete_app_github_repo` | Deletes the repository Demo Builder created for this app, with anything pushed to it since; the app on this computer stays, and this cannot be undone. | Permanently deletes the app's GitHub repository, keeping the app on this computer. |
| `remove_integration` | Undeploys the integration, deletes its files and its Adobe workspace. Anything calling it stops working. If it was associated in Commerce Admin under Apps > App Management, it stays listed there: unassociate it there first. | Removes the integration and its workspace, and anything calling it stops working. |
| `add_erp` | Creates an Adobe workspace for a new ERP, deploys it there, adds it to the ERP integration's list, saves which products it (…) owns, and fills it from Commerce. | Deploys a new ERP and fills it with the products it owns. |
| `load_erp_demo_data` | Copies Commerce's products, companies and websites into every ERP (or the one named); a value changed by hand in an ERP is set back to Commerce's. Then publishes each ERP's customer prices into the companies' shared catalogs in Commerce. | Fills the ERPs from Commerce, replacing values changed by hand in them. |
| `assign_erp_products` | Writes the ERP's tag on the chosen products in Commerce, so they move to it from whichever ERP owns them now. The previous tags are recorded, and Undo last assignment on the ERP's card puts them back. | Moves the chosen products to this ERP, and Undo puts them back. |
| `add_erp_owner_to_attribute_sets` | Adds the erp_owner attribute to every attribute set the store's products use that lacks it. Demo Builder records which, and the setup guide can take it out again. | Adds the ERP owner attribute to the store's attribute sets that lack it. |
| `undo_erp_assignment` | Puts back the tag each product had before that assignment, in Commerce, on the products that still carry it, so they return to the ERP that owned them. | Returns the products to the ERP that owned them before. |
| `remove_erp_owner_from_attribute_sets` | Removes the erp_owner attribute from the attribute sets Demo Builder added it to. It refuses while a product in them is tagged. | Takes the ERP owner attribute out of the attribute sets it was added to. |
| `prepare_commerce_store` | Writes the integration's setup steps into the live Commerce store: settings (…), the erp_owner and brand attributes, a warehouse and stock, and a shared catalog per company without one. Each step is checked first (…). | Sets up the live Commerce store for the integration, recording each change so it can be undone. |
| `undo_commerce_store_preparation` | Puts back what the demo setup recorded in the live Commerce store: settings to their previous values, and the attributes, stock and shared catalogs it created deleted (…). | Puts the live Commerce store back as it was before the demo setup. |
| `set_commerce_config` | Writes the named settings into the live Commerce store at the default or the project's website scope, and records the previous values so the same tool can put them back. | Changes these settings in the live Commerce store, recording the old values. |
| `reset_erp_records` | Cancels every open order the ERPs hold (…), undoes the credit limits and company blocks the ERPs set in Commerce, wipes every record in every ERP the integration serves and fills each from Commerce again. | Permanently cancels the ERPs' open orders, then wipes and refills the ERPs from Commerce. |
| `delete_event_provider` | Deletes the Adobe I/O event provider, and the registrations named with it, from the open project's workspace. Events of its types stop publishing, and anything consuming those registrations goes quiet. | Deletes the event provider, and its events stop. |
| `migrate_storefront_name` | Copies the content to a new DA.live site and deletes the old one. Existing links to the old name stop working. | Moves the content to a site with the new name, and old links stop working. |
| `remove_block_from_library` | Deletes the block's code from the storefront and pushes it, and takes the block out of the DA.live block list, so authors can no longer add it. | Removes the block from the storefront, so authors can no longer add it. |
| `remove_custom_block_library` | Takes the library off this project, and the blocks it added out of the storefront and the DA.live block list. Blocks you changed stay, and all of them stay when the library can no longer be read. | Removes the library and its blocks from the storefront, keeping blocks you changed. |
| `set_site_admin` | Grants or revokes another person's admin access to the storefront configuration. | Gives or takes away another person's admin access to this site. |
| `set_content_reader` | Lets another person read the authored content on DA.live, or stops them. Their own row only. | Lets another person read this storefront's content, or stops them. |
| `republish` | Pushes the settings, code and every page live, as the Republish button does. Visitors see it within minutes. If the store changed, its product and category pages are replaced with the new store's. | Puts the storefront live as Republish does, with product pages from the current store. |
| `install_datapack` | Writes the chosen data types and what they need into the live Commerce instance, then the datapack's store configuration when all of it is chosen. Installing again updates (…). Switching to another datapack (…) uninstalls that one first. Takes several minutes and cannot be paused. | Installs the chosen data into the live Commerce store, replacing any other datapack. |
| `create_datapack` | Saves what was picked from this project's Commerce instance into My Datapacks: (…) Nothing in Commerce changes, and nothing goes into the Data Installer's shared catalog. | Saves what was picked from Commerce to My Datapacks, changing nothing in Commerce. |
| `save_store_changes_to_pack` | Saves this datapack as the project's Commerce instance now holds it (…) into My Datapacks: (…). The datapack installed is kept as it is, and nothing in Commerce changes. | Saves the store's current data as a new save in My Datapacks, changing nothing in Commerce. |
| `undo_last_save` | Puts the live Commerce store back to the datapack's save before the last one and deletes the last save from My Datapacks. Changes made in the Admin since are lost. | Puts the store back to the save before the last, losing Admin changes since. |
| `restore_datapack` | Puts the live Commerce store back to a previous state of the datapack: as it ships, or your last save or its original. Changes made in the Admin since are lost, unless you chose to save them first. | Puts the store back to an earlier state of the datapack, losing Admin changes since. |
| `update_datapack` | Writes what a newer version of the datapack changed into the live Commerce store, for the data types named (every type that changed when none are). Records you changed in the Admin are kept as they are. | Brings the store's datapack data to its newer version, keeping your Admin changes. |
| `delete_library_datapack` | Deletes the datapack from My Datapacks: every save of it when the agent asked for every version, else the one version named. It cannot be brought back except by adding its file again. | Permanently deletes the datapack from My Datapacks. |
| `rename_datapack` | Changes the name everyone sees for every version of this datapack in My Datapacks; its data is untouched. | Renames the datapack for everyone, leaving its data as it is. |
| `mark_demo_builder_datapack` | This datapack is listed under Demo Builder Datapacks for everyone it is shared with, and can no longer be deleted. An agent cannot take the mark off. | Lists the datapack under Demo Builder Datapacks, where it can no longer be deleted. |
| `share_datapack` | Shared, everyone using Demo Builder can see and install every version of this datapack, under Community Datapacks; stopped, only you can. | Lets everyone install this datapack from Community Datapacks, or only you. |
| `add_datapack_from_file` | Adds the datapack in this file to My Datapacks, private to you until you share it, with any store configuration the file carries. | Adds the file's datapack to My Datapacks, private to you. |

### What the short sentences drop, and where it goes

The long sentences held real detail. Each item below moves to a place the SC already sees, or is
judged not to change the decision:

- `delete_project`: the datapack and the save answer are the choices line; "only if the agent
  asked" is said by that line being there at all.
- `forget_added_demo`: deleting the repository is a choice; proposed as a new choices entry
  ("Delete Repository"), shown only when asked, rather than a clause about a field name.
- `apply_updates`: "with onClash reset" is a choice; proposed as a choices entry ("Replace Clashing
  Files"), shown only when asked.
- `finish_storefront_update`: "with leave" is the opposite decision; proposed as a choices entry.
- `clear_demo_data`, `clear_commerce_instance`: the list of data types is already the `describe`
  lines (the websites and what the check found).
- `remove_integration`: the App Management note is advice, not a consequence: it belongs in the
  tool's answer to the agent, which tells the SC after.
- `install_datapack`: "takes several minutes and cannot be paused" moves to the progress window,
  which already shows the expected time.

### Open questions for the owner

1. `rename_adobe_project` and `set_commerce_config` lose "rename it back" / "so it can be put
   back": fine, since reversibility only matters to the session grant, which is decided in code?
2. `apply_updates` keeps "keeping your edits", which is true unless the clash choice is made. OK
   to lean on the choices line for that case?

## The test that keeps it short

Proposed, beside the existing copy tests (`tests/features/ai/server/`):

```ts
// AI-103: a consequence is ONE short sentence (agentAlertCopy.ts, "THE RULES THE TEXT FOLLOWS").
describe.each(Object.entries(AGENT_ALERT_COPY))('%s consent', (tool, copy) => {
    const text = consequenceText(copy); // reset's, for both project kinds
    it('is one sentence', () => {
        // A full stop, question or exclamation mark followed by more text is a second sentence.
        expect(text).not.toMatch(/[.!?]\s+\S/);
    });
    it('is short', () => {
        expect(text.length).toBeLessThanOrEqual(120);
    });
    it('names no argument or code', () => {
        expect(text).not.toMatch(/\b[a-z]+[A-Z][a-zA-Z]*\b|\b[a-z]+_[a-z_]+\b/);
    });
    it('points at no other line', () => {
        expect(text).not.toMatch(/\bbelow\b|\babove\b/i);
    });
});
```

It fails today on 32 of the entries (the count measured when AI-103 was filed), which is the point:
it lands with the rewrite, not before it.
