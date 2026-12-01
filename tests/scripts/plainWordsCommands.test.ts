/**
 * The `plain_words` jobs as COMMANDS (reflect proposal R-276): what each one writes, and that
 * `--dry-run` writes nothing. `plainWords.test.ts` proves the logic underneath; this proves the
 * file reading and writing around it, which a pure-function test cannot see.
 *
 * Each job runs against a throwaway git folder (the scan lists files with `git ls-files`), never
 * the repo. GIT_* variables are cleared while it runs: under the pre-push hook GIT_DIR points at
 * the real repo, and git would list that instead.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { compareWithLedger, scanSource } from '../../scripts/lib/ownSentences';
import { COMMANDS, LEDGER_PATH, UsageError } from '../../scripts/lib/plainWordsCommands';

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
const savedGit: Record<string, string | undefined> = {};

const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
};
const output = () => printed.join('\n');
const ledgerWith = (own: Record<string, string>) =>
    `${JSON.stringify({ _what: 'kept as is', own, internalInvariants: {} }, null, 4)}\n`;

beforeAll(() => {
    for (const key of Object.keys(process.env).filter((k) => k.startsWith('GIT_'))) {
        savedGit[key] = process.env[key];
        delete process.env[key];
    }
});

afterAll(() => {
    Object.assign(process.env, savedGit);
});

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'plain-words-commands-'));
    execFileSync('git', ['init', '-q'], { cwd: root });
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
                expect.stringContaining(`${FILE}  (0 not yet plain, 2 notYetPlain use(s)`),
                '1 file(s), 0 sentence(s) not yet plain, 2 notYetPlain use(s).',
            ])
        );
        expect(output()).toContain('  notYetPlain at lines 2, 3');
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
        expect(group).toContain(`${FILE}  (0 not yet plain, 2 notYetPlain use(s))`);
        expect(group).toContain('  notYetPlain at lines 2, 3');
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
