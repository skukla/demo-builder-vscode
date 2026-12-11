---
id: PL-139
kind: feature
area: platform
needs: [PL-106]
value: med
status: built
---

# A failed integration card offers Retry whether or not it can help

Filed 2026-12-11 from the code review of PL-106 (branch `feature/pl-106-every-screen`).

PL-106 listed `src/core/ui/components/integrations/IntegrationActionsMenu.tsx:42` as a place that
offers Retry without checking. The branch did not convert it. It left the menu's Retry in the rule
check's ledger (`tests/sop/retry-only-when-it-can-help.test.ts`), pointing here.

What happens today: `statusVerb` in
`src/features/dashboard/ui/components/integrations/integrationCardModel.ts` answers `'retry'` for
every card in the `error` state (or `'update'` when newer code is recorded). The redeploy it starts
runs in the progress window, and THAT window follows the rule. So a refused deploy costs the SC one
extra failed run before Fix with AI appears, never an endless loop.

What the fix needs:

- The card already keeps the failure's words (`entry.error`, read at `integrationCardModel.ts`
  around lines 437 and 802), so `retryableFrom(entry.error)` can say whether a retry can help.
- A card menu has no Fix with AI verb. Adding one means a new `CardAction`, its menu row and icon,
  and a dispatch that posts `fixOperationWithAi` (the dashboard and integrations screens already
  register it).
- Then drop the ledger entry for `IntegrationActionsMenu.tsx`.

Recommendation: do it. It is the one failure surface in PL-106's list still outside the rule, and
the words it needs are already stored.

## Widened 2026-12-11: the last three screens too

The owner asked to fix every Retry still outside the rule, so this item now covers four places:

1. **The integration card** (above). One correction to the plan: `entry.error` is stored in plain
   words, and the rule reads raw words only, so the card cannot decide from it later. The deploy
   now records `retryable` on the component's saved state when it fails (from the raw error), and
   the card reads that. A failure saved before this change has no answer and keeps Retry.
2. **Storefront setup, incomplete configuration**: a retry cannot help, the way on is an earlier
   step. The button becomes Back.
3. **Wrong Adobe organization**: Try Again only fails the same way. Switch IMS Org is the one
   button.
4. **A datapack failure saved with only our own sentence**: each of our sentences now says whether
   a retry can help. "Not reachable" and "not available right now" keep Retry; "cannot be read
   from here", "not available for this project" and "no store to install into" offer Fix with AI.

## Shipped so far

- 2026-12-11  fix(retry): offer Retry only when it can help on the last four screens (`8d051eca0`)
- 2026-12-11  docs(backlog): widen PL-139 to the last three Retry screens (`71525d431`)
