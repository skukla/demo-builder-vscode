/**
 * The subcommands of `scripts/plainWords.mjs` beyond the report (reflect proposal R-276):
 * ledger-sync, gaps, split, mark and unmark. This module reads the tree and writes files; the
 * logic it runs is in `plainWordsWork.js` and `plainWordsMarks.js`, both pure.
 *
 * Every subcommand prints for a person and takes `--json` for an agent where it lists anything.
 * A write prints what it changed; `--dry-run` prints the same and writes nothing.
 */

const fs = require('fs');
const path = require('path');
const own = require('./ownSentences');
const work = require('./plainWordsWork');
const marks = require('./plainWordsMarks');
const plainLib = require('./plainSentences');

const LEDGER_PATH = 'tests/sop/own-sentences.ledger.json';

class UsageError extends Error {}

/** `--flag value` read out of argv, and the words left once every known flag is taken. */
function options(argv, valued = [], bare = []) {
    const out = { rest: [] };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (valued.includes(arg)) {
            if (argv[i + 1] === undefined) throw new UsageError(`${arg} needs a value.`);
            out[arg.slice(2)] = argv[(i += 1)];
        } else if (bare.includes(arg)) out[arg.slice(2)] = true;
        else if (arg.startsWith('--')) throw new UsageError(`unknown option ${arg}.`);
        else out.rest.push(arg);
    }
    return out;
}

/** One read of the tree and the ledger, shared with the report in `plainWords.mjs`. */
function scan(root) {
    const files = own.sourceFiles(root);
    const ledger = JSON.parse(fs.readFileSync(path.join(root, LEDGER_PATH), 'utf8'));
    return { files, ledger, tree: own.scanTree(root, files) };
}

function ledgerSync(root, argv) {
    const opts = options(argv, [], ['--dry-run', '--json']);
    if (opts.rest.length) throw new UsageError(`ledger-sync takes no words (${opts.rest[0]}).`);
    const { ledger, tree } = scan(root);
    const result = work.syncLedger(ledger, tree.sites);
    const changed = result.added.length + result.removed.length + result.rekinded.length;
    if (changed && !opts['dry-run']) {
        fs.writeFileSync(path.join(root, LEDGER_PATH), work.ledgerText(result.ledger));
    }
    if (opts.json) {
        const { ledger: _written, ...report } = result;
        return console.log(JSON.stringify({ ...report, wrote: changed > 0 && !opts['dry-run'] }, null, 2));
    }
    const verb = opts['dry-run'] ? 'Would change' : 'Changed';
    console.log(
        changed
            ? `${verb} ${LEDGER_PATH}: ${result.added.length} added, ${result.removed.length} deleted, ${result.rekinded.length} kind changed.`
            : 'Ledger: already in step with the code. Nothing written.'
    );
    for (const row of result.added) console.log(`  added: "${row.key}": "${row.kind}"`);
    for (const key of result.removed) console.log(`  deleted: "${key}"`);
    for (const row of result.rekinded) console.log(`  kind: "${row.key}" ${row.from} -> ${row.to}`);
    printForAPerson(result.forAPerson);
}

function printForAPerson({ goneInvariants, unreasoned, notAnInvariant }) {
    if (!goneInvariants.length && !unreasoned.length && !notAnInvariant.length) return;
    console.log(
        '\nLeft for a person (internal invariants are pinned in own-sentences.test.ts, so this tool does not change them):'
    );
    for (const key of goneInvariants) console.log(`  invariant gone from the code: "${key}"`);
    for (const key of unreasoned) console.log(`  invariant with no reason: "${key}"`);
    for (const key of notAnInvariant) console.log(`  not a plain Error with our words only: "${key}"`);
}

/**
 * The sources `--debt` lists the `notYetPlain` uses from: every scanned file but the one that
 * defines it. Exported so plain-text-debt.test.ts holds THIS list to its ceiling.
 */
function debtSources(root) {
    return own
        .sourceFiles(root)
        .filter((file) => file !== plainLib.DEBT_DEFINED_IN)
        .map((file) => ({ file, text: fs.readFileSync(path.join(root, file), 'utf8') }));
}

/**
 * The work list: unmarked sentences and `notYetPlain` uses, or with `debt` only the uses. The full
 * list takes its sources from the scan's own parse, so no file is read twice.
 */
