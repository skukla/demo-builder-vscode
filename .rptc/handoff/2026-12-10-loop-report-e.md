# Loop report, 2026-12-10 night (loop e)

Branch `loop/2026-12-10-backlog-e`, made on top of the evening loop's branch, so it carries that
loop's commits too. Pushed for backup after every commit. Nothing went to develop. No cloud writes,
sign-ins or windows. Agent consent stayed on.

## The takeaway

Eight commits over about two hours, each with the full checks passing before it was made. You
picked four items. One is closed, one shipped its first visible change, and two moved forward
until only your decisions are left. The visible change: when a run fails in the progress window,
Retry now appears only while a retry can help. Otherwise the window offers Fix with AI, which
opens a chat about the failure. Everything else is records and test trims that change nothing an
SC sees.

The loop ended early, about three hours before its time limit, because all four items had run out
of work that needs no owner. It did not start items you had not picked.

## Shipped (on the branch, waiting for a merge)

**Colleague names in tracked files (PL-93), closed.** Every name the item listed had already been
replaced by the history clean-up. One surname that no list covered is removed. (`e67c3a557`)

**Oversized files (EDS-8), verdicts only.** Five files over the size limit were re-read. Each still
does one job, so none was split. Four more grew only in comments. Each got a dated verdict on the
item. (`95d9e7f9c`)

**Retry only when it can help (PL-106), first slice.** This is the one an SC will see. The shared
progress window reads the failure's own words. A timeout or a dropped connection still offers
Retry. Anything else offers Fix with AI at once. When there are no words to read, Retry stays
until two retries have failed. Open Debug Logs stays beside either button. Fix with AI opens a new
chat about the failure and works from all four screens that use the window. Two reviews, all
findings fixed. (`046b47a8d`, `40b8ed873`)

**Removing tests that only repeat other tests (PL-42), four rounds, 23 tests.** Each test removed
had a stronger copy elsewhere. Every round was checked two ways. First the mutation run was
repeated: none of up to 408 planted bugs changed between caught and missed. Second, bugs were
planted by hand in the code the deleted tests covered, and the remaining tests caught every one.
(`ff71919a4`, `a8132533a`, `3be62b883`, `48358c99b`)

## Handed off

- **PL-106**: the other screens the item lists still always offer Retry. Bringing them in needs the
  failure's "can a retry help" answer to travel with each error. The item says to do that together
  with PL-102's retyping of the shared failure shapes, not on its own. The data installer windows
  send no such answer yet, so they fall back to Retry. The new buttons also need your look on
  screen.
- **PL-42**: the reliable candidates are used up. The newest mutation reports with many
  "repeated" tests belong to thin files that mostly hand work to other files. A repeated mutation
  run on such a file cannot see what the deleted tests protected elsewhere, so those lists are not
  safe to act on. The older reports are older than their files' last changes and would need a
  fresh overnight run first.

## Filed (recorded, not forced)

Three lessons were logged on PL-42:

- a report older than its file's last change must be re-measured before use;
- a mutation run cannot change markup, so components that are mostly markup show false "repeated" lists;
- a repeated mutation run only proves deletions whose tests ran the measured file.

## Corrected

- One Configure log line claimed the repeated mutation run proved those deletions. The reviewer
  showed the run could not see those tests. The line now credits the planted bugs, which did prove
  them.
- One test that the redundancy list called removable was restored. It alone reaches one early exit
  in the demo package loader.

## State of the machine

- The record scan is clean. Its advisory section says the code moved under five older items. That
  only means the ground moved, not that the items are wrong.
- One commit from an earlier loop names PL-136, which is dropped, so its log line was refused. That
  is harmless.
- The keep-awake timer is still running and ends by itself at about 04:50.

## Your decisions

1. **Merge `loop/2026-12-10-backlog-e` into develop?** Recommended: yes. It includes the evening
   loop's branch, so one merge covers both. All checks passed on every commit.

## Walkthrough queue

1. Merge this branch (above). It brings loop d with it.
2. PL-106: open a failing run in the progress window and look at Retry, Fix with AI and Debug Logs.
3. PL-94: add the repo setting that blocks install scripts, yes or no.
4. EDS-74: push and deploy the publish-key service fix, then delete one throwaway project and
   confirm the key is gone.
5. PL-103: live check of the dashboard's Sign In.
6. Test 23: the Bodea home page sign-in check.
7. Generated AGENTS.md: the escaped `#` characters.
8. Does the mutation pause still cover AI-98, PL-73 and the four prerequisite files?
9. The narrowed screen-bundle check from PL-106 (it now follows only imports the build ships): keep it?
