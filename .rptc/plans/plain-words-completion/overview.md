# Plain words, finished: the safe order (PL-102 slices 3 to 6, with DI-26 and DI-27)

Status: **built (2026-12-03).** Every step is on `develop`; what the last one did is under "Step 6, the
ban" below. Written 2026-11-30.

Supersedes the "After beta.153" list in `.rptc/plans/plain-failure-wording/overview.md` (slices 3 to
6). That list named the work; it did not say what must come first. Today's branch showed why the order
matters.

## Why this plan exists

Today a branch made unknown thrown text read "Demo Builder couldn't tell what went wrong." on the
datapack removal and engine paths. It had to be pulled back. Three things went wrong, and all three
come from doing the switch before the groundwork:

1. **Our own sentences disappeared.** Most of Demo Builder's own failure sentences are thrown as an
   ordinary `Error` or a custom class, never marked plain. Today they reach a person only because the
   data installer's translator passes through any text that does not look like Commerce's:
   `if (!fromCommerce) return mint(text);` (`src/features/data-installer/plainFailure.ts:168`). Flip
   that line and every one of them becomes the fallback. Examples on develop:
   - `InstallRecordError` (`src/features/data-installer/services/demoBuilderEngine/installRecord.ts:154`)
   - `DatapackTransferError`, documented as "in words an SC can act on"
     (`src/features/data-installer/services/datapackTransfer.ts:19-27`)
   - "The datapack library cannot be read from here." as a plain `Error`
     (`src/features/data-installer/services/buildDatapackEngine.ts:77`)
   - the settings layer's reason, kept as bare text (`demoBuilderEngine/layerStep.ts:116-118`, stored
     at `demoBuilderEngine/engine.ts:249`)
2. **Agents lost their next step.** `couldNotCheck` puts the agent's retry instruction ("Call again
   with changes:\"drop\" to uninstall it anyway…") in the same `error` string a person reads, around a
   raw reason (`src/features/data-installer/handlers/removalChanges.ts:179-186`). Replace that string
   and the instruction goes with it.
3. **Screens still read raw text.** The Activity tab (`services/engineActivityLog.ts:99-102`), the
   failed-install line (`ui/components/FailedHealthLine.tsx:90`, from
   `project.datapackInstallFailure.reason`) and the settings layer all draw from plain `string` fields.

And some of our sentences carry a library's words inside them, so they are half ours:
- zod's issue text in 8 engine sentences, for example
  `` `The datapack's products are not in the shape Commerce takes: ${parsed.error.issues[0]?.message}` ``
  (`demoBuilderEngine/productsKind.ts:75`; the others are `attributeSetsKind.ts:62`,
  `attributesKind.ts:74`, `categoriesKind.ts:65`, `customersExportKind.ts:43`, `kindContext.ts:266`,
  `productExportKind.ts:84`, `sourceItemsKind.ts:39`)
- `` `${path} answered no total_count.` `` (`demoBuilderEngine/storeItems.ts:253`), an API route
  read out as a sentence

**The rule this plan follows:** mark every sentence of ours at its source first, give agents their own
field second, type every screen third, and flip unknown text to the fallback **last**. Each step can be
built and reviewed alone, and none of them changes what a person reads until the flip.

## Where things stand (measured today unless marked)

The door exists (`src/core/utils/plainText.ts`): `PlainText`, `plain()` (literals only, line 43),
`plainLine` (line 57), `plainName` (line 48), `PlainError` (line 108), `plainFailure` (line 127, which
already falls back), the fallback `COULDNT_TELL` (line 68), and the counted debt `notYetPlain` (line
138, passes unknown text through). eslint bans `as PlainText` and limits `translated()` to the two
translator modules (`eslint.config.mjs:136-149`).

| What | Count | How measured |
|---|---|---|
| `notYetPlain` uses | 15 (ceiling 15) | `tests/sop/plain-text-debt.test.ts` (line 16 then; the test went with the ban, `2c77c6021`); recount by grep matches |
| `new PlainError(` in `src/` | **0** | grep; the class is referenced only in `plainText.ts` and `project-creation/services/stepFailure.ts` |
| Files that mention `PlainText` | 30 | grep |
| Fields declared `: PlainText` | 29 | grep for `^\s+\w+\??: PlainText` |
| Raw-message ledger rows (`rawMessageToUser`) | 59 | `tests/sop/user-facing-errors.ledger.json` |
| `formatGitHubError` production callers | 0 | only its definition, `src/features/eds/services/errorFormatters.ts:128` |

So the door is built and almost nothing walks through it yet. That is the real size of the job.

## Owner decisions

Each has a recommendation. Decisions 1 and 2 are needed before slice 1 starts; the rest before the
slice that names them.

1. **The fixed sentence.** Settled 2026-11-19 as "Demo Builder couldn't tell what went wrong."
   (`COULDNT_TELL`, `plainText.ts:68`), with the Open Debug Logs button beside it. **Recommend: keep
   it.** Asked again only because slice 5 makes it far more common.
2. **The agent field.** **Recommend: one optional field, `detail?: string`, on `HandlerResponse`
   (`src/types/handlers.ts:236`), `SimpleResult` (`src/types/results.ts:15`) and `OperationOutcome`
   (`src/core/vscode/withOperationProgress.ts:37`).** It holds the raw text and any instruction meant
   only for an agent ("Call again with changes:\"drop\"…"). It is never drawn on a screen. The name
   matches the data installer's existing raw field (`src/features/data-installer/types.ts:127`).
   `defaultShape` already forwards extra fields to agents as JSON
   (`src/features/ai/server/toolDescriptors.ts:149-151`), so agents get it with no tool changes.
   Alternative: two fields (`detail` for raw text, `nextStep` for agent instructions). More precise,
   but twice the surface for a distinction no consumer reads today.
