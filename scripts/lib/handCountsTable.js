/**
 * The things the repo can count, for the hand-typed count scan (`handCounts.js`, PL-125): each
 * row names a thing, the nouns a sentence uses for it, and where its true number lives. Split
 * out of handCounts.js so the scanner holds the rules for reading a sentence and this holds the
 * table of what a sentence may count.
 *
 * Plain CommonJS so jest and a `.mjs` can load it. Declarations: `handCounts.d.ts` (re-exported).
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
const dirCount = (root, dir, test) => fs.readdirSync(path.join(root, dir)).filter(test).length;
const jsonLength = (root, file, key) => JSON.parse(read(root, file))[key].length;
/** Files under `dir` matching `pattern`; 0 when git grep finds none (it exits 1 then). */
function grepCount(root, pattern, dir) {
    try {
        // --untracked, as claude-md-handbook-agreement.test.ts does: a seam in a file not yet
        // committed is still real (PL-67).
        const out = execFileSync('git', ['grep', '--untracked', '-l', '-F', pattern, '--', dir], {
            cwd: root,
            encoding: 'utf8',
        });
        return out.split('\n').filter(Boolean).length;
    } catch (error) {
        if (error.status === 1) return 0;
        throw error;
    }
}

/** The tracked jest suites under tests/. */
const testFiles = (root) =>
    execFileSync('git', ['ls-files', '--', 'tests/*.test.ts', 'tests/*.test.tsx'], {
        cwd: root,
        encoding: 'utf8',
    })
        .split('\n')
        .filter(Boolean);

/**
 * The functions that each apply the AI-bundle gate: CLAUDE.md's "Hit every surface" names them,
 * and tests/sop/claude-md-handbook-agreement.test.ts checks it does. One list, read by both.
 */
const AI_BUNDLE_SEAMS = [
    'buildMcpConfig',
    'installAiDefaultsMcpTools',
    'componentInstallationOrchestrator',
    'handleRegenerateAiFiles',
];

/**
 * The things the repo can count, each with the nouns that name it and where the true number lives.
 * `count` is what makes a noun countable: a CONTROL asserts each returns more than zero. `needs` is
 * the paragraph context a broad noun requires; `scopes` limits where a noun this broad is read.
 */
