/**
 * SOP: wording the owner has rejected does not come back (reflect proposal R-54).
 *
 * Each row is a phrase the owner turned down, with what to write instead. A rejection used to be
 * fixed on the one screen it was made about: "Reading what to take back" went on 2026-11-16, and
 * three uninstall failures still said "take back" on 2026-12-02.
 *
 * It reads every string in `src/` that could reach a screen (`screenWords.scan.ts`), and every string
 * in the JSON config and `package.json`, where descriptions and settings are written. Left out: JSON
 * schemas, the raw detail a `PlainError` carries for logs, and a line marked `rejected-words: not on
 * screen`, such as a tool description only an agent reads. The engine's own verbs stay in code and
 * logs (owner, 2026-11-16).
 *
 * It matches phrases, so it cannot catch NEW wording that reads as machine-written. When the owner
 * rejects a phrase, add a row here in the same change that fixes it.
 */

import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import * as ts from 'typescript';
import { listFiles, parse, scanFiles, scanSource, type WordScan } from './screenWords.scan';

const ROOT = join(__dirname, '..', '..');
const MARKER = 'rejected-words: not on screen';

/** `example` is a string the row catches, so every row proves itself. */
const REJECTED: ReadonlyArray<{ phrase: RegExp; instead: string; on: string; example: string }> = [
    { phrase: /\b(take|takes|taken|taking|took) back\b/i, instead: 'uninstall', on: '2026-11-16', example: 'Reading what to take back' },
    { phrase: /\bnever a credential\b/i, instead: 'say what it holds, and stop', on: '2026-11-18', example: 'Your settings, never a credential.' },
    { phrase: /\bon the list you approved\b/i, instead: 'name what changed', on: '2026-11-30', example: "The store now has items that weren't on the list you approved." },
    { phrase: /\bwhat goes in it\b/i, instead: 'a noun, or no heading', on: '2026-11-02', example: 'What goes in it' },
    { phrase: /(\d|\$\{\}) picked\b/i, instead: 'selected', on: '2026-11-02', example: 'Save with 6 picked' },
    { phrase: /\bbrings its\b/i, instead: 'Includes', on: '2026-11-02', example: 'Brings its coupons' },
    { phrase: /\bselect everything\b/i, instead: 'Select All and the thing', on: '2026-11-03', example: 'Select Everything' },
    { phrase: /\bno version is deleted\b/i, instead: 'nothing', on: '2026-11-10', example: 'No version is deleted.' },
    { phrase: /^since this demo's last save$/i, instead: 'a whole sentence, or nothing', on: '2026-11-10', example: "Since this demo's last save" },
];

/** The raw detail: every argument of a `PlainError` after the plain words. */
function isRawDetail(node: ts.Node): boolean {
    const parent = node.parent;
    return ts.isNewExpression(parent) && /PlainError$/.test(parent.expression.getText()) && parent.arguments?.[0] !== node;
}

const SCAN: WordScan = {
    rules: REJECTED.map(({ phrase, instead, on }) => ({
        rule: `${phrase.source} (rejected ${on}; write instead: ${instead})`,
        test: (text) => phrase.test(text),
    })),
    marker: MARKER,
    skip: isRawDetail,
};

const FILES = listFiles(join(ROOT, 'src'));
const JSON_FILES = [
    join(ROOT, 'package.json'),
    ...readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.json') && !file.endsWith('.schema.json'))
        .map((file) => join(ROOT, 'src', file)),
];

/** Every string value in a parsed JSON file. */
function stringsIn(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    return value !== null && typeof value === 'object' ? Object.values(value).flatMap(stringsIn) : [];
}

const brokenIn = (text: string) => SCAN.rules.filter((rule) => rule.test(text)).map((rule) => `${JSON.stringify(text)} has ${rule.rule}`);

describe('SOP: wording the owner rejected stays out', () => {
    it('CONTROL: every row catches its own example', () => {
        const source = parse('planted.tsx', REJECTED.map((row) => `const a = ${JSON.stringify(row.example)};`).join('\n'));

        expect(scanSource(source, 'planted.tsx', SCAN).map((f) => f.line)).toStrictEqual(REJECTED.map((_, i) => i + 1));
    });

    it('CONTROL: catches it on a screen, and passes logs, raw detail and marked lines', () => {
        const source = parse(
            'planted.tsx',
            [
                'const a = <Button>Take Back</Button>;',
                'throw new PlainError(plainLine`Could not take back ${n} products.`, `Could not take back ${id}`);',
                "logger.info('took back 3 products');",
                `// ${MARKER}`,
                "const what = 'Could not take back 41';",
                "const b = 'Could not uninstall 3 products.';",
                'const c = <Text>{count} picked</Text>;',
                'const d = <Text>{count} selected</Text>;',
                "const e = <Text>Could not take{' '}back</Text>;",
            ].join('\n'),
        );

        expect(scanSource(source, 'planted.tsx', SCAN).map((f) => f.line)).toStrictEqual([1, 2, 7, 9]);
    });

    it('finds no rejected phrase in what reaches a screen', () => {
        const { findings, strings } = scanFiles(ROOT, FILES, SCAN);

        // CONTROL: the real tree was read, not an empty list.
        expect(strings).toBeGreaterThan(10_000);
        expect(findings.map((f) => `${f.file}:${f.line} ${JSON.stringify(f.text)} has ${f.rule}`)).toStrictEqual([]);
    });

    it('finds no rejected phrase in the JSON config or package.json', () => {
        const read = JSON_FILES.map((file) => ({ file: relative(ROOT, file), strings: stringsIn(JSON.parse(readFileSync(file, 'utf8'))) }));

        // CONTROL: the settings and config files were read, and a planted value is caught.
        expect(read.flatMap((r) => r.strings).length).toBeGreaterThan(1_000);
        expect(stringsIn({ a: [{ description: 'Save with 6 picked' }] }).flatMap(brokenIn)).toHaveLength(1);
        expect(read.flatMap((r) => r.strings.flatMap(brokenIn).map((found) => `${r.file}: ${found}`))).toStrictEqual([]);
    });
});
