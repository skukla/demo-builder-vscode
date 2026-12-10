# Loop report, 2026-12-10, afternoon

Branch `loop/2026-12-10-backlog-c`, made from develop and pushed for backup after every commit.
Nothing went to develop. No cloud writes, sign-ins or windows during the loop. Agent consent is
on (`demoBuilder.ai.requireAgentConsent: true`, read this evening).

## The takeaway

Eleven commits, each pushed with the push gate passing. Two code fixes are waiting for
your part: removing a storefront's publish key when a project is deleted, and the live check on
the dashboard's Sign In. One large file was split by job. Three modules got mutation scores,
which measure whether the tests catch planted bugs. And the suite lost 23 tests that only
repeated other tests, with every planted bug still caught or missed exactly as before.
Nothing here changes what an SC sees except the publish-key fix.

## Shipped (on the branch, waiting for a merge)

**Test 23 added to the beta.155 release plan.** It checks that the Bodea home page shows one
banner per shopper (EDS-132).

**PrerequisitesManager split by job (EDS-8).** It went from 494 to 218 lines. The check engine
moved to its own file (`prerequisiteChecker.ts`, 301 lines), and a method nothing called was
deleted. The count of oversized files went from 16 to 15. A re-read of `edsPipeline.ts` (1153
lines) found it still does one job, so it stays whole, with a dated note on the item.

**Mutation scores for three modules (PL-117, PL-72).** Each now has a suite named after it,
which the measurement needs before it can count that suite's tests:

| Module | Score | What survives |
|---|---|---|
| The MCP tool result builders | 89.55% | 7 planted bugs no test could ever tell apart, each recorded with its reason |
| The Projects screen's tile selection | 100% | nothing |
| The AGENTS.md section builders | 77.33% | 3 such bugs, plus wording changes |

On the way I found why every mutation run had been stalling. The test-cache folder is 8.5 GB,
and every run copied all of it before starting. It is now skipped, and a one-suite run takes
about 75 seconds instead of stalling past 11 minutes.

**The dashboard's Sign In callbacks are named for what they do (PL-103, the code half).** They
were called "re-authenticate" while sending the one Sign In request. They are renamed on both
screens, and the comments and the mutation record that named the old function are updated.

**23 tests that only repeated other tests are gone (PL-42).** Each module was measured fresh
for which test catches which planted bug. Then I read every suggested deletion.
- State manager, 165 to 147 tests. Deleted: the same failing write tried with a different error
  message, tests that repeated a subset of another test's checks, and tests that only exercised
  the suite's own fake event emitter.
- Sign-in handlers, 101 to 96. Deleted: five message tests whose exact message another test
  already checks.
- Proof: after deleting, I measured again and compared every planted bug one by one. None
  changed between caught and missed. A control showed the comparison does notice a change. I
  also planted six bugs by hand, and each one was caught by a test I kept.
- Kept on purpose: tests that check a call does NOT happen. A planted bug can never test those,
  so the measurement always flags them as extra when they aren't.

## Handed off (finished up to your part)

**EDS-74: deleting a project leaves its storefront's publish key registered.** The extension
half is built and on this branch: Delete Project now asks the publish-key service to remove the
key, and skips that when the repository is shared with another project. The service half is a
local branch in the accs-discovery-service repository (`fix/unregister-publish-key`, not
pushed). Your part: push it, merge, deploy. Then delete one throwaway project and confirm the
service answers that the key is no longer registered.

**PL-103: the dashboard's Sign In.** The rename is done. Left: a live check of whether a
refused token still needs a forced sign-in, which needs you at the machine.

**PL-90: dependency alerts.** The extension's runtime dependencies have no known
vulnerability (`npm audit --omit=dev`: zero of every severity). The five moderate alerts that
remain are in packaging tools under `@vscode/vsce` 3.x. Fixing them means moving to vsce 4,
which is a major version change. What's left is other repositories' alerts and a release of
the CitiSignal storefront's local-only dev server. Both are yours.

## Filed

- **The Adobe entity service's tests were not trimmed (PL-42).** The file is now only the wiring
  that builds the Adobe services, and its suites test those services through it. A test that
  adds nothing for the wiring can be the only test of the organization, project or workspace
  reads. Judging them needs one measurement over all of those modules together, which the
  sweep tool can't set up today. This is recorded on the item.
- **PL-136: one stack no demo package can pick.** I sized both options and parked the choice.
  Removing the stack touches one config entry, one line of code and 12 test files. Making it
  usable needs a new storefront entry and a live create.

## Corrected

- I invented a field (`adminUrl`) for a test fixture. The type check caught it, and the fixture
  now uses the real type.
- Three expected values in the AGENTS.md tests were wrong. Each was fixed after reading the
  source.
- The test-redundancy item cited a file deleted in August. Its text now points at the pieces it
  was split into.

## State of the machine

- `caffeinate` was started about 14:00 for 8 hours.
- Two old redundancy reports were set aside in my scratch folder and replaced by fresh ones.
- The hygiene scan of the backlog record is clean. Its advisory list of items whose code has
  moved is handled by each item's recheck when it is picked up.

## Your decisions

1. **Merge `loop/2026-12-10-backlog-c` into develop?** I recommend yes. Every code commit passed the
   full checks and was reviewed on Opus; the rest are backlog and test-plan notes.
2. **PL-136:** remove the unreachable stack (recommended) or make a package offer it.
3. **vsce 4:** take the major version change to clear the last five moderate alerts.

## Walkthrough queue

1. Merge the branch.
2. EDS-74: push, merge and deploy the service fix, then delete one throwaway project and check
   the key is gone.
3. PL-103: the live Sign In check with a refused token.
4. PL-136: remove or add.
5. Test 23: a real sign-in on the Bodea home page.
6. The AGENTS.md escaping question from earlier today: DA.live links show `\#` in the raw file
   an agent reads. Fixing it makes every existing project regenerate its AI files.
7. vsce 4.
