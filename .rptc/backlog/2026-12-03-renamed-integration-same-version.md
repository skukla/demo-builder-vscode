---
id: AB-94
kind: question
area: app-builder
needs: []
value: low
status: backlog
---

# Does a renamed ERP integration show its new name in Commerce after a redeploy?

Filed 2026-12-03, read in code while building AB-90. Not measured on a store.

The integration's README and `app.commerce.config.ts` say a new name (`INTEGRATION_DISPLAY_NAME`)
reaches Commerce on the next deploy. Adobe's app library tells Commerce to read a changed menu again
only as part of an upgrade, and it upgrades only when the app's version changed (AB-90). A rename
changes no version. So the Apps menu and the page title may keep the old name until the next release,
or until someone presses Refresh Registrations in Commerce Admin.

Answered when a rename is tried on a store: rename the integration in Demo Builder, redeploy, and look
at Commerce's Apps menu. If the old name stays, the recommendation is that Demo Builder asks Commerce to
refresh the registration after a rename.
