# Loop report f, 2026-12-11

Branch `loop/2026-12-11-backlog-f`, cut from develop, pushed for backup. Nothing went to develop,
nothing touched a live system, and every commit passed the full checks or changed only backlog
notes.

## The takeaway

Three items shipped on the branch: npm install scripts are blocked locally as they are in CI, the
AI notes file stops putting backslashes in web addresses, and Demo Builder now has a process map
the pipeline checks. Two more items were brought up to date: the oversized-files work is at the
point where every big file left does one job, and the "what a run left to finish" item has an
audit of the 24 places that still leave work as text, waiting on your choice of which become
steps. Two items closed as built.

## Shipped

**npm install scripts blocked locally (PL-94, step 1).** A new `.npmrc` sets
`ignore-scripts=true`, so a compromised package cannot run code during `npm install` on this
machine, as CI already refused. The two install-time scripts that relied on that (`postinstall`
building, `pretest` building and linting) are gone, and the docs now say to run `npm run setup`
after installing. The review caught that CI had been getting its build from `pretest`; CI now has
its own Build step. Checked: inside the repo `npm config get ignore-scripts` reads true, outside it
false. Step 3 (`min-release-age`) is still yours to decide.

**AGENTS.md web addresses without backslashes (AI-100, closed).** The generated AGENTS.md wrote
addresses like `da.live/canvas\#/...`, which an agent reads as a broken link. Seven places now
write the address as it is; the existing clean-up still removes anything that could start a link
or a heading. The AI files version went to 75, so existing projects refresh on next start, and an
SC's own edits to the file are kept. Optional for you: open a regenerated AGENTS.md once.

**The process map (PL-122, closed).** `docs/map/pieces.json` lists every piece of the development
process (hooks, rules, skills, scripts, rule suites, workflows, toolbox tools, scheduled steps):
when it runs, what it reads and writes, who it tells. `.pipeline.yaml` names it, and the
pipeline's checker reads it as current with no gaps. Its readable page is `docs/map/README.md`.
Two reviews found real problems, all fixed before the commit: the page broke three of the repo's
own doc rules, eight scripts had been left out with no reason, and four pieces said they ran less
often than they do. Three npm commands pointing at long-deleted files were removed along the way.

## Handed off

**What a run left to finish (PL-101).** My earlier note said six parts of Finish Setup shipped.
Five did; the sixth (a dashboard dot for a skipped step) was taken out on 2026-11-19 at your word,
"too complicated". The note is corrected. The audit then found 24 places across create, reset,
republish, mesh deploy, integration add and remove, datapack runs, sync and update that leave
undone work only as a pop-up, an end-screen line or a log line. Only two places write a Finish
Setup step today.

The ones that stop a demo working, and so are the recommended candidates for a step:

| Run | What is left | Where |
|---|---|---|
| Create | Product pages cannot be served (site overlay not registered) | `src/features/eds/handlers/configServiceRegistration.ts`, the `addPdpCaveat` calls |
| Storefront reset | Site configuration not written | `src/features/eds/services/reset/edsResetConfigStep.ts`, the expired-session line |
| Republish | Storefront config not rebuilt, yet the run reports success | `src/features/eds/services/storefront/storefrontContentRepublishService.ts`, "Config regeneration warning" |
| Mesh deploy, integration add | Storefront not republished after the change | `src/features/mesh/commands/deployMesh.ts`, `src/features/app-builder/services/appBuilderDeploySteps.ts` |

The rest are retries that usually work on a second run, or notes with nothing to do. They stay as
they are unless you say otherwise.

**Oversized files (EDS-8).** Every file still over its size limit carries a dated verdict that it
does one job, so the count is at its floor and no split was made. The item's own notes were
cleaned so they no longer cite deleted files.

## Filed

- **PL-137**: a tracked `package.json.backup` still lists the removed npm commands. Deleting it
  also means editing one rule suite and `.vscodeignore`, so it is its own small item.

## Corrected

- The PL-101 note claiming six shipped parts (above).
- The first backup push failed: an uncommitted comment had shifted three lines the mutation
  ledger pins. The ledger was moved with its own tool, reviewed, and the push then passed.

## State of the machine

- Keep-awake is running. No sign-ins expired that this run needed. No prompts are open.
- The done scans: the circular-dependency and duplication scans passed on the AI-100 change; the
  dead-code scan runs inside the full checks, which passed on every code commit. PL-122 and PL-101
  changed no app code, so those scans did not apply. The record-hygiene scan is clean (its only
  remarks are advisory: some items cite code that has changed since).

## Your decisions

1. Merge `loop/2026-12-11-backlog-f` into develop.
2. Make the process map's check part of every commit's checks, so a new script without a map entry
   blocks the commit. Recommended: yes, it is what PL-122 asked for.
3. PL-101: which leftovers become Finish Setup steps. Recommended: only the four in the table.
4. PL-94 step 3: add `min-release-age=3` (new package versions wait three days before install).
5. Then the queue from before this run: PL-106 (Retry, Fix with AI and Debug Logs on screen),
   EDS-74 (publish-key fix live check), PL-103 (dashboard Sign In live check), test 23 (Bodea),
   PL-101's Finish Setup walk on screen.
