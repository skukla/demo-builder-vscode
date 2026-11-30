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
 * site), and a listed site that is gone must leave the list. `npm run plain:words` reports the same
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
import {
    duplicates,
    ownRuleBreaks,
    plainSentencesIn,
    ruleBreaks,
} from '../../scripts/lib/plainSentences';

/**
 * The shapes the scan knows it does not list, as counted on 2026-11-30. Each may only fall: a rise
 * means a new failure sentence written where the scan cannot see it. Below the pin, lower it.
 * `npm run plain:words` prints the same counts.
 */
const GAP_CEILINGS: Gaps = {
    uiWords: 58,
    modalWarnings: 20,
    messageFields: 182,
    handedOn: 362,
    callsNotFollowed: 51,
};

/** The internal invariants after the second review: 52, and it may only fall. */
const INVARIANT_CEILING = 52;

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

/** What the tree says at one file for code containing `text`: kind and sink per site. */
function readAt(file: string, text: string): string[] {
    return sites
        .filter((s) => s.file === file && s.text.includes(text))
        .map((s) => `${s.kind} ${s.sink}`);
}

describe('every own failure sentence is listed', () => {
    it('CONTROL: the scan reads a real corpus and finds sites in it', () => {
        expect(files.length).toBeGreaterThan(1500);
        expect(sites.length).toBeGreaterThan(1000);
    });

    it('CONTROL: finds the datapack library sentence the plan names', () => {
        const at = 'src/features/data-installer/services/buildDatapackEngine.ts';
        expect(
            readAt(at, "new Error('The datapack library cannot be read from here.')")
        ).toStrictEqual(['ownLiteral thrown']);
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
            handedOn: 4,
            callsNotFollowed: 1,
        });
    });

    it('CONTROL: a pop-up through the base command class is a site, and a sentence counts once', () => {
        // `this.showWarning` is BaseCommand's (src/core/base/baseCommand.ts), reached via `extends`.
        const configure = 'src/commands/configure.ts';
        expect(
            readAt(configure, "this.showWarning('No project found to configure.')")
        ).toStrictEqual(['ownLiteral helperArgument']);
        // `const reason = …` is the row; `error: reason` handed on twice is not counted again.
        const add = 'src/features/app-builder/services/appBuilderAddRun.ts';
        expect(readAt(add, 'error: reason')).toStrictEqual([]);
        expect(readAt(add, 'reason = inFlight')).toStrictEqual(['ownLiteral reasonField']);
    });

    it('CONTROL: a constant is read where it is used: ours in this file, decided elsewhere if imported', () => {
        const reader = 'src/core/state/projectFileReader.ts';
        expect(readAt(reader, 'error: NOT_')).toStrictEqual(Array(4).fill('ownLiteral errorField'));
        const mesh = 'src/features/mesh/handlers/deleteHandler.ts';
        expect(readAt(mesh, 'MESH_DEPLOY_ALREADY_RUNNING')).toStrictEqual(['passedOn errorField']);
        const remove = 'src/features/dashboard/handlers/appBuilderComponentRemove.ts';
        expect(readAt(remove, 'error: why')).toStrictEqual(['ownTemplateRaw errorField']);
        const exportKind =
            'src/features/data-installer/services/demoBuilderEngine/productExportKind.ts';
        expect(readAt(exportKind, 'reason: twice')).toStrictEqual(['ownLiteral reasonField']);
    });

    it("CONTROL: a function's returned words are ours when its result becomes a failure's words", () => {
        const clear = 'src/features/data-installer/handlers/demoDataClear.ts';
        expect(readAt(clear, 'return')).toStrictEqual(Array(2).fill('ownLiteral returnedWords'));
        const name = 'src/features/data-installer/saveAsName.ts';
        expect(readAt(name, "return 'Give it a name.'")).toStrictEqual([
            'ownLiteral returnedWords',
        ]);
        const config = 'src/features/eds/services/configService/configServiceRequest.ts';
        expect(readAt(config, 'return `Configuration Service error')).toStrictEqual([
            'ownTemplateRaw returnedWords',
        ]);
    });

    it('CONTROL: reads failure lists', () => {
        const probe = 'src/features/eds/services/storefront/sharedDemoProbe.ts';
        expect(readAt(probe, 'warnings.push(')).toStrictEqual(
            Array(2).fill('ownLiteral failureList')
        );
    });

    it('CONTROL: words passed to a failure helper are sites', () => {
        const h = 'src/features/data-installer/handlers';
        // Written twice in that file (lines 160 and 172), so two rows.
        expect(
            readAt(`${h}/dataInstallerHandlers.ts`, "refuse('Adobe sign-in is required.'")
        ).toStrictEqual(Array(2).fill('ownLiteral helperArgument'));
        expect(
            readAt(`${h}/datapackRecordsHandlers.ts`, "'The records could not be read.'")
        ).toStrictEqual(['ownLiteral helperArgument']);
        expect(
            readAt(
                'src/features/eds/handlers/siteAccessHandlers.ts',
                "'That is not an email address.'"
            )
        ).toStrictEqual(['ownLiteral helperArgument']);
    });

    it('CONTROL: reads a reason field, a raw reason returned, and a warning', () => {
        expect(
            readAt(
                'src/features/data-installer/services/projectDatapackInstall.ts',
                "reason: 'No website and store view"
            )
        ).toStrictEqual(['ownLiteral reasonField']);
        // Its result is stored as the job's reason (engine.ts), so it is a wording function.
        const layer = 'src/features/data-installer/services/demoBuilderEngine/layerStep.ts';
        expect(readAt(layer, 'return errorText(error)')).toStrictEqual([
            'rethrowRaw returnedWords',
        ]);
        expect(readAt('src/extension.ts', 'could not prepare Node')).toStrictEqual([
            'ownLiteral warningNotification',
        ]);
    });

    it("CONTROL: kinds an Error by its constructor's message argument, not its first literal", () => {
        expect(
            readAt(
                'src/features/data-installer/services/demoBuilderEngine/engine.ts',
                "new PackRowsError(problems, 'would be')"
            )
        ).toContain('passedOn thrown');
        expect(
            readAt(
                'src/features/eds/services/daLive/daLiveApiClient.ts',
                'new DaLiveError(message, `HTTP_'
            )
        ).toStrictEqual(['passedOn thrown']);
        expect(
            readAt(
                'src/features/eds/services/storefront/storefrontSyncService.ts',
                'KEPT_CLASH_REFUSAL'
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
        // A stale row: delete it. `npm run plain:words -- --drift` prints both.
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
