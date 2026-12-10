---
id: PL-103
kind: chore
area: platform
needs: []
value: med
status: backlog
rechecked: 2026-12-10 pass (look at 4fe0e06, 9bd92c9, eddba84 already in v1.0.0-beta.154; WebviewClient.authenticate)
---

# One Adobe sign-in handler for a screen's Sign In button

Filed 2026-11-18 from the beta.153 walk (findings F246 and F247). Owner asked whether sign-in was
being duplicated; it was, in a draft that was then removed, and the audit found one likely duplicate
already in the code.

## The four ways to start an Adobe sign-in

| Piece | Used by | Verdict |
|---|---|---|
| `ensureAdobeIOAuth` (`src/core/auth/adobeAuthGuard.ts`), check, VS Code dialog, sign in | about 15 flows, inside handlers | the canonical guard; keep |
| `handleAuthenticate` (`authenticationHandlers.ts:485`), message `authenticate` with `{force}` | the wizard (`WebviewClient.authenticate`), the Add Integration flow (`IntegrationsStep.tsx:194`) | likely the same job as the next row |
| `handleReAuthenticate` (`statusHandlers.ts:276`), message `reAuthenticate` | the dashboard, the integrations screen, Manage APIs, the Add Integration adapter | forced sign-in plus a status refresh; needs the open project |
| `handleForcedOrgSwitch` / `handleSwitchOrg`, message `switchOrg` | the dashboard banner, the wizard's pickers, Add Integration | the organization switch; a separate job, keep |

## The likely duplicate

`authenticate` and `reAuthenticate` are both "a screen's Sign In button". `reAuthenticate` forces
the sign-in only to get past a refused-but-unexpired token (its comment cites a colleague on beta.149,
2026-10-27). F247 now handles that inside the shared sign-in (`RejectedTokens`: a normal sign-in that
hands back a refused token runs forced), so the forcing in `reAuthenticate` may no longer be needed,
and a forced sign-in has a cost: it also signs the SC out of DA.live (PL-84).

## Verify before merging

- Read `handleAuthenticate`'s body: what it does after the sign-in, and whether it needs a project.
- Whether the dashboard's status refresh after `reAuthenticate` can be the screen's own re-read.
- Whether `reAuthenticate` still needs to force once F247 is live (try a refused token, live).

## What the merge would be

One handler, one message, registered wherever a screen offers Sign In; the screens send it; the
status refresh stays the dashboard's own. Not for beta.153: it touches the wizard and dashboard
sign-in.

## Shipped so far

- 2026-11-18 (walk F248): merged. One message, `authenticate`, and one handler, registered on the wizard, Add Integration, the dashboard and Integrations; it runs the one Sign In (`signInToAdobe`, never forced) or, for the wizard's force, the org switch's sign-in. `reAuthenticate` and `handleReAuthenticate` deleted; the dashboard and Integrations re-read status themselves after the sign-in. The palette's Sign In and the agent's `sign_in` run the same function; the creation mesh step moved onto `ensureAdobeIOAuth`. Pinned by "adobe SIGN-IN entry points" in `tests/templates/spine-chokepoints.test.ts`. Not yet checked live: whether a refused token still needs a forced sign-in (the third "Verify before merging" point).
- 2026-11-18  refactor(integrations): the Add Integration window owns its sign-in (F248) (`4fe0e0653`)
- 2026-11-18  refactor(auth): Adobe sign-in starts from three entry points, and a pin keeps it so (F248) (`9bd92c926`)
- 2026-11-18  fix(auth): a sign-in Adobe refused counts as signed out, and Sign In makes a new one (F246, F247) (`eddba848f`)
- 2026-11-21  Reconciled 2026-11-21: one sign-in door, no reAuthenticate message left (9bd92c926, 4fe0e0653). Left: the live check whether a refused token still needs a forced sign-in after F247, and two webview callbacks still named handleReAuthenticate.
- 2026-12-09  Paused 2026-12-09: no work for over 14 days (stale check); back to backlog until picked up again.
- 2026-12-10  2026-12-10 loop: the rename is done (03c4c9493): handleReAuthenticate/onReAuthenticate are handleSignIn/onSignIn on both screens, comments and the mutation ledger row follow. Left for the owner: the live check of whether a refused token still needs a forced sign-in.
