/**
 * Every place Demo Builder writes its own failure sentence that a static read can find is listed
 * (PL-124 slice 1).
 *
 * WHY. Our own sentences reach a person today only because the data installer's translator passes
 * through any text that does not look like Commerce's (`plainFailure.ts`). Switching unknown text
 * to "Demo Builder couldn't tell what went wrong." hides every one of them, and a branch that tried
 * it on 2026-11-30 had to be pulled back. So the plan marks every own sentence plain FIRST (slice 2)
 * and flips last (slice 5).
 *
 * WHAT THIS LIST IS, AND IS NOT. It is slice 2's worklist. It is NOT what makes slice 5 safe: a
 * static read always has gaps. Slice 5 is made safe by slice 4 (every field a failure is drawn from
 * typed `PlainText`, so the compiler sees every flow) and slice 5's two-way enforcer. What this read
 * knows it misses is counted and pinned below (`GAP_CEILINGS`), so no gap is silent and none grows.
 *
 * HOW. `scripts/lib/ownSentences.js` reads `src/` with the TypeScript parser and names its sinks in
 * its header. Each site is keyed by file and its code, never its line. Internal invariants (owner
 * decision 3) are a ledger section, each a plain `Error` with our words only, the key set pinned in
 * `own-sentences.invariants.ts`.
 *
 * BOTH DIRECTIONS FAIL. A new site must be listed (better: write it as a `PlainError`, which is not a
 * site), and a listed site that is gone must leave the list. The `plain_words` tool reports the same
 * reading for a person; `--drift` prints the rows to add or delete.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ALL_FILES, ROOT } from './architectureScan';
import { PINNED_INVARIANTS } from './own-sentences.invariants';
import {
    compareWithLedger,
    gapsOfSource,
    ledgerKind,
    scanSource,
    scanTree,
    type Gaps,
    type OwnSentencesLedger,
    type OwnSite,
} from '../../scripts/lib/ownSentences';
import { UNMARKED } from '../../scripts/lib/plainWordsWork';
import {
    duplicates,
    ownRuleBreaks,
    plainSentencesIn,
    ruleBreaks,
} from '../../scripts/lib/plainSentences';

/**
 * The shapes the scan knows it does not list, as counted on 2026-11-30. Each may only fall: a rise
 * means a new failure sentence written where the scan cannot see it. Below the pin, lower it.
 * The `plain_words` tool prints the same counts. One recorded rise (2026-12-01, PL-124 slice 4):
 * `handedOn` 315 -> 316, `operationPrompt.ts` handing the door a question's message the compiler
 * now types `PlainText` (it was a `notYetPlain(...)` call before); the scan reads no types.
 * A second (2026-12-01, PL-124 slice 5 step 1, the data installer): `handedOn` 316 -> 319 and
 * `callsNotFollowed` 34 -> 37, where a `notYetPlain(...)` call became a value the compiler types
 * `PlainText` handed on as it is: the org guard's answer (`demoDataStore.ts`), the library's
 * refusal (`acoExportHandler.ts`), a store refusal's sentence (`storeRefused(...)`), the clear
 * refusals spread whole (`demoDataClear.ts`, `demoDataInstanceClear.ts`), and the engine's
 * refusal of kinds, its plain sentence beside the agent's words (`engine.ts`). A third
 * (2026-12-01, PL-124 slice 5 step 2a, the dashboard's ERP group): `handedOn` 319 -> 331 and
 * `callsNotFollowed` 37 -> 39, the same shape: a sentence the compiler now types `PlainText`
 * handed on whole, the Commerce connection's SC sentence (`rest.shown`, `options.shown`,
 * `commerce.shown`), an ERP service's `detail`, `notes` and `warning`, a check's answer
 * (`selectionProblem`, `plan.refusal`), and a sentence of ours handed to `thenKnownCause` to add
 * a known cause. After the reviews' fixes, also the raw words a step keeps beside its sentence
 * (`reason`, for an agent and the log). `handedOn` was 326 before the reviews' fixes. Lowered
 * 2026-12-01 to 329 (the ERP downtime sentence, `erpDowntime.ts`): every ERP refusal on the card
 * paths now throws one of our sentences, so two handed-on refusals went. A fourth rise
 * (2026-12-01, PL-124 slice 5 step 2c, the dashboard's App Builder group): `handedOn` 329 -> 333,
 * the same shape again: a `notYetPlain(...)` call became a sentence the compiler types
 * `PlainText` handed on whole (a promotion refusal, the removal's list of what was not undone,
 * a settings refusal's `shown`). `messageFields` lowered 2026-12-01 to 149 (PL-124 slice 5 step
 * 2d, the rest of the dashboard): Share Demo's ten check sentences (`demoPackageService.ts`) are
 * typed `PlainText` where they are written. `handedOn` lowered the same day to 332: Configure's
 * block list warning (`configureBlockLibraryExecutor.ts`) no longer hands on a raw `reason`.
 * A fifth rise (2026-12-01, the same step): `callsNotFollowed` 39 -> 40. The rule "a sentence of
 * ours the error carries, else a cause the translator knows" became one function (`knownCause`,
 * `failureSentence.ts`); the scan reads what it returns, and its `known(error)` goes through a
 * parameter the scan cannot resolve. The compiler types that answer `PlainText | undefined`.
 * `handedOn` lowered 2026-12-01 to 331: an Edit that moves the project no longer throws its raw
 * "not moved" error; it names the destination the way the Integrations screen does
 * (`destinationLabel.ts`) and throws a `PlainError`. A sixth rise (2026-12-02, PL-124 slice 5 step
 * 3, the storefront): `handedOn` 331 -> 338 and `callsNotFollowed` 40 -> 41, the same shape: the
 * storefront's 39 `notYetPlain(...)` calls became sentences the compiler types `PlainText`, handed
 * on whole (a reset's and a republish's result, a sign-in guard's answer, a GitHub door's
 * `notDone`), and the raw words kept beside them (`agentDetail`). `messageFields` fell to 147 and
 * `uiWords` to 55 in the same step. Lowered 2026-12-02 (step 4a, the mesh) to 332 and 39,
 * and (step 4b, integrations) to 331. A seventh rise (2026-12-02, step 4c): `handedOn` 331 -> 336,
 * the same shape: the app installer's outcome, a refused store connection's `shown` and a setup
 * step's refusal are typed `PlainText` now and handed on whole, their raw words beside them. An
 * eighth (2026-12-03, step 5b's second part): `handedOn` 333 -> 335, the same shape: a creation
 * step's refusal (`refused.error`) is thrown whole as a `PlainError`, and an agent tool's refusal
 * before its handler (`refused`) is answered whole. Lowered 2026-12-03 (its third part, the updates):
 * `handedOn` to 333, `messageFields` to 144 and `callsNotFollowed` to 38.
 * Lowered again 2026-12-03 (step 6's first part: the error fields a screen draws are typed): `uiWords` to
 * 41, `messageFields` to 127 and `handedOn` to 332. Its second part, the screens' own sentences: `uiWords` to 9.
 * Its third part, the last screens: `uiWords` to 7, `messageFields` to 123 and `handedOn` to 329.
 * The ban, with four hooks nothing used deleted: `uiWords` to 5.
 * A ninth rise (2026-12-03, EDS-91): `handedOn` 329 -> 330, the same shape: a library GitHub does not
 * have is now met in two places in an update (`updateCore.ts`), so its one `PlainText` sentence
 * (`libraryGone`) is handed on whole to the error each throws. `messageFields` lowered the same day
 * to 121 (AI-84): the one-time tip's message is typed `PlainText`. A tenth (2026-12-03, EDS-113):
 * `handedOn` 330 -> 331, not a sentence: the verdict on a brand's links in head.html
 * (`blockLibraryReplace.ts`) goes to the same list as a block's, which `describeLeftBlock` words.
 * An eleventh (2026-12-04, DI-25): `handedOn` 331 -> 332, no new sentence: an Edit's datapack part now
 * answers why it stopped beside a note, so `executorEditApply.ts` takes the same sentence, typed
 * `PlainText` and still read where it is written (`datapackNotChanged`), out of an object.
 * A twelfth (2026-12-04, DI-40): `handedOn` 332 -> 333, no new sentence: why a B2B container is kept
 * (`b2bContainers.ts`, `Why`) is still typed `PlainText`, now beside what keeps it, in one object.
 * A thirteenth (2026-12-07, EDS-73): `handedOn` 333 -> 334, no new sentence: a site's AEM
 * configuration left after its repository went is said by `siteRegistrationRemoval.ts`, typed
 * `PlainText` where it is written, and handed on whole as a delete's result row (`edsCleanupRows.ts`).
 * A fourteenth (2026-12-07, EDS-123): `handedOn` 334 -> 336, no new sentence: an agent's creation
 * reads the store list before a project exists (`readAccsStoreList`, `storeStructureReader.ts`),
 * handing on whole the same request builder's and discovery's `PlainText` refusals the saved-project
 * read (`readStoreStructure`) answers with.
 * A fifteenth (2026-12-08, EDS-125): `handedOn` 336 -> 337, no new unmarked sentence: the page
 * tools' `demoPackage` refusal (`pageTarget`, `contentAuthoringTools.ts`) hands on whole the
 * `PlainText` sentence `packageSourceSite.ts` writes.
 * A sixteenth (2026-12-08, AB-99): `handedOn` 337 -> 339, no new unmarked sentence: a mesh delete
 * that did not go through stops the removal, and `meshRemoval.ts` hands on whole the `PlainText`
 * reason it writes (to the stopped result and to the record the card reads).
 * A seventeenth (2026-12-09, EDS-129): `handedOn` 339 -> 340, no new unmarked sentence: a Fix with
 * AI finish whose push GitHub refuses for the account (`pendingClashFinish.ts`) hands on whole the
 * `PlainText` clause `githubWriteAccess.ts` writes (`pushRefusedReason`).
 * A rise of `uiWords` (2026-12-11, PL-106): 5 -> 7, no new unmarked sentence: Fix with AI on a
 * datapack failure (`dataInstallerFailure.tsx`) and a failed Dry Run (`DryRunWindow.tsx`) carries
 * the reason the screen shows, `failure.message` and `result.message`, both typed `PlainText`. The
 * scan reads any `.message` as raw words.
 */