function worklist(root, area, debt = false) {
    if (debt) return work.debtByFile(debtSources(root), own.areaOf, area);
    const { ledger, tree } = scan(root);
    const sites = tree.sites.map((s) => ({ ...s, kind: own.ledgerKind(ledger, s) }));
    const listed = work.gapsByFile(sites, tree.gapsByFile, own.areaOf, area);
    const sources = tree.parsed
        .filter(({ file }) => file !== plainLib.DEBT_DEFINED_IN)
        .map(({ file, sourceFile }) => ({ file, text: sourceFile.text }));
    return work.withDebt(listed, work.debtByFile(sources, own.areaOf, area));
}

const GAP_WORDS = {
    uiWords: 'in ui/ code',
    modalWarnings: 'modal questions',
    messageFields: 'message fields',
    handedOn: 'handed on through a variable',
    callsNotFollowed: 'calls not followed',
};

function gapNote(gaps) {
    const parts = Object.entries(gaps ?? {})
        .filter(([, n]) => n)
        .map(([shape, n]) => `${n} ${GAP_WORDS[shape] ?? shape}`);
    return parts.length ? `; counted but not listed: ${parts.join(', ')}` : '';
}

const DEBT_WORDS = { call: 'call', handedOn: 'handed on' };

/** What a file's heading counts. A file listed only for its uses leaves the sentences out. */
function countsText({ sentences, debt = [], gaps }) {
    const parts = [];
    if (sentences.length || !debt.length) parts.push(`${sentences.length} not yet plain`);
    if (debt.length) parts.push(`${debt.length} notYetPlain use(s)`);
    return `${parts.join(', ')}${gapNote(gaps)}`;
}

function entryText(entry) {
    const head = `${entry.file}  (${countsText(entry)})`;
    const rows = entry.sentences.map(
        (s) => `  ${s.line}  ${s.kind}  ${s.sink}  ${s.text.replace(/\s+/g, ' ').slice(0, 160)}`
    );
    const uses = (entry.debt ?? []).map(
        (d) => `  ${d.line}  ${DEBT_WORDS[d.kind]}  ${d.code.slice(0, 160)}`
    );
    return [head, ...rows, ...uses].join('\n');
}

/**
 * `gaps FILE...` (reflect proposal R-282): the list narrowed to those files, so a few files
 * are read without saving the whole list and searching it.
 */
function gaps(root, argv) {
    const opts = options(argv, ['--area'], ['--json', '--debt']);
    const only = new Set(opts.rest.map((given) => repoFile(root, given)));
    // A file the scan never reads would answer "0 not yet plain", which reads as clean.
    const readable = (file) => !(opts.debt && file === plainLib.DEBT_DEFINED_IN);
    const scanned = new Set(only.size ? own.sourceFiles(root).filter(readable) : []);
    const unread = [...only].find((file) => !scanned.has(file));
    if (unread) throw new UsageError(`${unread} is not a file this scan reads.`);
    const elsewhere = opts.area && [...only].find((file) => own.areaOf(file) !== opts.area);
    if (elsewhere) throw new UsageError(`${elsewhere} is not in the area ${opts.area}.`);
    const list = worklist(root, opts.area, opts.debt).filter(
        (entry) => only.size === 0 || only.has(entry.file)
    );
    if (opts.json) return console.log(JSON.stringify(list, null, 2));
    if (opts.debt) {
        printByArea(list);
        const uses = list.reduce((n, e) => n + e.debt.length, 0);
        return console.log(`${list.length} file(s), ${uses} notYetPlain use(s).`);
    }
    for (const entry of list) console.log(`${entryText(entry)}\n`);
    const sentences = list.reduce((n, e) => n + e.sentences.length, 0);
    const debt = list.reduce((n, e) => n + (e.debt?.length ?? 0), 0);
    const files = `${list.length} file(s)`;
    console.log(`${files}, ${sentences} sentence(s) not yet plain, ${debt} notYetPlain use(s).`);
}

/** The debt list under one heading per area (the list arrives sorted by area). */
function printByArea(list) {
    for (const [area, entries] of Object.entries(Object.groupBy(list, (e) => e.area))) {
        const uses = entries.reduce((n, e) => n + e.debt.length, 0);
        console.log(`## ${area} (${entries.length} file(s), ${uses} use(s))\n`);
        for (const entry of entries) console.log(`${entryText(entry)}\n`);
    }
}