3. **Internal-invariant throws.** Some `throw new Error('...')` are programmer errors ("not
   initialized", "unreachable"), never meant for an SC. **Recommend: they stay plain `Error`, listed on
   a shrink-only ledger with a reason each, and show the fallback if one ever reaches a screen.**
4. **A one-time rise in the debt ceiling during slice 4.** Typing the screen fields will make the
   compiler list every raw site; the ones not yet fixed get `notYetPlain` (today's behaviour, counted).
   **Recommend: allow the ceiling to rise once per area in slice 4, measured and recorded, then fall to
   zero in slice 5**, where `notYetPlain` is deleted. The alternative (fix every raw site before typing)
   cannot be done in reviewable pieces.
5. **Old stored records.** **Owner, 2026-11-30: "Bring everything on to the convention."** Stored
   failure text (a project's `datapackInstallFailure.reason`, the Activity log) is brought onto the
   convention, not merely read through the translator: wherever it is loaded, it is translated once to
   a plain sentence (a known meaning, else the fixed sentence), saved back in the plain field, and its
   raw words kept in `detail` for agents. It runs on load like the activation sweep, so existing
   projects follow without a one-off migration script.
6. **Show Details.** Owner decision 3 (2026-11-19) allows a Show Details control for raw text,
   mockup first. **Recommend: not in this plan.** It is a new UI affordance; file it after slice 5.
   **Owner, 2026-11-30: leave it out.** The Open Debug Logs button covers raw text for people.
7. **A tool for managing plain sentences (owner, 2026-11-30: "There should be a tool for managing
   plain English sentences").** A toolbox tool (registered in `tests/sop/toolingRegistry.ts`) that:
   lists every plain sentence and where it is shown; finds own sentences not yet marked plain (the
   slice 1 inventory, kept current); flags rule breaks (middle dots, a library's or Commerce's words,
   Title Case outside labels, duplicates that should be one sentence); and shows the debt and ledger
   counts. Slice 1 builds it, and every later slice uses it to prove its area done.

Decisions 1 to 4 approved by the owner 2026-11-30 as recommended.

Owner, 2026-11-30, after the first loop ("Yes, to all"):

8. **The agent field is named `agentDetail`**, not `detail`: `OperationOutcome` already has `details`
   (lines the success view shows), one letter away, so a typo either way would cross the screen line
   unseen. Earlier mentions of `detail` in this plan mean `agentDetail`.
9. **The raw `.message` answers (139 at the time) move in slice 5**, as `error: plainFailure(e),
   agentDetail: <raw>`, not in slice 3: adding the field beside a still-raw `error` only copies the text.
10. **Slice 4 goes one area per review, starting with the data installer.**
11. **Slice 3 part 1 merges to develop.**

Owner, 2026-12-01, after the second loop (`.rptc/handoff/2026-12-01-loop-report.md`):

12. **The loop branch (slices 4 and 6) merges to develop.**
13. **Slice 5 gives each raw place its own sentence**, not one blanket change. Each `notYetPlain`
    site gets a sentence of ours that says what failed; the fixed fallback is only for text that
    reaches a translator unexpectedly.
14. **The translator keeps sentences it recognises as ours**, so an old record holding a good
    sentence of ours keeps it after slice 5.
15. **The two recorded exceptions (the patch report's pop-up and the BYOM warning) convert in
    slice 5.**
16. **The unused `authError` push in `authenticationHandlers.ts` is deleted as its own small fix.**
17. **"One area per review" was read rightly**: slice 4 reviewed and committed area by area.

## The slices

Build order is **1, 2, 3, 4, 6, 5.** Slice 6 (old records) must merge before slice 5 flips anything,
because the flip is what would turn old stored sentences into the fallback. Every slice: test first,
the pipeline's `checks` tool before each commit, and a review by `dev-pipeline:review` (RPTC's code
reviewer) with this plan's slice as the request.

### Slice 1: inventory (no behaviour change)

Make the list of every place Demo Builder writes its own failure sentence, so later slices can be
checked against it.

**Today's quick measurement** (grep over the 1,899 tracked `src/**/*.ts(x)` files, `.d.ts` excluded;
one-line matches only, so multi-line throws are missed and the counts are a floor):

| Pattern | Count | Top areas |
|---|---|---|
| `throw new Error('…')` or `` throw new Error(`…`) `` (our words) | 317 | eds 64, data-installer 49, app-builder 32, project-creation 26, core/validation 25, updates 18, dashboard 15, authentication 15, components 13 |
| `throw new Error(<variable>)` (often a rethrow of raw text) | 98 | not split |
| Custom error classes (`class X extends …Error`) | 43 | data-installer 19, eds 13, app-builder 4 |
| `throw new <Custom>Error(` | 148 | not split |
| Returned `error: '…'` or `` error: `…` `` outside `ui/` | 593 | dashboard 127, eds 119, ai 112, data-installer 75, projects-dashboard 45, authentication 41, app-builder 23 |
| Returned `error:` built from `.message`, `String(e)`, `errorText(` | 86 | eds 38, data-installer 12, ai 9, mesh 8 |
| Template sentences embedding `.message`, `errorText(` or `String(e)` | 339 (196 on lines with no logger call) | not split |
| zod issue text inside our sentences | 8 | all data-installer engine (listed above) |

Commands, so the numbers can be rerun (zsh, from the repo root):

```bash
git ls-files 'src/**/*.ts' 'src/**/*.tsx' 'src/*.ts' | grep -v '\.d\.ts$' > "$SCRATCH/src.txt"
xargs grep -nE "throw new Error\((['\"\`])" < "$SCRATCH/src.txt" | wc -l          # 317
xargs grep -nE "class \w+ extends (Error|\w+Error)\b" < "$SCRATCH/src.txt" | wc -l  # 43
grep -v '/ui/' "$SCRATCH/src.txt" | xargs grep -nE "\berror: (['\"\`])" | wc -l   # 593
```

For comparison, the 2026-11-19 research typed `HandlerResponse.error` and counted **428** compiler
errors in `src/` (`.rptc/research/plain-failure-wording-everywhere/research.md:44-56`). That is the
research's number, not re-measured today.

**What the slice builds:**
- A scan in `tests/sop/` (proposed `own-sentences.test.ts` plus a JSON ledger) that lists every site
  above by file, line and kind: own literal, own template embedding raw text, custom class, rethrow of
  raw text, internal invariant (decision 3). The grep is the first pass; for each area, the
  `ask-the-tool` method confirms it: retype one field to `PlainText`, run `npx tsc --noEmit` and
  `npm run typecheck:tests` once, keep the error list, restore. The compiler's list is the truth; the
  grep is the cross-check.
- The ledger is the input slices 2 and 5 are checked against.

**Built (2026-11-30, `feature/pl-124-plain-words`), measured on 1,900 `src/` files:**

- The scan is `scripts/lib/ownSentences.js`, read with the TypeScript parser (not a regex), so a
  `throw` over several lines counts. It is held to `tests/sop/own-sentences.ledger.json` by
  `tests/sop/own-sentences.test.ts` in both directions: a new site fails, and so does a listed site
  that is gone. Rows are keyed by file and the code that writes the words, never the line, so moving
  code does not churn the ledger (the `progress-wording` ledger's way; `npm run ledger` stays for the
  three line-keyed ledgers).
- **What the list is for.** It is slice 2's worklist: the sentences to mark plain, area by area. It
  is NOT what makes slice 5 safe. A static read always has gaps; slice 5 is made safe by slice 4
  (every field a failure is drawn from typed `PlainText`, so the compiler sees every flow) and slice
  5's two-way enforcer. Every shape the read knows it misses is counted on every run and pinned as a
  shrink-only ceiling in the test, so no gap is silent and none can grow.
- Sites it reads (the sinks), outside `ui/` unless noted: an Error built with words, anywhere,
  kinded by its constructor's message argument (`new DaLiveError(message, 'HTTP_404', 404)` by
  `message`); an `error` or `reason` field or const given words; `x.error = …` and `x.reason = …`;
  `x.errors.push('…')` and `warnings.push('…')`; the words given to `showErrorMessage` and to a
  non-modal `showWarningMessage`; words passed to a failure helper whose parameter becomes a
  failure's words (`refuse('…')`, `failure(context, error, '…')`), a parameter that reaches a pop-up
  included, so `this.showError('…')` in a command is a row (`this.` is resolved up the `extends`
  chain to `BaseCommand`); the returned words of a function
  whose RESULT becomes a failure's words (`error: clearRefusal(state)`, `refuse(nameProblem(x))`,
  `job.reason = layerStopped`); any other function returning a caught error's words as is; and
  custom error classes. Calls are resolved through imports, to a fixed point; a function counts by
  where its result goes, never by its name. A name is followed to a `const` in the same function or
  file (`const why = '…'; error: why`); an imported constant counts as words decided elsewhere. A
  `const error` / `const reason` is itself a row, so handing it on (`error: reason`) is not counted
  again. `PlainError` is not a site.
- **Counted, not listed** (pinned ceilings in the test, printed by the tool): words in `ui/` code
  (58), modal warning questions (20), `message` fields (182), failure words handed on through a
  variable, parameter or field the read does not follow (362, including a pop-up handed a variable
  and a wording function's `return outcome.why`), and calls it cannot resolve to a function of the
  tree (51, including pop-ups handed such a call). Also unseen and uncountable: raw text carried in a
  variable with an ordinary name, which reads as ours.
- One kind was added to the five: **`passedOn`**, words decided elsewhere (an imported constant, a
  variable, a helper's result). The grep's "rethrow" bucket mixed these with real raw text; split,
  `rethrowRaw` now means raw.

| Kind | Rows |
|---|---|
| own literal (`ownLiteral`) | 1,500 |
| own words around raw text (`ownTemplateRaw`), including all 8 zod sentences | 228 |
| raw text handed on (`rethrowRaw`) | 244 |
| words decided elsewhere (`passedOn`) | 128 |
| custom error classes (`customClass`; 43 by grep, less `PlainError` itself) | 42 |
| internal invariants (decision 3), a reason each, key set pinned, shrink only | 52 |
| **total** | **2,194** |

Our own sentences (the first two rows): **at least 1,728**. Largest areas by own sentences: eds 378,
data-installer 311, dashboard 206, ai 158, updates 114, app-builder 109. All rows by sink, every kind:
702 Errors, 881 `error` fields and consts, 151 `reason` fields and consts, 163 returned words, 149
helper arguments (43 of them `this.showError` / `this.showWarning`), 26 failure-list entries, 29 error
notifications, 32 warnings, 10 assignments, 9 raw reasons returned, 42 classes.
The 52 invariants are wiring checks (a service used before it was set up), bundle entry guards
("Root element not found"), checks on Demo Builder's own bundled JSON, argument checks between our
own modules, and the developer-only canary CLI. Each is a plain `Error` with our words only (the test
refuses anything else). Ten were moved out after review because project data, a payload or a setting
can trip them (for example `deleteConsoleProject: orgId and projectId are required`, `catalog prewarm
requires a commerceEndpoint`, the BYOM overlay's org and site, a custom `DataInstallerInputError`).
`dispatchHandler.ts`'s "No handler registered for message type" was re-checked after review 3 and
stays: every webview caller registers only the types its map holds, and every other caller, agent
tools included, passes a type written in our code, so no message or agent argument can trip it.

84 own sentences already break a wording rule (37 status codes like `HTTP ${status}`, 40 field or
tool names like "answered no total_count" or `list_orgs`, 7 API routes): slice 2's worklist, listed by
`--list breaks`. The tool names are agent instructions, which slice 3 moves to `detail`.

**Cross-checks.** Grep: every one of the plan's 316 one-line `throw new Error('…')` hits is a scan row
(the 317 above was measured on 1,899 files), and the scan finds 83 more `new Error(` sites written over
several lines. Compiler (`ask-the-tool`): typing `HandlerResponse.error` as `PlainText` gives **428**
errors, the research's number exactly. 296 match a ledger row on the same line. Of the other 132,
80 hand on a field, 8 are spreads, 10 are the bodies of failure helpers (their words are rows at the
callers), and 34 are handler heads, flagged where the handler starts. Of those 34, 27 have rows inside
the handler's own body; 7 return words written elsewhere, which fall in the counted gaps (handed on,
or a call not followed). Typing `SimpleResult.error` gives 19 errors: 18 are ledger rows and 1 hands
on a field. (Measured before the returned-words and const reading were added; those only add rows.)

**The tool** (owner decision 7): the `plain_words` toolbox tool (`scan`, `ledger-sync`, `gaps`,
`split N`, `mark`, `unmark`; R-276). Its `scan` prints the
plain sentences (42 today: 31 `plain`, 10 plainLine, 1 `PlainError` constant; plus 5 `plainName`);
our own sentences not yet plain, at least 1,728, with raw text handed on (244), words decided
elsewhere (128), classes (42) and invariants (52) beside them rather than inside; the counted gaps
and the statement that slices 4 and 5, not this list, make slice 5 safe; own sentences already
breaking a rule (84); rule breaks in plain sentences (0 today; one sentence, "Stopped", written in two
places); the `notYetPlain` uses (15); whether the ledger is in step; and a table of all rows by
area, labelled as every kind, with own sentences in its first two columns. `--list plain | own |
breaks`, `--area <name>`, `--drift` (rows to add or delete) and `--json` for agents. It is a report:
it always exits 0.

**Proven by:** the scan's own control tests (a fixture with every kind, every sink and every counted
gap, counted exactly), and positive controls on the tree: `buildDatapackEngine.ts:77`; the constants in
`projectFileReader.ts` (ours, read through the const) and `MESH_DEPLOY_ALREADY_RUNNING` (imported, so
decided elsewhere); `error: why` and `reason: twice` read through their const; the returned words of
`clearRefusal`, `nameProblem` and configServiceRequest's `formatError`; the helper calls 'Adobe sign-in
is required.', 'The records could not be read.', 'That is not an email address.'; `sharedDemoProbe`'s
warnings list; the reason in `projectDatapackInstall.ts`, `layerStep.ts`'s raw return, the Node warning
in `extension.ts`; and `PackRowsError`, `DaLiveError`, `GitOperationError` kinded by their message
argument. Also: a planted new site and a phantom row both fail; an invariant that is not a plain
`Error` fails; an invariant swapped for another fails the pin at the same count; no gap may grow; a
key survives the code moving; the rule check catches a planted middle dot, a planted "Commerce
answered 503." and an own `HTTP ${status}`.
**Reviewed as:** a pure-measurement change. The reviewer checks the categories, not the code.

**Review 3 results (2026-11-30):**
- Pop-ups are read. A parameter that reaches `showErrorMessage` / `showWarningMessage` makes its
  function a failure helper, and `this.` is resolved up the `extends` chain, so 43 of the 46
  `this.showError` / `this.showWarning` calls are rows (the committed scan had 0). The other 3: one
  passes a wording function's result (its returns are rows), two pass a `const error = '…'` that is
  its own row (`syncStorefront.ts`). A direct pop-up handed a variable or an unresolved call is a
  counted gap. Handed-on gaps: 24 added by the new sinks, 20 false gaps removed (`toError(error)`
  inside a log call, no longer read), so 358 to 362; calls not followed rose from 32 to 51, all from
  the new reading. The pins moved with them.
- A wording function's non-literal returns (`return outcome.why`) go through the same gap check.
- The by-sink and by-area figures are labelled: areas are given for own sentences, sinks for all
  rows, and the tool's table says it counts every kind.
- A `const reason` that is itself a row is no longer counted again where it is handed on
  (`appBuilderAddRun.ts`: the committed scan listed `error: reason` as a second row; now 0).
- `dispatchHandler.ts`'s invariant was re-checked and stays (see the invariants paragraph).

**Known tool imperfections (review 4, 2026-11-30): all six fixed at the start of slice 2a.**
- A modal question's options in a same-scope const (`askAsModal`) are now read as modal.
- `plainText.ts`'s own helpers are no longer wording functions (3 false gaps gone).
- `isHelperParameter` now excuses only the names the enclosing functions' parameters bind,
  destructured and arrow parameters included. The "checked: no wrongly excused name" note above was
  wrong by one: `errorFormatter.ts`'s `summary` (a `let` holding raw mesh text) is now counted.
- The header now says what happens to a `const error` / `const reason` given no words.
- The fixture now has a pop-up handed an unresolved call, a modal question with its options in a
  const, and a helper handing on a name that is not its parameter (`own-sentences.test.ts`: handed
  on 5, calls not followed 2).
- `ownSentenceImports.js`'s orphaned comment and stale header are fixed.
Net on the tree: handed on 362 → 359 (four false gaps out, one real one in).

### Slice 2: mark every sentence of ours at its source

One sub-slice per area, in the order the counts suggest. Each makes our own sentences `PlainError` (or
returns `plain()` / `plainLine`), and rewrites sentences that embed library text.

| Sub-slice | Area | What changes |
|---|---|---|
| 2a | data installer, engine and services (**includes DI-26's own half**) | Its 19 custom classes extend `PlainError` (`InstallRecordError`, `DatapackTransferError`, `PackRowsError` and the rest). `buildDatapackEngine.ts:77` throws a `PlainError`. The 8 zod sentences keep their plain half and move the zod text to the raw message (the `PlainError` constructor already takes both, `plainText.ts:109-113`). `storeItems.ts:253` says what it means ("Commerce's answer didn't say how many there are.") with the route in the raw message. The engine keeps a plain reason beside the raw one: `job.reason` (`engine.ts:171`, `engine.ts:249`) gains a `shown` field carried the way `scLines` travels (`engine.ts:307-309`). `applySettingsLayer` returns a `PlainError`, not `errorText` (`layerStep.ts:116-118`). |
| 2b | EDS (64 throws, 119 returns, 13 classes) | Plus `formatGitHubError` wired in as the GitHub translator (owner decision 4, 2026-11-19). |
| 2c | App Builder and mesh | The mesh rewrite and the Adobe explain functions (the old slice 3's provider translators). |
| 2d | project creation, updates, prerequisites | Creation executors throw `PlainError` where the words are ours. |
| 2e | dashboard, projects list, authentication, AI tools, core | The largest by returned `error:` literals. |

Sizing: 2a and 2b are each one review. 2e may need two (dashboard, then the rest).

**Slice 2a results (2026-11-30, `feature/pl-124-slice-2a`):** 263 of the installer's 341 own
sentences marked plain (the scan listed 330; 11 more passed through `datapackZipHandlers.ts`'s
`failure` helper, where the scan could not see them, until its fallback was typed `PlainText`,
third review F1). The rest, 78, are pinned by `own-sentences.test.ts`
(`DATA_INSTALLER_UNMARKED_CEILING`, may only fall) and left for these reasons:
- **Words only an agent reads**: field names, tool names, `confirm:true`, data-type codes or raw
  input repeated back (`pickableKinds.ts`, `datapackSwitch.ts:107`, `importStart.ts:270`,
  `storeChangesHandlers.ts`, `updateDatapack.ts`, `exportPackHandlers.ts:57`,
  `acoExportHandler.ts:97`, the `Send confirm:true` refusals, `check_demo_data`, `sign_in`).
  `PlainText` is words fit for a person's screen, so these wait for slice 3's `detail` (second
  review F2 unmarked 11 that had been marked). One stays marked only because its class takes
  `PlainText` (`datapackZipHandlers.ts`, "Send update … or saveAs").
- **Raw text inside a string field**, which marking would lose (`removalChanges.ts:183`,
  `datapackSwitch.ts:157`, `demoDataClear.ts:295`, `engineHistoryReads.ts:59`, `acoPackExport.ts`
  reasons, `customerImport.ts:183`, `productExportKind.ts:203`). Slice 3's `detail`.
- **Words decided in another area's helper**: `websitesInWords` (`wipeRun.ts`), `shareWording.ts`.
- **Classes that carry raw text**, not converted: `DataInstallerApiError` (the service's answer),
  `TakeBackRefused` (Commerce's refusal), `OrderWriteRefused` (fragments with a return's status),
  `PackRowsError` (its reasons mix ours and raw: marking it would hide raw text or change words),
  `UnsupportedKindsError` (names data-type codes), `WipeChangedError` (its list is built by
  `newSince` as a string).
- **Not shown to anyone**: `NotImportable` (caught and dropped, `productImportRows.ts:265`),
  `DataInstallerInputError` and `storeAccess.ts:52` (developer guards), `dataInstallerConfig.ts`
  reason codes (compared, never shown).

Ten classes now extend `PlainError` (`AcoExportError`, `DatapackTransferError`, `DatapackZipError`,
`InstallRecordError`, `InstallTargetError`, `StoreChangesError`, `WipeScopeError`, `CsvError`,
`InstallerFormError`, `MissingNameError`) and `UrlKeyClashError` words itself in plain pieces. The
installer's own `plainFailure` keeps a `PlainError`'s sentence first. The engine's own stop travels as
`shown` (engine job, `importJobRunner`, `projectDatapackInstallDeps`, `projectDatapackInstall` as
`said`, `edsResetDatapack`, `importJobWatch`, the run window, the activity log), each link with a
test. `engine.ts` was at its size limit, so the job's state moved to `engineJob.ts`.

**Words that changed** (the full old text is the raw message, which every door that answers with
the sentence now also writes to Debug Logs, `rawBehind`): the zod, Commerce and library text after
"…not in the shape Commerce takes", "…could not be saved", "…could not be installed again" and
"This file's settings layer cannot be used." is dropped (the settings-layer sentence keeps our own
reason naming each setting); and data-type codes read as names ("settings", "customers export"),
through `nounOf`/`nounsOf`, the installer translator's own words. Sentences that named a website,
store view or data type by the code the SC chose keep it, word for word (review F6).

**Review (2026-11-30, Opus):** 17 findings. Fixed: the raw text behind a sentence was neither shown
nor logged at four doors (now logged); two engine refusals thrown as plain `Error`; the four
sentences that dropped a code; this proof test (`plainWordsSurvive.test.ts`: every converted class
survives both translators word for word); `plainName` on nouns and whole reasons (now `nounOf`
and `plainAnd`, the shared joiner that replaced a second copy); `shown` filled only from our own
words; the handbook; the DI-26 note. Declined, with the reason recorded: the schema text reaching
screens through `PackRowsError` (slice 4's screens, unchanged today); the creation path (DI-27);
the mutation ledger's re-anchor notes (its tool moves lines only). **Owner (2026-11-30):** the eight
classes left as plain `Error` above stay out of 2a, against the 2a row's "its 19 custom classes";
they are converted with slice 3's agent field.

**Tool change in 2a:** fields typed `PlainText` where declared (`.plain`, `.shown`, `.said`) are not
counted as handed-on gaps. Known imperfection: a const holding another const is followed one level
only (`importJobWatch.ts`'s `failed`), so it counts one false gap.

**Slice 2b results (2026-11-30, `feature/pl-124-slice-2b`):** the storefront (EDS) code's own
sentences, about 390, are marked plain except 101, pinned by `own-sentences.test.ts`
(`AREA_UNMARKED_CEILINGS.eds`, may only fall). The 101 are left for 2a's reasons: raw text inside a
string field (slice 3's `detail`), words only an agent reads (field names, `owner and repo are
required`), codes compared by the code (`'shared'`, `'no-token'`), developer-only guards, and
classes that carry a service's raw answer.
- **Classes now `PlainError`:** `DaLiveError` and its two subclasses, `EdsProjectError` and
  `GitHubAppNotInstalledError`, `ToolManagerError`, `PushRejectedError`, `GitOperationError`,
  `NoMenuCategoriesError`. **Left as plain `Error`:** `HelixApiError` and `PublicReadError` (Helix's
  and GitHub's raw status), `CodePatchCriticalError` and `FailedAfterDatapack` (they wrap another
  failure), as owner-agreed for 2a's raw-text classes.
- **The GitHub translator** (owner decision 4): `knownGitHubPlain` in `errorFormatters.ts`, a
  translator module, answers our own sentence, else the table's plain words when the table knows the
  failure (expired session, name taken, rate limit, no connection, cancelled sign-in), else nothing,
  so a door keeps today's words for an unknown failure until slice 5. Wired into the six GitHub doors
  in `edsGitHubHandlers.ts` (`gitHubSays`).
- **Words that changed:** sentences that embedded a status, a server's or git's own words drop that
  part (it stays as the raw message, in Debug Logs). Git's failures read "Git couldn't finish
  updating the storefront's code." Long sentences joined from pieces are one literal, word for word.
- "Copy failed", written four times in the DA.live copy files, is one constant (`COPY_FAILED`,
  `daLiveFileCopy.ts`); one sentence stayed unmarked because the mutation ledger quotes its line
  (`configServiceAccess.ts`'s empty admin list refusal).
- **Proven by:** `tests/features/eds/plainWordsSurvive.test.ts` (each converted class survives the
  door word for word, never `COULDNT_TELL`) and `errorFormatters-plain.test.ts` (the translator).

**Slice 2c results (2026-11-30, `feature/pl-124-slice-2c`):** App Builder's own sentences are marked
plain except 59 of 113, and mesh's except 12 of 28, pinned by `own-sentences.test.ts`
(`AREA_UNMARKED_CEILINGS`, may only fall), for 2a's reasons: words only an agent reads, codes nobody
chose that the SC needs (`Provider "${id}"`, an Adobe API code, a Node range, the Commerce tenant,
attribute set ids, the mesh id), sentence fragments other sentences are built from (the ERP run's
"ERP detach failed", the workspace-credential clause), raw text inside a string field (slice 3), a
sentence only the log reads, two that send the SC to the logs (the handbook's rule, slice 5), a code
the code parses (`setupConfigChecks.ts`'s `Error:` prefix) and one developer guard.
- **Creation logs the words behind a sentence:** a paused creation step whose failure is a
  `PlainError` now writes its raw text to Debug Logs (`creationPause.ts`, review F1), for every
  step, so the 2a and 2b sentences that reach creation keep their raw words too.
- **The Adobe explain functions** (`authenticationErrorFormatter.ts`) return `PlainText`: their
  sentences were ours already. Their callers return strings today, so each shows what it showed;
  `readableFailure` (the add and redeploy catch) answers a `PlainError`'s sentence and logs the raw
  text.
- **The mesh rewrite** (`mesh/utils/errorFormatter.ts`): `knownMeshFailure` words the four causes it
  recognises (mesh.json shape, sign-in refused, rate limit, the truncated build). An unreachable
  source and a refused connection stay unmarked, word for word: their address is the failure's own
  text, and a mesh can carry a third-party source (`mesh/config/mesh-config.json`), so it is not
  always one the SC set (second review R3). Project creation shows that line word for word too, as
  the dashboard's deploy does (third review F2). The sign-in and rate-limit causes read a status only
  as a whole number, so a request id holding 401 or 429 is no longer taken for one (third review F3,
  there before this slice). `knownApiAccessFailure` words the two API-access statuses without their
  codes, and
  `meshDeploymentFailure` gives project creation the sentence (a known cause, else "Couldn't deploy
  the API Mesh.") with the CLI text as the raw message. An API's label (its name, else its code) is
  one function, `apiLabel`, shared by the API picker and the refusals that name an API (owner,
  2026-11-30). The verifier and deploy results carry an
  optional `said`, as 2a's `shown`, so the sentence reaches creation as ours. `formatAdobeError` and
  `pollForMeshDeployment` had no caller and are deleted.
- **Classes:** `ErpActionStillRunningError` is a `PlainError`; `AppManagementApiError`,
  `ErpIntegrationApiError` and `CommerceReadError` carry a service's raw answer and stay `Error`.
- **Words that changed:** only sentences that embedded raw text: the mesh.json sentence (no
  validator text), the two API-access sentences (no status code), and project creation's mesh
  failure, which no longer pastes the CLI's output (the full text goes to Debug Logs). The sign-in,
  rate-limit and truncated-build sentences were ours alone and stay word for word, bullets
  included, until slice 5 (review F2).

**Slice 2d results (2026-11-30, `feature/pl-124-slice-2d`):** updates' own sentences are marked plain
except 75 of 116, project creation's except 32 of 66, and prerequisites' except 4 of 8, pinned by
`own-sentences.test.ts` (`AREA_UNMARKED_CEILINGS`, may only fall). Left for the reasons 2a to 2c
recorded: sentence fragments other code builds a sentence from (most of updates' clash and
storefront-refresh reasons), a code, commit or patch id, path or field name the SC needs, words only
an agent reads, sentences only the log reads, raw text inside a string field (slice 3), codes the
code compares, and developer guards.
- **Doors:** the updates run's result list reads a `PlainError`'s sentence through one helper,
  `failureWords` (`updateApplyResult.ts`), at all nine catches; each catch already logs the error.
  Creation's paused steps already log the raw text behind a sentence (2c). The global MCP command
  is unchanged: Node's own errors reach it too, so a sentence-only route would mislabel them (review).
- **Classes:** `TemplateSyncStepError` is a `PlainError` whose raw message is git's output, so
  `rawBehind` finds it (the keep-clash path now logs it, which it never did); a stopped
  creation (`creationCancelledError`) and the five Edit cancels (one constant, `EDIT_CANCELLED`, in
  place of five copies) throw `PlainError`. `NothingMoved` and the new `RequiredFixUnfitError` (it
  names a fix by its patch id) stay `Error`.
- **Words that changed:** only sentences that embedded raw text, which now say what did not happen
  (the old full text is the raw message): npm install, build and post-update setup in the updater,
  "GitHub could not sync the fork.", "Couldn't update Adobe MCP." (the name on its row), the Adobe
  API list, the AI files, config.json, the storefront reset, and component download and install
  ("Failed to download <name>." for git's "clone"). The existing-mesh deploy goes through 2c's
  `meshDeploymentFailure`.
- **Left as they read today:** the ERP import (its sentence reaches the screen only through a detail
  field that carries raw text, slice 3's), the global MCP command, a sentence that names an internal
  step number, and the Edit's "<name>: nothing was changed." (its name can fall back to an id). A
  `PlainError` raised outside these folders reaches the updates list in our words.

**Slice 2e results, part 1 (2026-11-30, `feature/pl-124-slice-2e`):** 2e is built in two parts, as
its sizing note expected: the dashboard and the projects list first, then authentication, the AI
tools, core and the folders no sub-slice named yet (lifecycle, mcp, components, commands). Part 1:
the dashboard's own sentences are marked plain except 115 of 206, the projects list's except 21 of
59, pinned by `own-sentences.test.ts`. Left for 2a to 2d's reasons, and one more this area adds:
**a handler answer only an agent can reach stays unmarked.** A handler's `{ success: false, error }`
goes to a screen and, through the MCP tools, to an agent; it is marked where a webview reads it, and
left for slice 3 where no webview sends that message (the ERP reads and writes, runtime activations,
`getProjectUrls`, `exportProjectSettings`, `setCommerceConfig` and the rest named in the record).
- **Doors:** `failedInWords` (`dashboard/handlers/failedInWords.ts`) answers "<stem>." for raw text
  and develop's own "<stem>: <sentence>" when the failure carries a sentence of ours (review F1: an
  early version dropped it), logging the raw text; the ERP screens, store preparation, promote and
  republish use it, so a progress window and its notification say the same thing. The Console API
  subscribe answers the subscription list's own sentence when there is one. The projects batch shows
  a `PlainError` row's sentence; the reset's catch logs `rawBehind`.
- **Shared sentences:** "Project not found" (`PROJECT_NOT_FOUND`), the delete sign-in refusals
  (`AUTH_REQUIRED`, `AUTH_FAILED`), "This project is no longer on this computer." and the dashboard's
  export and EDS-only refusals are one constant each, in place of copies.
- **Words that changed:** only sentences that embedded raw text: the AI packages install, the Adobe
  API list and the Manage APIs subscribe, save to GitHub, delete, republish when it throws, the ERP
  reach on the demo controls, assign, attribute-set and ownership reads, the reset's wipe, the
  Configure save and its republish when it throws, and the project folder delete. Each keeps a
  sentence of ours after its colon.
- **Left as they read today:** answers only agents reach (slice 3): the ERP REST read and write,
  including a network failure's raw reason, `setCommerceConfig`'s two catches, and the agent-only
  `addConsoleApis`, which keeps Adobe's reason. Answers whose reason mixes our sentences with raw
  text and cannot be told apart yet: the redeploy after saving settings, the Configure republish
  notification, republish's usual (returned) failure, the ERP's own error answer on the demo
  controls, and Commerce's attribute-set refusal (it names the set). Also the rename refusal naming
  a folder built from the title, and the undo-preparation refusals (the step is named by its id).

**Slice 2e results, part 2 (2026-11-30, `feature/pl-124-slice-2e-2`):** every other area: Adobe
sign-in, the commands, lifecycle, components, `extension.ts`, types, core, the AI tools and the MCP
code. Every area the scan sees now holds a pin in `own-sentences.test.ts`, and a new test fails
when an area with an unmarked sentence has none. Sign-in, commands, lifecycle, components,
`extension.ts` and types went from 169 unmarked to 82; core marked 34 of 92; the AI tools and MCP
code keep nearly all of theirs.
- **Agent-only areas:** the AI tools' and MCP code's answers reach only an agent (tool refusals,
  `confirm:true`, field checks, raw input repeated back); no webview reads them, so they wait for
  slice 3. The AI area marks the engine's "not installed" warning, and when an agent's tool throws,
  its toast says "Agent: <title> failed: <our sentence>" or "…failed." in place of the raw message.
- **Shared:** `failureSentence` moved from the dashboard's handlers to `core/utils/failureSentence.ts`
  when Adobe project and workspace creation needed it too; the critical-error notification
  (`errorLogger`) uses it as well. `PROJECT_NOT_FOUND` moved to `core/handlers/
  projectCommandHelper.ts`, its second writer. Sign-in's repeated sentences are one constant each
  (`DIFFERENT_ORG`, `SDK_NOT_READY`, `NO_ORG_OR_PROJECT`, `AUTH_NOT_AVAILABLE`), and the commands'
  "No project loaded." is `NO_PROJECT_LOADED`. `AdobeOrgMismatchError` and `ReleaseUnreadableError`
  extend `PlainError`; `ProjectNameValidator` throws `PlainError`.
- **Words that changed:** only sentences that embedded raw text: the DA.live sign-in command, Open
  Component, the Configure restart, Migrate Storefront Names' sign-in, Open in Claude, the
  Modernization Agent, extension start-up, the reset's mesh redeploy (now the deploy's own sentence),
  Adobe project and workspace creation, the critical-error notification, and the configuration read.
  Each door logs the raw text. Four thrown errors now carry a sentence of ours beside their raw
  message (the Adobe lists, the API subscription, the component download, the project selection
  reply); only doors that read the sentence show it. The select-project door's error push shows it;
  the request's own reply still carries the message (slice 3). One sentence of ours changed that held no raw text: get-projects shows an org mismatch
  in the class's own user sentence (`DIFFERENT_ORG`, which it already carried as `userMessage`)
  instead of its developer message about the CLI. A CLI listing failure on get-projects shows the
  generic "Failed to load projects. Please try again.", as before; it used to show the CLI's raw
  words when they named an organization.
- **Fixed on the way:** the Adobe CLI fallback read 401 and 403 by substring (a request id holding
  "401" took the session-expired path). `URLValidator` now checks a parse error by name rather than
  `instanceof TypeError`, which missed the TypeError Jest's separate context throws (the extension
  host was not affected).
- **Left as they read today:** codes the code parses (`AUTH_EXPIRED:`, `ORG_MISMATCH:`, `'timeout'`);
  the shell, transport and timeout text in core, which callers word themselves (a sentence there would
  override the mesh deploy's own cause); sentences with a status code inside our words (the two
  "(409)" and the "(401)" session line), which marking would break; sentences naming a port, PID, path,
  Node version or id the SC needs; mixed raw-and-ours reasons (refresh block library, repair site
  configuration, the Console create refusal, teardown and delete lists); log-only and "check the logs"
  lines; strings typed `string` at a source in another folder (`TimeoutError.userMessage`,
  `HandBack.title`, `signInToGitHub`'s error); and the agent toast when a tool RETURNS its failure,
  whose text is read out of the tool's answer, which mixes agent-only words with raw text (slice 3).

**Proven by:** for each sub-slice, a test that every own-sentence site the slice-1 ledger lists for
that area now survives `plainFailure` word for word: `plainFailure(thrown)` equals the sentence, never
`COULDNT_TELL`. For 2a, DI-26's first test: "an engine refusal of Demo Builder's own shows word for
word". The ledger rows for the area move from "own, unmarked" to "marked".
**Reviewed as:** wording plus mechanics. The reviewer reads each rewritten sentence against the
glossary and the "names, not codes" rule; the mechanics are proven by the test.

**Nothing a person reads changes in slice 2**, except the sentences that embedded library text. Those
read better, and the raw half moves to the log.

### Slice 3: the agent field

Add `detail?: string` (decision 2) to `HandlerResponse`, `SimpleResult` and `OperationOutcome`.

- `couldNotCheck` (`removalChanges.ts:179-186`) splits: `error` is plain ("Couldn't check what changed
  since this datapack was installed. Nothing was uninstalled."), and `detail` carries the raw reason and
  the "Call again with changes:\"drop\"…" instruction.
- Every site the slice-1 ledger marks "returned from `.message`" (86) keeps its raw text in `detail`.
- An agent's failure warning shows only `error`, never `detail`
  (`src/features/ai/server/agentOutcome.ts:74-75`, `src/features/ai/server/agentOperationNotifier.ts:242`).
- **DI-27's agent half:** the creation install failure keeps its raw reason in `detail`
  (`src/features/project-creation/handlers/executorDatapackPhase.ts:95-103`).

**Proven by:** a test per response type that `defaultShape` returns `detail` to the agent; a test that
`couldNotCheck`'s instruction is in `detail` and not in `error`; a rule check that no file under any
`ui/` directory reads a response's `detail` (positive control: a fixture that does, and fails).
**Reviewed as:** contract change, so audit the mocks (CLAUDE.md, "Hit every surface" item 6). Then a
live call through `mcp-live-probe` to one failing tool, to see `detail` arrive on the real server.

**Slice 3 results, part 1 (2026-11-30, `loop/2026-11-30-plain-words`):** `detail?: string` is on
`HandlerResponse`, `SimpleResult` and `OperationOutcome`. `defaultShape` already hands it to agents
(a test per type), and the agent's failure warning reads `error` only (`agentOutcome.test.ts`). The
new rule `tests/sop/agent-detail-off-screen.test.ts` asks the type checker, over every webview bundle,
whether a `detail` read belongs to one of the three types; "detail" is a common word on screens (93
uses for a row's second line and the like), so a name match would be noise. Its controls: a planted
read is found by property and by destructuring, a screen's own `detail` is not, and the real bundle
program resolves `HandlerResponse` to `src/types/handlers.ts`. `couldNotCheck` keeps the read's
reason on screen, since every response `readChanges` answers is already plain and some say what to do
("Use Switch IMS Org"); only the agent's instruction moves to `detail`. `HandlerResponse.error` is not
typed until slice 4, so the sentence stays an unmarked row in the own-sentences ledger until then
(the data installer's pin stays 78). Routing it through `notYetPlain` instead would have raised the
debt ceiling in slice 3, which decision 4 does not allow (third review). The field is optional, so no fake
breaks by leaving it out; the one answer whose shape changed (`couldNotCheck`) is asserted whole in
`removalChanges.test.ts`. A full mock audit is left for the part that adds `detail` at the raw
sites, where fakes would start to matter. The Activity tab's `shownOf` now
returns `PlainText` (slice 4's first row), joining its lines with `plainJoin`.

Not done in part 1, with why:
- **The returned-from-`.message` sites** (139 today, the scan's `rethrowRaw` rows at an `error`
  field; 86 at slice 1). Adding `detail` beside an `error` that is still raw only copies the same
  text into a second field. Recommended: move each one when slice 5 flips it, as `error:
  plainFailure(e), detail: <raw>`, so the raw words leave the screen and reach the agent in one change.
  An owner question.
- **DI-27's agent half.** A creation step's failure reaches an agent through the pause message
  (`creationPause.ts`, `onCreationPause`), which the creation screen also receives, so `detail` needs
  threading so that only the agent's copy carries it. Next part.
- **The live call.** The only tool that answers `detail` today is `uninstall_datapack`, a write behind
  a consent dialog, which an unattended run may not call. The owner's to do, or the next tool that
  answers `detail` on a read.

### Slice 4: every screen and field a failure is drawn from becomes `PlainText`

The compiler lists the sites; the ones slice 2 did not reach get `notYetPlain` (decision 4). One area
per review, the same areas as slice 2.

**Measured 2026-11-30 (loop), after slice 3 part 1:** each field typed `PlainText` on its own, `npx tsc
--noEmit` counted, then reverted (each edit confirmed landed before counting): `HandlerResponse.error`
255 errors in 97 files; `OperationOutcome.error` 50 in 15; `OperationOutcome` `warning`, `note` and
`details` together 36 in 12; `SimpleResult.error` 13 in 7. About 354 sites, below the research's 428 for
the first field alone. The screen components and notifications in the table are not counted yet.

The fields and screens (measured usages today):

| Field or screen | Where |
|---|---|
| `HandlerResponse.error` | `src/types/handlers.ts:239` (research: 428 errors when typed) |
| `SimpleResult.error` | `src/types/results.ts:18` |
| `OperationOutcome.error`, `warning`, `note`, `details` | `src/core/vscode/withOperationProgress.ts:37-52`; today they enter the window through `notYetPlain` in `endOf` |
| `ResultBody` outcome and lines | `src/core/ui/components/feedback/ResultBody.tsx` (15 usages) |
| `StatusDisplay` message and details | `src/core/ui/components/feedback/StatusDisplay.tsx` (16 usages) |
| `InlineNotice` title | `src/core/ui/components/feedback/InlineNotice.tsx` (20 usages) |
| VS Code notifications | a typed wrapper over `showErrorMessage` (36 sites) and `showWarningMessage` (68 sites) |
| **Datapacks Activity tab** | `shownOf` returns `string` (`src/features/data-installer/services/engineActivityLog.ts:99-102`) though the field is `shown?: PlainText` (`src/features/data-installer/types.ts:129`) |
| **Failed-install line** | `src/features/data-installer/ui/components/FailedHealthLine.tsx:90`, from `DatapackInstallFailure.reason` (`src/types/datapack.ts:65`, "in the run's own words") |
| **Settings layer reason** | `src/features/data-installer/services/demoBuilderEngine/engine.ts:249` |
| Datapacks screen job result | `src/features/data-installer/handlers/importJobWatch.ts:49` (DI-26) |
| Reset's sample-data removal note | `src/features/eds/services/reset/edsResetDatapack.ts:141`, `:213`, `:224`, `:233-235` (DI-26) |
| **DI-27: the creation install failure** | `executorDatapackPhase.ts:95-103` stores `error.message` raw into the project record and the step line. It becomes a `PlainText` reason plus `detail`; `DatapackInstallFailure` gains `shown: PlainText` beside the raw `reason` (decision 5) |

Webview fields are typed in the shared types, so all nine bundles are covered by one change each; the
nine are still walked once per UI sub-slice (CLAUDE.md, "Hit every surface" item 1).

**Proven by:** `npx tsc --noEmit` and `npm run typecheck:tests` clean with the fields typed; the debt
test's new ceiling recorded per area; a rendering test per changed component that it draws only its
`PlainText` prop.
**Reviewed as:** mostly mechanical. The reviewer reads only the residue the compiler surfaced. UI
sub-slices also get a `webview-visual-baseline` run (no layout change is intended).

**Slice 4 results, data installer part 1: the failed install, DI-27 (2026-11-30, loop):** the stored
failure (`DatapackInstallFailure`) keeps `reason` (the run's raw words, so old records still load) and
gains `shown: PlainText`. `installFailedOf` answers `{shown, retries, agentDetail?}`: the Datapacks
screen's failed line draws `shown`, Fix with AI and agents get the raw words. A record from before
`shown` is translated where it is read (slice 6 adds the save-back of decision 5). Creation's step
line and pause say `shown` (or "The datapack could not be installed." when the phase itself broke);
the agent's pause, `create_project` and `continue_project_creation` carry the raw words as
`agentDetail`, the wizard's Fix with AI prompt uses them, and the log keeps them. A later install's
record says what its notification said (`noticeFailure`). Slice 3's DI-27 agent half is done with
it. Known: the data installer's translator still passes unknown non-Commerce text through until
slice 5, so a failure in words that are not Commerce's still shows them.

**Slice 4 results, `SimpleResult.error` (2026-11-30, loop):** typed `PlainText`; 13 sites in five
areas. Fixed sentences are marked `plain`; raw text, and own sentences typed as plain strings (a
timeout's `userMessage`), go through `notYetPlain`, so the debt ceiling rose 15 to 27 (recorded per
area in `plain-text-debt.test.ts`). Where the raw words are needed downstream they also travel as
`agentDetail`: the App Builder deploy's stale-CLI check reads them, since `notYetPlain` can replace
the whole text with a known sentence ("No answer came in time.") and hide the signature.

How "once per area" is read here (an owner question): a shared field cannot be typed for one area at
a time, so each field typed spends one recorded rise for every area it touches. `SimpleResult` spent
one for app-builder, authentication, mesh, prerequisites and project-creation;
`OperationOutcome` and `HandlerResponse.error` will each spend their own.

**Slice 4 results, `HandlerResponse.error` and `OperationOutcome` (2026-12-01, loop):** typed in one
change, since the outcome is mostly fed by handler answers. About 290 compiler sites in about 100 files,
marked by five helpers working by area and reviewed by area twice (six reviews, fixes, six more
reviews, fixes). The debt ceiling rose 27 -> 243 (recorded per area in `plain-text-debt.test.ts`);
`endOf` and `narrateOutcomeToModal` no longer mark what is now typed. Two visible changes, both
accepted as the toolkit's own behaviour: a count of 1,000 or more in an ERP sentence now carries a
thousands comma (`plainLine` formats numbers; "A downtime lasts 1 to 1,440 minutes."), and a lone
known network phrase from the datapack store ("socket hang up") reads "No answer came in time." with
the raw words kept for the agent as `agentDetail`. The reviews' lessons, applied: a sentence of ours with a raw tail is
`plainLine\`ours ${notYetPlain(raw)}\``, never `notYetPlain(\`ours ${raw}\`)`, because
`notYetPlain` replaces the WHOLE text when any part is a known raw string (a network error), which
swallowed our prefix and retry steps; joined lists mark each piece and use `plainJoin`; words only
an agent reads (`confirm:true`, tool and field names, developer guards) go through `notYetPlain`, not
`plain`, as slice 2 left them; a value already typed `PlainText` is not wrapped again.

**Slice 4 results, the rest (2026-12-01, loop):** the App Builder runners' `RunnerResult.error`
and `warnings` (part 3), the three shared feedback components' text props (part 4), and VS Code's
error and warning pop-ups behind one door, `src/core/vscode/plainNotice.ts`, with
`tests/sop/plain-notices.test.ts` refusing any direct call (part 5). The own-sentences scan reads
the door's calls as pop-ups. Two sentence builders still hand the door a `string` and are marked
whole where they are shown: the patch report's toast (`formatUnappliedToast`) and the BYOM overlay
warning (`byomRegistrationFailureMessage`, built at run time from another helper). Their words are
all ours, so no network phrase can swap them; typing them at the source reaches two other screens
and is left to slice 5. The debt ceiling stands at 355.

**For slice 5 (from the shared-files review):** `notYetPlain` now wraps both raw text and some
sentences of ours built at run time, and the own-sentences scan does not look inside it. Slice 5 must
not turn every `notYetPlain` into `plainFailure` blindly, or those sentences would read "Demo Builder
couldn't tell what went wrong." Each site is decided: a sentence of ours becomes `plainLine` with
`plainFailure` only on its raw part (and the raw words as `agentDetail`); pure raw text becomes
`plainFailure` plus `agentDetail`.

### Slice 6: old records still read safely (built before slice 5)

Projects on disk hold raw text in three places: `datapackInstallFailure.reason`
(`src/core/state/projectConfigWriter.ts:21-22`, read at `src/core/state/projectFileLoader.ts:203`), the
engine Activity log's `detail` and `shown` lines (`engineActivityLog.ts:93-94`), and any outcome a
handler held between sessions.

- A record with `shown` uses it. A record without it (written before slice 4) is read through the
  translator: a known meaning or the fallback, with its raw words in `detail` (decision 5).
- No migration and no rewrite of old files.

**Proven by:** a fixture project written in today's format (raw `reason` with a Node `ENOENT` path, and
one with an own sentence) loads, and each screen shows a known meaning or the fallback, never the path.
**Reviewed as:** the CLAUDE.md "Existing projects keep working" property; the reviewer checks the
fixture is today's real shape, typed against `DatapackInstallFailure`, not hand-written in JSON.

**Slice 6 results (2026-12-01, loop):** both read paths already do the first rule: the failed install
(`installFailedOf`, DI-27) and the Activity tab (`DatapackActivityView`) use `shown` when a record has
one and otherwise read the raw words through the translator, with the raw words as `agentDetail`.
`tests/features/data-installer/services/installFailure.test.ts` (`installFailedOf: the read`) pins what holds today: a known
meaning is translated, and a newer record's sentence is used. **The "never the path" half does not
hold yet**: the data installer's translator passes unknown text through
(`src/features/data-installer/plainFailure.ts`, `if (!fromCommerce) return mint(text)`), so an old
record holding a Node `ENOENT` path still shows the path. Slice 5 removes that pass-through, and its
two cases (the path, and an old sentence of ours) join the test then. That second case is an owner
question: after slice 5, an old record holding a good sentence of ours ("Products could not be
installed.") reads "Demo Builder couldn't tell what went wrong." unless the translator learns to keep
sentences it recognises as ours.

### Slice 5: unknown text becomes the fixed sentence (last)

- `notYetPlain` is deleted; its calls become `plainFailure`. The ceiling goes to zero and the debt test
  becomes a ban.
- The data installer's pass-through (`plainFailure.ts:168`) falls back to the core fallback instead of
  keeping the text. Commerce's words are still translated.
- **DI-26's second half:** a Node `ENOENT` thrown inside a job shows the fallback on Reset and on the
  Datapacks screen, with the raw text logged. A Commerce 503 still reads in plain words.
- The words check (`tests/sop/datapack-words.test.ts`) widens to the whole tree; the user-facing-errors
  rule and its ledger (`tests/sop/user-facing-errors.test.ts`, 59 rows) are removed, since the type now
  does their job. The convention goes in the handbook.

**The enforcer fails the build in both directions:**

| Direction | How it is caught |
|---|---|
| Raw text on a screen | The compiler (every failure field is `PlainText`) and the eslint cast ban, plus a canary test: raw library strings (an `ENOENT` with a path, a zod issue, an HTTP body, an API route) driven through every translator must come back as a known meaning or `COULDNT_TELL` |
| An own sentence lost | A ban on `throw new Error(<literal or template>)` and on custom classes that do not extend `PlainError`, outside the decision-3 ledger (shrink-only), plus the slice-2 test kept as a permanent check: every sentence in the slice-1 inventory survives `plainFailure` word for word |

Each direction has a control: a fixture with raw text typed onto a screen field must fail to compile,
and a fixture with a new `throw new Error('Our words.')` must fail the ban.

**Proven by:** the enforcer and its controls; the full suite.
**Reviewed as:** the one step that changes what a person reads across the extension. Before merge,
walk one failure per area by hand (or through the extension's own MCP tools) and read the words.

#### Slice 5 design (2026-12-01, after owner decisions 12 to 17)

**Where the raw text is**, measured on develop at `cca5f5dca` (each `notYetPlain` use, from
`scripts/lib/plainSentences.js`, by area): 355 uses in 143 files. Dashboard 132, data installer 64,
storefront (eds) 39, App Builder 24, sign-in 16, AI tools 10, lifecycle 10, project creation 10,
mesh 9, projects list 8, updates 8, commands 7, then 1 to 5 each in core/ui, components, extension,
core/utils, core/vscode and prerequisites. Separately, about 92 answers set `error:` from an
exception's `.message` (a rough text count, which overlaps the 355). Storefront holds 41 of them,
the AI tools 11 and mesh 8.

**What each site becomes.** Decision 13 means no blanket fallback. Each site gets one of four
treatments, chosen by what the marked text is:

| The marked text is | It becomes |
|---|---|
| A raw error from a library or service | `failureSentence(stem, error)` (`src/core/utils/failureSentence.ts`): our words for what failed, followed by the cause only when it is known. The raw words go to `agentDetail` and the log. Dashboard handlers already reach it through `failedInWords`. |
| A sentence of ours built in another module and passed as `string` | Typed `PlainText` where it is written, so the mark at the use disappears. The patch report and the BYOM warning (decision 15) are this kind: `reportUnapplied`'s callback (`patchReportHelper.ts`) and `surfaceOverlayRegistrationFailure` (`byomOverlay.ts`) take and build `PlainText`, with patch and site names through `plainName`. |
| Words only an agent should read (tool names, `confirm:true`) | Moved to `agentDetail`. The screen gets a sentence of ours. |
| An id, a path or a name inside a sentence of ours | `plainName` on that piece alone. |

**The translator keeps sentences of ours (decision 14).** Only one record on disk shows stored
text through a translator: the failed install's `reason` (`src/types/datapack.ts`, slice 6). When
the data installer's pass-through goes, an old `reason` that is a sentence of ours would otherwise
read `COULDNT_TELL`. The sentences an old writer could have stored are few and already named: the
two constants in `installFailure.ts` (`DID_NOT_FINISH`, `DID_NOT_START`) and the engine's own stop
sentences, which slice 2a marked `plain(...)` where they are written. The record read keeps a
`reason` equal to one of those, imported from where it is defined (a constant not yet exported is
exported, nothing is copied). It translates anything else (Commerce's words, as today) or falls back.
*Turned down:* a generated list of the data installer's sentences, which would be a new generator,
a new file and a new test for a handful of sentences that already have names. *Also turned down:*
recognising ours by shape (a capital letter, a full stop, no path or brace). That would keep raw
messages that happen to be one tidy sentence, such as "Request failed.", the very text the plan
exists to stop.

**Reuse first (owner, 2026-12-01).** Slice 5 adds as little new code as it can. Each commit uses
what is already there, and every new function names in its commit message the existing one it
was checked against and why that one did not fit. The reviewer brief asks for that check
explicitly. What already exists for each job:

| Job | Existing code to use |
|---|---|
| Our words for what failed, plus a cause | `failureSentence` (core), and `failedInWords` for dashboard answers. It reads only `plainOf` today, so it gains one optional parameter for the area's translator (default `knownPlain`) instead of a second helper. |
| An area's known causes | The translators already written: the data installer's `plainFailure` and `describeApiFailure`, mesh's `knownMeshFailure` and `knownApiAccessFailure`, updates' `failureWords` and `describeStepFailure`, project creation's `creationErrorText`, the engine's `bulkRefusalWords`. No new translator unless an area has none. |
| A sentence built in another module | Its existing builder, retyped to return `PlainText`. More than a dozen still return `string`, among them `missingPagesSentence`, `codeNotServedSentence`, `brokenLinksSentence`, `restoredSentence`, `changesSentence`, `deleteSentence`, `websitesInWords`, `erpSentence`, `elsewhereWords`, `jobWords` and `whenItGoesLiveSentence`. |
| Words only an agent reads | The `agentDetail` field slice 3 added to `HandlerResponse`, `SimpleResult`, `OperationOutcome` and the failed-install record. |
| A name, an id, a list, a joined line | `plainName`, `plainLine`, `plainList`, `plainAnd`, `plainJoin`, `plainClause` in `plainText.ts`. |
| The ban at the end | The existing debt test (`tests/sop/plain-text-debt.test.ts`), turned from a ceiling into a ban, and the own-sentences scan, kept. Only `tests/sop/user-facing-errors.test.ts` and its ledger are deleted, because the type now does their job. |
| Counting, the ledger, splitting the work | The `plain_words` tool, once R-276 lands. No scratch scripts. |

**Order: one commit per area, each reviewed on Opus before the next starts.**
1. **Data installer** (64). It holds the translator, the pass-through and the old-record case, so it
   closes slice 6's open half (the `ENOENT` path) first, together with DI-26's second half.
2. **Dashboard** (132), the largest. It is split by handler file into helpers' groups that do not
   overlap (`plain_words split`, R-276).
3. **Storefront** (39), with its raw `.message` answers and both recorded exceptions (decision 15).
4. **App Builder and mesh** (33).
5. **Everything else** (87 across the small areas), one commit.
6. **The ban.** Delete `notYetPlain`. The debt test becomes a ban with its two controls. Remove
   the user-facing-errors rule and its ledger, widen the words check, and add the convention to the
   handbook. The own-sentences gap ceilings come down to what remains.

**Waits on:** the `plain_words` subcommands (R-276, R-277), being built on
`feature/plain-words-tool`. Step 2 needs `split`. The other steps could start without the tool,
but each one rewrites the sentence ledger, which `ledger-sync` does in one call where scratch
scripts made the count mistakes; so all steps wait for it. **No longer waiting:** the tool is on
develop (2026-12-02).

**Where slice 5 stands (2026-12-02).** Steps 1 and 2 are done, on
`feature/pl-124-slice-5-data-installer`, and step 3, the storefront, on
`feature/pl-124-slice-5-storefront`, and step 4, App Builder and mesh, on
`feature/pl-124-slice-5-app-builder`. The debt fell from 355 to 80
(`tests/sop/plain-text-debt.test.ts`, whose notes say what each step changed). **Next: step 5,
everything else** (its file list is below), then 6. Each step starts on the owner's word.

**2026-12-03: step 5 is done** (5a, and 5b in three commits), all on develop, and the debt is zero.
**Next: step 6, the ban**: "What step 6, the ban, needs" below.

**Step 3 results (2026-12-02).** The storefront holds no `notYetPlain`. Both recorded exceptions
(decision 15) are typed: the patch report's pop-up and the BYOM warning. Its own sentences not yet
typed fell from 89 to 51. The 51 stay for one of these reasons:
- **A code, not a sentence** a person reads: `'no-token'`, `'rejected'`, `'shared'`, `'edited'`,
  `'already current'`, a colour in the bookmarklet.
- **A guard against a mistake in our own code**, whose caller says its own sentence: content copy
  with no source, an empty admin list, a retry loop that ended without a result.
- **A raw answer kept raw on purpose** because only the log, an agent, or the raw half of a typed
  sentence reads it: DA.live's list, source, config and copy calls, the key registrar, the patch
  fetcher, the catalog reader, brand assets, the two public GitHub reads, quick edit.
- **The Configuration Service's answer**, which mixes our sentences with its own words. The repair
  command shows it whole; see the table below. A storefront's name migration says its own sentence
  and adds the service layer's only where that is ours (`said` beside the raw `error`, as a
  template reset's answer has too).

List a step's work with `plain_words gaps --area A` (both kinds of work), or `--debt` for the
`notYetPlain` uses alone. `split N` shares it out between helpers.

Places steps 1 to 3 left on purpose. Each still holds `notYetPlain`, so the debt test keeps them
counted until they are done:

| Left in | What it shows | Goes with |
|---|---|---|
| `commands/repairSiteConfiguration.ts` | Why the site configuration could not be repaired: the Configuration Service's answer, ours and its own words mixed. Type it where it is made (`configServiceRequest.ts`, `repairSiteConfigHeadless.ts`, `repairSiteConfigForProject.ts`, `configurationService.ts`) | Step 5 |
| `datapackResultWords.tsx` | The result window's outcome line, cut from a title typed `string` | DI-28 |

**Step 4, what is there (measured 2026-12-02 at `25d6580b5`).** 36 `notYetPlain` uses in 23 files:
App Builder 21 in 11, mesh 8 in 6, five dashboard handlers with 1 each, and `projectResetMesh.ts`
with 2. Another 41 of their own sentences are not typed (App Builder 33, mesh 8). Suggested parts,
each one commit under the review limit of 60 source files:

| Part | Files |
|---|---|
| 4a, mesh | `deployHandler`, `shared`, `checkHandler`, `subscribeHandler`, `deployMeshWithFeedback`, `meshDeployment`, `meshDeployWording`, `meshVerifier`, `errorFormatter` (mesh), and `projectResetMesh.ts` |
| 4b, adding, deploying, moving and removing an integration | `appBuilderAddRun`, `appBuilderComponentTeardown`, `appBuilderDeployDispatch`, `appBuilderDeploySteps`, `appBuilderRedeployRun`, `appBuilderRemovalRegistration`, `appBuilderRemoveRun`, `appBuilderRunAnswers`, `appDeployment`, `componentWorkspace`, `componentRelocation`, `componentEntry`, `appRepoPromotion`, `runtimeLeftoverCleanup`; dashboard's `appBuilderComponentRemove` and `destinationHandlers` |
| 4c, the app installer, store preparation, ERP and Runtime | `appManagementClient`, `appManagementInstaller`, `appManagementAppData`, `erpActionRun`, `erpFillMapping`, `erpFillReaders`, `erpIntegrationClient`, `erpOwnerAttributeSets`, `runtimeActivations`, `runtimeNamespace`, `apiServiceResolution`, `apiSubscriberClientAdapter`, `setupConfigChecks`, `subscriptionList`; dashboard's `appManagementInstallHandlers`, `storePreparationHandlers` and `erpSetupTeardown` |

**4a results (2026-12-02).** The mesh holds no `notYetPlain`. A failed deploy answers our sentence in
`error` and the CLI's words in `agentDetail`; the second sentence field it had (`said`) is gone. An
unreachable source is our sentence with the address in it, without any login or query string. The
answer `testDeveloperPermissions` gives is typed. `RunnerResult` now has `agentDetail`, filled for a
mesh that did not deploy: 4b fills it for the app paths. The one mesh sentence left unmarked is
thrown and caught inside the mesh check.

**4b results (2026-12-02).** Adding, deploying, updating, moving and removing an integration hold no
`notYetPlain`. Each step that fails says its own sentence, and the raw words travel beside it:
`agentDetail` on the run's answer (a forced removal's and a move's included), `reason` on the
uninstall, the records wipe and the ERP's events, and `said` beside Adobe's `error` on a Console
failure (`ConsoleOpFailure`), whose other readers step 5 still has to move over. Two of 4c's groups were
done here because their sentences reach this part's screens: the API subscribe's refusals
(`apiServiceResolution`, `subscriptionList`, `apiSubscriberClientAdapter`), and what an install or
uninstall call needs (`appManagementAppData`, `prepareAppManagementCall`).

**4c results (2026-12-02).** App Builder and the dashboard hold no `notYetPlain`. A demo setup step's
refusals are our sentences (`refuse` in `setupContract.ts`), with Commerce's words in `reasons` and, on
a step's report, in `agentDetail`. A setup check that could not tell says so in our words
(`couldNotCheck`), and a store that cannot be opened keeps its remedy there ("Sign in to Adobe again").
The installer's, the upgrade's and the reinstall's `detail` are typed, with the app's words in `reason`.
The three classes left unmarked (`AppManagementApiError`, `ErpIntegrationApiError`,
`CommerceReadError`) carry a service's raw answer, which code reads by its status.

**Step 5, what is there (measured 2026-12-02, after 4c).** 80 `notYetPlain` uses in 38 files. Two
parts, each one commit and well under the review limit of 60 source files, sources included:

| Part | Files (uses) |
|---|---|
| 5a, signing in, projects in Adobe, starting a demo (14 files, 37 uses) | authentication: `deleteAdobeProjectHandler` (6), `projectHandlers` (3), `AdobeAuthStep.tsx` (3), `workspaceHandlers` (2), `renameAdobeProjectHandler` (1). lifecycle: `startDemo` (6), `stopDemo` (1). components: `componentHandlers` (4), `StoreViewProductsNotice.tsx` (1). commands: `commandManager` (3), `repairSiteConfiguration` (1). `extension.ts` (3), `core/utils/githubUrlParser` (2), prerequisites' `installHandler` (1) |
| 5b, creating, the projects list, updates, the shared windows (24 files, 43 uses) | ai: `agentOperationNotifier` (10). project-creation: `executorEditApply` (2), `projectCreationStepContent.tsx` (2), `checkGitHubAppHandler`, `creationNameCheck`, `wizardLifecycleHandlers`, `stepFailure`, `BuildYourProjectStep.tsx` (1 each). projects-dashboard: `projectsListTransfer` (2), `projectRenameService` (2), `projectsListLifecycle`, `projectsListOpen`, `ProjectsBatchRunView.tsx`, `UpdatesModal.tsx` (1 each). updates: `blockLibraryUninstall` (4), `updatesModalHandlers` (2), `updateQuestionsInModal`, `extensionUpdater` (1 each). core: `ResultDialog.tsx` (2), `operationBackgroundNotice` (2), `OperationProgressBody.tsx`, `SelectionStepContent.tsx`, `ProgressDialog.tsx` (1 each). data-installer: `datapackResultWords.tsx` (1, with DI-28) |

What each part also has to type where it is written:
- **5a:** the other readers of a Console failure (`ConsoleOpFailure.error`): creating an Adobe project
  or workspace should say `said` and hand `error` to an agent. `adobeConsoleProjectOps` writes no `said`
  yet. The Configuration Service's answer behind `repairSiteConfiguration` (the table above).
- **5b:** `CategoryResult.errors` and an update row's message, still `string`: `agentDetail` already
  travels beside them for an integration (4b). `executorEditApply`'s warnings are already typed, so that
  mark can just go. The window outcome lines share one cause, a title typed `string` (DI-28).

**5a results (2026-12-02).** Signing in, Adobe projects, starting a demo, the commands and the
prerequisites hold no `notYetPlain`. A project or workspace Adobe would not create, and each part of an
Adobe project that was not deleted, has our cause in `said` beside Adobe's `error` (`failedItem` in
`consoleProjectTeardownEvents.ts`); Adobe's words go to the log and to the agent tools. The sign-in
step's line is typed from where it is sent (`AuthStatusPayload`). A listing Adobe turned away says what
to do only for the refusals named in `ACCESS_REFUSALS`. The site configuration's repair answers our
sentence, and the registration carries `said` to it. The prerequisite rows no longer show a command's
words, though `PrerequisiteStatusPayload.message` is still a `string`. What sign-in keeps unmarked is
codes, guards against a mistake in our own code, and answers whose sentence is in `said`.

**5b, first part: the shared windows (2026-12-02, DI-28).** 5b reached past the review limit of 60
source files, so it is three commits. The first types every run's and result's title where a screen writes
it (`ScreenOperation`, `jobWords`, `endTitle`, `ResultContent`), so the outcome cut from it and the
notification a closed window ends in are ours. `resultOutcome` cuts with `plainSlice`. The Title Case
check reads through `plain`, `plainName` and `plainLine`, so a typed title is still checked.

**5b, second part: creating a project, the projects list and the agent notices (2026-12-03).** A
creation step that throws says what it did not do: `caught` takes that stem, and `stepFailureOfError`
keeps the thrown words in `agentDetail` for the log, Fix with AI and the agent. The 30-minute limit has
its own sentence (`creationTimedOutSentence`). Import and copy answer with `TransferRefusal`. The consent
dialog's copy (`agentAlertCopy.ts`), a tool's hand-back (`NeedsUser.what`) and a mid-run hand-back
(`HandBack`) are typed where they are written. A tool's failed answer carries its sentence for the SC
beside the agent's text (`said` on `asText` and `asRawText`, read by `saidBehind`): every descriptor tool
passes its handler's `error`. A tool that gives none is named without a reason ("Agent: Changing Commerce
records failed."), and the log keeps the answer.

**5b, third part: the updates (2026-12-03).** Nothing in `src/` is passed through any more. Each kind of
update that fails says what was not updated (`recordFailure`, which replaced `failureWords`). A template
update carries its sentence in `said` beside the words for an agent (`refusal`, `mergeFailure`), and a
required fix that no longer fits is said without its id. What an update could not put back is an
`UpdateNote`: the line an SC reads, and `raw` naming the fix. The raw words go to the log, to
`categories.<kind>.agentDetail` for an agent, to the Retry check, and to Fix with AI's prompt.

**What step 6, the ban, needs (2026-12-03).** Step 5 is done. Step 6 starts on the owner's word.
- **Delete `notYetPlain`** from `plainText.ts`. Nothing in `src/` calls it. Tests still name it: some build a
  typed fixture with it (use `plain` or `plainName`), and some prove the debt counter or the own-sentences
  scan (these change with the ban).
- **Turn the debt test into a ban** with its two controls (`tests/sop/plain-text-debt.test.ts`), and take
  `--debt` out of the `plain_words` tool, whose list is now empty.
- **Delete `tests/sop/user-facing-errors.test.ts` and its ledger**, as decided. First check each ledger row
  left: one whose text still reaches a screen needs its own sentence, not the deletion.
- **Two leftovers the type does not cover yet.** `PrerequisiteStatusPayload.message` is still a `string`.
  The `'error'` messages `projectHandlers.ts`, `workspaceHandlers.ts` and `checkHandler.ts` send seem to have
  no listener in any webview: confirm it, then delete them.
- **`plainName` is the one door left for raw text.** It marks any string, so the handbook's rule and the
  reviewer brief have to say it is for names, ids and paths only.
- **Widen the words check, write the convention into the handbook,** and bring the own-sentences gap
  ceilings down to what remains.
- **DI-27** is built: the record holds the SC's sentence (`shown`) beside the raw `reason`, every screen
  draws `shown`, and an old record shows only a sentence of ours it can match, else a fallback. Nothing is
  left for step 6.
- **DI-28** is built (5b's first part). Nothing is left for step 6.
- **DI-29** is still open and stands on its own: a copy where every data type fails names no reason. The
  ban neither needs it nor fixes it.
- **Filed on the way, not part of the ban:** PL-128 (a failed Adobe project delete says too much) and AI-88
  (an agent's failed create, delete or reset reads as done).

**Step 6, the ban (2026-12-03), in four commits for the review limit.** The zero count did not mean the
screens were safe: it counted only what went through `notYetPlain`. A screen could still show a failed
request's `.message`, and many error fields were typed `string`.
- **First, what a screen is sent** (`a691454bc`). A failed request rejects with a `PlainError`, the raw words
  go to the log, and the error, reason, warning and message fields in the shared types are `PlainText`, the
  prerequisite rows' message among them. Site Access and the AI tools list showed a server's own words.
- **Second, the screens** (`997b21c53`). Every error a screen keeps is typed, and each failed request has its
  own sentence. One that got no answer says it "didn't finish", since the work may have been done.
- **Third, the last screens and the leftovers** (`cf445fcd5`). The four `error` messages had no listener and
  are gone. A crashed wizard step says so in our words, and its stack goes to the Debug Logs.
- **Fourth, the ban.** `notYetPlain` is deleted. `tests/sop/plain-text-ban.test.ts` (with
  `plainTextBan.scan.ts`) holds the ways round the type, each with a control, and replaced
  `user-facing-errors.test.ts`. Each of that test's remaining rows was read: they answer a log, the
  diagnostics report or an agent. The wording rules now hold every plain sentence in `src/`, not only the
  data installer's, and each translator is driven with real raw failures. The tool lost `--debt`, the
  `ledger` tool its `errors` ledger, and four hooks nothing used were deleted.
- **What the type cannot see** is a stored old value: a manifest written before step 4 can hold a deploy's
  raw first line in `error`, shown on the card until the next deploy replaces it.

**Traps step 3 met, for steps 4 and 5:**
- **Retry is decided on the raw words** (`classifyTransience` in `stepFailure.ts`). When an `error`
  becomes our sentence, every caller that builds a `PlainError` from it needs the raw words as the
  message, or a timeout loses its Retry. List the readers before rewording; creation and Edit are the
  ones missed.
- **Our own sentence gets dropped** when it crosses a `string` field: the translator cannot tell it
  from raw text. Type the field, or carry the sentence beside the raw one (`said`).
- **An agent loses the reason** when the raw words move out of `error`. Follow each one to the MCP
  tool and pass `agentDetail` on.
- **Don't say "Nothing was changed"** unless the code proves it. A failed copy or a failed
  re-registration leaves things half done.
- **Old tests hold the raw text.** About 130 needed new expectations in step 3; give a test double
  the error shape the real client throws, not a plain `Error`.

**Traps step 4 met, for step 5:**
- **Other code can cut a sentence up.** The datapack engine and the demo-data wipe read a setting's path
  and Commerce's reason out of the setup's refused line. Search for `split`, `startsWith` and `slice` on
  the text before rewording it, and hand those readers the facts (`refusedSettings`).
- **A screen can match our own lead.** The setup guide strips "Could not check: " from a note; a note
  with no cause ("Could not check.") needed it too.
- **A second Retry reader:** the Updates window decides Retry on a row's text.
- **`agentDetail` may not be read in any file a webview reaches**, services included (they can be in the
  bundle's module graph). Name the field differently inside the service and turn it into `agentDetail`
  in the handler or the engine.
- **Moving the raw words out can leave them nowhere.** A door that logged `error` now logs our sentence:
  check that the raw words are logged where they are made.
- **A service at its line limit** has no room for a wrapped call: check `quick_check check` sizes early.

Found on the way and filed: **DI-28** (the outcome line) and **DI-29** (a copy where every data type
fails names no reason).

## What this plan does not do

- No Show Details control (decision 6).
- No change to Commerce translations in the data installer beyond moving the fallback.
- No live runs against a store; every test uses fixtures.

## Backlog items folded in

- **DI-26** (engine job errors plain): its own half in slice 2a, its fields in slice 4, its fallback
  in slice 5. Built (`.rptc/backlog/2026-11-30-engine-job-errors-plain.md`).
- **DI-27** (creation install failure stored raw): slices 3, 4 and 5. Built
  (`.rptc/backlog/2026-11-30-creation-install-failure-plain.md`).
- **PL-102** stays open until slice 5 merges.