const GAP_CEILINGS: Gaps = {
    uiWords: 7,
    modalWarnings: 0,
    messageFields: 121,
    handedOn: 340,
    callsNotFollowed: 38,
};

/** The internal invariants after the second review: 52, and it may only fall. */
const INVARIANT_CEILING = 51;

/**
 * Slice 2a (2026-11-30): the data installer's own sentences still unmarked after the area was
 * marked, 78 of 341. Each is left for a stated reason, grouped in the plan's slice 2a results:
 * words only an agent reads (field names, tool names, `confirm:true`, raw input repeated back),
 * raw text inside a string field (slice 3's `detail`), classes that carry raw text, or an
 * internal signal no one sees. Slice 2b (2026-11-30): the storefront (EDS) code, 101 of about 390,
 * for the same reasons (the plan's slice 2b results). Slice 2c (2026-11-30): App Builder, 59 of
 * 113, and mesh, 12 of 28, for the same reasons (the plan's slice 2c results). Slice 2d
 * (2026-11-30): updates, 75 of 116, project creation, 32 of 66, and prerequisites, 4 of 8 (the
 * plan's slice 2d results). Slice 2e part 1 (2026-11-30): the dashboard, 115 of 206, and the
 * projects list, 21 of 59 (the plan's slice 2e results). Slice 2e part 2 (2026-11-30): every
 * other area, so every area the scan sees now holds a pin. The AI tools and the MCP code keep most
 * of theirs because only an agent reads them (slice 3); the rest are in the plan's part 2 results.
 * Each may only fall. Project creation 27 -> 26 (2026-12-01, the ERP downtime sentence): the
 * fill's import refusal is now our sentence. App Builder 35 -> 33 and the dashboard 4 -> 3
 * (2026-12-01, PL-124 slice 5 step 2c, the dashboard's App Builder group): the promotion
 * refusals and the org-list sign-in sentence are typed where they are written. The dashboard
 * 3 -> 1 (2026-12-01, PL-124 slice 5 step 2d): Configure's and the AI screen's "No project
 * found" are thrown as our sentences. The storefront 89 -> 51 (2026-12-02, PL-124 slice 5 step 3),
 * and with its strings typed, project creation 26 -> 25 and the projects list 7 -> 5. What the
 * storefront keeps is codes a program compares, guards against a mistake in our own code, and raw
 * answers that only the log, an agent or a typed sentence's raw half reads (the plan, step 3).
 * Mesh 8 -> 1 (2026-12-02, step 4a): the one left is thrown inside the mesh check and caught there,
 * to send it to its second way of checking. App Builder 33 -> 19, core/shell 16 -> 13 and updates
 * 75 -> 74 (2026-12-02, step 4b): adding, deploying, moving and removing an integration. App Builder
 * 19 -> 12 (2026-12-02, step 4c): what it keeps are three classes that carry a service's raw answer
 * for code to read by its status, and raw words only the log, an agent or a typed sentence's raw
 * half reads. Sign-in 36 -> 29, prerequisites 4 -> 1, the storefront 51 -> 50 and core/utils 6 -> 4
 * (2026-12-02, step 5a): what sign-in keeps is codes, guards against a mistake in our own code, and
 * answers whose sentence is in the `said` beside them. Project creation 25 -> 18 (2026-12-03, step
 * 5b's second part): what it keeps is codes a program compares and raw words only the log, an agent
 * or a typed sentence's raw half reads. The AI tools 153 -> 152 the same day: an agent's refused unmark.
 * Updates 74 -> 39 (2026-12-03, its third part): what it keeps names a file, a commit or a fix's id
 * for an agent and the log, beside the sentence the SC reads.
 * The AI tools 152 -> 151, core/communication 3 -> 2, core/state 4 -> 3 and core/ui 2 -> 0 (2026-12-03,
 * step 6's first part): a request to the extension now rejects with a sentence of ours.
 * The MCP handlers 27 -> 25 (2026-12-09, EDS-131): sync_storefront's two rebase sentences moved to
 * the agent entry point it shares with the git-sync hook, marked plain there.
 * The AI tools 147 -> 145 (2026-12-09, AI-97): create_project's three missing-input sentences are
 * one, written once beside the rule that finds them.
 */
