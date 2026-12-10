# Loop report, 2026-12-10 (one hour, 09:56 to about 10:50)

Branch `loop/2026-12-10-backlog`, made from develop and pushed for backup. Nothing went to develop.
No cloud writes, sign-ins or windows.

## The takeaway

The oversized create-project tool file is split into four files by job, with nothing changed in
how it behaves. The backlog no longer has finished items that read as if work were still open.
The list of oversized files is now down to files that each do one job, so that programme has
nothing left to cut until a file grows a second job.

## Shipped (on the branch, waiting for a merge)

**AI-95: the create-project tool file, split by job.** Kind: all of it could be done here.
`createProjectTool.ts` was 1,119 lines and now keeps only the run itself (410 lines). Building
the project settings from a request moved to `createProjectConfig.ts`, the Adobe organization
and workspace checks to `createProjectAdobe.ts`, and the Edge Delivery half (GitHub, DA.live,
the repository) to `createProjectEds.ts`. Every moved function was compared with the original.
Four differ only in how the save-time formatter wrapped long lines. Reviewed on Opus: no
correctness defects, one stale comment fixed, and a second review of that fix found nothing.
Full checks passed, and the three done scans (dead code, import cycles, copy-paste) found
nothing in the new files. Commit `01eb8aecc`.

**Record tidy.** Kind: all of it could be done here.
- Four citations in shipped records pointed past the end of files that have since shrunk or
  been split. Each now says "line N then" (`4da7e7ff3`).
- Eight finished items still described leftover work. Each was checked against the record, and
  none was really open. The Bodea pack fix and its live install were done under DI-38 on
  2026-12-04. DI-25's walk steps were moved by you into the beta.155 test plan on 2026-12-08.
  The EDS-126 trace and the DI-41 cause were both found. The rest described the original
  fault or a plan stage that has since run. All eight reworded as history (`7de10f22f`). The
  record scan now finds none.

**EDS-8, oversized files.** Kind: all of it could be done here.
- One file had grown over the limit since it was last judged: `edsExternalCleanup.ts`, from
  286 to 426 lines, through the 2026-12-07 fixes that remove the AEM site record on delete.
  I read it, and it does one job: what deleting a project removes online, in one fixed order.
  Recorded as "one job, left whole" on EDS-8 (`c0f37aab1`).
- The comment at the top of `timeoutConfig.ts` promised "deprecated aliases" that do not
  exist. That sentence is removed. Reviewed on Opus (no findings) and checked by the full checks.
- Every file still over the limit now has a dated "one job" verdict or is held for other work
  (the prerequisites manager waits on PR-1a). That is the floor you set on 2026-10-09.

## Filed

- **AI-98**: the three new create-project files have no mutation score yet. Deferred because
  mutation work is paused (your call of 2026-12-07).

## Corrected

- Nothing the loop said turned out wrong.

## State of the machine

- No sessions were needed. No open prompts.
- The paused mutation work's stash on `loop/2026-12-05-mutation-tests` was left alone.

## Your decisions

1. **Merge `loop/2026-12-10-backlog` into develop?** Six commits: the split, two record tidies,
   the EDS-8 verdict, the comment fix and the loop close. Recommended: yes.
