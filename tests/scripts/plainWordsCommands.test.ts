/**
 * The `plain_words` jobs as COMMANDS (reflect proposal R-276): what each one writes, and that
 * `--dry-run` writes nothing. `plainWords.test.ts` proves the logic underneath; this proves the
 * file reading and writing around it, which a pure-function test cannot see.
 *
 * Each job runs against a throwaway git folder (the scan lists files with `git ls-files`), never
 * the repo. Under the pre-push hook GIT_DIR points at the real repo. Deleting it from
 * `process.env` here does NOT help: jest hands a suite its own copy of `process.env`, and a child
 * process inherits the real one. On 2026-12-01 this suite's `git init` re-initialised the real
 * repository as bare during a push, so git runs with an explicit env (`runGit`).
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { compareWithLedger, scanSource } from '../../scripts/lib/ownSentences';
import { COMMANDS, LEDGER_PATH, UsageError } from '../../scripts/lib/plainWordsCommands';
import { runGit } from '../helpers/realGit';

const FILE = 'src/features/x/thing.ts';
const SOURCE = [
    'export function f(name: string, e: Error) {',
    "    if (!name) throw new Error('No site.');",
    '    return { error: `Failed: ${e.message}` };',
    '}',
    '',
].join('\n');
const PLAIN_ONLY = [
    "import { plain } from '@/core/utils/plainText';",
    'export function f(name: string) {',
    "    if (!name) throw new Error(plain('No site.'));",
    '}',
    '',
].join('\n');
/** No sentence of ours left unmarked: only two `notYetPlain` uses, at lines 2 and 3. */
const DEBT_ONLY = [
    "import { notYetPlain } from '@/core/utils/plainText';",
    'export const f = (e: Error) => notYetPlain(e.message);',
    'export const g = (xs: string[]) => xs.map(notYetPlain);',
    '',
].join('\n');

let root: string;
let printed: string[];

const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
};
const output = () => printed.join('\n');
const ledgerWith = (own: Record<string, string>) =>
    `${JSON.stringify({ _what: 'kept as is', own, internalInvariants: {} }, null, 4)}\n`;

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'plain-words-commands-'));
    runGit(root, root, 'init', '-q');
    printed = [];
    jest.spyOn(console, 'log').mockImplementation((...parts: unknown[]) => {
        printed.push(parts.join(' '));
    });
});

afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

describe('ledger-sync', () => {
    const [thrown, raw] = scanSource(FILE, SOURCE).map((s) => s.key);
    const gone = `${FILE} | new Error('Gone.')`;

    it('PLANTED: --dry-run reports the change and writes nothing; the real run writes it', () => {
        write(FILE, SOURCE);
        const before = ledgerWith({ [thrown]: 'ownLiteral', [gone]: 'ownLiteral' });
        write(LEDGER_PATH, before);

        COMMANDS['ledger-sync'](root, ['--dry-run']);
        expect([read(LEDGER_PATH) === before, output()]).toStrictEqual([
            true,
            expect.stringContaining(
                'Would change tests/sop/own-sentences.ledger.json: 1 added, 1 deleted'
            ),
        ]);

        COMMANDS['ledger-sync'](root, []);
        const after = JSON.parse(read(LEDGER_PATH));
        const drift = compareWithLedger(after, scanSource(FILE, SOURCE));
        expect({
            own: after.own,
            what: after._what,
            inStep: [drift.unlisted, drift.wrongKind, drift.stale],
        }).toStrictEqual({
            own: { [thrown]: 'ownLiteral', [raw]: 'ownTemplateRaw' },
            what: 'kept as is',
            inStep: [[], [], []],
        });
    });

    it('CONTROL: a ledger in step is left byte for byte as it was', () => {
        write(FILE, SOURCE);
        const inStep = ledgerWith({ [thrown]: 'ownLiteral', [raw]: 'ownTemplateRaw' });
        write(LEDGER_PATH, inStep);

        COMMANDS['ledger-sync'](root, []);

        expect([read(LEDGER_PATH) === inStep, output()]).toStrictEqual([
            true,
            'Ledger: already in step with the code. Nothing written.',
        ]);
    });
});

