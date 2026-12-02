/**
 * The `plain_words` tool's jobs (reflect proposal R-276): ledger-sync, gaps, split, mark and
 * unmark. Each is proved on a planted case it must act on AND a control where it must do nothing,
 * because the throwaway scripts these replace were wrong about counts more than once, and a job
 * that "finds nothing" proves nothing until it has been shown to find something.
 *
 * The sites come from the real scan (`scanSource`), not hand-written shapes, so a change to what
 * the scan reads moves these tests with it.
 */

import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
    compareWithLedger,
    scanSource,
    type OwnSentencesLedger,
    type OwnSite,
} from '../../scripts/lib/ownSentences';
import { markSource, unmarkSource } from '../../scripts/lib/plainWordsMarks';
import { debtSites, debtUses } from '../../scripts/lib/plainSentences';
import {
    debtByFile,
    familyOf,
    gapsByFile,
    ledgerText,
    splitWork,
    syncLedger,
    weightOf,
    withDebt,
    type WorkEntry,
} from '../../scripts/lib/plainWordsWork';

const ROOT = join(__dirname, '../..');
const FILE = 'src/features/x/thing.ts';

const SOURCE = [
    "import * as vscode from 'vscode';",
    '',
    'export function f(name: string, e: Error) {',
    "    if (!name) throw new Error('No site.');",
    "    vscode.window.showErrorMessage(`No site ${name}.`, 'Open Logs');",
    '    return { error: `Failed: ${e.message}` };',
    '}',
    '',
].join('\n');

const MARKED = [
    "import * as vscode from 'vscode';",
    "import { plain, plainLine, plainName } from '@/core/utils/plainText';",
    '',
    'export function f(name: string, e: Error) {',
    "    if (!name) throw new Error(plain('No site.'));",
    "    vscode.window.showErrorMessage(plainLine`No site ${plainName(name)}.`, 'Open Logs');",
    '    return { error: `Failed: ${e.message}` };',
    '}',
    '',
].join('\n');

const sitesOf = (source: string, file = FILE): OwnSite[] => scanSource(file, source);

function ledgerOf(
    own: OwnSentencesLedger['own'],
    internalInvariants: OwnSentencesLedger['internalInvariants'] = {}
): OwnSentencesLedger {
    return { own, internalInvariants };
}

describe('ledger-sync', () => {
    const sites = sitesOf(SOURCE);
    const [thrown, notice, raw] = sites.map((s) => s.key);

    it('PLANTED: adds a new site, deletes a gone row and updates a changed kind, in one pass', () => {
        const gone = `${FILE} | new Error('Gone.')`;
        const ledger = ledgerOf({
            [thrown]: 'ownLiteral',
            [gone]: 'ownLiteral',
            [raw]: 'ownLiteral',
        });

        const result = syncLedger(ledger, sites);

        expect({
            added: result.added,
            removed: result.removed,
            rekinded: result.rekinded,
            order: Object.keys(result.ledger.own),
        }).toStrictEqual({
            added: [{ key: notice, kind: 'ownLiteral' }],
            removed: [gone],
            rekinded: [{ key: raw, from: 'ownLiteral', to: 'ownTemplateRaw' }],
            order: [thrown, raw, notice],
        });
        // The written ledger is one the enforcer accepts.
        const after = compareWithLedger(result.ledger, sites);
        expect([after.unlisted, after.wrongKind, after.stale]).toStrictEqual([[], [], []]);
    });

    it('CONTROL: a ledger already in step comes back unchanged, byte for byte', () => {
        const ledger = ledgerOf({
            [thrown]: 'ownLiteral',
            [notice]: 'ownLiteral',
            [raw]: 'ownTemplateRaw',
        });

        const result = syncLedger(ledger, sites);

        expect([result.added, result.removed, result.rekinded]).toStrictEqual([[], [], []]);
        expect(ledgerText(result.ledger)).toBe(ledgerText(ledger));
    });

    it('leaves a gone internal invariant for a person: its keys are pinned elsewhere', () => {
        const gone = `${FILE} | new Error('Unreachable.')`;
        const ledger = ledgerOf(
            { [thrown]: 'ownLiteral', [notice]: 'ownLiteral', [raw]: 'ownTemplateRaw' },
            { [gone]: 'a programmer error, never seen by a person' }
        );

        const result = syncLedger(ledger, sites);

        expect(result.removed).toStrictEqual([]);
        expect(result.forAPerson.goneInvariants).toStrictEqual([gone]);
        expect(result.ledger.internalInvariants).toStrictEqual(ledger.internalInvariants);
    });

    it('writes the real ledger in the format it is kept in', () => {
        const text = readFileSync(join(ROOT, 'tests/sop/own-sentences.ledger.json'), 'utf8');
        expect(ledgerText(JSON.parse(text))).toBe(text);
    });

    it("puts a new row beside its file's other rows, so the ledger stays grouped by file", () => {
        const elsewhere = "src/features/y/other.ts | new Error('Other.')";
        // Grouped by file, with another file's row after this file's: appending would split it.
        const ledger = ledgerOf({
            [thrown]: 'ownLiteral',
            [raw]: 'ownTemplateRaw',
            [elsewhere]: 'ownLiteral',
        });
        const sites = [
            ...sitesOf(SOURCE),
            ...sitesOf("throw new Error('Other.');", 'src/features/y/other.ts'),
        ];

        expect(Object.keys(syncLedger(ledger, sites).ledger.own)).toStrictEqual([
            thrown,
            raw,
            notice,
            elsewhere,
        ]);
    });
});

