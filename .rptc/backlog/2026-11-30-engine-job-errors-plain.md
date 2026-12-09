---
id: DI-26
kind: fix
area: data-installer
needs: []
value: med
status: shipped
---

# A failed engine job shows its raw error text, ours and a library's alike

> Built then pulled back 2026-11-30: the switch hid our own sentences that were never marked plain;
> redone as part of PL-102's remaining stages, in order (mark every own sentence plain at its source,
> then convert every screen, then switch unknowns).
>
> **First half built in PL-124 slice 2a (2026-11-30, `feature/pl-124-slice-2a`):** the engine keeps
> its own sentence beside the raw reason (`job.shown`, from a `PlainError`), carried through
> `importJobRunner`, `projectDatapackInstallDeps`, `projectDatapackInstall` (as `said`),
> `edsResetDatapack`, `importJobWatch`, the run window and the activity log, each with a test. The
> test "an engine refusal of Demo Builder's own shows word for word" is
> `engine-jobEnd.test.ts`. Left: the fixed sentence for unknown text (slice 5), and the creation
> path's reason (`installFailure.ts`, DI-27).

## The problem (owner, 2026-11-30)

When a job in Demo Builder's own engine fails, the engine keeps only the error's bare message text
(`job.reason = errorText(error)` in `services/demoBuilderEngine/engine.ts`). So a sentence Demo
Builder wrote itself cannot be told apart from a library's own words, such as a Node `ENOENT` naming
a file path. Both reach the SC word for word through `plainFailure`, which keeps any text that does
not look like Commerce's: on Reset, Delete, Edit and Configure (`edsResetDatapack.ts`, the
ran-and-failed branch) and on the Datapacks screen's job result (`importJobWatch.ts`). Found in the
third review of the DI-24 follow-ups.

## The fix

- The engine keeps a plain sentence for its own failures beside the raw text: a `PlainError` (or
  `PlainText`) made where the failure is written, the same door the DI-24 follow-ups use
  (`core/utils/plainText.ts`).
- The job status carries the plain sentence to every screen, the way `scLines` travels: engine job →
  `importJobRunner` → `projectDatapackInstallDeps` → `projectDatapackInstall` → `edsResetDatapack`;
  and the Datapacks screen.
- Thrown text no one here wrote becomes "Demo Builder couldn't tell what went wrong.", with the raw
  text logged. Commerce's words are still translated.

## Tests

- An engine refusal of Demo Builder's own shows word for word.
- A Node `ENOENT` with a path thrown inside a job shows the fixed sentence on Reset and on the
  Datapacks screen, and the raw text is logged.
- A Commerce 503 still reads in plain words.

## Constraints

- Nothing runs against a live store for this fix.

## Shipped so far

- 2026-12-01  2026-12-01: slice 5 step 1 (3fc5eff9c, feature/pl-124-slice-5-data-installer): a raw error inside a job, a Node ENOENT included, now shows the fixed sentence on the Datapacks screen and on Reset, with the raw text kept for agents and the log; Commerce's words are still translated. Not merged to develop yet.
- 2026-12-09  Released in v1.0.0-beta.154
