---
id: PL-85
kind: feature
area: platform
needs: []
value: high
status: backlog
---

# Dialogs: one design for content, size and motion

<!-- Do NOT template this body. Items vary because the work varies; the
     provenance, the measurements and the caveats are what make an item useful
     months later. The frontmatter carries the structure so the prose need not. -->

Filed 2026-10-31 by the owner, during the beta.153 screen checks: "a one-size-fits-all
approach is just not working out", and the content "still looks very AI inspired". The
rules were agreed from mockups the same day and live in
`docs/development/sop/dialog-design.md`.

**What was wrong.** Dialog sizes were fixed for each dialog's largest possible content
(the Import dialog was 980px for a one-type pack), and there was no written rule for what
goes inside a dialog, so each screen was composed on the spot and drifted: status boxes,
row lists, muted footnotes, labels in capitals beside labels in sentence case, sentences
repeating the title. The red "negative" button style was mapped to the plain outline, so
no dangerous action in any house dialog showed red.

**The change.** Five layouts (form, confirm, progress, result, guide); status in the
title; four kinds of text; one spacing scale; one rule under the title; a noise test every
line must pass. Dialogs pinned near the top; height fits and eases; width in four steps,
eased with the content hidden.

**Order.** The rules and the shared pieces first, then the Import dialog and the progress
window, shown to the owner on screen before any other dialog converts. Then each remaining
dialog (about 26) as the screen checks reach it, the datapack dialogs first.

**Still to build:** a long-content fixture for each layout in the visual harness
(`webview-visual-baseline`), measured at 420px, so wrapping is proven on the real bundles.

## Shipped so far

- 2026-10-31  feat(ui): dialogs follow one design for content, size and motion (`38b56bf0c`)
- 2026-10-31  fix(ui): pin dialogs, red that reads red, and the 24px gap, as measured (`971e146c8`)
- 2026-11-01  docs(dialogs): a re-check inside an open dialog hides nothing (`6e6255380`)
- 2026-11-01  fix(ui): a dialog's spinner is centred between the rule and the buttons (`0d2a79e4e`)
- 2026-11-01  feat(ui): a dialog that is waiting shows nothing else (`ad538770d`)
- 2026-11-01  fix(data-installer): the Import dialog's store wait uses a medium spinner (`2a62f8a75`)
- 2026-11-01  Merge the dialog design work into develop for review (`1bba058f8`)
- 2026-11-02  fix(ui): a flyout waits as a dialog does, with a medium spinner and no words (`736970f3f`)
- 2026-11-02  feat(ui): a dialog's change of view is one move (`c4275f906`)
- 2026-11-02  fix(ui): the running import's spinner sits level in its dialog (`e140c3c8e`)
- 2026-11-02  fix(data-installer): the pack root's note reads as a sentence (`dbe26b8b4`)
- 2026-11-02  feat(ui): one status icon everywhere, the wizard's set (`4b54adaab`)
- 2026-11-02  feat(ui): a wait keeps the dialog's box, and a small change does not animate (`8bd60df84`)
- 2026-11-02  fix(data-installer): a removal that kept a root says one step is left (`3c60664fe`)
- 2026-11-02  fix(ui): a dialog's title stays on screen through a change of view (`c8ee6c8a5`)
- 2026-11-02  feat(ui): a dialog's size no longer animates (`5e2fb5e73`)
- 2026-11-02  fix(data-installer): the dialog stays on its wait until the job's status answers (`a150b88c6`)
- 2026-11-02  feat(ui): one red, one orange, and warning and error differ in shape (`a7958af33`)
- 2026-11-02  fix(ui): the progress window, the long wait and the last dots (`5d00be016`)
- 2026-11-02  fix(ui): project creation, Updates and Site access follow the design rules (`13e697b6d`)
- 2026-11-02  fix(dashboard): its dialogs follow the design rules (`2b537cbe5`)
- 2026-11-02  fix(data-installer): its dialogs follow the design rules (`960a7c750`)
- 2026-11-02  feat(data-installer): a pack's settings layer, Save my changes first, one colour set (`ed2484672`)
- 2026-11-02  feat(data-installer): Create a datapack is a guided point-and-click flow (`439999986`)
- 2026-11-02  fix(ui): the second round of dialog rules, and Create's empty cards grey up front (`6e238680e`)
- 2026-11-02  fix(data-installer): Create's kinds fit without scrolling (`6ca575ffe`)
- 2026-11-02  fix(dialogs): problem lines keep their colour and fit one line (`251737826`)
- 2026-11-02  feat(data-installer): select a pack's data in one two-pane screen (`7a6ca48af`)
- 2026-11-02  fix(data-installer): an export's several choices are checkboxes, not cards (`8ce98cf08`)
- 2026-11-02  fix(data-installer): one wait until both columns are ready, and a Select all checkbox (`c2976ba86`)
- 2026-11-02  fix(data-installer): the two-column pane keeps one layout on every kind (`18e5e08c4`)
- 2026-11-02  feat(ui): Title Case for what names a thing, enforced (`248b0e31a`)
- 2026-11-02  fix(data-installer): Clear demo data never rewrites a list setting (`da479f3b8`)
- 2026-11-02  fix(ui): the API and catalog pickers always show their filter (`77882294e`)
- 2026-11-02  fix(data-installer): Select All sits close to the count above it (`34c0d3596`)
- 2026-11-03  refactor(ui): every list with anything in it shows its filter (`5c6ce74b7`)
- 2026-11-03  feat(data-installer): Clear Demo Data's store list has the filter (`4658be703`)
- 2026-11-03  fix(ui): the last Title Case and Select wording, and a label the check missed (`2efdd64fc`)
- 2026-11-21  Reconciled 2026-11-21: every dialog is converted (modal-layouts ledger empty since 83284d2ea). Left: long-content fixtures for the five dialog layouts in the visual harness, captured at 420px (the harness has no dialog fixtures). This also carries PL-20's 'not visually verified' note.
- 2026-11-22  Paused 2026-11-22: back to backlog, last work 2026-11-03. Where it stopped is the 2026-11-21 reconcile line above.
