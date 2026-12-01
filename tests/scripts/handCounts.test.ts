/**
 * The hand-typed count scan (PL-125 step 2): finds a number a person typed that states how many of
 * something the repo has NOW, so a later suite can ban it. Every case below is a real sentence from
 * this repo or the inventory (`.rptc/research/hand-maintained-counts/research.md`), planted both
 * ways: the scan must flag the live counts and must pass history, limits, ids and local facts.
 */

import {
    countables,
    ledgerKeys,
    scanComments,
    scanMarkdown,
    scanRepo,
    scansFor,
    scanTitles,
} from '../../scripts/lib/handCounts';
import { join } from 'path';

const ROOT = join(__dirname, '../..');
const KEYS = ['godFileCandidates', 'godFileCoupled'];

/** The cardinal and noun of each hit, so a case names exactly what it found. */
const found = (hits: ReturnType<typeof scanMarkdown>) => hits.map((h) => `${h.cardinal} ${h.noun}`);

describe('markdown: live counts are flagged', () => {
    it.each([
        ['`WEBVIEW_ENTRIES` is the authoritative list of the nine bundles.', ['nine bundles']],
        [
            '| per-tool-call | 22 hook rules in `.claude/hooks/rules/` | automatic |',
            ['22 hook rules'],
        ],
        ['The surface is 114 tools, each reviewed by hand.', ['114 tools']],
        ['67 sites predate the rule and are ledgered; the list may only shrink.', ['67 sites']],
        [
            'It may only fall — `godFileCandidates` at 68 (the population).',
            ['68 godFileCandidates'],
        ],
        [
            'Every convention this codebase holds itself to — 151 of them, 148 with an enforcer.',
            ['151 of them'],
        ],
        ['The skill ships **15** always-on skills.', ['15 always-on skills']],
        ['The AI-bundle gate has four seams — change all or none.', ['four seams']],
        ['Twenty-two hook rules guard the tools.', ['Twenty-two hook rules']],
    ])('%s', (sentence, expected) => {
        expect(found(scanMarkdown(sentence, { ledgerKeys: KEYS }))).toStrictEqual(expected);
    });

    it('judges each sentence on its own: a dated sentence does not cover the next', () => {
        const text =
            '(31 Project shapes across 30 suites, measured 2026-11-21). ' +
            'HandlerContext is its control — 269 suites share a builder.';
        expect(found(scanMarkdown(text))).toStrictEqual(['269 suites']);
    });

    it('reports the line each hit is on', () => {
        const text = 'Intro line.\n\nThere are eight webview bundles, not one.\n';
        expect(scanMarkdown(text).map((h) => h.line)).toStrictEqual([3]);
    });
});

