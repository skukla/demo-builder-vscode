---
id: EDS-86
kind: fix
area: eds
needs: []
value: low
status: backlog
---

# A repair that stops on an unexpected error doesn't say which admins were lost

Filed 2026-12-02. Found by the last review of PL-124 slice 5 step 3. It was there before that
change.

## What happens

Repairing a storefront whose name doesn't match its repository moves the name first. That move
can lose site admins, and nothing in the app can give them back.
`repairSiteConfigForProject.ts` keeps their names in `lostGrants` and adds them to the result.

If the repair that follows throws instead of answering, the names are gone:

- `getUserEmail()` and `repairSiteConfig()` run after the move with no `try`.
- `repairSiteConfigHeadless.ts` throws on anything that isn't a `DaLiveAuthError`.

The SC then reads that the repair failed, and never who must be added again.

## The fix

Catch around the part after the move, and answer `failed` with `lostGrants`. The command and the
agent tool already show them from a failed result. Test it with a repair that throws after a move
that lost an admin.