const AREA_UNMARKED_CEILINGS: Readonly<Record<string, number>> = {
    'data-installer': 43,
    eds: 50,
    'app-builder': 12,
    mesh: 1,
    updates: 39,
    'project-creation': 18,
    prerequisites: 1,
    dashboard: 1,
    'projects-dashboard': 5,
    ai: 145,
    mcp: 25,
    'mcp-server': 2,
    authentication: 29,
    commands: 3,
    lifecycle: 1,
    components: 9,
    extension: 0,
    types: 1,
    'core/communication': 2,
    'core/config': 1,
    'core/handlers': 0,
    'core/logging': 1,
    'core/shell': 13,
    'core/state': 3,
    'core/ui': 0,
    'core/utils': 4,
    'core/validation': 20,
    'core/vscode': 0,
};

/** An area's own sentences not yet marked plain: the same kinds `plain_words gaps` lists. */
function unmarkedIn(area: string): number {
    return sites.filter((s) => s.area === area && UNMARKED.has(ledgerKind(LEDGER, s))).length;
}

const LEDGER = JSON.parse(
    readFileSync(join(__dirname, 'own-sentences.ledger.json'), 'utf8')
) as OwnSentencesLedger;
const FIXTURE_FILE = 'tests/sop/fixtures/ownSentences.fixture.ts';
const FIXTURE = readFileSync(join(ROOT, FIXTURE_FILE), 'utf8');

