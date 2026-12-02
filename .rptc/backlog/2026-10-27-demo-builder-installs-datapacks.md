---
id: DI-5
kind: feature
area: data-installer
needs: []
value: high
status: shipped
plan: datapack-engine
---

# Demo Builder installs datapacks itself, beside the service

Filed 2026-10-27. Plan: `.rptc/complete/datapack-engine/overview.md`.

The Data Installer service reads fine but no longer installs for us: since its 2026-10-27
commit "remove the postman backward compatibility params" it ignores the Commerce credentials
a caller sends, so every dry run and import fails "Pre-flight check failed for all configured
site types (accs, local)". The owner: the service is not something we can rely on.

Demo Builder gets its own install engine, written from scratch (their processors read as the
specification, never copied), behind the same buttons as the service engine, with one
setting choosing between them and each installed pack recording which engine installed it,
so removal always goes back through the same one. Catalog kinds first, then customers and B2B
(which completes Bodea), the rest only when a pack needs them.

High value: SCs cannot install any datapack until this exists or the service changes back.

## Shipped so far

- 2026-10-27  refactor(data-installer): every datapack write goes through an engine (DI-5 step 1) (`b931403a8`)
- 2026-10-27  docs(plan): Demo Builder installs datapacks itself, beside the service (DI-5) (`7c531a1c4`)
- 2026-10-27  docs(plan): the catalog spec read off the service, with Bodea's answers (DI-5) (`0f36b7901`)
- 2026-10-27  refactor(types): CommerceGet and CommerceSend live in the shared Commerce wire types (`585d7f85f`)
- 2026-10-27  docs(plan): store settings as a datapack kind, restored on removal (DI-5) (`382a370b4`)
- 2026-10-27  feat(data-installer): the install record our engine writes as it creates (DI-5) (`0b555af22`)
- 2026-10-27  feat(data-installer): our engine installs and removes attributes and attribute sets (DI-5) (`e4054c315`)
- 2026-10-27  docs(plan): our engine installs from the library and zip files too (DI-5) (`400b62f78`)
- 2026-10-27  merge: the datapack library and zip files into the engine branch (DI-5) (`a67e542fc`)
- 2026-10-27  docs(plan): library as home, starting packs, oversized items, and wiping a store (DI-5) (`fa3cb9ad4`)
- 2026-10-27  feat(data-installer): our engine installs and removes a pack's category tree (DI-5) (`dc9d9eadb`)
- 2026-10-27  feat(data-installer): our engine installs and removes sources, stocks and their links (DI-5) (`a6f373083`)
- 2026-10-27  feat(data-installer): our engine installs and removes products and sets their stock (DI-5) (`53e99086d`)
- 2026-10-27  docs(plan): repeat installs and capture, and the service's export read as a spec (DI-5) (`3e3db4633`)
- 2026-10-27  docs(plan): undo, removal and repeat installs as an SC sees them; each demo's own pack; AB-83 decided (DI-5) (`716ea842e`)
- 2026-10-27  docs(plan): the datapack engine plan in the RPTC shape, steps and research apart (DI-5) (`67eb5565a`)
- 2026-10-27  feat(data-installer): our engine installs a whole pack in order and removes it from its record (DI-5) (`65970bd44`)
- 2026-10-27  docs(plan): every new part reuses the extension's own components, named per step (DI-5) (`fa6b68a82`)
- 2026-10-27  feat(data-installer): Demo Builder's engine behind the engine seam, with its install target (DI-5) (`8a36aa4a4`)
- 2026-10-27  docs(rptc): commit ids after the history rewrite; the service's maintainers are not named (`2f8cc6f05`)
- 2026-10-27  feat(data-installer): the engine setting, and every write builds the chosen engine (DI-5) (`72f9ce1a7`)
- 2026-10-27  docs(plan): reset clears a demo's part of the store (DI-5) (`dd73f0409`)
- 2026-10-28  docs(plan): the storefront shows a pack's own categories (DI-5) (`f359c49d2`)
- 2026-10-28  feat(data-installer): Demo Builder's engine installs a pack from the library (DI-5) (`f52db2019`)
- 2026-10-28  feat(data-installer): Demo Builder's engine writes only for a sign-in in the store's own org (DI-5) (`848000db9`)
- 2026-10-28  fix(data-installer): library writes name the caller's org, as its reads do (DI-5) (`c0f8c9af5`)
- 2026-10-28  fix(data-installer): a pack's codes cannot steer a Commerce request elsewhere (DI-5) (`efeb602dd`)
- 2026-10-28  style(data-installer): the engine id re-export sits below the imports (DI-5) (`18dce438b`)
- 2026-10-28  feat(data-installer): Demo Builder's engine installs by default; the service keeps the catalog (`cfb0a7ee5`)
- 2026-10-28  docs(rptc): datapack-engine plan updates (`364018383`)
- 2026-10-28  fix(data-installer): the Data Installer service is sent no Commerce secrets (DI-5) (`63bc1b86e`)
- 2026-10-28  docs(plan): the datapack hybrid, settings layers, and publishing to the Data Installer (DI-5) (`3db0f1907`)
- 2026-10-28  merge: Demo Builder's own datapack engine into the release candidate (DI-5) (`021ab2555`)
- 2026-10-29  fix(data-installer): a layout the store does not offer stays at its default (`ee150b335`)
- 2026-10-29  fix(data-installer): library packs install directly; a save path without .zip is a folder (`067b34cf8`)
- 2026-10-29  feat(core): one rule for "is this still as we left it?" (datapack step 04) (`2aaebddda`)
- 2026-10-29  fix(data-installer): no export into the shared catalog while Demo Builder's engine is chosen (`aa329d544`)
- 2026-10-29  feat(data-installer): reinstall a pack keeping Admin edits, and save the store back to it (datapack step 05) (`1f9cb3dfd`)
- 2026-10-29  fix(data-installer): preview counts a stock link already there; a zip save makes its folders (`a575ae9a1`)
- 2026-10-29  fix(data-installer): a removal keeps a category that holds the SC's own product (`5c45afd9b`)
- 2026-10-29  fix(data-installer): Demo Builder's engine writes store-wide, not through the project's store view (`0e6259e07`)
- 2026-10-29  feat(data-installer): each demo has its own pack, and a project knows where its pack lives (datapack step 07) (`3bd247ecb`)
- 2026-10-29  feat(data-installer): customers and B2B companies in packs (datapack step 08) (`0a50d72b9`)
- 2026-10-29  feat(data-installer): store settings as a pack kind (datapack step 09) (`47506f96a`)
- 2026-10-29  fix(data-installer): a shared catalog and its customer group are kept or removed together (`5ff5ee2d0`)
- 2026-10-29  fix(data-installer): a removal keeps a company's admin and its catalog links, deciding before any write (`fd42e2fe9`)
- 2026-10-29  feat(data-installer): clear a demo's leftover data, share a pack, and install to the recorded website (datapack step 10) (`c01ea89b3`)
- 2026-10-30  fix(data-installer): the wipe refuses a website another local project calls its own (`811d385dd`)
- 2026-10-30  feat(data-installer): the wipe clears a chosen set of stores and closes their orders by the one reset rule (`8853862e2`)
- 2026-10-30  feat(data-installer): one wipe clears an ERP-served store's orders through the integration (`bc01e8880`)
- 2026-10-30  feat(data-installer): cart rules, coupons and gift cards in packs (datapack step 11) (`e59fbfb74`)
- 2026-10-30  docs(datapack): record the wipe's live run and the ERP branches to merge before beta.153 (`5e0955965`)
- 2026-10-30  feat(data-installer): a pack's categories show on the demo's storefront (datapack step 12) (`83669a4f9`)
- 2026-10-30  fix(data-installer): stop before writing when a pack category's url key is taken (`851f5acf3`)
- 2026-10-30  chore(ai): bump AI_CONTEXT_VERSION to 48 for step 14's import-datapack changes (`52479dd89`)
- 2026-10-30  Merge parity/g4-surfaces-retries: our engine's installs on screen, and retries (step 14, G4) (`b858d9998`)
- 2026-10-30  test(data-installer): a pack installed and saved back is the pack again (`9baee2962`)
- 2026-10-30  Merge parity/g1-install-robustness: an install that survives what goes wrong (step 14, G1) (`47eecfcab`)
- 2026-10-30  fix(data-installer): a saved pack carries no option ids, names what it could not name, keeps a region by name (`21709cbdd`)
- 2026-10-30  refactor(data-installer): the pending entry's shape in its own file (`32f9ed725`)
- 2026-10-30  docs(data-installer): what Demo Builder's engine does when an install hits trouble (`678bfa14c`)
- 2026-10-30  feat(data-installer): one refused row does not stop the rest of an install (`ed8c143f3`)
- 2026-10-30  Merge parity/g2-kind-fixes: the kinds that refused what the service accepted (step 14, G2) (`17d9cde73`)
- 2026-10-30  fix(data-installer): name the catalog stand-in helper so lint does not read it as a hook (`f23e4a0d4`)
- 2026-10-30  feat(data-installer): a create whose answer is lost is still the pack's (`598d410bb`)
- 2026-10-30  feat(data-installer): installed and activity show Demo Builder's engine's work too (`feacbb142`)
- 2026-10-30  feat(data-installer): Demo Builder's engine logs each install and removal it finishes (`365e413cb`)
- 2026-10-30  docs(data-installer): what step 14's group 2 changed, and its live test (`506adfc09`)
- 2026-10-30  feat(data-installer): a product's additional_attributes become custom attributes (`e6e0291c9`)
- 2026-10-30  fix(data-installer): trim shared-catalog product SKUs before comparing them (`156c00978`)
- 2026-10-30  feat(data-installer): a company region named by code or name becomes its id (`39b66f402`)
- 2026-10-30  fix(commerce-rest): retry reads and 429s, never a write that may have landed (`e7c1541b5`)
- 2026-10-30  fix(data-installer): use the store's catalog when a pack's customer group already has one (`deb26d6e1`)
- 2026-10-30  feat(data-installer): install swatch attributes in the service's two steps (`45116294d`)
- 2026-10-30  feat(data-installer): a removal with no install record points to Clear demo data (`8e5bc488d`)
- 2026-10-30  feat(data-installer): check every kind's rows before the first write, in the install and the dry run (`518e4b499`)
- 2026-10-30  fix(data-installer): take a pack's stock off its website before deleting it (`a48bfac93`)
- 2026-10-30  docs(datapack): step 14 plan and the two service parity reports (`c72785fad`)
- 2026-10-30  fix(data-installer): the pick screen is titled "Choose what goes in the pack" (`7d8d2c1cb`)
- 2026-10-30  docs(data-installer): the header, the side panel and the Admin step as they now are (`434307987`)
- 2026-10-30  feat(data-installer): one Create datapack, and the header's actions are quiet buttons (`8739841e3`)
- 2026-10-30  feat(data-installer): a pack's flyout shows Import and puts the rest in the menu (`515d4e2aa`)
- 2026-10-30  feat(data-installer): a pack's Admin step is one quiet line that opens the setup guide's own step (`35c033800`)
- 2026-10-30  fix(data-installer): a pack step's Check waits long enough to show its answer (`8e98b0295`)
- 2026-10-30  fix(data-installer): the root-category question leads with the step, and a missing pack file names the project (`e4f21430c`)
- 2026-11-02  fix(data-installer): an import honours its ticks, and a removal says what goes (`373fd78b6`)
- 2026-11-02  Clear demo data leaves nothing only the chosen stores use (80e70bc35; its commit names AB-83 by mistake). Settings layer and Save my changes first (ed2484672). Not yet proved live.
- 2026-11-02  fix(data-installer): the preview stops promising options the store has (`6b5d10eda`)
- 2026-11-02  fix(ai): a question to the agent is not a failure on the SC's screen (`3b3d63b2e`)
- 2026-11-02  fix(commerce): a write that hit a database deadlock is sent again (`1dd087082`)
- 2026-11-03  fix(data-installer): products keep installing when a pack's root is not made (`bdc7f57d4`)
- 2026-11-03  feat(data-installer): datapacks work with or without the Data Installer (`847e2dd2a`)
- 2026-11-03  feat(data-installer): the "no access" banner can be dismissed, and a team pack is never tagged Yours (`1191480df`)
- 2026-11-03  fix(data-installer): say what the Datapacks screen lists, and switch the Data Installer on or off (`1d925db87`)
- 2026-11-21  Reconciled 2026-11-21: done. Demo Builder's own engine installs every kind (demoBuilderEngine/runPack.ts, buildDatapackEngine.ts); the one-setting engine choice was replaced by DI-12's decision to delete the service engine. 1d925db87 is in v1.0.0-beta.153.
