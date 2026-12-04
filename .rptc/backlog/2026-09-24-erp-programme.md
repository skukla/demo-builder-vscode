---
id: AB-26
kind: epic
area: app-builder
parent: AB-9
needs: []
value: high
status: backlog
plan: erp-programme
---

# The ERP programme — every ERP slice, in one order, run by the loop

Filed 2026-09-24. The plan is `.rptc/complete/erp-programme/overview.md`; this epic is its backlog form so the unattended loop
(`dev-pipeline:unattended-loop`) can pick slices with `backlog.mjs next`. Each child is
one slice; `needs` carries the dependency column of the plan's §6; the lane and the
verification block are in each child.

## Standing authorizations for this programme (owner, 2026-09-24, all three "Yes")

1. **Push `loop/` branches to `skukla/demo-erp` and `skukla/commerce-erp-integration`** (public
   repos) for backup, as the extension repo already allows.
2. **Deploy the ERP pair to a scratch workspace the loop creates and deletes** (decision 17
   of `.rptc/plans/erp-integration/`), so slices that change Commerce writes or event
   subscriptions can be proved live. Never the SC's real workspace; torn down after.
3. **Run the live sync baseline (slice V) on the demo Commerce instance**, placing and
   shipping orders — writes to demo data — and undoing them through reset.

Everything else keeps the loop's standing rails. What still needs a person: the Commerce
Admin rendering of the business-config form (a browser sign-in). Each slice's report says
which of these it used.

## Children, in the plan's order

