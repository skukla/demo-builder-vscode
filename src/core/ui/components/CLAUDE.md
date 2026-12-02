# Shared UI Components — the house vocabulary

**Read this BEFORE writing a new component under any `ui/` directory.** Everything here is
already built, already tested, and already the extension's visual language. A feature that
rebuilds one of these does not get a neutral copy — it gets a copy that drifts, because the
next fix lands on one of the two.

The counterpart index for hooks is `../hooks/CLAUDE.md`.

## Pick by JOB, not by name

| The job | Use | Not |
|---|---|---|
| Full-block loading (empty view, waiting on a fetch) | `feedback/LoadingDisplay` (`size="L"`) | a bare `ProgressCircle` + label |
| A dialog's or flyout's wait: what it is doing, on what, how long (the progress window's three rows) | `Modal`'s `waiting`, or `feedback/StageWait` in a flyout (`brief`: the label alone, as the datapack flyout's waits), with words from `WAIT_STAGES` (`core/utils/waitStages.ts`) | a wordless spinner, or a `LoadingDisplay` with words written on the spot |
| Loading ON TOP of existing content | `feedback/LoadingOverlay` | a conditional spinner |
| Small inline busy indicator | `ui/Spinner` | `ProgressCircle` directly |
| Long wait needing "still moving" copy | `LoadingDisplay` + `useElapsedStage` | a static message |
| Progress of an operation the SC started with a button (modal + "Run in background" handover) | `feedback/OperationProgressModal` | a notification, or a screen's own progress modal |
| Error / empty / success full-block state | `feedback/StatusDisplay` (`variant`, `actions[]`) | red `<Text>`, a bespoke panel |
| "Nothing here yet" notice inline in a list | `feedback/EmptyState` (icon-in-a-well) | a hand-rolled centered div |
| First-run empty SCREEN with CTA buttons | `feedback/CtaEmptyState` (bold title + sentence + actions; Projects + Integrations use it) | rebuilding the Projects look per surface |
| Ambient status badge (dot + label + value) | `feedback/StatusCard` (`action` for remediation) | an inline colored span |
| Warning/context banner ABOVE content the user can still use | `feedback/InlineNotice` (`tone`, `hint`, `action`) | a full-pane `StatusDisplay`, which reads as a wall |
| Just the status dot | `ui/StatusDot` | a styled `<span>` |
| How something stands, as an icon: warning, error, done, info | `feedback/StatusIcon` (the wizard's set, everywhere; `tests/sop/status-icons.test.ts`) | importing a Spectrum status icon and picking a colour |
| One item's progress in a list of work (waiting, running, done, failed, warning) | `feedback/StepStatusIcon` (Prerequisites, the Updates modal's run) | a per-screen icon switch |
| Where a multi-step job has got to: a small bar labelled "Step 2/3: Installing Node.js 20" | `feedback/StepProgressBar` over a `UnifiedProgress` (Prerequisites, the Updates run's running step; a host bundle imports `step-progress.css`) | a `ProgressBar` with a label built on the spot |
| A row in a list of work: status icon, name, then where it stands on the line under it (detail, note or failure); a host gives every row that line so the list keeps one height | `feedback/WorkRow` (the Updates modal's run, the demo setup; `action` puts what the SC can do about it at its right, as Prerequisites puts Install: the Updates run's Retry, Fix with AI and Check Again; a host bundle imports `work-row.css` and `checkbox-row.css` in its entry) | bare text with the state run into the note |
| A run's parts as rows, down each column in turn (each a `WorkRow`): the import's window, and any run the progress modal shows as rows (`OperationProgressPayload.rows`, a datapack save) | `feedback/WorkRowColumns` (styled by `work-row.css`, `.work-row-columns`; `dense` for small rows nested under a step, the working row's second line, and room for it held in every column) | a per-run grid of rows |
| A run's steps, one row each (a `WorkRow`), with a step's nested rows under it, small, in columns (`OperationRow.types`; the import's Install step and its data types, a save's Export from Commerce and its) | `feedback/StepRows` (the import's window and the progress modal, a datapack save's two steps; nested rows dense through `WorkRowColumns`, `.step-rows` and `.step-rows-nested`, which `work-row.css` styles) | a per-window step list |
| What sits under a run's rows: the clock while it runs (its line held from the first frame), then "Took …" once it ends (a run of a minute or more) | `feedback/RunFoot` (the one `tookValue` call; `ResultBody` draws its Took line). Whether a run of one thing's rows show under its outcome is `endsClean` in `core/ui/utils/runEnding.ts` | a hand-rolled clock line or "Took" note per window |
| How a run or an action ended, inside any result window: the large status mark centred, the outcome under it in bold, one reason centred, several lines (or a run's rows) left-aligned in the capped scroll with a fade, then "Took …" | `feedback/ResultBody` (owner, 2026-11-17, walk F222: the wizard's success look in a dialog; the title names the thing, `resultOutcome` in `core/ui/utils/resultWords.ts` takes the thing out of a result sentence; a host bundle imports `scroll-fade.css`). A clean end with no list to read is a small window of its own (`ProgressWindow`'s `endedClean`, `StepsWindow`'s `compact`; owner, 2026-11-20) | the outcome in the title with a small icon |
| Centering any of the above at a fixed height | `layout/CenteredFeedbackContainer` | ad-hoc flex + height |
| "Add another" on a card grid — a dashed card as the grid's LAST cell, hidden while a filter is on, never counted | `ui/AddCard` (host passes its card class as `cardClassName`; its bundle imports `add-card.css`; pass `menu` — a Spectrum `Menu` — when adding is a choice, as Your Projects does) | a header "Add" button, or a per-grid dashed tile |
| A flyout's actions, visible as a list: quiet rows with an icon, the main action first, the ones that remove last behind a divider in red (the integrations and datapack flyouts) | `ui/FlyoutActionList` (styled by `integration-cards.css`) | a primary button plus a "More" menu, or a kebab, in a flyout |
| Card overflow (kebab) menu, or a labelled "More" menu beside a primary button (`label`) | `ui/CardActionsMenu` + `ui/menuIcons` | a bespoke `MenuTrigger` |
| Pin or unpin a card, beside its menu | `ui/PinToggle` (styles in `shared-ui.css`; the hosting feature's sheet reveals an unpinned one on hover) | a Pin row in the card's menu, or a bespoke pin icon |
| A menu row's icon | `renderMenuIcon('<concept>')` | importing a Spectrum icon per menu |
| One integration in a list or grid | `integrations/IntegrationCard` | a per-surface integration row |
| One integration as a full-width row (the List view) | `integrations/IntegrationRow` | The card's twin for the integrations screen's rows mode: same model, same rename/kebab/status; `IntegrationsGrid` picks card or row from `viewMode` |
| The deploy destination, once per surface | `ui/DestinationContext` | a per-card "Deploys to" line |
| Rename in place | `forms/InlineRenameField` | a bespoke pencil + TextField |
| A pasted GitHub link → `{owner, repo}`, with not-a-link and already-added messages | `forms/GitHubLinkField` (copy and the duplicate rule are props) | a TextField + `parseGitHubUrl` per flow |
| A question in front of a consequential action: the question as the title, a few short lines, Cancel and the action | `ui/ConfirmActionDialog` | an inline Confirm and Cancel under the button |
| What the SC fills in before a run: a lead, the fields, Cancel beside the commit | `ui/FormDialog` | a `Modal` sized and spaced by hand |
| "Save Your Changes First?" before a datapack is removed: the title, the one line, the losing choice at the footer's start, Cancel and the save at its end | `feedback/SaveFirstWindow` (a Steps window; the caller passes the two labels, `saveDisabled` and the body: the Datapacks screen's `SaveChangesBody`, `feedback/BatchSaveTable` when several datapacks go at once (the projects list's Reset and Delete, Clear Commerce Instance; styled by `projects-batch.css`); styled by `.clear-demo-body` in `modal-text.css`) | a per-screen save question, or a VS Code dialog |
| A run and how it ended, in one window that never changes size | `ui/ProgressDialog` (or the shared `feedback/OperationProgressModal` for an operation the extension streams); its end is `ResultBody` in the same window | a wait window and a separate result window |
| How something ended, when no run came before it: the thing as the title, the outcome under the mark (`ResultBody`), lines only for what is left to read | `ui/ResultDialog` / `ResultWindow` (`title`, `outcome`, `status`; waits for Close) | a status box in the body, or a result that closes itself |
| Steps the SC does by hand, in order | `ui/GuideDialog` | a numbered `<ol>` in a hand-built modal |
| One window a run goes through, Form then Running then Result, without changing size (a datapack's install, a store clear) | `ui/StepsDialog` (the caller passes the step shown and, as `reserve`, the steps it may show next) | a form window, a wait window and a result window opened one after another |
| Any modal | `ui/Modal`, only inside the layout components above (`tests/sop/modal-layouts.test.ts`; `status` puts a question's or a confirm's icon before the title, never a result's; `startButtons` holds what acts on a list in the body as a whole at the footer's start, as the setup guide's Check All Steps; the rules for what goes inside are `docs/development/sop/dialog-design.md`) | `DialogContainer` assembled by hand; a status box in the body |
| A state deep inside a modal's body that belongs in its title: a list it could not read, a sign-in to do (the dialog's title and footer take it, the body keeps the words) | `ui/DialogOutcomeBody`, reporting to the dialog (the Add Integration flow's destination stages; `SelectionStepContent` takes it as `dialogHost`, and a whole wizard screen passes none) | a `StatusDisplay` in a dialog's body, or a body that draws its own big icon |
| A modal step's opening sentence, and the small grey label over a group inside it (sentence case, never capitals) | `ui/LeadText`, `ui/SectionLabel` (Export, Add another ERP, add integration, add a demo and the Updates modal use them; a host bundle imports `modal-text.css`) | a `<p>` with per-feature classes, or bold body text as a heading |
| A modal too tall or too narrow for its content | `ui/Modal` `fitContent` / `wide` props | CSS aimed at the Dialog — the constraint lives on Spectrum's wrapper, not the dialog's own box |
| Slide-in right panel for detail beside a list or grid | `ui/Drawer` | Spectrum `Tray` (mobile-only, unmocked in the test stack) or a bespoke scrim + panel |
| Page shell (header, back, footer) | `layout/PageLayout` + `PageHeader` + `PageFooter` | a bespoke page div |
| Full-screen surface: sticky search band over a 960px body | `layout/FullScreenSurface` | re-inlining `.projects-sticky-header` + `.page-container-padded` |
| Two-column / grid / sidebar layout | `layout/TwoColumnLayout`, `GridLayout`, `ContentWithSidebar` | raw flex (see the 450px trap) |
| Search box over a list | `navigation/SearchHeader` / `SearchableList` | a TextField + filter |
| Labelled lines that scan as one small table (label column, value column) | `ui/FactList` + `Fact` (the setup guide; a host bundle imports `fact-list.css`) | a per-feature `<dl>` grid with its own spacing |
| One manual Admin step's Where (menu path as breadcrumbs) / Set (copyable pills) / Then / Why | `ui/SetupStepFacts` over a `SetupChecklistItem` (the setup guide and the Data Installer's pack step dialog; styles in `fact-list.css`) | re-drawing the path, pills and reason per surface |
| One manual Admin step's title and where it stands (the house banner: Done, Not set up with what the check found, Couldn't check, Skipped) | `ui/SetupStepHeader` + `savedStepStatus(item)` (the setup guide's `StepHeader` adds its run and Apply's plan; the Data Installer's pack step dialog; styles in `fact-list.css`) | a per-surface status box or badge |
| A question a paused run asks: its sentence, numbered steps, fields; a task (a sign-in, one with a heading) takes the whole body and its heading the title, a question about one row stays under that row (`questionTakesWindow`) | `feedback/OperationQuestion` (the progress window, the Updates run and the projects batch run; styles in `modal.css`) | a sentence and a form under the running row for a task that is about no row |
| One row of a checkbox list: name, quieter detail, the reason a locked row cannot change; `isIndeterminate` for a row standing for several (a website's stores) | `selection/CheckboxRow` (the API picker, the Updates modal and the Data Installer's "Clear demo data" use it; a host bundle imports `checkbox-row.css` in its entry) | a Spectrum `Checkbox` with per-feature spans and classes |
| A pick-one choice between a few described options (name, a line on each, the chosen one ticked) | `selection/ChoiceCard` (the wizard's pickers, Add a Demo's link or zip, Share Demo's link or file, Create Datapack; a host bundle imports `features/project-creation/ui/styles/choice-cards.css` in its entry) | a horizontal `RadioGroup` whose description follows the choice |
| "Select All" over a list of checkboxes: tick all, the dash when some are, set apart by a rule under it | `selection/SelectAllRow` (the datapack forms and the progress window's questions use it; `everything` for one over a list of lists, Create Datapack's kinds; styled by `checkbox-row.css`) | a plain `Checkbox` or `CheckboxRow` labelled Select All, which gets lost among the boxes |
| Records indented under their parents, a filtered match keeping its parents (muted); a row may carry a control such as a tick | `ui/TreeList` + `treeRows(nodes, query)` (`renderRow` for the control; Save From Store's categories; a host bundle imports `tree-list.css` in its entry) | a list of paths ("Gear / Bags"), or two pickers narrowing by level |
| Copy-to-clipboard value | `ui/CopyableText` | a Button + clipboard call |
| Numbered how-to steps | `ui/NumberedInstructions` (not a run's question: its two short steps are `OperationQuestion`'s plain list, since the cards' sheet does not reach those windows) | an `<ol>` |
| Wizard config summary / step status | `wizard/ConfigurationSummary`, `StatusSection` | a bespoke summary |
| Horizontal strip of step tabs | `navigation/StepRail` | a bespoke tablist |
| Area shell: rail strip over a swapping view | `layout/StepAreaShell` | inlining `.step-nav` + `.step-view` |

Auth surfaces have a house treatment too: **signed-out is never a Retry.** It is a
`StatusDisplay` whose action starts a user-initiated sign-in (`AdobeAuthStep` is the
reference). In a dialog, it is the title's outcome with sign-in as the action.

## Verify rather than trust this table

It is a map, not the territory — a component may have been added since. Before concluding
something does NOT exist:

```bash
ls src/core/ui/components/*/            # the full vocabulary, always current
grep -rn "<the job, e.g. EmptyState>" src/core/ui/components/
grep -rln "StatusDisplay\|LoadingDisplay" src/features/  # how peers already use it
```

If a peer feature already solves your exact job, **reuse or extract — do not copy**.

The threshold is [the handbook's](../../../../docs/development/handbook.md) and is not
restated here. What belongs here is the **override**: if the same behaviour has already
been FIXED separately on two surfaces, that is demonstrated drift and it gets extracted
at two. A bug fixed twice is evidence the copies must agree — which is the thing a count
of three is only a proxy for, so this is the rule's own logic arriving early rather than
an exception to it.

## When something genuinely does not fit

Extend the shared component (a new prop, a new variant) rather than forking it beside its
twin. If it truly belongs to one feature only, keep it in that feature's `ui/` — but say in
its module docstring which shared component you considered and why it did not fit. That
sentence is what stops the next person re-litigating it.

## Related

- `../hooks/CLAUDE.md` — the shared hook vocabulary (the same rule applies)
- `spectrum-webview-ui` skill — layout mechanics and the load-bearing Spectrum
  gotchas, including the `Flex` 450px trap this table's layout row points at
- `docs/development/styling-guide.md` — CSS architecture, `cn()`, token utilities