const files = ALL_FILES.filter((f) => !f.endsWith('.d.ts'));
const { sites, gaps } = scanTree(ROOT, files);

function ceilingVerdict(count: number, ceiling: number): string {
    if (count > ceiling) return 'GREW';
    return count < ceiling ? 'LOWER_THE_PIN' : 'at';
}

/** The ledger's invariant keys against the pin: what joined, what left, and the pin's size. */
function invariantPin(listed: readonly string[]): Record<string, unknown> {
    return {
        notPinned: listed.filter((k) => !PINNED_INVARIANTS.includes(k)),
        pinnedButGone: PINNED_INVARIANTS.filter((k) => !listed.includes(k)),
        size: ceilingVerdict(PINNED_INVARIANTS.length, INVARIANT_CEILING),
    };
}
const PIN_HOLDS = { notPinned: [], pinnedButGone: [], size: 'at' };

function tally(found: readonly OwnSite[], keyOf: (s: OwnSite) => string): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const site of found) counts[keyOf(site)] = (counts[keyOf(site)] ?? 0) + 1;
    return counts;
}

/** A file's source still holds `text` (a sentence marked plain), so its absence as a site is the mark. */
function markedIn(file: string, text: string): void {
    expect(readFileSync(join(ROOT, file), 'utf8')).toContain(text);
}

