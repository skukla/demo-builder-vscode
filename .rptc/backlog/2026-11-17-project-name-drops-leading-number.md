---
id: PL-100
kind: fix
area: platform
needs: []
value: low
status: built
rechecked: 2026-12-09 pass
---

# A project name that starts with a number loses it, and nothing says why

Filed 2026-11-17 from the beta.153 release walk (finding F201, U2.3 step 1). Owner: "Does our
folder convention not allow for numbers in the folder names?" Decided: after the release.

## What happens

Typing "1028 Scratch B" as the project name shows `Folder: scratch-b` under the field. The rule
(`normalizeIdentifierName`, `src/core/validation/normalizers.ts`) lowercases, turns spaces into
hyphens, and strips every character before the first letter, so a leading number goes. Numbers
elsewhere stay ("Scratch 1028" is `scratch-1028`). The SC sees the folder change but not why.

The rule came in with `205aceebd` ("Enforce letter-start for project/site names"). Its comment says
the name must start with a letter "for consistency and portability", because the same normalizer
names DA.live sites and other identifiers. Whether DA.live, GitHub or anything else actually needs
a letter first was not checked; GitHub repository names may start with a digit
(`REPO_NAME_PATTERN` in the same file allows it).

## Recommendation

1. Say it under the field when it happens: "Names start with a letter, so 1028 was left out."
2. Then find out whether any place the name goes really needs a letter first. If none does, keep
   the number; if one does, keep the rule and the line.

Changing the rule touches site and repository names, so step 2 is checked before anything changes.

## Shipped so far

- 2026-12-10  Step 1 built on loop/2026-12-09-backlog (ce1123c0d): the field says 'Names start with a letter, so 1028 was left out.'; an all-number name says it as the error. Reviewed (opus, 2 low findings fixed), checks passed, done scans clean. Step 2 (allow a leading digit?) is the owner's: GitHub repo names allow one; the same normalizer also names integration ids (instanceId.ts deriveInstanceId), whose Console/Runtime rules are unchecked.
- 2026-12-10  Owner 2026-12-09: keep the rule (names start with a letter); step 2 not wanted. The message from step 1 is the fix. Closed.
- 2026-12-09  docs(backlog): close PL-100, the owner keeps the letter-first name rule (`97a013250`)
- 2026-12-09  docs(backlog): close the 2026-12-09 evening loop (`3bd438436`)
