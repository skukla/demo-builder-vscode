---
id: AI-87
kind: fix
area: ai
needs: []
value: high
status: shipped
---

# An agent can see that the GitHub account is wrong, and switch it

## The field report (2026-11-30, beta.153)

Demo Builder's stored GitHub token belonged to the SC's **Enterprise Managed User (EMU)** account.
That is the company-managed kind, whose login ends in an `_<shortcode>` suffix. The SC meant to
use their personal account.

1. `create_project` on an EDS stack failed at `storefront-setup` with "Unauthorized: As an
   Enterprise Managed User, you cannot access this content". EMU accounts can't create a
   repository from a public template. The `hint` said to sign in again with `sign_in`.
2. The agent called `sign_in provider=github confirm=true`. It returned `success: true` in 575 ms
   with no UI. It had silently reused the same VS Code session, so nothing changed.
3. The agent read the bundle to find the one route that works:
   1. Command Palette, **Demo Builder: Sign in to GitHub**.
   2. "Already signed in", then **Sign In Again**.
   3. Before that, the SC had to switch github.com in the browser to the personal account.

   After that, the same `create_project` call succeeded.
4. Two log lines were wrong along the way: `GitHub session obtained for:` with an empty name, and
   `Using GitHub owner: … (authenticated user unknown)`.

## Checked in the code (2026-11-30)

- `sign_in` with `provider: 'github'` dispatches `github-oauth` with no arguments and returns
  only `{ provider, success }` (`src/features/ai/server/authTools.ts`, around 273).
- A forced new session already exists. `edsGitHubHandlers.ts` passes `forceNewSession` (around
  263), and `github-change-account` is registered (`edsHandlers.ts` around 292,
  `ProjectCreationHandlerRegistry.ts` around 124). No tool reaches it.
- Nothing in `src/` mentions "Enterprise Managed", so the GitHub error mapping has no EMU case.

## What to build (from the colleague's brief, trimmed)

1. **`sign_in` can switch accounts.**
   - Add `switchAccount: true`. It runs the existing change-account flow through the same
     handler, not a second copy (`call-path-audit`).
   - Always return `login`, `previousLogin` and `changed`. A sign-in that changed nothing says so
     in a `note`, never a bare `success: true`.
   - Before the browser opens, tell the SC in VS Code to make sure github.com is signed in to the
     account they want. The browser reuses whichever account it is signed in to.
2. **Name the EMU cause.**
   - Map the EMU 403 to plain guidance: which account it was, that company-managed accounts
     can't create from the public storefront template, and how to switch.
   - Point the hint at `sign_in provider="github" switchAccount=true`, not at signing in again.
3. **Catch it before anything is created.**
   - `get_auth_status.github` reports `enterpriseManaged`.
   - `create_project` on an EDS stack checks it before the repository step. On an EMU account it
     returns `needsAuth: "github", reason: "enterprise-managed-account"`, having created nothing.
   - The `_shortcode` suffix is a strong hint. Confirm with a cheap API call if one exists;
     otherwise rely on the mapped error.
4. **The wizard too.** When creation hits this in the wizard, offer **Switch GitHub Account**. It
   runs the same flow, then creation resumes the way it does after the AEM Code Sync pause.
5. **Logs.** Log the actual login and whether it is EMU, and fix the two lines above.
6. **Docs.** The `create-eds-project` skill and the generated `AGENTS.md` cover the new reason
   and the switch step (`ai-context-authoring`).

Not in scope: preferring the account the GitHub CLI is signed in to. Demo Builder uses VS Code's
GitHub sign-in on purpose.

Tests:
- A forced switch calls `getSession` with `forceNewSession` and reports `changed: true`.
- A plain sign-in that reuses the same login reports `changed: false` with a note.
- A mocked EMU 403 maps to the new text.
- The EMU check makes no GitHub write.
- The wizard's Sign In Again and change account behave as before.

Filed 2026-11-30 from a colleague's bug report.

## Shipped so far

- 2026-11-30  docs(backlog): file the 2026-11-30 field reports (EDS-85, AI-85 to AI-87) (`ebb7e4e16`)
- 2026-12-03  built, not seen live: release walk 14.3. The hand-back says enterpriseManaged:true, the same field get_auth_status has, where this item sketched reason:"enterprise-managed-account". The account's name decides ahead of time, and GitHub's own refusal is the backstop. Found on the way and fixed: after a switch, Demo Builder went on acting as the old account until the window reloaded.
- 2026-12-09  Released in v1.0.0-beta.154
