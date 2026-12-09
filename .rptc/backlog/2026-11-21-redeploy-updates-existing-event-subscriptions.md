---
id: AB-90
kind: fix
area: app-builder
parent: AB-41
needs: []
value: med
status: shipped
---

# Redeploying the ERP integration updates its Commerce event fields on existing projects

Filed 2026-11-21 from the backlog reconciliation (AB-41 named it as a secondary finding worth a
follow-up; no item carried it).

When AB-41 changed the company event's field from `id` to `entity_id`, the deploy's reconcile did not
push the field change to the subscription that already existed; it took a forced re-subscribe. The
integration's own `docs/sync-validation.md` (lines 70, 87) notes "no targeted refresh tool exists",
and Demo Builder has no refresh path. So any future field change ships to new projects only.

Done when a redeploy (or update) brings an existing project's event subscriptions to the fields the
new version declares, proved by changing one field and reading the subscription back.

## Checked 2026-12-03: why the field never arrived

The field change never reached the store, as filed. The cause is not a fault in Adobe's library or
in Commerce.

- The library (`@adobe/aio-commerce-lib-app` 2.0.0, `startUpgrade`) compares one thing first: the
  app's `metadata.version` with the version it installed. The same version answers "already-current"
  and nothing else is compared or changed.
- AB-41 changed the company event's field in two commits (15dd0a0, e75c5bf). The version stayed at
  0.9.2 in both. So both redeploys changed nothing. The next version (0.10.0) carries it.
- It has happened again since: the order event's discount and tax fields (030bc88, 311991f) were
  added while the version stayed at 0.13.0. A store that reached 0.13.0 before those commits does
  not send them, so its ERP gets no line discount and a split order's total has no tax.
- The rule "bump the version with every change" was written down on 2026-09-25 (the integration's
  `docs/live-validation-learnings.md` and a comment in its config). Nothing enforced it.

What Commerce allows (Adobe, "REST endpoints for eventing", developer.adobe.com, read 2026-12-03):
`PUT eventing/eventSubscribe/<name>` changes a subscription in place, and the fields sent are
**merged** with the ones it has. It cannot take a field away. To remove one, the subscription has to
be deleted and made again. The library does exactly that: in place when fields are only added, delete
and create when one is dropped or renamed.

## Design

No refresh code of our own: the library already has the right one. The change makes sure it runs.

- **Compared, at deploy (by Adobe's library):** the configuration recorded when the app was last
  installed or upgraded, against the one being deployed.
- **Compared, at build (new):** what `app.commerce.config.ts` registers, against
  `registered-app.json`, a record kept in the integration's repo. The tests fail when the
  registration changed and the version did not go up. `npm run registration:record` updates the
  record and refuses in the same cases.
- **Changed now:** the version goes to 0.14.0, which carries the discount and tax fields to every
  store that missed them.
- **No event lost or sent twice:** an event that stays may only gain fields. The same check refuses
  a dropped or renamed field or rule, and a changed provider, because those are the delete-and-create
  path and an event raised in between would be lost. In place, the subscription is never absent and
  what delivers it is not touched. One old case remains: a store still on 0.8.8 to 0.9.2 has its company event made again
  (`id` became `entity_id`). That event carried nothing, so nothing is lost.
- **Fails half way:** the version recorded as installed moves only when the whole upgrade
  succeeded. A failed one leaves the old subscription working, the deploy says it failed, and the
  next deploy compares from the same starting point. Adding a field twice changes nothing.
- **Undone:** deploying an earlier version makes the subscription again without the added fields.
  Removing the integration removes the subscriptions, as today.
- **Demo Builder:** no change. A redeploy already runs the library's upgrade and follows it
  (`appManagementUpgrade.ts`).

Not covered: a subscription someone edits by hand in Commerce Admin. The library compares its own
record, not the store. Reinstalling the integration puts that right.

## Live check for the owner

**Run 2026-12-08, passed.** It ran on the owner's three-ERP project on the shared test instance, with
the owner's yes. Every step went through Demo Builder's tools, and each read was a
`run_commerce_rest` call on `eventing/getEventSubscriptions`.

| Did | Saw |
|---|---|
| Read the order event first (Commerce at 0.13.0) | Already had `items[].base_discount_amount` and `items[].base_tax_amount`: this store was installed after those fields went in |
| In the project's folder, `git fetch origin fix/warehouses-and-event-fields` and `git reset --hard FETCH_HEAD`, then `redeploy_integration` | "Upgraded in Commerce to version 0.14.0." Order event unchanged |
| Added `field("coupon_code")` to Order Saved, set the version to 0.14.1, then `redeploy_integration` | "Upgraded in Commerce to version 0.14.1." The order event lists `coupon_code`, everything else as before: Commerce added the field in place |
| Fetched and reset the folder to the branch again (0.14.0), then `redeploy_integration` | "Upgraded in Commerce to version 0.14.0." The order event was made again (it moved to the end of the list) without `coupon_code`, every other field and `priority: true` kept. No order was placed in the gap (none since 13:00) |

A LOWER version upgrades too: lib-app 2.0.0's `startUpgrade` answers already-current only when the
versions are equal. So no 0.14.2 step is needed to go back.

Use `git reset --hard FETCH_HEAD`, not `git checkout`. Demo Builder's Update recognises a commit as
fetched only from that reflog line (`CAME_FROM_GITHUB`, `integrationSourceUpdate.ts`). A checkout
reads as the SC's own commit, and a later Update refuses.

Not run: placing an order to see `coupon_code` arrive in the event. On this store it would go
through a live demo website's storefront.

## Shipped so far

- 2026-12-03  Built on commerce-erp-integration branch fix/warehouses-and-event-fields (b90de8b, pushed, not merged, released or deployed). Version 0.14.0 and a check that a changed registration always comes with a higher version. Proved by running Adobe's own installer against an in-memory Commerce (test/installation/event-fields-upgrade.test.js): added in place, a refused update leaves the event as it was, the next deploy finishes it. One review; its two findings here (a changed provider, regenerating before recording) fixed. Not checked on a real store.
- 2026-12-08  Live check passed on a real store (above).
- 2026-12-08  Merged (commerce-erp-integration PR #2, merge commit d45e454, CI `checks` passed on the branch and on main) and released as v1.0.0-beta.2 through `component-release`, on the owner's yes. The test project's folder was moved to the release tag (`git fetch origin refs/tags/v1.0.0-beta.2` + `git reset --hard FETCH_HEAD`) and not redeployed: the release differs from the deployed branch only in `package.json`'s version. Demo Builder therefore shows an update available on that project until its next Update or redeploy.
- 2026-12-09  Released in v1.0.0-beta.154
