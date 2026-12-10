---
id: EDS-128
kind: fix
area: eds
needs: []
value: low
status: built
rechecked: 2026-12-10 pass
---

# Targeted-block fragments are not followed by the content copy

Filed 2026-12-08, from EDS-126.

The Bodea home page names its hero pages inside a `targeted-block`, in a plain table cell
(a "Fragments" row whose cell reads `/fragments/hero-5`). It is not a link, and not a
`fragment` block. `extractReferencedPaths` in
`src/features/eds/services/daLive/daLiveContentReferences.ts` follows only `href`s and
`fragment` blocks, so it never sees these.

Today this costs nothing on the usual path: `enumerateAndFilterContentPaths`
(`daLiveCopyPaths.ts`) lists the whole source site through DA.live's list API, which
includes `/fragments/`. It matters only when that listing fails or comes back empty and
the copy falls back to the published index. Then the hero pages are not copied, and the
completeness audit does not report them either, because it never learned they were
referenced. The new project's home page would show no hero, with no warning.

Fix: make `extractReferencedPaths` also read the "Fragments" cell of a `targeted-block`
(one path, or several), with a test built from the Bodea source page's real markup.

## Lead found while fixing it (2026-12-10, unchecked in a browser)

The Bodea source home page labels the row "Fragments" (read from
`main--bodea-source--skukla.aem.live/index.plain.html`). Bodea's `targeted-block.js` reads the
fragment from `blockConfig.fragment`, and its `readBlockConfig` keys a row by its label
(`toClassName`), so "Fragments" becomes `fragments`, not `fragment` (both read from the
bodea-source repository's `main`). If that holds, the block never loads the hero fragment and
shows the row itself instead. Only a rendered page can settle it; the copy fix above follows
both labels either way.

## Shipped so far

- 2026-12-08  docs(backlog): EDS-126 and AB-96 done, file EDS-128 (`e16669a6f`)
- 2026-12-10  fix(eds): a storefront copy follows the fragments a targeted block names (`305b21679`)
- 2026-12-10  docs(backlog): close the 2026-12-10 second loop (`29c1f70c1`)