describe('markdown: history, limits, ids and local facts pass', () => {
    it.each([
        'On 2026-08-24 there were 12 hook rules.',
        'It said 18 while 19 skills existed on disk, found on 2026-08-30.',
        'The table said 18 hook rules and was wrong by one.',
        'Test files past the 750-line CI limit are refused.',
        'It refuses a group over 400 mutants.',
        'This repo is two programs.',
        'Three tiers: unit, contract and live.',
        'See ADR-017 §7 and PL-21.',
        'One hook rule fires once per session.',
        'Two callers pass the same value.',
        'The 640px breakpoint is derived.',
        // Found by running the scan over the real repo (2026-12-01):
        'It also knows the rest of the Group 1 diagnosis tools on the MCP surface.',
        'Every factory receives two dependency bundles, a services one and a callbacks one.',
        'The factory never registered, and 41 of them failed on errors about skills.',
        'A probe returned 52 tools on the MCP surface, then 58.',
        // Found by the second review (2026-12-01):
        'In 2026 skills grew.',
        'The registry holds at least 2 stacks and at most 12 skills.',
        'It shipped two more demo packages in that release.',
    ])('%s', (sentence) => {
        expect(found(scanMarkdown(sentence, { ledgerKeys: KEYS }))).toStrictEqual([]);
    });

    it('lets a dated paragraph opener cover the whole paragraph', () => {
        // The second sentence is present tense, so only the dated opener can make it history.
        const text = 'Measured 2026-09-01: 36 casts were checked.\nThere are 29 skills.';
        expect(found(scanMarkdown(text))).toStrictEqual([]);
        expect(found(scanMarkdown('There are 29 skills.'))).toStrictEqual(['29 skills']);
    });

    it("judges each list item on its own: one bullet's date or past tense covers no other", () => {
        expect(
            found(scanMarkdown('- Old note: this was fixed\n- There are 22 hook rules'))
        ).toStrictEqual(['22 hook rules']);
        expect(
            found(scanMarkdown('- Shipped 2026-11-01\n- There are 22 hook rules'))
        ).toStrictEqual(['22 hook rules']);
        expect(
            found(scanMarkdown('> A quote that was true.\n>\n> There are 22 hook rules.'))
        ).toStrictEqual(['22 hook rules']);
    });

    it('splits sentences across quote lines, as the handbook writes its callouts', () => {
        // The real shape that hid "`godFileCandidates` at 68": a dated sentence ends one quote
        // line and the live one starts the next.
        const callout = [
            '> **Convention.** A file over its limit does not grow.',
            '> Measured 2026-09-10: 67 files over, the worst at 1,156 lines.',
            '> The ratchet pins `godFileCandidates` at 68.',
        ].join('\n');
        expect(found(scanMarkdown(callout, { ledgerKeys: KEYS }))).toStrictEqual([
            '68 godFileCandidates',
        ]);
    });

    it('reads a ledger ceiling quoted beside any cardinal, and only number-valued keys', () => {
        expect(
            found(scanMarkdown('`godFileCoupled` is at 7.', { ledgerKeys: KEYS }))
        ).toStrictEqual(['7 godFileCoupled']);
        expect(
            found(scanMarkdown('`godFileCoupled` sits at seven.', { ledgerKeys: KEYS }))
        ).toStrictEqual(['seven godFileCoupled']);
        // A key that holds a list names no count: "entries" is not a ceiling.
        expect(ledgerKeys(ROOT)).not.toContain('entries');
        expect(
            found(
                scanMarkdown('The `entries` list holds 12 rows.', { ledgerKeys: ledgerKeys(ROOT) })
            )
        ).toStrictEqual([]);
    });

    it('a past marker is vetoed by "now"', () => {
        expect(
            found(scanMarkdown('There were three, and there are now 22 hook rules.'))
        ).toStrictEqual(['22 hook rules']);
    });

    it('skips fenced code and generated spans', () => {
        const text = [
            '```',
            'There are eight bundles.',
            '```',
            '<!-- BEGIN GENERATED -->',
            'There are 22 hook rules.',
            '<!-- END GENERATED -->',
        ].join('\n');
        expect(found(scanMarkdown(text))).toStrictEqual([]);
    });

    it('keeps a generated span blank across a fence inside it, and skips ~~~ fences', () => {
        const generated = [
            '<!-- BEGIN GENERATED -->',
            '```',
            'x',
            '```',
            'There are 22 hook rules.',
            '<!-- END GENERATED -->',
        ].join('\n');
        expect(found(scanMarkdown(generated))).toStrictEqual([]);
        expect(found(scanMarkdown('~~~\nThere are 22 hook rules.\n~~~'))).toStrictEqual([]);
    });

    it('lets a dated opener cover the list items under it', () => {
        expect(
            found(scanMarkdown('Measured 2026-09-01:\n- 36 casts checked\n- There are 29 skills'))
        ).toStrictEqual([]);
    });

    it('but a dated FIRST bullet dates only itself, not the bullets below it', () => {
        expect(
            found(scanMarkdown('- On 2026-11-01 the list changed\n- There are 22 hook rules'))
        ).toStrictEqual(['22 hook rules']);
        expect(
            found(scanMarkdown('- Measured 2026-11-01: fine\n- There are 22 hook rules'))
        ).toStrictEqual(['22 hook rules']);
    });

    it('finds the count a refused number tried to swallow ("Between 3 and 37 skills")', () => {
        expect(found(scanMarkdown('Between 3 and 37 skills ship.'))).toStrictEqual(['37 skills']);
        expect(found(scanMarkdown('Of 5 or 4 stacks, pick one.'))).toStrictEqual(['4 stacks']);
        expect(
            found(scanMarkdown('`godFileCoupled` went from 1 to 7.', { ledgerKeys: KEYS }))
        ).toStrictEqual(['7 godFileCoupled']);
    });

    it('reads a ledger number whole when it crosses the 40-character window', () => {
        const gap = 'x'.repeat(37);
        expect(
            found(scanMarkdown(`\`godFileCandidates\` ${gap} 412 files.`, { ledgerKeys: KEYS }))
        ).toStrictEqual(['412 godFileCandidates']);
        expect(
            found(scanMarkdown(`\`godFileCandidates\` ${gap} 1234 files.`, { ledgerKeys: KEYS }))
        ).toStrictEqual(['1234 godFileCandidates']);
        expect(
            found(scanMarkdown(`\`godFileCandidates\` ${gap}xxxx 412 files.`, { ledgerKeys: KEYS }))
        ).toStrictEqual([]);
    });

    it('reports one number once, however many keys or shapes read it', () => {
        const text = '`godFileCandidates` and `godFileCoupled` sit at 68.';
        expect(found(scanMarkdown(text, { ledgerKeys: KEYS }))).toStrictEqual([
            '68 godFileCandidates',
        ]);
    });

    it('"until" and "used to" do not make a present-tense sentence history', () => {
        expect(found(scanMarkdown('There are 22 hook rules, used to guard tools.'))).toStrictEqual([
            '22 hook rules',
        ]);
        expect(
            found(scanMarkdown('The registry has 22 hook rules until someone adds one.'))
        ).toStrictEqual(['22 hook rules']);
    });

    it('skips a file that says it is generated', () => {
        const text =
            '<!-- Generated by npm run docs:tools — do not hand-edit -->\n\nThere are 189 tools.';
        expect(found(scanMarkdown(text))).toStrictEqual([]);
    });

    it('counts "tools" and "sites" only where the paragraph is about MCP tools or ledgers', () => {
        expect(found(scanMarkdown('Two tools: a hammer and a saw.'))).toStrictEqual([]);
        expect(found(scanMarkdown('The 12 sites on DA.live were copied.'))).toStrictEqual([]);
    });
});