AB-26a (composite entities) · AB-26b (Commerce API inventory) · AB-26d (headless screen
checks) · AB-26c (pair-in-a-box harness) · AB-26e (sync validation) · AB-26f (hold → Commerce)
· AB-26g (Commerce-side order changes → ERP) · AB-26h (per-source stock and small gaps) ·
AB-26i (pricing conditions) · AB-26j (business structure) · AB-26k (product master) ·
AB-26l (Home and search) · AB-26m (the entity map) · AB-26n–q (the four screen redesigns) ·
AB-19, AB-20 (live webhooks, existing) · AB-23, AB-16 (second pair, existing) · AB-26t (the
routing integration) · AB-26r (credit memo) · AB-26s (the payment leg) · AB-26u (the owner's walk-through of both systems, last).

## Shipped so far

- 2026-09-24  docs(backlog): the ERP programme as an epic with nineteen slice items, dependencies and verification blocks (`5e5676297`)
- 2026-09-24  docs(backlog,plan): AB-26u — the owner's walk-through of both systems, filed so it is not forgotten (`72b04f93a`)
- 2026-09-24  docs(backlog): AB-26i active — pricing conditions (`00ee83051`)
- 2026-09-24  docs(backlog): AB-26d built — the headless screen checks (`e72c13f85`)
- 2026-09-24  docs(backlog): AB-26b inventory shipped to its branch; AB-26d started (`dbfebff97`)
- 2026-09-24  docs(backlog): AB-26a and AB-26b active — the loop's first two slices under way (`d9a200e27`)
- 2026-09-24  docs(handoff): loop report through the business structure slice (`17cf4315e`)
- 2026-09-24  docs(rptc): the loop stopped on the owner's word — report closed, PL-36 back to the backlog (`7123168fc`)
- 2026-09-24  docs(rptc): the owner's answers to O4, O5, O8 and S1; Q-num points at custom order attributes for both ERPs (`baf551ad5`)
- 2026-09-24  LIVE 2026-09-24 — round trip on Bodea through the extension's tools: remove_integration took the ERP Integration, Northwind ERP, their Commerce writes, app install, records and workspace away in 3m 36s (the undeploy left the integration's 8 actions running; the leftover check deleted all 8); add_integration brought the pair back fresh in 5m 16s — Acme ERP deployed, 5 APIs subscribed, integration 0.6.0 deployed and installed in Commerce, storefront republished to the CDN. Observed twice today: the Commerce install needs three rounds (transient conflict) before it takes — the existing retry covers it, cause not looked into. The fresh ERP is empty (0 partners, 0 products, no import): the walk-through's data steps are the next live thing.
- 2026-09-24  feat(app-builder): the ERP integration is named for its ERP — "Northwind ERP Integration", not "ERP Integration" (`16a8ab72f`)
- 2026-09-24  VALIDATION DEBT recorded 2026-09-24 (owner: not done validating last night's and this morning's ERP work). Proven live today on Bodea: remove, first add (fresh workspace + credential), update, storefront republish with DA.live ask, ERP screen margin, integration naming. NOT yet run by a person against a deployed pair: the sync baseline / first import (ERP is empty), the loop's ERP screens with records in them, the credit-hold round trip both directions, the Mapping tab on a real Admin, the walk-through, the setup guide's story choice, decisions 3-7 and O5. Full list in .rptc/handoff/2026-09-24-loop-report.md § Validation still owed. Release order agreed: AB-16 stored-shape read → develop merged in → this list → cut from develop.
- 2026-09-24  Merge develop into loop/2026-09-24-erp-programme (180 commits; 120 files resolved hunk by hunk) (`2294b0ff7`)
- 2026-09-24  feat(app-builder): the ERP's first sync from Commerce starts when its integration is installed (`0bf9fe15b`)
- 2026-09-24  feat(ai): lookup_erp_record and follow_erp_order read Commerce companies and orders through the ERP integration (`1946dcf46`)
- 2026-09-24  refactor(ai): the two ERP reads take the get_ prefix the read-only name rule recognises (`c0a158406`)
- 2026-09-24  feat(ai): the ERP's own API and Runtime activations reach the agent surface (run_erp_rest, write_erp_rest, list_runtime_activations, read_runtime_activation) (`dbe866567`)
- 2026-09-25  docs(report): the order round trip proven live, and the three defects it exposed (`edd2ca4bb`)
- 2026-09-24  fix(ai): the activation tools say what Runtime does not record, and the first conclusion drawn from them is retracted (`855518419`)
- 2026-09-25  docs(report): the order path proven live in both directions after the fixes (`94f7a3dea`)
- 2026-09-25  docs(report): ERP-to-Commerce ship and invoice proven; the confirm mapping corrected against Adobe docs (`ec38a719b`)
- 2026-09-25  docs(report): the order mapping checked against Adobe REST tutorials and order pages (`b095217c9`)
- 2026-09-25  docs(erp): what live testing taught, pinned in the integration ledger and summarised here (`304ea6c0b`)
- 2026-09-25  docs(report): credit-hold round trip proven; cart pricing webhook investigation recorded (`d24821d31`)
- 2026-09-25  docs(report): cart pricing proven live; the version gate and the prefix lesson recorded (`0321022e2`)
- 2026-09-25  docs(report): one numbered decisions list for everything recommended during the live validation (`f8a3486eb`)
- 2026-09-25  docs(report): Commerce Admin shipment and invoice reach the ERP; D12 resolved (`a50a62cb5`)
- 2026-09-25  docs(report): D14 — the ERP refresh job overlaps itself on a slow Commerce (`7f360151d`)
- 2026-09-25  docs(report): D15 — ERP product events can apply out of order under redelivery (`b7b35b3d4`)
- 2026-09-26  fix(app-builder): the install waits for a new workspace credential instead of failing (`523156219`)
- 2026-09-26  Order of work moved to .rptc/plans/several-erps/overview.md (owner, 2026-09-26): baseline first, freeze after contracts (r, s, v, w gated), then several ERPs (AB-16). New: AB-36, the Admin page's missing websites.
- 2026-09-26  Phase C added to .rptc/plans/several-erps/overview.md (owner, 2026-09-26): after several ERPs, reassess and clean up the ERP screens (readability) and the integration screens (Admin page, Demo Builder card), cosmetic finds collected on the way into its list.
- 2026-09-26  docs(plan): several ERPs records the credit model and the side-list page (`25414367c`)
- 2026-09-26  docs(rptc): the ERP plan ends with a readability pass over both screens (`f908c8092`)
- 2026-09-26  docs(integrations): the ERP's Admin entry is under Apps (`e520aad83`)
- 2026-09-28  Owner, 2026-09-28 night: unattended loop to build and prove Phase B. Authorised: merge the loop branches to main and deploy the integration and ERP to Bodea; place, inspect and clean up test orders and test buyers on Bodea; change and restore Bodea Commerce settings for tests. Not authorised: other projects, sign-ins, deleting workspaces or projects. Stop and report when a deploy or live test fails twice.
- 2026-09-28  Owner, 2026-09-28 night: the loop continues past B8 as far as it can: credit memo and repeat order (AB-26r, full credit only as decided), returns across ERPs as a DESIGN only (owner approves before any build), and the Phase C1 reassessment list (no visual changes). Payment leg (AB-26s), invoice reconciliation (AB-26v), merchant settings (AB-26w) and visual clean-up wait for the owner. Frequent progress updates in chat and in the handoff report.
- 2026-09-28  docs(erp): fresh-start checklist, walk-through journeys, event-check result (`96a4acb99`)
- 2026-09-28  docs(handoff): the night loop's running report, and the extended scope (`539f3f4c3`)
- 2026-09-28  docs(backlog): the owner's authorisation for tonight's unattended loop (`8ef87f586`)
- 2026-09-28  docs(handoff): B8 on Bodea — second ERP added, routing proven, credentials decision (`bc9a40192`)
- 2026-09-28  fix(erp): adding an ERP again finishes one that stopped before its link (`e89627a36`)
- 2026-09-28  fix(app-builder): only a component that feeds the storefront republishes it (`74a322787`)
- 2026-09-28  docs(erp): Bodea setup for the two-ERP test, and what it leaves behind (`98075ecc1`)
- 2026-09-28  docs(handoff): night loop — B6 shipped, integration fix, deploys under way (`edfe5bcf7`)
- 2026-09-28  docs(handoff): ERP health now tells a refusing ERP from a working one (`ffc41a8e1`)
- 2026-09-28  feat(erp): get_erp_status reports the ERP it is asked for (`ca9ef2dc1`)
- 2026-09-28  docs(erp): returns design, screen listing, and the fill ownership fix (`a64aecf74`)
- 2026-09-28  docs(backlog): AB-26 logs tonight's B8 commits (`23e70bbf7`)
- 2026-10-01  2026-10-01: demo-erp price publish of 72 contract prices answers 504 'Response not yet ready' twice (Accuform ERP, AB-53); 37 prices on the sibling ERP publish fine. The prices route is a blocking web action and the publish runs past Runtime's 60 s. Fix in demo-erp: publish in batches under the limit, or return a job id and let the integration poll.
- 2026-10-01  CORRECTION 2026-10-01: the 504 is Runtime's blocking-call cap, not a failed publish — the action completes in the background (ledger 109 writes). Two fixes: (1) demo-builder's fill polls the activation named in the 504's  instead of calling it a failure; (2) the integration's ownedByErp prefetches the priced SKUs' attributes in one search (or memoizes per SKU across ERPs) instead of one GET per SKU per ERP.
- 2026-10-02  docs(backlog): clear four stale waiting-on lines; the freeze they named was lifted 2026-09-28 (`168a51306`)
- 2026-11-22  Paused 2026-11-22: back to backlog, last direct work 2026-10-01; no child is in progress (AB-26aa and AB-26w gated, AB-26ab backlog, AB-60 open).
