# Loop report, 2026-12-10, evening

Branch `loop/2026-12-10-backlog-d`, made from develop and pushed for backup after every commit.
Nothing went to develop. No cloud writes, sign-ins or windows during the loop. Agent consent
stayed on.

## The takeaway

Twenty-one commits over about four and a half hours, each pushed with the full checks passing.
Almost all of it is one job: removing tests that only repeat other tests. The suite lost about
120 tests. Every change was measured first, and in none of them did a single planted bug move
between caught and missed. One suite was not just trimmed but repaired: four focus-trap tests
had only been checking their own setup and now check the real behaviour. Nothing here changes
what an SC sees.

## Shipped (on the branch, waiting for a merge)

**About 120 repeat tests deleted (PL-42).** How each one was decided:
- A tool plants small bugs in a module and records which test catches each one. A test that
  catches nothing no other test catches is a candidate.
- I read every candidate. A test was deleted only when it repeats another test's input, checks
  a subset of another test's checks, or only exercises the test's own fake. When a deleted
  test held one check nobody else had, that check moved into its twin first.
- After deleting, I measured again. In every module, no planted bug changed status. I also
  planted bugs by hand, and each was caught by a test I kept.
- Every commit had a separate code review, and every review is filed with the commit.

Where the tests came from, largest first: process clean-up (18), wizard helpers (16), the
install handler (13), component config shape (11, folded into fewer tests), logger and
registry (10), the older prerequisite message suite (9, deleted whole because two newer suites
repeat all of it), command runner (6), sign-in messages (6), staleness, pipeline, wizard and
builder (6), and smaller groups in import, dashboard status, env file values, grid, cards,
skills, MCP tool rows and environment setup.

**Four focus-trap tests now test the focus trap.** They built a page, then checked the page they
had built, without asking the hook anything. They now ask the hook which element it focuses
first. Three planted bugs that none of the old tests could see are now caught.

**Two backlog notes.** PL-94 records a measurement of a repo setting that blocks package install
scripts. PL-73 records why some prerequisite tests look idle: the file they're scored against is
now just a re-export of four smaller files, and those four have no measurement yet.

## Handed off

Nothing new this loop. The earlier loops' handoffs still stand (see the walkthrough queue).

## Filed (recorded, not forced)

- **Some modules can't be judged by the tool.** When a file has become only wiring, its tests
  really test the modules it wires, and the tool scores the wrong file. This applies to the App
  Builder component handlers, the DA.live content copy, the import start code and the four
  prerequisite files above. Left whole, noted on PL-42 and PL-73.
- **Nine measurements from September are stale** and need re-running before anyone trims those
  suites: settingsSerializer, meshVerifier, extension, AdobeProjectPicker, adobeTools,
  demoPackageLoader, IntegrationDetailPanel, projectStatusUtils and updateManager.
- **Read and kept whole**, because their tests use different inputs or check different things:
  typeGuards, tokenManager, projectConfigWriter, errorFormatter, contentAuthoringTools,
  checkHandler, configGenerator, the in-extension MCP server, and parts of readDescriptors.

## Corrected

- One deletion left a pointer naming the wrong file as the twin. Caught by a search before the
  commit and fixed.
- One planted bug was typed wrong and reported "missed". It proved nothing. I planted it
  properly and it was caught.
- My script for finding stale measurements missed older reports saved under a short name. That
  is how the focus-trap suite was nearly judged on a September measurement. I now check each
  report's date against the source file's last commit.
- A PL-42 log line said "four more commits" and listed three. Fixed.

## State of the machine

- The record hygiene scan is clean on every check that can fail. Its advisory section lists
  about 25 backlog items whose cited code moved since they were written. That says the ground
  moved, not that the items are wrong; each gets read when picked up.
- The keep-awake job ends about 23:25 by itself.
- PL-136 is still in the trailer list of an earlier commit and is dropped, so the logger refused
  it. Expected.

## Your decisions

1. **Merge `loop/2026-12-10-backlog-d` into develop?** Recommended: yes. Tests only, all checks
   passed on every commit.

## Walkthrough queue

1. Merge this branch (above).
2. PL-94: add the repo setting that blocks install scripts, yes or no.
3. EDS-74: push and deploy the publish-key service fix, then delete one throwaway project and
   confirm the key is gone.
4. PL-103: live check of the dashboard's Sign In.
5. Test 23: the Bodea home page sign-in check.
6. Generated AGENTS.md: the escaped `#` characters.
7. Does the mutation pause still cover AI-98, PL-73 and the four prerequisite files?
8. EDS-8: four files have grown past their "one job, left whole" verdicts (timeoutConfig 532
   lines, ReviewStep 421, installHandler 664, adobeWorkspaceCredentials 586). Re-read or split?
