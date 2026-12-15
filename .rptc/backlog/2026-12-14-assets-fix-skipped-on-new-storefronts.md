---
id: EDS-135
kind: fix
area: eds
needs: []
value: high
status: backlog
---

# New storefronts miss the product-image fix, and nothing says so

Filed 2026-12-14, found walking beta.155 test 22 on a fresh Starter storefront (Edge Delivery + ACCS).

The patch `aem-assets-sku-sanitization` (released `eds-demo-patches` v1.1.12, ledger `b2b`) fixes
product images for SKUs that contain a `/`. It was not applied to the new storefront, and no log
line said so.

Measured:

- Adobe's template `adobe-commerce/boilerplate-b2b-template` on `main` now ships
  `scripts/__dropins__/tools/lib/aem/assets.js` minified with new variable names
  (`const{wrapper:s,alias:c,params:r,imageProps:n}`). The patch's precondition expects the old names
  (`alias:m,...,imageProps:i`), so it no longer matches. The storefront's file is byte-identical to
  the template's `main` and to `hlxsites/aem-boilerplate-commerce` `main`.
- The other six patches of the same ledger applied (one commit each, logged by Storefront Repair).
- The daily drift gate stays green because the `b2b` ledger is held (`b2b/last-known-good.hold`,
  EDS-71): the gate checks the patches against the held commit `f8eb94d`, whose file still has the
  old names. Storefront creation copies the template's `main`, not the held commit. So the hold hides
  exactly the drift it should report for new storefronts.
- Storefront Repair logs each file it updated and says nothing about a patch it skipped. A
  non-critical patch whose precondition is missing goes unnoticed.

What it means for an SC: on every storefront made while the hold is on, a SKU with a `/` shows a
broken product image again. Test 22 (EDS-131) cannot run either, since the fix it protects is not in
the file.

Proposal:

1. Patches repo: re-anchor the patch to the new minified names, released, so new storefronts get it.
2. Patches repo: while a ledger is held, check its patches against the template's `main` too, and
   go red when one no longer matches there.
3. Demo Builder: when a patch's precondition is missing and its fix is not already present, log a
   warning naming the patch and file, at creation, reset and repair.