/** What the tree says at one file for code containing `text`: kind and sink per site. */
function readAt(file: string, text: string): string[] {
    return sites
        .filter((s) => s.file === file && s.text.includes(text))
        .map((s) => `${s.kind} ${s.sink}`);
}

describe('every own failure sentence is listed', () => {
    it('CONTROL: the scan reads a real corpus and finds sites in it', () => {
        expect(files.length).toBeGreaterThan(1500);
        // A floor that proves the scan read the tree, not a count: it falls as sentences become plain
        // (999 after slice 4, 2026-12-01; 868 after slice 5 step 3, 2026-12-02).
        expect(sites.length).toBeGreaterThan(500);
    });

    it.each(Object.entries(AREA_UNMARKED_CEILINGS))(
        'slice 2: %s holds no more unmarked sentences of ours than its pin',
        (area, ceiling) => {
            expect(ceilingVerdict(unmarkedIn(area), ceiling)).toBe('at');
        }
    );

    it('slice 2: every area with an unmarked sentence of ours holds a pin', () => {
        const areas = [...new Set(sites.map((s) => s.area))].filter((a) => unmarkedIn(a) > 0);
        expect(areas.filter((a) => !(a in AREA_UNMARKED_CEILINGS))).toStrictEqual([]);
    });

    it('CONTROL: the count reads the real tree: a busy area counts many, an unknown area none', () => {
        expect(unmarkedIn('ai')).toBeGreaterThan(100);
        expect(unmarkedIn('no-such-area')).toBe(0);
    });

    it('slice 2a: the datapack library sentence the plan names is marked plain, so no longer a site', () => {
        const at = 'src/features/data-installer/services/buildDatapackEngine.ts';
        expect(readAt(at, 'LIBRARY_UNREADABLE_HERE')).toStrictEqual([]);
        // ...because it is marked where it is named (PL-124 slice 5, for the old-record read), not because it is gone.
        markedIn(at, 'new PlainError(LIBRARY_UNREADABLE_HERE)');
        const named = 'src/features/data-installer/services/recordedPack.ts';
        expect(readAt(named, 'The datapack library cannot be read from here.')).toStrictEqual([]);
        markedIn(named, "LIBRARY_UNREADABLE_HERE = plain('The datapack library cannot be read from here.')");
    });

    it('CONTROL: counts the fixture exactly, by kind and by sink, and nothing it must not', () => {
        const found = scanSource(FIXTURE_FILE, FIXTURE);
        const invariant = found.find((s) => s.text.includes('not initialized'));
        const ledger: OwnSentencesLedger = {
            own: {},
            internalInvariants: { [invariant?.key ?? 'missing']: 'Fixture: a wiring check.' },
        };
        expect(tally(found, (s) => ledgerKind(ledger, s))).toStrictEqual({
            customClass: 2,
            ownLiteral: 10,
            ownTemplateRaw: 2,
            rethrowRaw: 2,
            passedOn: 3,
            internalInvariant: 1,
        });
        expect(tally(found, (s) => s.sink)).toStrictEqual({
            class: 2,
            thrown: 5,
            rawReturn: 1,
            returnedWords: 1,
            assignment: 1,
            failureList: 1,
            errorNotification: 1,
            warningNotification: 1,
            errorField: 3,
            reasonField: 2,
            helperArgument: 2,
        });
    });

    it('CONTROL: counts the fixture gaps exactly', () => {
        expect(gapsOfSource(FIXTURE_FILE, FIXTURE)).toStrictEqual({
            uiWords: 0,
            modalWarnings: 1,
            messageFields: 1,
            handedOn: 5,
            callsNotFollowed: 2,
        });
    });

    it('CONTROL: a pop-up through the base command class is a site, and a sentence counts once', () => {
        // `this.showWarning` is BaseCommand's (src/core/base/baseCommand.ts), reached via `extends`,
        // and goes through the plain-words door (`core/vscode/plainNotice.ts`). Slice 4 typed its
        // argument plain, so what is left to read is a value from another module, passed on.
        const repair = 'src/commands/repairSiteConfiguration.ts';
        expect(readAt(repair, 'this.showWarning(NO_PROJECT_LOADED)')).toStrictEqual(['passedOn helperArgument']);
        // `const reason = …` is the row; `error: reason` handed on is not counted again. Planted,
        // since slice 4 made the tree's last example of both in one file (the add runner) plain.
        const planted = scanSource(
            'src/features/eds/planted.ts',
            "function f(x: string) { const reason = `Nothing of ${x} was removed.`; return { error: reason }; }",
        ).map((s) => `${s.kind} ${s.sink}`);
        expect(planted).toStrictEqual(['ownLiteral reasonField']);
    });

    it('CONTROL: a constant is read where it is used: ours in this file, decided elsewhere if imported', () => {
        // Agent-only refusals (slice 3), so still sites: two consts written and used in one file.
        const events = 'src/features/ai/server/eventProviderTools.ts';
        expect(readAt(events, 'error: NO_WORKSPACE')).toStrictEqual(['ownLiteral errorField']);
        expect(readAt(events, 'error: WRONG_ORG')).toStrictEqual(['ownLiteral errorField']);
        const mesh = 'src/features/mesh/handlers/deleteHandler.ts';
        expect(readAt(mesh, 'MESH_DEPLOY_ALREADY_RUNNING')).toStrictEqual(['passedOn errorField']);
        // A template of ours around raw words that only an agent reads, so it stays unmarked.
        const demos = 'src/features/ai/server/addedDemoTools.ts';
        expect(readAt(demos, 'error: `The zip file could not be read')).toStrictEqual(['ownTemplateRaw errorField']);
        // Slice 2a marked this const plain where it is written, so its use is no site.
        const exportKind =
            'src/features/data-installer/services/demoBuilderEngine/productExportKind.ts';
        expect(readAt(exportKind, 'reason: twice')).toStrictEqual([]);
        markedIn(exportKind, "const twice = plain('Commerce made it with its children");
    });

    it("CONTROL: a function's returned words are ours when its result becomes a failure's words", () => {
        // Slice 2a marked these returns plain, so they are no longer sites.
        const name = 'src/features/data-installer/saveAsName.ts';
        expect(readAt(name, "'Give it a name.'")).toStrictEqual([]);
        markedIn(name, "return plain('Give it a name.')");
        const install = 'src/features/components/services/componentDependencies.ts';
        expect(readAt(install, 'return `npm install failed for')).toStrictEqual([
            'ownTemplateRaw returnedWords',
        ]);
    });

    it('CONTROL: reads failure lists', () => {
        // The component check's own failure list, not marked plain.
        const resolver = 'src/features/components/services/DependencyResolver.ts';
        expect(readAt(resolver, 'errors.push(')).toStrictEqual(['ownLiteral failureList']);
    });

    it('CONTROL: words passed to a failure helper are sites', () => {
        // Slice 2a marked these helper arguments plain, so they are no longer sites.
        const h = 'src/features/data-installer/handlers';
        const handlers = `${h}/dataInstallerHandlers.ts`;
        const records = `${h}/datapackRecordsHandlers.ts`;
        expect(readAt(handlers, 'Adobe sign-in is required.')).toStrictEqual([]);
        markedIn(handlers, "refuse(plain('Adobe sign-in is required.')");
        expect(readAt(records, 'The records could not be read.')).toStrictEqual([]);
        markedIn(records, "plain('The records could not be read.')");
        // Slices 2b, 2e, 4 and 5 marked most; a reason only the log reads is still a site.
        expect(readAt('src/features/eds/services/pdp/publishKeyRegistrar.ts', 'registration returned')).toStrictEqual([
            'ownLiteral helperArgument',
        ]);
    });

    it('CONTROL: reads a reason field, a raw reason returned, and a warning', () => {
        expect(
            readAt('src/core/validation/PathSafetyValidator.ts', "reason: 'Path is a symbolic link")
        ).toStrictEqual(['ownLiteral reasonField']);
        // Slice 2a marked this reason plain, so it is no longer a site.
        const install = 'src/features/data-installer/services/projectDatapackInstall.ts';
        expect(readAt(install, 'No website and store view')).toStrictEqual([]);
        markedIn(install, "plain('No website and store view were recorded for this project.')");
        // A wording function returning a raw reason is a raw row, not our words (two in that file).
        const refused = 'src/features/data-installer/services/demoBuilderEngine/refusedRows.ts';
        expect(readAt(refused, 'return text;')).toStrictEqual(Array(2).fill('rethrowRaw returnedWords'));
        // The engine keeps the raw reason beside the plain one (slice 2a).
        const job = 'src/features/data-installer/services/demoBuilderEngine/engineJob.ts';
        expect(readAt(job, 'job.reason = errorText(error)')).toStrictEqual([
            'rethrowRaw assignment',
        ]);
        // A pop-up through the door is read (slice 4 marked the tree's own words, so one is planted too).
        expect(readAt('src/features/eds/commands/manageGitHubRepos.ts', 'showPlainWarning(told.message)')).toStrictEqual([
            'rethrowRaw warningNotification',
        ]);
        const planted = scanSource('src/x.ts', 'void showPlainWarning(`Demo Builder could not prepare Node ${node}.`);');
        expect(planted.map((s) => `${s.kind} ${s.sink}`)).toStrictEqual(['ownLiteral warningNotification']);
    });

    it("CONTROL: kinds an Error by its constructor's message argument, not its first literal", () => {
        // Planted: the data installer's PackRowsError, the real case, became a PlainError in slice 5.
        const planted = scanSource(
            'src/features/data-installer/planted.ts',
            "class RowsError extends Error { constructor(readonly problems: string[], verb = 'was') { super(`Nothing ${verb} installed: ${problems.join(' ')}`); } }\nexport const f = (problems: string[]) => { throw new RowsError(problems, 'would be'); };"
        );
        expect(planted.filter((s) => s.text.startsWith('new RowsError')).map((s) => `${s.kind} ${s.sink}`)).toStrictEqual(['passedOn thrown']);
        // Most of our classes became PlainError in slices 2b, 2c and 2e; these still take a message.
        expect(
            readAt(
                'src/features/lifecycle/services/projectResetService.ts',
                'new FailedAfterDatapack(error, step.removal)'
            )
        ).toStrictEqual(['passedOn thrown']);
        expect(
            readAt(
                'src/features/app-builder/services/erpIntegrationClient.ts',
                'new ErpIntegrationApiError(action, answer.status, answer.detail)'
            )
        ).toStrictEqual(['passedOn thrown']);
    });

    it('CONTROL: a planted new site fails, and so does a row for a site that is gone', () => {
        const planted = scanSource(
            'src/features/eds/planted.ts',
            "export const f = () => { throw new Error('Planted.'); };"
        );
        const phantom = "src/features/eds/gone.ts | new Error('Gone.')";
        const ledger: OwnSentencesLedger = {
            ...LEDGER,
            own: { ...LEDGER.own, [phantom]: 'ownLiteral' },
        };
        const result = compareWithLedger(ledger, [...sites, ...planted]);
        expect(result.unlisted.map((s) => s.key)).toStrictEqual([
            "src/features/eds/planted.ts | new Error('Planted.')",
        ]);
        expect(result.stale).toStrictEqual([phantom]);
    });

    it('CONTROL: refuses an invariant that is not a plain Error with our words only', () => {
        const custom = scanSource(
            'src/x.ts',
            "class XError extends Error {}\nthrow new XError('Not plain.');"
        ).filter((s) => s.sink === 'thrown');
        const ledger: OwnSentencesLedger = {
            own: {},
            internalInvariants: { [custom[0].key]: 'Fixture: a custom class.' },
        };
        expect(compareWithLedger(ledger, custom).notAnInvariant).toStrictEqual([custom[0].key]);
    });

    it('CONTROL: a key survives the code moving down the file', () => {
        const before = scanSource('src/x.ts', "throw new Error('Moved.');").map((s) => s.key);
        const after = scanSource('src/x.ts', "\n\n\nthrow new Error('Moved.');").map((s) => s.key);
        expect(after).toStrictEqual(before);
    });

    it('matches the ledger in both directions', () => {
        const { unlisted, wrongKind, stale, unreasoned, notAnInvariant } = compareWithLedger(
            LEDGER,
            sites
        );
        // A new site: write it as a PlainError (not a site), or add `"<key>": "<kind>"` under `own`.
        // A stale row: delete it. The `plain_words` tool's `ledger-sync` writes both; `scan --drift` prints them.
        expect({
            addUnderOwn: Object.fromEntries(unlisted.map((s) => [s.key, s.kind])),
            wrongKind,
            deleteRows: stale,
            unreasoned,
            notAnInvariant,
        }).toStrictEqual({
            addUnderOwn: {},
            wrongKind: [],
            deleteRows: [],
            unreasoned: [],
            notAnInvariant: [],
        });
    });

    it('internal invariants only shrink: the key set is pinned, and so is its size', () => {
        // Not pinned: a new invariant (programmer errors only; make the case to a person). Pinned
        // but gone: remove it from the pin and lower the ceiling.
        expect(invariantPin(Object.keys(LEDGER.internalInvariants))).toStrictEqual(PIN_HOLDS);
    });

    it('CONTROL: an invariant swapped for another fails the pin even at the same count', () => {
        const [first, ...rest] = PINNED_INVARIANTS;
        const swappedIn = "src/x.ts | new Error('Swapped in.')";
        expect(invariantPin([...rest, swappedIn])).toStrictEqual({
            notPinned: [swappedIn],
            pinnedButGone: [first],
            size: 'at',
        });
    });

    it('the shapes the scan does not list do not grow', () => {
        const verdicts = Object.fromEntries(
            (Object.keys(GAP_CEILINGS) as Array<keyof Gaps>).map((k) => [
                k,
                `${gaps[k]} ${ceilingVerdict(gaps[k], GAP_CEILINGS[k])}`,
            ])
        );
        const expected = Object.fromEntries(
            (Object.keys(GAP_CEILINGS) as Array<keyof Gaps>).map((k) => [
                k,
                `${GAP_CEILINGS[k]} at`,
            ])
        );
        expect(verdicts).toStrictEqual(expected);
    });
});

