/**
 * The plain-words debt only falls (PL-102). `notYetPlain` passes text that is not yet typed at its
 * source through to a person, translated where its meaning is known. Every use is a place raw text
 * can still reach a screen; slices 3 to 6 (after beta.153, owner 2026-11-19) bring the count to zero.
 *
 * A new use fails here: type the text at its source instead (`plain`, `plainLine`, `plainFailure`,
 * a `PlainError`). A use removed lowers the ceiling in the same change, so it cannot grow back.
 *
 * A datapack removal's outcome (`DatapackRemoval`) is what Reset, Delete, Edit, Configure and Clear
 * draw their row, stop or result from. Every word in it is plain: what it kept (`scLines`), why it
 * stopped (`kept`) and the pack it saved into (`savedInto`); the raw note and reason go to the Debug
 * Logs where the removal is read (DI-24 follow-up, 2026-11-30: Reset and Delete had shown Commerce's
 * own refusal words). Its raw text fields are listed below (none), and `npm run typecheck:tests`
 * fails when one is added.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { workingTreeFiles } from './architectureScan';
// Each use of `notYetPlain`: a call, or the function handed on (`.map(notYetPlain)`). Shared with
// the `plain_words` tool, so the two counts cannot disagree.
import { DEBT_DEFINED_IN, debtUses } from '../../scripts/lib/plainSentences';
import { debtSources } from '../../scripts/lib/plainWordsCommands';
import { debtByFile } from '../../scripts/lib/plainWordsWork';
import type { PlainText } from '@/core/utils/plainText';
import type { DatapackRemoval } from '@/features/eds/services/reset/resetDatapackStep';

/** `any` could be anything, raw text included. */
type IsAny<V> = 0 extends 1 & V ? true : false;

/**
 * Whether a value can hold text that is not {@link PlainText}: a string, a list of them, or an object
 * with such a field at any depth, or `any`. Spread over a union, so `string | number` counts: one
 * member that can be raw is enough (`true extends …` in `RawTextKeys`). Plain words, lists of them,
 * objects holding only those, and flags do not.
 */
type HoldsRawText<V> =
    IsAny<V> extends true
        ? true
        : V extends PlainText
          ? false
          : V extends string
            ? true
            : V extends ReadonlyArray<infer E>
              ? HoldsRawText<E>
              : V extends object
                ? [RawTextKeys<V>] extends [never]
                    ? false
                    : true
                : false;

/** The keys of `T` whose value can hold raw text (`HoldsRawText`). */
type RawTextKeys<T> = {
    [K in keyof T]-?: true extends HoldsRawText<NonNullable<T[K]>> ? K : never;
}[keyof T];

/**
 * Every raw text field of a removal's outcome, and why it may be raw: none. A new one is a compile
 * error here (missing key); type it `PlainText` instead (`plainFailure` for why something stopped,
 * `plainName` for a name), or log it where the removal is read. `kept` and `savedInto` left this list
 * on 2026-11-30 (owner).
 */
const REMOVAL_RAW_TEXT: Record<RawTextKeys<DatapackRemoval>, string> = {};

