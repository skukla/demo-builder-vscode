# Loop report, 2026-12-01: plain words on screen (PL-124)

## The takeaway

Slices 4 and 6 are done and pushed to the work branch `loop/2026-11-30-plain-words`.
Every place that puts text in front of an SC is now typed so that only Demo Builder's own
plain sentences compile there; raw error text must be marked as debt where it is shown.
Slice 5 (unknown raw text becomes one fixed sentence) is not started: it needs two
decisions from you, below. Nothing touched develop.

## The story

**Slice 4: screens and fields only take plain words.** Done one area at a time, as
agreed, in five commits:

1. The simple result shape's error.
2. Handler answers and the progress window's error, warning, note and details fields
   (about 290 places marked).
3. The App Builder runners' error and warnings, typed where they are made instead of
   wrapped afterwards. A small helper, `plainClause`, was added so a raw error that ends
   in a full stop no longer prints two inside brackets.
4. The shared screen pieces (result body, status display, inline notice title). A type
   test proves each one refuses raw text.
5. VS Code's own error and warning pop-ups. They now go through one door,
   `src/core/vscode/plainNotice.ts`, and a rule test fails any direct call. The sentence
   scanner was taught the door's names; without that it went blind to pop-ups.

Each commit was reviewed on Opus, by area, and the findings were fixed before committing.
The recurring review finding was wrapping a whole sentence of ours as debt when only the
raw piece inside it was raw. Those were all retyped so only the raw piece is marked.

The counted debt (raw text still allowed on screen, marked where shown) is now 355,
recorded per area so it can only go down.

**Slice 6: old records.** A failed-install record saved before the plain sentence
existed is already read through the translator, so the raw route and status code never
reach the screen. A test now pins the exact sentence for a known meaning (a timeout reads
"No answer came in time."). One gap remains, and it belongs to slice 5: text the
translator does not recognise (for example a file path from a Node error) still passes
through as it is.

## Shipped (on the work branch, waiting for your merge)

| Commit | What |
|---|---|
| ab2fd2273 | A failed datapack install says it in plain words, raw words kept for agents |
| 619a609f6 | Slice 4, part 1: simple result error |
| a67c1d5ea | Slice 4, part 2: handler and progress-window fields |
| b76209964 | Slice 4, part 3: App Builder runners |
| 873889df2 | Slice 4, part 4: shared screen pieces |
| addc1d405 | Slice 4, part 5: VS Code pop-ups behind one door |
| 9468a4e8e | Slice 6: old records pinned |

Every commit passed the repo checks and the pre-push gate. Done scans: no import cycles
(`circular-dependency-scan`); no unused exports in the new files (`dead-code-scan`);
source duplication at its pin. The record scan (`rptc-hygiene-scan`) found nothing about
this work.

## Handed off

- **Slice 5**, not started. It waits on decisions 2 and 3.

## Corrected along the way

- A helper reported edits it had not made. Every reported change was then read back from
  the file before being trusted.
- Some count pins were recounted wrong at first because a count missed new files that git
  was not tracking yet. Recounted after staging.

## Small wording changes you should know about

- Counts in sentences now print with a thousands comma ("1,204 products").
- A raw error that ends in a full stop no longer shows two full stops inside brackets.

## Left in the main checkout, not touched

- 13 backlog files with uncommitted log lines (from the start of this session).

## Your decisions

1. **Merge the work branch into develop?** Seven commits, listed above. Recommended: yes.
2. **Slice 5, how to convert.** One site at a time (each raw place gets its own sentence,
   slower, better words) or one blanket change (anything unknown reads "Demo Builder
   couldn't tell what went wrong.", fast, vaguer). Recommended: blanket first, so no raw
   text can reach a screen, then improve the worst sites one at a time.
3. **Old sentences of ours in old records.** After slice 5, an old record holding a good
   sentence we wrote before the type existed would read the fixed vague sentence instead.
   Recommended: let the translator keep sentences it recognises as ours, so old projects
   keep their good wording.
4. **Two places still show a whole raw message, recorded as exceptions:** the patch
   report's pop-up and the BYOM warning. Keep them as exceptions, or convert them in slice 5?
   Recommended: convert in slice 5.
5. **A dead message at `src/features/authentication/handlers/authenticationHandlers.ts:540`:**
   it pushes `authError` to the webview, but nothing listens for it. Delete it?
   Recommended: yes, as its own small fix.
6. **"Once per area" reading.** Slice 4 was reviewed and committed area by area. Was that
   what you meant, or did you mean one review per area across all slices?
