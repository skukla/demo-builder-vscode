# Sharing a demo

You built a storefront and a colleague wants to build their own demo on it. This page says
what they need from you, what Demo Builder reads from your repository, what it will never
change in it, and what happens to their projects when your demo changes.

The same page, read the other way, is what you need from a colleague whose demo you want
to add.

## What "Add a demo package" needs

Send the link. Either one works:

- the GitHub link, `https://github.com/<owner>/<repo>`, or
- the site address, `https://main--<repo>--<owner>.aem.live`, which Demo Builder reads back
  to the repository.

Three things have to be true of the repository:

1. **The people you share with can read it.** A private repository answers "we couldn't
   find this repository, or you don't have access to it" to anyone who is not a
   collaborator. Add them, or make it public. Everything else on this page reads from
   GitHub with the SC's own sign-in.
2. **The content site is named and its pages are indexed.** `fstab.yaml` names the DA.live
   site the storefront serves; both spellings are read, the one-line mount and the nested
   one with a `url:` line. The site must publish a list of its pages, under
   `/full-index.json`, `/sitemap.json` or `/query-index.json`. That list is what creation
   and reset copy from; a site without one reads as "no published pages", and a project
   built on it starts empty.
3. **The default branch is the demo.** Projects are created from the repository's default
   branch and reset to it. Whatever is on it is what your colleagues get.

Send the link, not a zip. A zip loses the history and your later changes can never reach
the projects built on it.

If a zip is what you were given anyway, the Add a demo package dialog asks **Where is the demo?** and
offers **From a zip file** beside **From a link**. Pick it, then **Choose a zip file**, and
Demo Builder unpacks it, leaves out what a repository
would not keep (`node_modules`, caches, whatever its `.gitignore` says), refuses it if it is
not an Edge Delivery storefront, creates a repository in your own GitHub account named after
the zip (public unless you clear the box), pushes the files as one commit, and adds the demo
from there. From then on it is your repository: reset and updates read from it, and Forget
offers to delete it.

## The description file, and when you want one

Optionally, put `demo.demo-builder.json` at the root of the repository. Without it, Demo
Builder reads what the repository already holds (next section) and names the demo after
the repository. With it, you choose the name and say the things a repository cannot:

| Field | What it says |
|---|---|
| `kind` | Always `"demo"`, so a reader knows which Demo Builder file it holds |
| `version` | The file format's version; `2` today. A version-1 file is still read, as before |
| `name` | The name on the Welcome grid |
| `description` | The line under the name |
| `configDefaults` | Store codes and other config values the project starts with |
| `configFlags` | Storefront `config.json` flags, such as `commerce-b2b-enabled` |
| `requiresMesh` | Whether the demo needs an API Mesh: `true`, `false`, or `"optional"` |
| `datapack` | The sample-data pack the demo expects; the Sample Data step starts with it selected |
| `integrations` | The integrations the demo depends on: catalog ids, and custom apps by repository |
| `blockLibraries` | Shipped block libraries to pre-tick |
| `contentSource` | The content site, when it is not the one `fstab.yaml` names, or to name its index path |
| `builtWith` | Written by Save as demo package, never by hand: the shipped package, template, pin, fix list and boilerplate the storefront was built from, and the Demo Builder version that saved it |

A file that names a content site names its index path; the `indexPath` field is required
inside `contentSource`. Only the SC's own actions guess a path, and only for a repository
that names no site of its own.

Only these fields. The file is validated against `src/core/state/config/shared-demo.schema.json`,
which is the same shape a shipped brand's catalog entry has, so a colleague's demo and a
shipped one are read the same way. A field the schema does not know is a warning in the
dialog, never a refusal, so a file written for a newer Demo Builder still adds on an older
one. The rest of the format, and how it relates to the project file, is in
[project-file-format.md](project-file-format.md).

A complete example:

```json
{
  "kind": "demo",
  "version": 2,
  "name": "Isle5 by Robin",
  "description": "A B2B outdoor-equipment demo with company accounts and quotes",
  "configDefaults": {
    "ADOBE_COMMERCE_WEBSITE_CODE": "isle5",
    "ADOBE_COMMERCE_STORE_CODE": "isle5_store",
    "ADOBE_COMMERCE_STORE_VIEW_CODE": "isle5_us"
  },
  "configFlags": {
    "commerce-b2b-enabled": true,
    "commerce-companies-enabled": true
  },
  "requiresMesh": false,
  "datapack": { "name": "isle5" },
  "blockLibraries": ["isle5"],
  "contentSource": { "org": "robin", "site": "isle5-content", "indexPath": "/sitemap.json" }
}
```

## What is read when there is no file

Demo Builder reads four files from the repository's default branch:

- **`package.json`.** A `next` dependency makes it a headless (Next.js) demo. Otherwise it
  is an Edge Delivery demo when `head.html`, `scripts/scripts.js` and `scripts/delayed.js`
  are present; a repository with none of them is not a storefront and is refused, naming
  what is missing.