describe('the plain-words tool flags rule breaks', () => {
    it('CONTROL: catches a planted middle dot and a planted status code in plain sentences', () => {
        const breaks = plainSentencesIn(FIXTURE_FILE, FIXTURE)
            .filter((s) => s.breaks.length > 0)
            .map((s) => [s.text, s.breaks.map((b) => b.rule)]);
        expect(breaks).toStrictEqual([
            ['Open · Close.', ['middle dot']],
            ['Commerce answered 503.', ['library words: a status code']],
        ]);
    });

    it('CONTROL: lets plain words through, and only reports Title Case', () => {
        expect(
            ruleBreaks("Couldn't check what changed since this datapack was installed.")
        ).toStrictEqual([]);
        expect(ruleBreaks('Press "Open Debug Logs" to see more.')).toStrictEqual([]);
        expect(ruleBreaks('The Project Could Not Be Saved.')).toStrictEqual([
            { rule: 'Title Case in a sentence', enforced: false },
        ]);
        expect(ruleBreaks('Open Datapacks')).toStrictEqual([]);
    });

    it('CONTROL: finds a library route, a Node code and a zod message', () => {
        const rules = (text: string): string[] => ruleBreaks(text).map((b) => b.rule);
        expect(rules('products answered no total_count at /V1/products.')).toContain(
            'library words: an API route'
        );
        expect(rules('ENOENT: no such file.')).toContain('library words: a Node error code');
        expect(rules('Expected string, received number.')).toContain(
            'library words: a zod message'
        );
    });

    it('CONTROL: finds own sentences not yet plain that already break a rule', () => {
        const own = scanSource(
            'src/x.ts',
            'throw new Error(`Download failed: HTTP ${status}`);\nthrow new Error("Fine words.");'
        );
        expect(ownRuleBreaks(own).map((b) => [b.words, b.breaks.map((r) => r.rule)])).toStrictEqual(
            [['Download failed: HTTP ${}', ['library words: a status code']]]
        );
    });

    it('CONTROL: groups the same sentence written twice', () => {
        const twice = plainSentencesIn(
            'src/a.ts',
            "plain('Same.'); plain('Same.'); plain('Other.');"
        );
        expect(duplicates(twice)).toStrictEqual([
            { text: 'Same.', at: ['src/a.ts:1', 'src/a.ts:1'] },
        ]);
    });
});