describe('gaps', () => {
    it('PLANTED: lists our sentences file by file, and only ours', () => {
        const other = 'src/features/y/other.ts';
        const sites = [
            ...sitesOf(SOURCE),
            ...sitesOf('export const f = () => { throw new Error(SOME_CONSTANT); };', other),
        ];

        const list = gapsByFile(sites);

        expect(list.map((e) => [e.file, e.sentences.map((s) => s.kind)])).toStrictEqual([
            [FILE, ['ownLiteral', 'ownLiteral', 'ownTemplateRaw']],
        ]);
    });

    it('counts an error class, as the per-area ceilings in own-sentences.test.ts do', () => {
        const source = 'export class FetchFailed extends Error {}\n';
        expect(
            gapsByFile(sitesOf(source)).map((e) => e.sentences.map((s) => s.kind))
        ).toStrictEqual([['customClass']]);
    });

    it('CONTROL: a file whose sentences are all plain lists nothing', () => {
        const plainOnly = MARKED.replace('`Failed: ${e.message}`', "plain('Failed.')");
        expect(gapsByFile(sitesOf(plainOnly))).toStrictEqual([]);
    });

    it('leaves out an internal invariant, and keeps a file the scan only counts', () => {
        const sites = sitesOf(SOURCE).map((s) => ({ ...s, kind: 'internalInvariant' as const }));
        const counted = {
            'src/a.ts': {
                uiWords: 0,
                modalWarnings: 0,
                messageFields: 0,
                handedOn: 2,
                callsNotFollowed: 0,
            },
        };

        const list = gapsByFile(sites, counted);

        expect(list.map((e) => [e.file, e.sentences.length, e.gaps?.handedOn])).toStrictEqual([
            ['src/a.ts', 0, 2],
        ]);
    });

    it('narrows to one area', () => {
        const areaOf = (file: string) => (file === FILE ? 'x' : 'eds');
        expect(gapsByFile(sitesOf(SOURCE), {}, areaOf, 'eds')).toStrictEqual([]);
        expect(gapsByFile(sitesOf(SOURCE), {}, areaOf, 'x').map((e) => e.file)).toStrictEqual([
            FILE,
        ]);
    });
});