- **`fstab.yaml`.** The DA.live site, as above.
- **`config.json`.** The store codes from the `headers.cs` block, and whether company (B2B)
  features are on from the `commerce-b2b-enabled` flag.
- **`package.json` again,** when `config.json` does not say: the company drop-ins
  (`@dropins/storefront-company-management` and the other 4) mean B2B is on.

When neither file says whether the demo uses company features, the dialog asks the SC, and
says what an empty account menu would mean if they answer wrong. The agent's tools do not
ask; they treat it as off and say so.

## What Demo Builder writes, and what it never touches

Into every project built from your demo, Demo Builder writes what connects it to that
project: `fstab.yaml` pointing at the project's own content site, `config.json` and
`demo-config.json` with the project's own store and endpoint, the product-page fallback
(the smart-404 snippet in `scripts/delayed.js`), the block library, the inspector tagging,
the quick-edit hooks and the description file. Your files are the starting point; those are
the ones the project owns afterwards.

Your storefront's own code is left alone, with one exception the SC chooses: Demo Builder's
fixes, below. Every write goes to the SC's own copy, never to your repository.

## Fixes offered to a colleague's storefront

The shipped brands carry a handful of fixes to Adobe's boilerplate (code patches, ADR-006).
Five matter to what Demo Builder does around a storefront (product links, the empty product
page, AEM Assets images) and two are general robustness fixes (the header and the account
sidebar). What happens to them on a storefront built from your demo depends on what the demo
shows:

- **A demo saved with Save as demo package** carries `builtWith`, naming the template and the
  fix list it was built with. A project started from it gets those fixes back on creation and
  on every reset, applied where they fit, because both ends are the SC's own.
- **A demo whose repository GitHub records as made from (or a fork of) one of Demo Builder's
  templates** is offered the fixes that fit, opt-in, never by default: the reset message and
  the storefront report (**Demo Builder: Storefront Report**) say how many fit and what they
  fix, and the report asks before applying them, as one commit. A demo that only names Adobe's
  boilerplate in its `package.json` gets the same offer, and the sentence says the match is by
  name only.
- **Anything else** gets the check only: what is missing is said to the SC in three
  sentences at most (product links may open an empty page, a product page with no product may
  be blank, product images from AEM Assets may not load for some SKUs).

A fix **fits** only when the exact code it was written for appears once in the file. Code
you changed does not match, so a fix never lands on it; that is what makes applying one to a
storefront Demo Builder did not write safe. Nothing is ever pinned or reset onto Demo
Builder's template for a storefront that is not the SC's own.

## Boilerplate versions

Demo Builder records what every storefront it touches was built on: the `name` and `version`
in its `package.json` (both Adobe Commerce boilerplates call themselves
`@adobe/aem-boilerplate-commerce`) and, from GitHub, the template it was generated from or the
repository it is a fork of. The add dialog shows it as one row, **Built on**; the storefront
report compares it with Demo Builder's current boilerplate, the template at the patches
repository's last-known-good commit. An older storefront is still added: age alone never
refuses one.

## Where a colleague's projects read from

When an SC adds your demo, their card reads from your repository and your content site, the
same way a demo package Demo Builder ships reads from its own. Nothing is copied into their
GitHub account. Each project they build gets its own repository and its own pages at
creation, so a project already built keeps working whatever happens to yours. Reset and
updates go back to your repository.

**Keeping a demo nobody can take away.** An SC who wants to keep building on your demo even
if you remove it builds one project from it and uses **More → Save as demo package** on that
project. The card that makes reads that project's own repository and pages, so it needs
nothing of yours.

Your repository's history is readable by anyone who can read the repository. **Do not share a
repository whose history ever held a secret.**

## After you change your demo

- **Your later changes** reach a colleague's projects through the update check, and a
  project reset goes straight to your default branch.
- **If you rename the repository,** GitHub answers the old name with the new one, and each
  project follows the rename the next time it resets or opens.
- **If you delete it,** projects built on it keep working. Their reset refuses with one
  sentence, and their dashboard says the demo's repository can't be reached. "Change
  source" points a project at another copy of the same kind, for a demo that moved; on an
  Edge Delivery project "Save as demo package" keeps it as the SC's own, for one that is
  gone.

## The words

On the Welcome grid and in the dialog it is a **demo**: the thing you share and the thing
they build on. Inside a project it is a **storefront**: that project's own code and site,
which the Storefront area configures. One demo, many storefronts.

## Save as demo package

