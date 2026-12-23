---
id: DI-44
kind: feature
area: data-installer
needs: []
value: med
status: backlog
---

# Turn a client's product page into a datapack

Filed 2026-12-23 on the owner's word, for after beta.155.

An SC points at a product listing page on a client's public site and gets a datapack holding those
products (name, SKU, price, categories, description), ready to install, share and uninstall like any
other. The demo then shows the client's kind of products, not a stock catalog's.

## What exists today

- The scraping skills copy a site's LOOK. `demo-data-injector` then replaces the site's products with
  mock data. No shipped skill turns scraped products into a datapack.
- `build_datapack_from_export` makes a pack from a Commerce product export, as CSV or the same table as
  JSON. It checks the pack with the install's own checks and writes a file only. It is the likely
  second half of this feature: a scraped table in that shape.
- Every EDS storefront project already gets the Playwright tools the scraping skills use.
- `author-commerce-data` writes products straight into a store from a brief or a spreadsheet. That
  leaves no pack to uninstall, so it is not the route here.

## First step: a trial, before any plan

Read-only, nothing installed, on one public listing page the SC may use:

1. Read 10 products with the Playwright tools into the export's table shape.
2. Run `build_datapack_from_export` on it.
3. Compare the pack with the page: names, SKUs, prices, categories. Note what was missing or wrong.

If it holds, this may be a skill plus small changes to the builder rather than a new engine.

## Known limits and open questions

- **Images.** A pack carries image paths, never files (`DI-7`), so the products would install without
  the client's pictures. How much a demo loses by that decides whether `DI-7` has to come first.
- **Missing values.** Listing pages often show no SKU, or a price only after sign-in. Never invent one
  silently: ask, or mark it as made up.
- **Variants.** Start with simple products.
- **Permission.** Keep the scraping skills' rule: only sites the user owns or may use.
- **Client names.** The scraped products and the pack stay out of this public repository, its tests
  and its fixtures.

## Considered and left out

Calling an outside agent service to scrape or install. Each user would need another sign-in, answers
are slow and vary, and anything it installs has no install record, so Uninstall could not take it out
(the "whatever can be done can be undone" rule).