describe('split', () => {
    const one = sitesOf(SOURCE)[0];
    const entry = (file: string, count: number): WorkEntry => ({
        file,
        sentences: Array(count).fill(one),
    });
    const work = [
        entry('a.ts', 5),
        entry('b.ts', 4),
        entry('c.ts', 3),
        entry('d.ts', 2),
        entry('e.ts', 1),
    ];

    it('PLANTED: every file lands in exactly one group, and the groups are balanced', () => {
        const groups = splitWork(work, 2);

        const files = groups.flatMap((g) => g.files.map((e) => e.file));
        expect([...files].sort()).toStrictEqual(['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts']);
        expect(new Set(files).size).toBe(files.length);
        expect(groups.map((g) => g.weight)).toStrictEqual([8, 7]);
    });

    it('CONTROL: nothing to split gives no groups, and there is never an empty one', () => {
        expect(splitWork([], 3)).toStrictEqual([]);
        expect(splitWork(work.slice(0, 2), 5).map((g) => g.files.length)).toStrictEqual([1, 1]);
    });

    it('refuses a group count that is not a whole number above 0', () => {
        expect(() => splitWork(work, 0)).toThrow(RangeError);
        expect(() => splitWork(work, 1.5)).toThrow(RangeError);
    });

    // Measured 2026-12-01: split by file alone put the dashboard's ERP handlers in all three
    // groups, so three helpers would each have retyped the same shared ERP builders.
    it('PLANTED: keeps a family whole, even when that unbalances the groups', () => {
        const dash = (name: string, count: number) =>
            entry(`src/features/dashboard/handlers/${name}`, count);
        const family = [dash('erpAddHandler.ts', 3), dash('erpCall.ts', 3)];
        const hook = entry('src/features/dashboard/ui/hooks/useErpAssignOptions.ts', 1);

        const groups = splitWork([...family, hook, dash('consoleApiHandlers.ts', 2)], 2);

        expect(groups.map((g) => [g.families, g.weight])).toStrictEqual([
            [['dashboard:erp'], 7],
            [['dashboard:console'], 2],
        ]);
    });

    it('names a family by feature and first name word, skipping a hook\'s "use"', () => {
        expect(
            [
                'src/features/dashboard/handlers/erpAddHandler.ts',
                'src/features/dashboard/ui/hooks/useErpAssignOptions.ts',
                'src/features/dashboard/ui/components/ManageApisModal.tsx',
                'src/features/eds/services/erpThing.ts',
                'src/core/utils/plainText.ts',
                'src/features/mesh/services/APIHandler.ts',
                'src/features/mesh/ui/steps/index.ts',
            ].map(familyOf)
        ).toStrictEqual([
            'dashboard:erp',
            'dashboard:erp',
            'dashboard:manage',
            'eds:erp',
            'src/core/utils:plain',
            'mesh:api',
            'mesh:steps',
        ]);
    });
});

describe('withDebt', () => {
    const one = sitesOf(SOURCE)[0];

    it("PLANTED: adds each file's notYetPlain uses to its weight, and lists a file with only those", () => {
        const listed: WorkEntry[] = [{ file: 'a.ts', sentences: [one] }];

        const uses = debtByFile([
            { file: 'a.ts', text: 'notYetPlain(x);\nnotYetPlain(y);' },
            { file: 'b.ts', text: 'notYetPlain(x); notYetPlain(y);\n\nlines.map(notYetPlain);' },
        ]);

        const list = withDebt(listed, uses);

        const linesOf = (e: WorkEntry) => e.debt?.map((use) => use.line);
        expect(list.map((e) => [e.file, linesOf(e), weightOf(e)])).toStrictEqual([
            ['a.ts', [1, 2], 3],
            ['b.ts', [1, 1, 3], 3],
        ]);
        expect(listed[0]).not.toHaveProperty('debt');
    });

    it('CONTROL: no uses leaves the list as it was', () => {
        const listed: WorkEntry[] = [{ file: 'a.ts', sentences: [one] }];
        expect(withDebt(listed, [])).toStrictEqual(listed);
    });
});