const COUNTABLE_ROWS = [
    {
        thing: 'webview bundles',
        nouns: ['bundles', 'webview entries', 'entries', 'surfaces'],
        // "bundles" alone also names dependency bundles and skill bundles, so it needs webview
        // context; in a stylesheet every bundle is a webview bundle (scanProse adds "stylesheet").
        needs: {
            bundles: /webview|esbuild|webpack|WEBVIEW_ENTRIES|stylesheet/i,
            entries: /webview|bundle|vocabulary|WEBVIEW_ENTRIES/i,
            surfaces: /webview|bundle/i,
        },
        count: (root) =>
            (
                (read(root, 'esbuild.config.js').split('WEBVIEW_ENTRIES = {')[1] ?? '')
                    .split('};')[0]
                    .match(/^\s{4}\w+:/gm) ?? []
            ).length,
    },
    {
        thing: 'MCP tools',
        nouns: ['tools'],
        needs: { tools: /\bMCP\b|surface|descriptor|registered/i },
        count: (root) =>
            Number(/^(\d+) tools,/m.exec(read(root, 'docs/systems/mcp-tools.md'))?.[1] ?? 0),
    },
    {
        thing: 'hook rules',
        nouns: ['hook rules', 'rules'],
        needs: { rules: /hook/i },
        count: (root) => dirCount(root, '.claude/hooks/rules', (f) => f.endsWith('.rule')),
    },
    {
        thing: 'enforcer suites',
        nouns: ['enforcer suites'],
        count: (root) => dirCount(root, 'tests/sop', (f) => f.endsWith('.test.ts')),
    },
    {
        // "Two suites call the real activate()" names test suites of any kind, not only enforcers.
        // Read in code comments too since PL-126: "(5 suites)" headers on shared test setup
        // were the commonest count the scan missed.
        thing: 'test suites',
        nouns: ['suites', 'test suites'],
        count: (root) => testFiles(root).length,
    },
    {
        // A stand-in, as for handler maps: "Coverage: 30 tests" counts the tests of whichever
        // file the sentence is about, so no one number is the truth; this only proves tests exist.
        thing: 'tests',
        nouns: ['tests'],
        count: (root) => testFiles(root).length,
    },
    {
        thing: 'skills',
        nouns: ['skills'],
        count: (root) => dirCount(root, '.claude/skills', () => true),
    },
    {
        thing: 'conventions',
        nouns: ['conventions'],
        count: (root) =>
            Number(
                /\*\*(\d+)\*\* conventions/.exec(
                    read(root, 'docs/development/conventions.md')
                )?.[1] ?? 0
            ),
    },
    {
        thing: 'instruments',
        nouns: ['instruments'],
        count: (root) =>
            (read(root, 'tests/sop/toolingRegistry.ts').match(/^\s+id: '/gm) ?? []).length,
    },
    {
        thing: 'cadences',
        nouns: ['cadences'],
        count: (root) =>
            (
                /export type Cadence =([^;]*);/
                    .exec(read(root, 'tests/sop/toolingRegistry.ts'))?.[1]
                    .match(/'[^']+'/g) ?? []
            ).length,
    },
    {
        thing: 'validators',
        nouns: ['validators'],
        count: (root) =>
            Object.keys(JSON.parse(read(root, 'package.json')).scripts).filter((s) =>
                s.startsWith('validate:')
            ).length,
    },
    {
        thing: 'stacks',
        nouns: ['stacks'],
        count: (root) => jsonLength(root, 'src/features/components/config/stacks.json', 'stacks'),
    },
    {
        thing: 'demo packages',
        nouns: ['demo packages'],
        count: (root) =>
            jsonLength(root, 'src/features/components/config/demo-packages.json', 'packages'),
    },
    {
        thing: 'AI-bundle gate seams',
        nouns: ['seams'],
        // The seams are the functions that apply the gate: each one that exists in src counts.
        count: (root) => AI_BUNDLE_SEAMS.filter((name) => grepCount(root, name, 'src') > 0).length,
    },
    {
        thing: 'feature directories',
        nouns: ['features', 'feature directories'],
        needs: { features: /src\/features|feature (module|director)/i },
        count: (root) => dirCount(root, 'src/features', (f) => !f.includes('.')),
    },
    {
        thing: 'handler maps',
        nouns: ['handlers'],
        scopes: { handlers: ['markdown', 'titles'] },
        // A stand-in: "exactly 15 handlers" counts the keys of whichever map the sentence is about,
        // so no one number is the truth; this only proves handler maps (defineHandlers) exist.
        count: (root) => grepCount(root, 'defineHandlers(', 'src'),
    },
    {
        thing: 'ledgered sites',
        nouns: ['sites'],
        needs: { sites: /ledger/i },
        count: (root) =>
            Object.keys(JSON.parse(read(root, 'tests/sop/own-sentences.ledger.json')).own).length,
    },
];

/** Every countable row, with `count()` bound to `root`. */
function countables(root) {
    return COUNTABLE_ROWS.map((row) => ({ ...row, count: () => row.count(root) }));
}

/**
 * The ledger ceilings a sentence may quote: top-level keys of the tests/sop ledgers and exemption
 * files whose value is a number. Keys holding lists ("entries", "own") name no count of their own.
 */
function ledgerKeys(root) {
    return fs
        .readdirSync(path.join(root, 'tests/sop'))
        .filter((f) => /\.(ledger|exemptions)\.json$/.test(f))
        .flatMap((f) => Object.entries(JSON.parse(read(root, `tests/sop/${f}`))))
        .filter(([key, value]) => !key.startsWith('_') && typeof value === 'number')
        .map(([key]) => key);
}

module.exports = { AI_BUNDLE_SEAMS, COUNTABLE_ROWS, countables, ledgerKeys };