describe('gaps', () => {
    it('PLANTED: names the file and each sentence not yet plain, with its line', () => {
        write(FILE, SOURCE);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.gaps(root, []);

        expect(printed).toEqual(
            expect.arrayContaining([
                expect.stringContaining(`${FILE}  (2 not yet plain)`),
                '1 file(s), 2 sentence(s) not yet plain, 0 notYetPlain use(s).',
            ])
        );
        expect(output()).toContain("  2  ownLiteral  thrown  new Error('No site.')");
    });

    it('PLANTED: lists a file whose only work is notYetPlain uses, with their count', () => {
        write(FILE, DEBT_ONLY);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.gaps(root, []);

        expect(printed).toEqual(
            expect.arrayContaining([
                expect.stringContaining(`${FILE}  (2 notYetPlain use(s))`),
                '1 file(s), 0 sentence(s) not yet plain, 2 notYetPlain use(s).',
            ])
        );
        expect(output()).toContain('  2  call  ');
        expect(output()).toContain('  3  handed on  ');
    });

    it('CONTROL: leaves out the file that defines notYetPlain, as the debt test does', () => {
        const defining = [
            '/** `notYetPlain(text)` is the debt. */',
            'export function notYetPlain(text: string): string {',
            '    return text;',
            '}',
            '',
        ].join('\n');
        write('src/core/utils/plainText.ts', defining);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.gaps(root, []);

        expect(output()).not.toContain('plainText.ts');
        expect(printed).toContain('0 file(s), 0 sentence(s) not yet plain, 0 notYetPlain use(s).');
    });

    it('CONTROL: a tree with only plain sentences lists no file', () => {
        write(FILE, PLAIN_ONLY);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.gaps(root, []);

        expect(printed).toStrictEqual([
            '0 file(s), 0 sentence(s) not yet plain, 0 notYetPlain use(s).',
        ]);
    });

    // Reflect proposal R-282: a few files read without saving the whole list and searching it.
    it('PLANTED: given files, lists only those (a ./ path is the same file)', () => {
        const other = 'src/features/y/other.ts';
        write(FILE, SOURCE);
        write(other, "export const g = () => { throw new Error('Other.'); };\n");
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.gaps(root, [`./${other}`]);

        expect([output().includes(other), output().includes(FILE), printed.at(-1)]).toStrictEqual([
            true,
            false,
            '1 file(s), 1 sentence(s) not yet plain, 0 notYetPlain use(s).',
        ]);
    });

    it('refuses a file that does not exist, a folder, and a file the scan never reads', () => {
        write(FILE, SOURCE);
        write('README.md', 'words\n');
        write(LEDGER_PATH, ledgerWith({}));
        expect(() => COMMANDS.gaps(root, ['src/missing.ts'])).toThrow(UsageError);
        expect(() => COMMANDS.gaps(root, ['src/features'])).toThrow(/is a folder/);
        expect(() => COMMANDS.gaps(root, ['README.md'])).toThrow(/not a file this scan reads/);
        // --debt leaves out the file that defines notYetPlain; the plain list reads it.
        const defining = 'src/core/utils/plainText.ts';
        write(defining, 'export const x = 1;\n');
        expect(() => COMMANDS.gaps(root, ['--debt', defining])).toThrow(
            /not a file this scan reads/
        );
        expect(() => COMMANDS.gaps(root, [defining])).not.toThrow();
        expect(() => COMMANDS.gaps(root, [FILE, '--area', 'y'])).toThrow(/not in the area y/);
        expect(() => COMMANDS.gaps(root, [FILE, '--area', 'x'])).not.toThrow();
    });
});

describe('gaps --debt and split --debt', () => {
    const DEBT = 'const a = notYetPlain(x);\nconst b = lines.map(notYetPlain);\n';
    // Where notYetPlain is defined is never a use of it, as in plain-text-debt.test.ts.
    const DEFINITION = 'export function notYetPlain(text: string) { return notYetPlain(text); }\n';

    it('PLANTED: lists each use with its line, and leaves out where notYetPlain is defined', () => {
        write(FILE, DEBT);
        write('src/core/utils/plainText.ts', DEFINITION);

        COMMANDS.gaps(root, ['--debt']);

        expect(printed).toStrictEqual([
            '## x (1 file(s), 2 use(s))\n',
            `${FILE}  (2 notYetPlain use(s))\n  1  call  const a = notYetPlain(x);\n  2  handed on  const b = lines.map(notYetPlain);\n`,
            '1 file(s), 2 notYetPlain use(s).',
        ]);
    });

    it('CONTROL: a tree with no use lists no file, and split says nothing is waiting', () => {
        write(FILE, PLAIN_ONLY);

        COMMANDS.gaps(root, ['--debt']);
        COMMANDS.split(root, ['2', '--debt']);

        expect(printed).toStrictEqual([
            '0 file(s), 0 notYetPlain use(s).',
            'Nothing to split: no notYetPlain use is waiting.',
        ]);
    });

    it('split --debt weighs each group by its uses', () => {
        write(FILE, DEBT);
        write('src/features/y/other.ts', 'notYetPlain(a);\n');

        COMMANDS.split(root, ['2', '--debt']);

        expect(printed.slice(0, 4)).toStrictEqual([
            'Group 1: 1 file(s), weight 2, families x:thing',
            `  ${FILE}`,
            'Group 2: 1 file(s), weight 1, families y:other',
            '  src/features/y/other.ts',
        ]);
    });
});

