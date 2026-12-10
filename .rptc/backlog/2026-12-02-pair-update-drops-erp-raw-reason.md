---
id: AB-93
kind: feature
area: app-builder
needs: []
value: low
status: built
rechecked: 2026-12-09 pass (look at 207ce9d already in v1.0.0-beta.154)
---

# Updating an integration and its ERP drops the ERP's raw reason

Filed 2026-12-02, from a review during PL-124 slice 5 step 4c.

When an update covers both the ERP and its integration, `updateIntegrationPair`
(`src/features/app-builder/services/integrationPairUpdate.ts`) answers the last member's result, the
integration's. An ERP that updated but could not finish something, such as the credential its events
need (`erpEventsDelivery.ts`), has its raw words in `agentDetail`, and they are lost there. The Debug
Logs still have them, and the SC reads nothing different. Only an agent misses the reason.

**The fix, tried and taken back out (old minor bugs go to the backlog):** collect each member's
`agentDetail` and join them with `rawFrom` (`appBuilderRunAnswers.ts`) when the pair updated. A failed
pair must keep answering the failed member's words alone, because the Updates window decides Retry on
them. Add a test for both, and correct the function's `@returns`.

## Shipped so far

- 2026-12-09  fix(updates): an ERP and integration update keeps the ERP's own reason (`80dfa02ef`)