describe('code comments and test titles', () => {
    it('PLANTED: flags a count in a comment, and nothing in the code around it', () => {
        const source = [
            '// The shared UI vocabulary — 19 small families. Seven of the eight entries.',
            "const label = 'There are eight bundles';",
            'expect(list).toHaveLength(22);',
            '/* 22 hook rules guard this. */',
        ].join('\n');
        expect(
            scanComments(source, 'src/x.tsx').map((h) => `${h.line}: ${h.cardinal} ${h.noun}`)
        ).toStrictEqual(['1: eight entries', '4: 22 hook rules']);
    });

    it('PLANTED: flags counts of test suites and tests in a comment (PL-126)', () => {
        const source = [
            ' * Shared setup for the `deployMesh` suite family (5 suites).',
            ' * Coverage: 30 tests across the handlers.',
            ' * 45 test suites mock this specifier.',
        ].join('\n');
        expect(
            scanComments(`/**\n${source}\n */`, 'tests/x.testUtils.ts').map(
                (h) => `${h.line}: ${h.cardinal} ${h.noun}`
            )
        ).toStrictEqual(['2: 5 suites', '3: 30 tests', '4: 45 test suites']);
    });

    it('reads `#` comments in shell and rule files, and block comments in CSS', () => {
        expect(
            found(scanComments('# Guards the 22 hook rules.\necho 22 hook rules', 'a.rule'))
        ).toStrictEqual(['22 hook rules']);
        expect(
            found(scanComments('/* the nine webview bundles */\n.a { width: 9px; }', 'a.css'))
        ).toStrictEqual(['nine webview bundles']);
        // In a stylesheet every "bundle" is a webview bundle, so no other context is needed.
        expect(
            found(scanComments('/* The other five bundles do not carry it. */', 'a.css'))
        ).toStrictEqual(['five bundles']);
    });

    it('PLANTED: flags a count in a test title; a zero or a single one passes', () => {
        const source = [
            "it('should have exactly 15 handlers', () => {});",
            'describe(\'renders the list as "0 tools"\', () => {});',
            "it('has one handler', () => {});",
            "test('should have exactly 4 handlers', () => { expect(x).toHaveLength(15); });",
        ].join('\n');
        expect(
            scanTitles(source, 'tests/x.test.ts').map((h) => `${h.line}: ${h.cardinal} ${h.noun}`)
        ).toStrictEqual(['1: 15 handlers', '4: 4 handlers']);
    });

    it('reads a title written through it.each(...)(...) or it.only', () => {
        const source = [
            "it.each([1])('has 15 handlers', () => {});",
            "it.only('has 12 handlers', () => {});",
        ].join('\n');
        expect(found(scanTitles(source, 'tests/x.test.ts'))).toStrictEqual([
            '15 handlers',
            '12 handlers',
        ]);
    });

    it('reads each title on its own: a describe title does not cover the it under it', () => {
        const source = [
            "describe('when the request failed', () => {",
            "    it('shows 15 handlers', () => {});",
            '});',
        ].join('\n');
        expect(
            scanTitles(source, 'tests/x.test.ts').map((h) => `${h.line}: ${h.cardinal} ${h.noun}`)
        ).toStrictEqual(['2: 15 handlers']);
    });

    it('reads titles through every layer: it.skip.each(...)(...) and describe.each`...`(...)', () => {
        const source = [
            "it.skip.each([1])('has 15 handlers', () => {});",
            'describe.each`a`("has 12 handlers", () => {});',
        ].join('\n');
        expect(found(scanTitles(source, 'tests/x.test.ts'))).toStrictEqual([
            '15 handlers',
            '12 handlers',
        ]);
    });

    it('"N of them" is read in Markdown and titles, not in comments', () => {
        const sentence = 'The wizard has small CSS families, 14 of them, under the hook rules.';
        expect(found(scanMarkdown(sentence))).toStrictEqual(['14 of them']);
        expect(found(scanComments(`// ${sentence}`, 'src/x.ts'))).toStrictEqual([]);
    });
});