describe('the notYetPlain debt (gaps --debt, split --debt)', () => {
    const DEBT = [
        "import { notYetPlain, plain } from '@/core/utils/plainText';",
        'const a = notYetPlain(x);',
        'const b = lines.map(notYetPlain);',
        '',
    ].join('\n');

    it('PLANTED: one call and one hand-on count as 2, each with its line, the import not at all', () => {
        expect(debtSites(DEBT)).toStrictEqual([
            { line: 2, kind: 'call' },
            { line: 3, kind: 'handedOn' },
        ]);
        expect(debtUses(DEBT)).toBe(2);
    });

    it('lists two uses on one line in the order they are written', () => {
        expect(debtSites('f(notYetPlain).g(notYetPlain(x));').map((d) => d.kind)).toStrictEqual([
            'handedOn',
            'call',
        ]);
    });

    it('lists each file with its uses and the line each sits on', () => {
        const list = debtByFile([{ file: FILE, text: DEBT }]);

        expect(list.map((e) => [e.file, e.debt?.map((d) => [d.line, d.code])])).toStrictEqual([
            [
                FILE,
                [
                    [2, 'const a = notYetPlain(x);'],
                    [3, 'const b = lines.map(notYetPlain);'],
                ],
            ],
        ]);
    });

    it('CONTROL: a file with no use, or only the import, is left out', () => {
        const importOnly = "import { notYetPlain } from '@/core/utils/plainText';\n";
        expect(
            debtByFile([
                { file: FILE, text: importOnly },
                { file: 'b.ts', text: 'x;\n' },
            ])
        ).toStrictEqual([]);
    });

    it('narrows to one area', () => {
        const areaOf = (file: string) => (file === FILE ? 'x' : 'dashboard');
        const sources = [
            { file: FILE, text: DEBT },
            { file: 'src/features/dashboard/a.ts', text: DEBT },
        ];
        expect(debtByFile(sources, areaOf, 'dashboard').map((e) => e.file)).toStrictEqual([
            'src/features/dashboard/a.ts',
        ]);
    });

    it('split balances by uses, not by files', () => {
        // One file with 4 uses against three files with 1 each: by files it would be 2 + 2,
        // by uses the heavy file stands alone.
        const heavy = { file: 'heavy.ts', text: Array(4).fill('notYetPlain(a);').join('\n') };
        const light = ['a.ts', 'b.ts', 'c.ts'].map((file) => ({ file, text: 'notYetPlain(a);' }));

        const groups = splitWork(debtByFile([heavy, ...light]), 2);

        expect(groups.map((g) => [g.weight, g.files.map((e) => e.file)])).toStrictEqual([
            [4, ['heavy.ts']],
            [3, ['a.ts', 'b.ts', 'c.ts']],
        ]);
    });
});

describe('mark', () => {
    it('PLANTED: marks our words only, wraps a name in plainName, adds the import', () => {
        const result = markSource(FILE, SOURCE, sitesOf(SOURCE), [4, 5]);

        expect(result.source).toBe(MARKED);
        expect(result.marked.map((m) => [m.line, m.wrappedAsNames])).toStrictEqual([
            [4, []],
            [5, ['name']],
        ]);
        // What it marked is no longer an own sentence, and the button label was left alone.
        expect(sitesOf(result.source).map((s) => s.kind)).toStrictEqual(['ownTemplateRaw']);
    });

    it('CONTROL: a line with no own sentence changes nothing and says why', () => {
        const result = markSource(FILE, SOURCE, sitesOf(SOURCE), [2]);

        expect(result.source).toBe(SOURCE);
        expect(result.refused).toStrictEqual([
            { line: 2, why: 'no own sentence the scan reads starts on this line' },
        ]);
    });

    it('refuses words around raw text, and words decided elsewhere', () => {
        const source = `${SOURCE}export const g = () => { throw new Error(NOT_FOUND); };\n`;

        const result = markSource(FILE, source, sitesOf(source), [6, 8]);

        expect(result.source).toBe(source);
        expect(result.refused.map((r) => [r.line, r.why.split(':')[0]])).toStrictEqual([
            [6, 'our words around raw text'],
            [8, 'the words are decided elsewhere'],
        ]);
    });

    it('marks the words beside an empty branch and leaves the branch alone', () => {
        const source =
            "export const f = (bad: boolean) => ({ error: bad ? 'Upload failed.' : undefined });\n";

        const result = markSource(FILE, source, sitesOf(source), [1]);

        expect([result.refused, result.source.split('\n')[1]]).toStrictEqual([
            [],
            "export const f = (bad: boolean) => ({ error: bad ? plain('Upload failed.') : undefined });",
        ]);
    });

    it('refuses a sentence the ledger keeps as an internal invariant', () => {
        const sites = sitesOf(SOURCE).map((s) =>
            s.line === 4 ? { ...s, kind: 'internalInvariant' as const } : s
        );

        const result = markSource(FILE, SOURCE, sites, [4]);

        expect([result.source, result.refused[0].why.split(' (')[0]]).toStrictEqual([
            SOURCE,
            'the ledger keeps it as an internal invariant',
        ]);
    });

    it('refuses a sentence built with +', () => {
        const source = "export const f = (n: string) => ({ error: 'No site ' + n + '.' });\n";

        const result = markSource(FILE, source, sitesOf(source), [1]);

        expect([result.source, result.refused[0].why]).toStrictEqual([
            source,
            'built with +: rewrite it as one template, then mark it',
        ]);
    });

    it('adds a missing name to an import the file already has', () => {
        const source = [
            "import { plain } from '@/core/utils/plainText';",
            "export const a = plain('Kept.');",
            'export const f = (n: string) => ({ error: `No site ${n}.` });',
            '',
        ].join('\n');

        const result = markSource(FILE, source, sitesOf(source), [3]);

        expect(result.source.split('\n')[0]).toBe(
            "import { plain, plainLine, plainName } from '@/core/utils/plainText';"
        );
    });
});

