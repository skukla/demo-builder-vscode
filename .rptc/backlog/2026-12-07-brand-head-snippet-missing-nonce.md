---
id: EDS-122
kind: fix
area: eds
needs: []
value: high
status: shipped
---

# A package's head.html script is blocked by the storefront's security policy

Filed 2026-12-07 from GitHub issue #4 (part 5). Claims below are the reporter's; check
them against the source.

The Bodea package's `brandAssets.headSnippet` in `demo-packages.json` adds a `<script>`
without `nonce="aem"`. The boilerplate's Content Security Policy uses `'strict-dynamic'`,
which allows only nonced scripts, so the brand script never runs on any page and Catalog
Service requests carry no Bodea customer-group context. Bodea's own source head.html has
the nonce. A project from October shows the same error, so this is older than beta.153.

Possibly related, unconfirmed: the home page's targeted-block heroes render empty.

Fix: add the nonce to the package snippets, and have the step that inserts snippets into
head.html add `nonce="aem"` to any script tag it writes, so a future package cannot repeat it.

## Shipped so far

- 2026-12-07  docs(backlog): mark the beta.154 fixes merged to develop as built (`9fa0f8844`)
- 2026-12-09  Released in v1.0.0-beta.154