describe('the countable things', () => {
    it('CONTROL: every countable row reads a real source of truth that is not empty', () => {
        const empty = countables(ROOT)
            .map((row) => ({ thing: row.thing, count: row.count() }))
            .filter((row) => !(row.count > 0));
        expect(empty).toStrictEqual([]);
    });

    it('reads the ledger keys from the tests/sop ledgers', () => {
        expect(ledgerKeys(ROOT)).toEqual(expect.arrayContaining(['godFileCandidates']));
    });
});

describe('the whole-repo scan', () => {
    it.each([
        ['docs/development/handbook.md', ['markdown']],
        ['.rptc/CLAUDE.md', ['markdown']],
        ['src/core/constants.ts', ['comments']],
        ['src/core/ui/styles/index.css', ['comments']],
        ['.claude/hooks/rules/34-css-baseline.rule', ['comments']],
        ['tests/core/constants.test.ts', ['comments', 'titles']],
    ])('reads %s', (file, scans) => {
        expect(scansFor(file)).toStrictEqual(scans);
    });

    it.each([
        'docs/research/2026-08-01-x.md',
        'CHANGELOG.md',
        '.rptc/plans/x/overview.md',
        'scripts/overnight/BURNDOWN.md',
        'src/features/project-creation/templates/AGENTS.md',
        'tests/scripts/handCounts.test.ts',
        'scripts/lib/handCounts.js',
        'package.json',
    ])('leaves %s out', (file) => {
        expect(scansFor(file)).toStrictEqual([]);
    });

    it('tags each hit with its file and runs every scan a file gets', () => {
        const texts: Record<string, string> = {
            'docs/a.md': 'There are 22 hook rules.',
            'tests/a.test.ts': "// It has 37 skills.\nit('has 15 handlers', () => {});",
            'CHANGELOG.md': 'There are 22 hook rules.',
        };
        const hits = scanRepo(Object.keys(texts), (f) => texts[f]);
        expect(hits.map((h) => `${h.file}: ${h.cardinal} ${h.noun}`)).toStrictEqual([
            'docs/a.md: 22 hook rules',
            'tests/a.test.ts: 37 skills',
            'tests/a.test.ts: 15 handlers',
        ]);
    });
});