describe('split', () => {
    const out = () => path.join(root, 'groups');

    it('PLANTED: writes one file per group and removes group files an earlier split left', () => {
        write(FILE, SOURCE);
        write(
            'src/features/y/other.ts',
            "export const g = () => { throw new Error('Other.'); };\n"
        );
        write(LEDGER_PATH, ledgerWith({}));
        write('groups/group-5.md', 'stale work from an earlier split\n');

        COMMANDS.split(root, ['2', '--out', out()]);

        expect(fs.readdirSync(out()).sort()).toStrictEqual(['group-1.md', 'group-2.md']);
        const written = ['group-1.md', 'group-2.md'].map((f) =>
            fs.readFileSync(path.join(out(), f), 'utf8')
        );
        expect(written.filter((t) => t.includes(FILE))).toHaveLength(1);
        expect(written.filter((t) => t.includes('src/features/y/other.ts'))).toHaveLength(1);
    });

    it('PLANTED: splits a file whose only work is notYetPlain uses, with their lines', () => {
        write(FILE, DEBT_ONLY);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.split(root, ['2', '--out', out()]);

        expect(fs.readdirSync(out())).toStrictEqual(['group-1.md']);
        const group = fs.readFileSync(path.join(out(), 'group-1.md'), 'utf8');
        expect(group).toContain(`${FILE}  (2 notYetPlain use(s))`);
        expect(group).toContain('  2  call  ');
        expect(group).toContain('  3  handed on  ');
        expect(output()).toContain('Group 1: 1 file(s), weight 2, families x:thing');
    });

    it('CONTROL: nothing to split writes no group and says so', () => {
        write(FILE, PLAIN_ONLY);
        write(LEDGER_PATH, ledgerWith({}));
        write('groups/group-1.md', 'stale\n');

        COMMANDS.split(root, ['3', '--out', out()]);

        expect([fs.readdirSync(out()), output()]).toStrictEqual([
            [],
            'Nothing to split: no sentence and no notYetPlain use is waiting.',
        ]);
    });

    it('refuses a missing or bad group count', () => {
        write(LEDGER_PATH, ledgerWith({}));
        expect(() => COMMANDS.split(root, [])).toThrow(UsageError);
        expect(() => COMMANDS.split(root, ['two'])).toThrow(UsageError);
    });
});

describe('mark and unmark', () => {
    it('PLANTED: mark writes the file, unmark puts it back as it was', () => {
        write(FILE, SOURCE);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.mark(root, [`${FILE}:2`]);
        const marked = read(FILE);
        COMMANDS.unmark(root, [`${FILE}:3`]);

        expect(marked).toContain("throw new Error(plain('No site.'))");
        expect(read(FILE)).toBe(SOURCE);
    });

    it('reads a ./ spot as the same file the scan names', () => {
        write(FILE, SOURCE);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.mark(root, [`./${FILE}:2`]);

        expect(read(FILE)).toContain("throw new Error(plain('No site.'))");
    });

    it('CONTROL: --dry-run writes nothing, and a line with nothing to mark changes nothing', () => {
        write(FILE, SOURCE);
        write(LEDGER_PATH, ledgerWith({}));

        COMMANDS.mark(root, [`${FILE}:2`, '--dry-run']);
        COMMANDS.mark(root, [`${FILE}:1`]);

        expect([read(FILE), output()]).toStrictEqual([
            SOURCE,
            expect.stringContaining(
                `REFUSED ${FILE}:1  no own sentence the scan reads starts on this line`
            ),
        ]);
    });

    it('refuses a spot that is not FILE:LINE, or a file that does not exist', () => {
        write(LEDGER_PATH, ledgerWith({}));
        expect(() => COMMANDS.unmark(root, [FILE])).toThrow(UsageError);
        expect(() => COMMANDS.unmark(root, ['src/missing.ts:3'])).toThrow(UsageError);
    });
});