const ROOT = join(__dirname, '..', '..');
/**
 * Measured 2026-11-19, at the end of slice 2. Slice 4 (PL-124 owner decision 4) lets it rise once
 * per area, recorded, while the failure fields are typed `PlainText`; slice 5 takes it to zero.
 * - 15 -> 27 on 2026-11-30, `SimpleResult.error` typed: app-builder 3 (`appDeployment.ts`),
 *   authentication 3 (`projectHandlers.ts` 2, `workspaceHandlers.ts` 1), mesh 4
 *   (`meshDeployment.ts` 1, `meshVerifier.ts` 3), prerequisites 1 (`installHandler.ts`),
 *   project-creation 1 (`wizardLifecycleHandlers.ts`). Each is raw text, or a sentence of ours
 *   typed as a plain string (a timeout's `userMessage`), passed through as before.
 * - 27 -> 243 on 2026-12-01, `HandlerResponse.error` and `OperationOutcome`'s error, warning,
 *   note and details typed (one change: the outcome is mostly fed by handler answers). Uses by
 *   area: dashboard 0 -> 115, data-installer 6 -> 60, eds 0 -> 28, authentication 3 -> 9,
 *   mesh 4 -> 7, projects-dashboard 0 -> 6, project-creation 3 -> 5, components 0 -> 4,
 *   core/utils 0 -> 2 (`gitHubSourceProblem`), lifecycle 0 -> 1; core/vscode 5 -> 0 (`endOf` and
 *   `narrateOutcomeToModal` no longer mark what is now typed). Each marks raw text, a sentence only
 *   an agent reads (tool and field names, `confirm:true`), or the raw piece of a sentence of ours
 *   (an id, a path, a value typed `string` read from another module), passed through as before.
 * - 243 -> 268 on 2026-12-01, the App Builder runners' `RunnerResult.error` and `warnings` typed:
 *   app-builder 3 -> 24 (the add, redeploy and remove runners, the teardown's stop reasons and the
 *   deploy's warnings, each on its raw piece), dashboard 115 -> 119 (the removal's own notes).
 * - 268 -> 287 on 2026-12-01, the screens' shared components typed (`ResultBody`'s outcome,
 *   `StatusDisplay`'s message and details, `InlineNotice`'s title): core/ui 0 -> 5, eds 28 -> 30,
 *   authentication 9 -> 12, project-creation 5 -> 8, data-installer 60 -> 62, projects-dashboard
 *   6 -> 8, components 4 -> 5, dashboard 119 -> 120. Each is a prop, state or answer typed `string`
 *   that reaches one of the three, marked where it is handed in.
 * - 287 -> 355 on 2026-12-01, VS Code's error and warning pop-ups moved behind the plain-words
 *   door (`core/vscode/plainNotice.ts`), so each pop-up's raw piece is marked where it is shown:
 *   dashboard 120 -> 132, ai 0 -> 10, lifecycle 1 -> 10, eds 30 -> 39, commands 0 -> 7,
 *   authentication 12 -> 16, extension 0 -> 3, core/vscode 0 -> 2, data-installer 62 -> 64,
 *   mesh 7 -> 9, project-creation 8 -> 10, updates 2 -> 8. Each is an error message, an id, a
 *   path, the agent's own words, or a sentence built in another module and handed over as a
 *   `string` (the patch report, the BYOM warning).
 * - 355 -> 292 on 2026-12-01, slice 5 step 1, the data installer: data-installer 64 -> 1. Raw
 *   errors now say what failed in our words (`failureSentence` with the area's `knownFailure`, or
 *   the caller's own fallback); our sentences are built `PlainText` where they are written; words
 *   only an agent reads moved to `agentDetail`; names and ids go through `plainName`. The one left
 *   is the result window's outcome (`datapackResultWords.tsx`), cut from a result title, which is
 *   typed `string` in every result builder and in the core `resultOutcome`.
 * - 292 -> 242 on 2026-12-01, slice 5 step 2a, the dashboard's ERP group: every ERP door
 *   (fill, assign, reset, add, settings, attribute sets, the ERP's own API, the add's look)
 *   and three small doors (AI prompts, the demo bundle, a deploy elsewhere). The sentences they
 *   passed on are now typed where they are written: the Commerce connection's refusal carries an
 *   SC sentence beside the agent's words (`RestRefusal`), and project creation's ERP services
 *   (fill, ownership, list, mapping, prices) say `PlainText`, their raw words in a `reason`.
 * - 242 -> 186 on 2026-12-01, slice 5 step 2c, the dashboard's App Builder group: adding,
 *   removing, saving to GitHub, the App Management install state, settings, Adobe APIs, the
 *   setup checklist, the store preparation and Runtime. Four sites stay, each named where it is:
 *   the installer's detail, the store preparation's refused lines (shown by the preparation and
 *   by a removal's undo) and a removal's Runtime note (which carries the Commerce Admin
 *   registration sentence) mix our sentences, with their remedy, and the service's words, so
 *   they are typed in the App Builder step.
 * - 186 -> 173 on 2026-12-01, slice 5 step 2d, the rest of the dashboard: Configure's sign-in
 *   warning and block library lines, the AI screen, opening the Data Installer or Site Access,
 *   exporting settings, Start/Stop on a storefront, a change of destination (names, not ids)
 *   and Share Demo's checks. Ten sites stay, each named in its file: the storefront feature's
 *   own strings (its commands' errors, the republish, the CDN, the store pages, the DA.live
 *   sign-in, the block list refresh) and a destination move's per-integration reason, typed in
 *   their own steps.
 * - 173 -> 117 on 2026-12-02, slice 5 step 3, the storefront: eds 39 -> 0. Each failure is our
 *   sentence where it happens (a step that stops names itself: "The reset stopped at …"), and the
 *   raw words go to the log and `agentDetail`. The strings the storefront hands to other areas are
 *   typed at their source, so their marks went too: dashboard 14 -> 5, commands 7 -> 4,
 *   app-builder 22 -> 20, lifecycle 10 -> 9, mesh 9 -> 8, project-creation 10 -> 9. One storefront
 *   failure is still marked, in `commands/repairSiteConfiguration.ts`: the Configuration Service's
 *   answer mixes our sentences with its own words, so it is typed with the commands (step 5).
 * - 117 -> 106 on 2026-12-02, slice 5 step 4a, the mesh: mesh 8 -> 0, lifecycle 9 -> 7,
 *   authentication 16 -> 15. A failed deploy answers our sentence in `error` and the CLI's words in
 *   `agentDetail` (its old `said` is gone); an unreachable source is a sentence of ours that names
 *   the address; the developer-role check's answer is typed, so creation and the Console gates say it
 *   unmarked.
 * - 106 -> 83 on 2026-12-02, slice 5 step 4b, adding, deploying, moving and removing an integration:
 *   app-builder 21 -> 0, dashboard 5 -> 3. Each step that fails says its own sentence; the CLI's, git's,
 *   npm's and Adobe's words travel beside it in `agentDetail` (or `reason`, or `error` beside `said`),
 *   and creation and Edit still offer Retry by them.
 * - 83 -> 80 on 2026-12-02, slice 5 step 4c, the app installer, the demo setup, ERP and Runtime:
 *   dashboard 3 -> 0. A setup step's refusals and the installer's detail are sentences of ours where
 *   they are written, Commerce's and the app's words beside them (`reasons`, `reason`, `agentDetail`).
 * - 80 -> 43 on 2026-12-02, slice 5 step 5a, signing in, Adobe projects and starting a demo:
 *   authentication 15 -> 0, lifecycle 7 -> 0, components 5 -> 0, commands 4 -> 0, extension 3 -> 0,
 *   core/utils 2 -> 0, prerequisites 1 -> 0. A project or workspace Adobe would not create, and each
 *   part of an Adobe project that was not deleted, says our cause (`said`) beside Adobe's words; the
 *   sign-in step's line is typed where it is sent; the site configuration's repair answers our
 *   sentence, with the Configuration Service's words in `agentDetail`.
 * - 43 -> 33 on 2026-12-02, slice 5 step 5b, its first part, the shared windows (DI-28): core/ui
 *   5 -> 0, core/vscode 2 -> 0, data-installer 1 -> 0, projects-dashboard 8 -> 6. Every run's and
 *   result's title is typed where a screen writes it, so the outcome cut from it (`resultOutcome`,
 *   by `plainSlice`) and the notification a closed window ends in are too.
 * - 33 -> 8 on 2026-12-03, slice 5 step 5b, its second part, creating a project, the projects list
 *   and the agent notices: ai 10 -> 0, project-creation 9 -> 0, projects-dashboard 6 -> 0. A creation
 *   step that throws says what it did not do (the stem its caller gives `caught`); a consent dialog's
 *   copy is typed where it is written; a tool's failed answer carries its sentence for the SC beside
 *   the agent's text (`saidBehind`), so the warning never repeats a server's words. The 8 left are
 *   the updates feature's.
 * - 8 -> 0 on 2026-12-03, slice 5 step 5b, its third part, the updates. Each kind of update that
 *   fails says what was not updated (`recordFailure`), a template update its own sentence (`said`),
 *   and a fix that could not be put back is said without its id (`UpdateNote`); the raw words go to
 *   the log, an agent, the Retry check and Fix with AI. Nothing is passed through any more; step 6
 *   deletes `notYetPlain` and turns this ceiling into a ban.
 */
