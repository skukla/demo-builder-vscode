---
id: EDS-129
kind: fix
area: eds
needs: []
value: med
status: built
rechecked: 2026-12-09 pass (look at checkRepoAccess)
---

# Template update: say who GitHub refused, and check before starting

Filed 2026-12-09 from an SC's Debug Logs (beta.153, then again on beta.154).

## What happened

An SC ran the template and block updates on two storefronts. Both template updates
failed at the last step with only "Could not push the update to GitHub." on screen.

The log carried the real reason in git's words: `remote: Permission to <owner>/<repo>.git
denied to <account>` and a 403. Demo Builder was signed in to GitHub with one account;
both storefront repositories belong to a different account of the same person, and the
signed-in account cannot write to them. Nothing changed on GitHub.

## Two gaps

1. **The screen does not say why.** `commitAndPush` in
   `src/features/updates/services/templateCheckout.ts` throws one fixed sentence and keeps
   git's output for the log only. The SC cannot tell a refused account from a network
   failure, and has no fix to try.
2. **It finds out last.** `withCheckout` clones, backs up, fetches the template and
   applies every patch before the push is refused. The repository API already answers
   "can this sign-in write here" (`checkRepositoryAccess` in
   `src/features/eds/services/github/githubRepoOperations.ts`).

## The fix

- Before the clone, check the signed-in account can write to the repository. When it
  cannot, stop and say so in plain words: the account signed in, the repository's
  owner, and the two ways out (sign in to GitHub in VS Code as an account that can
  write to it, or give this account write access on github.com).
- When a push is still refused (a check that passed and a push that did not), recognise
  git's "Permission to … denied to …" answer and say the same thing, not the fixed
  sentence.
- Agents get the same words through the update tools.

## Workaround until then

Sign in to GitHub in VS Code with the account that owns the storefront repositories,
or add the signed-in account as a collaborator with write access, then run the update
again.

## Shipped so far

- 2026-12-09  Built on fix/eds-129-push-refused-says-why (not merged): every template update asks GitHub (checkRepositoryAccess) before cloning; no write access stops it naming the signed-in account, the repository and the two ways out; an organization's own rule stops it with that organization's explanation; a push refused with git's 'Permission to ... denied to ...' says the same words on the Updates screen, in apply_updates and in the Fix with AI finish. Three Opus reviews, findings fixed.
- 2026-12-09  docs(plans): beta.155 tests for EDS-129 and EDS-130; both built (`51cd14d2f`)
- 2026-12-09  Merge branch 'fix/eds-129-push-refused-says-why' into develop (`2a6c8b152`)
- 2026-12-09  fix(updates): a template update says who GitHub refused, and checks first (`ecfc3fb30`)
- 2026-12-09  docs(backlog): file EDS-129 (template update says who GitHub refused) (`f99d7da1b`)