For an Edge Delivery project you built here, **More → Save as demo package** turns the
storefront into a card on your own Welcome step, the way Isle5 is one, so you can build new
projects from it. The dialog opens with the name and description prefilled from the brand or
demo the project was built on (the project's own title for a Starter build); edit them,
then **Save**. Two things happen: the description file is written into your own storefront
repository from what the project already holds, and the card is added to your Welcome step.
Nothing else about the repository changes: it is not marked as a GitHub template. A
project created from the card still works, because creation copies a repository that is not a
template into a new empty one.

Above the button, "What colleagues get" says, one line each, what a project built from the
card will start with: whether colleagues can open the storefront's code (a private repository
needs access, or make it public), whether they start with your published pages (a site with
no published page list says so and points at Republish), whether the sample data the demo
uses is available to them, and whether each custom integration's code can be read. The
sample-data line only confirms; nothing is uploaded. Nothing in the list stops you saving;
it tells you what to fix first.

Resetting the project keeps the file: a reset replaces the storefront's code with the
template's, and the description file rides along with `fstab.yaml` and `config.json`, so the
card and its link keep working.

Demo Builder rewrites only a description file it wrote itself, and knows it by the file's
recorded revision. A file you wrote or edited by hand is left alone and the dialog says so;
the card still goes on your list. **Remove demo package** takes the file out (again only
when it is ours) and takes the card off your list. The card's own menu on the Welcome step, always visible, has **Edit** (rename the card and change its description) and **Remove**
too: it takes the card off the list and nothing else, and never offers to delete a repository
that is one of your projects' storefronts. Colleagues who already added the demo keep it.

This is about you. Handing the demo to someone else is Export.

## Export

**More → Export** hands this demo to someone else. It asks **how** it travels first.

- **Send a link**, when the colleague can reach your GitHub and the shared services. Keeps
  the history, and they get your later changes. The form is the link and **Copy link**. A
  link carries nothing itself, so the first Copy also writes the demo's name and description
  into your repository (the description file above, prefilled from the project), and the
  form says so in one line; that is what puts your name on the colleague's card instead of
  the repository's. A storefront that already carries the file is only copied. Nothing has
  to be saved first. Your setup travels only as a file.
- **Send a file**, when they can't. One zip, `<project>-demo-bundle.zip`. **What to include**
  lists the two parts you can tick: **Setup** (your Commerce, Adobe, GitHub and DA.live
  settings, never a credential) and **Storefront** (the repository's code with the demo's
  description file inside). A colleague adds the storefront with Add a demo package's **From a zip file**,
  which reads the bundle. Setup alone writes the plain settings file the projects list
  imports today.

Parts that do not exist yet are not listed. When one is built, it is added to the file form.

**Receiving a file.** A colleague has two doors, and both read a bundle as well as a bare
storefront zip. On the projects list, **Import** takes the bundle: the storefront becomes a
repository in their account and a card on their Welcome step, and the setup part opens the
wizard pre-filled on that card, with your repository and site names dropped so they name
theirs. Inside the wizard, Add a demo package's **From a zip file** does the same for the storefront and,
when the bundle carries setup, offers **Start a project with it**, which adds the card and
reopens the wizard pre-filled. The setup never carries a credential; the colleague signs in
to their own accounts as the wizard asks.

## Headless demos

A Next.js demo adds the same way; its pages live in the app, so there is no content site
to index. There is no storefront part in Export, and no Save as demo package, for a headless project, because a headless project
is a local clone with no repository of the SC's own: share one by pushing your clone to a
repository and sending the link.

## For agents

`get_storefront_report` answers the storefront report for the open project, as data and in
the SC's words, including `offer`, the fixes that fit an added demo, and `brokenLinks`: links in
the copied content to pages the colleague's site does not have either, each with the pages it is
on. The dashboard's **Storefront Report** tile opens the same report and wears a dot when there
are any. `reset_project` and
`create_project` take `applyFixes:true` to apply them, only when the user said yes.

The same doors exist as tools, in [mcp-tools.md](mcp-tools.md): `probe_shared_demo` reads
a demo from a link, `add_shared_demo` adds it, `create_project` takes an added demo's id or
a link, `change_demo_source` repoints a project, `edit_added_demo` renames a card and changes
its description, and `forget_added_demo` takes a demo off the list. The demos an SC has added live in the `demoBuilder.demos.added` setting.
`add_shared_demo` also takes `zipPath` for a storefront that arrived as a zip file or a demo
bundle: the repository it creates in the SC's account needs `confirm:true`. When
the bundle carries setup, the answer says so and points at the projects list's Import, which
is the door that opens the wizard pre-filled.

Saving has the same doors as the dialog: `get_demo_package_preview` reads what a project
built from the card would get, `save_demo_package` writes the file, puts the card on the
list and answers the link, and `remove_demo_package` undoes it. Both writes need `confirm:true`. Export's file form is `export_demo_bundle`,
which writes the bundle inside the project directory.

## Related

- [project-file-format.md](project-file-format.md) — the file formats, and where a project's storefront is looked up
- [custom-block-libraries.md](custom-block-libraries.md) — bringing your own blocks
- [mcp-tools.md](mcp-tools.md) — the tool catalogue