const CEILING = 0;

function verdict(uses: number): string {
    if (uses > CEILING) return 'GREW';
    return uses < CEILING ? 'LOWER_THE_CEILING' : 'at';
}

describe('the plain-words debt', () => {
    it('never grows, and its ceiling falls with it', () => {
        const uses = workingTreeFiles('src')
            .filter((f) => /\.tsx?$/.test(f) && f !== DEBT_DEFINED_IN)
            .reduce((sum, f) => sum + debtUses(readFileSync(join(ROOT, f), 'utf8')), 0);
        expect({ uses, verdict: verdict(uses) }).toEqual({
            uses,
            verdict: 'at',
        });
    });

    it('CONTROL: counts calls and hand-ons, not the import', () => {
        const source = [
            "import { notYetPlain, plain } from '@/core/utils/plainText';",
            'const a = notYetPlain(x);',
            'const b = lines.map(notYetPlain);',
        ].join('\n');
        expect(debtUses(source)).toBe(2);
    });

    it('the plain_words tool lists exactly the uses this ceiling counts', () => {
        // `plain_words gaps --debt` is slice 5's worklist. It reads its own file list
        // (`debtSources`, the one the tool runs), so this holds that list and its counter
        // to the ceiling.
        const listed = debtByFile(debtSources(ROOT)).reduce(
            (sum, entry) => sum + (entry.debt?.length ?? 0),
            0
        );

        expect(listed).toBe(CEILING);
    });
});

describe("a datapack removal's outcome reaches a screen only as plain lines", () => {
    it('carries no raw text field at all', () => {
        expect(Object.keys(REMOVAL_RAW_TEXT)).toStrictEqual([]);
    });

    it('CONTROL: finds raw text alone, in a list or nested, and passes plain words in each shape', () => {
        type Shape = {
            raw?: string;
            notes?: string[];
            nested?: { why: string };
            orCount?: string | number;
            orList?: string | string[];
            orObject?: string | { text: string };
            anything?: any;
            line?: PlainText;
            lines?: readonly PlainText[];
            plainNested?: { why: PlainText; count: number };
            flag?: true;
        };
        const found: Array<RawTextKeys<Shape>> = [
            'raw',
            'notes',
            'nested',
            'orCount',
            'orList',
            'orObject',
            'anything',
        ];
        // @ts-expect-error a PlainText field is not raw text
        const plainField: RawTextKeys<Shape> = 'line';
        // @ts-expect-error nor are plain lines
        const plainLines: RawTextKeys<Shape> = 'lines';
        // @ts-expect-error nor an object holding only plain words
        const plainNested: RawTextKeys<Shape> = 'plainNested';
        // @ts-expect-error nor a flag
        const flag: RawTextKeys<Shape> = 'flag';
        expect([...found, plainField, plainLines, plainNested, flag]).toHaveLength(11);
    });
});
