---
id: AB-95
kind: fix
area: app-builder
needs: []
value: high
status: shipped
---

# A project's ERP, integration and mesh keep getting updates after their repository is made again

For beta.154. The owner said yes on 2026-12-04 to deleting and recreating `skukla/demo-erp` and
`skukla/commerce-erp-integration` to clean their history.

**The two repositories may be recreated only after this has reached SCs.** A Demo Builder without
this change says "current" forever for a folder cloned before that, and refuses an update started anyway.

## What was wrong

A rewritten history changes every commit id and moves the release tags. The folder's commit is then
no part of what GitHub holds. The check (`checkCloneForUpdate`) read that as "not behind", so "current",
and the update (now `updateClone`) read it as commits the SC made.

## What it does now

- The next release is an ordinary update: no new question or window.
- It asks the folder's own git log whether a clone, an update or a pull put its commit there. A commit the SC
  made leaves another line, so the update is refused and says what to do. An edit refuses as before.
- It moves only to a commit with a later date. The same release under a new commit id is not offered,
  and nothing is moved back. A rewrite must therefore keep the commit dates. One that does not only
  offers the release once more.
- The old commit stays in the folder under `refs/demo-builder/replaced/`.

Looked at and left out: cloning the folder again and keeping the old one beside it (what a folder with
no git history gets) loses the installed packages and every file git does not track, and leaves a copy
per project. `origin/main` and the clone's tags cannot prove where a commit came from: an update fetches
its tag by name, which moves neither, so after one update the folder's commit is in none of them (read
in the folders of real projects, 2026-12-04).

## Left as it is

- The check says "current", with no reason, for a folder with the SC's own commits. Only an update says
  why. That is how it was before.
- Git may drop a log line after 90 days when it tidies a folder. A folder with no such line is refused,
  never overwritten.

Proven with real git against a throwaway repository
(`integrationSourceUpdate-recreatedRepository.test.ts`), and once by hand on a copy of a real project's
ERP folder against a rewritten copy of its history. Not seen live: test 9.2 of the beta.154 tests.

## Shipped so far

- 2026-12-04  fix(app-builder): an integration's folder follows a repository that was made again (AB-95) (`d3783d9af`)
- 2026-12-09  Released in v1.0.0-beta.154