function split(root, argv) {
    const opts = options(argv, ['--area', '--out'], ['--json', '--debt']);
    const groups = Number(opts.rest[0]);
    if (opts.rest.length !== 1 || !Number.isInteger(groups) || groups < 1) {
        throw new UsageError('split needs one whole number of groups, 1 or more: split 3.');
    }
    const bins = work.splitWork(worklist(root, opts.area, opts.debt), groups);
    if (opts.out) writeGroups(opts.out, bins);
    if (opts.json) return console.log(JSON.stringify(bins, null, 2));
    const waiting = opts.debt ? 'no notYetPlain use' : 'no sentence and no notYetPlain use';
    if (!bins.length) return console.log(`Nothing to split: ${waiting} is waiting.`);
    bins.forEach((bin, i) => {
        console.log(
            `Group ${i + 1}: ${bin.files.length} file(s), weight ${bin.weight}, ` +
                `families ${bin.families.join(', ')}`
        );
        for (const entry of bin.files) console.log(`  ${entry.file}`);
    });
    if (opts.out) console.log(`Wrote group-1.md to group-${bins.length}.md in ${opts.out}.`);
    console.log(
        'The groups share no file, and a family (feature and first name word) stays in one ' +
            'group. Helpers leave the ledger alone; run ledger-sync once they are done.'
    );
}

/** One `group-N.md` per group, after removing every group file an earlier split left there. */
function writeGroups(dir, bins) {
    fs.mkdirSync(dir, { recursive: true });
    for (const name of fs.readdirSync(dir)) {
        if (/^group-\d+\.md$/.test(name)) fs.rmSync(path.join(dir, name));
    }
    bins.forEach((bin, i) => {
        const text = bin.files.map(entryText).join('\n\n');
        fs.writeFileSync(path.join(dir, `group-${i + 1}.md`), `${text}\n`);
    });
}

/** A file as the scan names it: repo-relative, forward slashes (`./src/x.ts` is `src/x.ts`). */
function repoFile(root, given) {
    const file = path.relative(root, path.resolve(root, given)).split(path.sep).join('/');
    if (!fs.existsSync(path.join(root, file))) throw new UsageError(`${given} does not exist.`);
    if (fs.statSync(path.join(root, file)).isDirectory()) {
        throw new UsageError(`${given} is a folder: name files, or use --area.`);
    }
    return file;
}

/** `FILE:LINE` spots grouped by file. */
function spotsByFile(root, spots, verb) {
    if (!spots.length) throw new UsageError(`${verb} needs one or more FILE:LINE spots.`);
    const byFile = new Map();
    for (const spot of spots) {
        const m = /^(.+):(\d+)$/.exec(spot);
        if (!m) throw new UsageError(`${spot} is not FILE:LINE.`);
        const file = repoFile(root, m[1]);
        byFile.set(file, [...(byFile.get(file) ?? []), Number(m[2])]);
    }
    return byFile;
}

function report(file, done, refused, dryRun, changed) {
    for (const d of done) console.log(`  ${file}:${d.line}  ${d.text.replace(/\s+/g, ' ').slice(0, 140)}`);
    for (const d of done.filter((x) => x.wrappedAsNames?.length)) {
        console.log(`    check these are names: ${d.wrappedAsNames.join(', ')}`);
    }
    for (const r of refused) console.log(`  REFUSED ${file}:${r.line}  ${r.why}`);
    if (changed) console.log(dryRun ? `  (dry run: ${file} not written)` : `  wrote ${file}`);
}

function editFiles(root, argv, verb, run) {
    const opts = options(argv, [], ['--dry-run']);
    const byFile = spotsByFile(root, opts.rest, verb);
    let refusedCount = 0;
    for (const [file, lines] of byFile) {
        const before = fs.readFileSync(path.join(root, file), 'utf8');
        const result = run(file, before, lines);
        const changed = result.source !== before;
        if (changed && !opts['dry-run']) fs.writeFileSync(path.join(root, file), result.source);
        report(file, result.done, result.refused, opts['dry-run'], changed);
        refusedCount += result.refused.length;
    }
    console.log(
        `\n${refusedCount ? `${refusedCount} spot(s) refused. ` : ''}Next: plain_words ledger-sync, then the compiler and eslint on the files above.`
    );
}

function mark(root, argv) {
    const { ledger, tree } = scan(root);
    // The ledger's kind, so a site kept as an internal invariant is refused, not marked.
    const sites = tree.sites.map((s) => ({ ...s, kind: own.ledgerKind(ledger, s) }));
    editFiles(root, argv, 'mark', (file, source, lines) => {
        const r = marks.markSource(file, source, sites, lines);
        return { source: r.source, done: r.marked, refused: r.refused };
    });
}

function unmark(root, argv) {
    editFiles(root, argv, 'unmark', (file, source, lines) => {
        const r = marks.unmarkSource(file, source, lines);
        return { source: r.source, done: r.unmarked, refused: r.refused };
    });
}

const COMMANDS = { 'ledger-sync': ledgerSync, gaps, split, mark, unmark };

module.exports = { COMMANDS, UsageError, LEDGER_PATH, scan, debtSources };