describe('unmark', () => {
    it('PLANTED: takes the marks off and drops the import nothing uses, back to the original', () => {
        const result = unmarkSource(FILE, MARKED, [5, 6]);

        expect(result.source).toBe(SOURCE);
        expect(result.unmarked.map((u) => u.text)).toStrictEqual([
            "'No site.'",
            '`No site ${name}.`',
        ]);
    });

    it('CONTROL: a line with no mark changes nothing and says why', () => {
        const result = unmarkSource(FILE, MARKED, [7]);

        expect(result.source).toBe(MARKED);
        expect(result.refused).toStrictEqual([
            { line: 7, why: 'nothing marked plain starts on this line' },
        ]);
    });

    it('keeps an import name another line still uses', () => {
        const result = unmarkSource(FILE, MARKED, [6]);

        expect(result.source.split('\n')[1]).toBe(
            "import { plain } from '@/core/utils/plainText';"
        );
    });

    it('takes the same line mark took when a call starts a line above its words', () => {
        // The import is already there and used, so no line moves between the two calls.
        const source = [
            "import { plain } from '@/core/utils/plainText';",
            "export const kept = plain('Kept.');",
            'export function f() {',
            '    vscode.window.showErrorMessage(',
            "        'No site.',",
            '    );',
            '}',
            '',
        ].join('\n');
        const marked = markSource(FILE, source, sitesOf(source), [4]);

        const result = unmarkSource(FILE, marked.source, [4]);

        expect([marked.source.split('\n')[4], result.source]).toStrictEqual([
            "        plain('No site.'),",
            source,
        ]);
    });
});

describe('the command line', () => {
    it('refuses an unknown subcommand with exit 2 and names the ones there are', () => {
        let failure: { status?: number; stderr?: string } = {};
        try {
            execFileSync('node', [join(ROOT, 'scripts/plainWords.mjs'), 'bogus'], {
                encoding: 'utf8',
                stdio: 'pipe',
            });
        } catch (error) {
            failure = error as { status: number; stderr: string };
        }
        expect({
            status: failure.status,
            names: failure.stderr?.includes('scan, ledger-sync, gaps, split, mark, unmark'),
        }).toStrictEqual({
            status: 2,
            names: true,
        });
    });

    it('scan passes its arguments through to the report, which refuses one it does not know', () => {
        let failure: { status?: number; stderr?: string } = {};
        try {
            execFileSync('node', [join(ROOT, 'scripts/plainWords.mjs'), 'scan', '--not-a-flag'], {
                encoding: 'utf8',
                stdio: 'pipe',
            });
        } catch (error) {
            failure = error as { status: number; stderr: string };
        }
        expect({
            status: failure.status,
            named: failure.stderr?.includes('unknown argument --not-a-flag'),
        }).toStrictEqual({ status: 2, named: true });
    });

    // Reflect proposal R-282: `--help` was refused as an unknown argument (exit 2).
    it.each(['help', '--help'])(
        '%s prints the subcommands with their options and exits 0',
        (word) => {
            const out = execFileSync('node', [join(ROOT, 'scripts/plainWords.mjs'), word], {
                encoding: 'utf8',
                stdio: 'pipe',
            });
            expect(
                [
                    'scan --list own',
                    'ledger-sync',
                    'gaps [FILE...]',
                    'split N',
                    'mark FILE:LINE',
                    'unmark',
                ].filter((part) => !out.includes(part))
            ).toStrictEqual([]);
        }
    );
});
