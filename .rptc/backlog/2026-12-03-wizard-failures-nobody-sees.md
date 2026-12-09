---
id: PL-129
kind: fix
area: platform
needs: []
value: med
status: shipped
---

# Two wizard failures show the SC nothing

Filed 2026-12-03, found while doing PL-124 step 6. Read from the code, not seen live. Both were there
before: the extension sent an `error` message for each, and no screen ever listened for it. Those
messages are gone now; the screens still need to say something.

- **Continue that is refused.** Continue out of Build Your Project checks the chosen Adobe project and
  workspace first. When Adobe refuses one, `useWizardNavigation.ts` writes the failure to the webview's
  console and the wait ends. The SC is back on the same step with no reason. The handlers already throw a
  sentence of ours ("Your access to this organization has changed. Choose a different organization."),
  so the step has words to show.
- **A prerequisites check that stops.** `checkHandler.ts` answers "Failed to check prerequisites", but
  `usePrerequisiteState.ts` sends the check and waits only for row messages, so nothing reads the answer
  and the rows keep waiting.

What to do: show the sentence where the SC is looking, with a way to try again. For the second, send the
check as a request and read its answer.

## Shipped so far

- 2026-12-03  Built. A refused Continue shows the reason above the Continue button, and Continue tries again. The prerequisites check is sent as a request (10-minute limit); when it stops, its sentence shows above the rows, the rows it never reached read "Not checked", and Recheck works. The check that follows an install had the same bug and the same fix. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
