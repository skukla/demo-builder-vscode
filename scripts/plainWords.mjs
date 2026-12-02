#!/usr/bin/env node
/**
 * The plain-words tool (PL-124, owner decision 7, 2026-11-30: "There should be a tool for
 * managing plain English sentences").
 *
 * One reading of where Demo Builder's failure words stand:
 * - every plain sentence (`plain`, plainLine, `PlainError`, a translator's words) and where it lands;
 * - every own sentence NOT yet plain, from the same scan `tests/sop/own-sentences.test.ts` holds
 *   to its ledger, by kind and area;
 * - rule breaks in plain sentences: a middle dot, a library's or Commerce's own words (status
 *   codes, routes, Node codes, stack words, zod messages), Title Case in a sentence (reported
 *   only), and the same sentence written in two places;
 * - the debt: `notYetPlain` uses, and the ledger's rows by kind.
 *
 * Agents call it as the `plain_words` pipeline tool (run_tool), never by hand: a hook refuses a
 * hand-typed run (`.claude/hooks/rules/22-toolbox-scripts.rule`, reflect proposal R-277).
 *
 * The subcommands and their options are in HELP below, which `plain_words help` (or `--help`)
 * prints with exit 0 (reflect proposal R-282). The jobs beyond `scan` are in
 * `scripts/lib/plainWordsCommands.js` (reflect proposal R-276).
 *
 * The report always exits 0 (2 on a bad argument), so read its output, not its exit code. The
 * enforced half is the jest suite.
 */

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const own = require('./lib/ownSentences.js');
const plainLib = require('./lib/plainSentences.js');
const jobs = require('./lib/plainWordsCommands.js');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KINDS = [
    'ownLiteral',
    'ownTemplateRaw',
    'rethrowRaw',
    'passedOn',
    'customClass',
    'internalInvariant',
];
const LISTS = new Set(['plain', 'own', 'breaks']);

function parseArgs(argv) {
    const args = {
        json: argv.includes('--json'),
        drift: argv.includes('--drift'),
        list: undefined,
        area: undefined,
    };
    const at = (flag) => {
        const i = argv.indexOf(flag);
        return i >= 0 ? argv[i + 1] : undefined;
    };
    args.list = at('--list');
    args.area = at('--area');
    const known = new Set(['--json', '--drift', '--list', '--area', args.list, args.area]);
    const unknown = argv.filter((a) => !known.has(a));
    if (unknown.length || (argv.includes('--list') && !LISTS.has(args.list))) {
        process.stderr.write(
            `plain:words: unknown argument ${unknown[0] ?? args.list}. See plain_words help.\n`
        );
        process.exit(2);
    }
    return args;
}

/** One read of the tree (each file parsed once), the ledger applied. */
function read() {
    const { files, ledger, tree } = jobs.scan(ROOT);
    const sites = tree.sites.map((s) => ({ ...s, kind: own.ledgerKind(ledger, s) }));
    const sentences = tree.parsed.flatMap(({ file, sourceFile }) =>
        plainLib.plainSentencesIn(file, sourceFile)
    );
    const debt = tree.parsed
        .filter(({ file }) => file !== plainLib.DEBT_DEFINED_IN)
        .reduce((sum, { sourceFile }) => sum + plainLib.debtUses(sourceFile.text), 0);
    const drift = own.compareWithLedger(ledger, tree.sites);
    return { files: files.length, sites, sentences, debt, drift, gaps: tree.gaps };
}

const n = (count) => count.toLocaleString('en-US');

function tally(items, keyOf) {
    const out = {};
    for (const item of items) out[keyOf(item)] = (out[keyOf(item)] ?? 0) + 1;
    return out;
}

function summarise(r) {
    const notYet = r.sites.filter((s) => s.kind !== 'internalInvariant');
    const breaks = r.sentences.flatMap((s) =>
        s.breaks.map((b) => ({ ...b, at: `${s.file}:${s.line}`, text: s.text }))
    );
    return {
        scannedFiles: r.files,
        plainSentences: r.sentences.filter((s) => s.maker !== 'plainName').length,
        plainByMaker: tally(r.sentences, (s) => s.maker),
        notYetPlain: notYet.length,
        internalInvariants: r.sites.length - notYet.length,
        byKind: tally(r.sites, (s) => s.kind),
        bySink: tally(r.sites, (s) => s.sink),
        gaps: r.gaps,
        ownBreaks: plainLib.ownRuleBreaks(notYet),
        byArea: Object.fromEntries(
            Object.entries(Object.groupBy(r.sites, (s) => s.area))
                .sort((a, b) => b[1].length - a[1].length)
                .map(([area, at]) => [area, tally(at, (s) => s.kind)])
        ),
        breaks: breaks.filter((b) => b.enforced),
        titleCaseToCheck: breaks.filter((b) => !b.enforced),
        writtenTwice: plainLib.duplicates(r.sentences),
        notYetPlainUses: r.debt,
        ledgerDrift: {
            addUnderOwn: r.drift.unlisted.map((s) => ({ key: s.key, kind: s.kind })),
            wrongKind: r.drift.wrongKind,
            deleteRows: r.drift.stale,
        },
    };
}

const pad = (text, width) => String(text).padEnd(width);

function areaTable(byArea) {
    const short = ['literal', 'withRaw', 'raw', 'passedOn', 'class', 'invariant'];
    const lines = [`  ${pad('area', 22)}${short.map((k) => pad(k, 10)).join('')}total`];
    for (const [area, counts] of Object.entries(byArea)) {
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        lines.push(
            `  ${pad(area, 22)}${KINDS.map((k) => pad(counts[k] ?? 0, 10)).join('')}${total}`
        );
    }
    return lines.join('\n');
}

function driftLine(d) {
    const n = d.addUnderOwn.length + d.wrongKind.length + d.deleteRows.length;
    if (n === 0) return 'Ledger: in step with the code.';
    return `Ledger: out of step (${d.addUnderOwn.length} new, ${d.wrongKind.length} changed kind, ${d.deleteRows.length} gone). See it with scan --drift; write it with ledger-sync.`;
}

function printSummary(s) {
    const makers = Object.entries(s.plainByMaker)
        .filter(([m]) => m !== 'plainName')
        .map(([m, n]) => `${m} ${n}`)
        .join(', ');
    console.log('Plain words in Demo Builder\n');
    console.log(
        `Plain sentences: ${s.plainSentences} (${makers}). Names marked with plainName: ${s.plainByMaker.plainName ?? 0}.`
    );
    const k = (kind) => s.byKind[kind] ?? 0;
    const g = s.gaps;
    const ours = k('ownLiteral') + k('ownTemplateRaw');
    console.log(
        `Our own sentences not yet plain: at least ${n(ours)} ` +
            `(our words only ${n(k('ownLiteral'))}, our words around raw text ${n(k('ownTemplateRaw'))}).`
    );
    console.log(
        `  Beside them, not our sentences: raw text handed on ${n(k('rethrowRaw'))}, ` +
            `words decided elsewhere ${n(k('passedOn'))}, error classes ${k('customClass')}, ` +
            `internal invariants ${s.internalInvariants} (owner decision 3).`
    );
    console.log(
        `  "At least": the scan counts but does not list words in ui/ code (${g.uiWords}), modal ` +
            `questions (${g.modalWarnings}), message fields (${g.messageFields}), failure words handed ` +
            `on through a variable it does not follow (${g.handedOn}) and calls it cannot resolve ` +
            `(${g.callsNotFollowed}).`
    );
    console.log(
        "  This list is slice 2's worklist. Slice 5 is made safe by slice 4 (every failure field " +
            'typed PlainText) and its own enforcer, not by this list.'
    );
    console.log(
        `Own sentences already breaking a rule: ${s.ownBreaks.length} (slice 2's worklist: --list breaks).`
    );
    console.log(
        `Rule breaks in plain sentences: ${s.breaks.length}. Title Case to check: ${s.titleCaseToCheck.length}. Written twice: ${s.writtenTwice.length}.`
    );
    console.log(`notYetPlain uses: ${s.notYetPlainUses}.`);
    console.log(driftLine(s.ledgerDrift));
    console.log(
        '\nAll ledger rows by area, every kind. Our own sentences are the literal (our words only) ' +
            'and withRaw (our words around raw text) columns; raw = raw text handed on:\n' +
            areaTable(s.byArea)
    );
    printBreaks(s);
    console.log('\nMore: --list plain | own | breaks, --area <name>, --drift, --json.');
}

function printBreaks(s) {
    if (s.breaks.length)
        console.log(
            `\nRule breaks:\n${s.breaks.map((b) => `  ${b.at}  ${b.rule}  "${b.text}"`).join('\n')}`
        );
    if (s.writtenTwice.length)
        console.log(
            `\nWritten twice (could be one constant):\n${s.writtenTwice.map((d) => `  "${d.text}" at ${d.at.join(', ')}`).join('\n')}`
        );
}

function printList(r, s, args) {
    if (args.list === 'plain') {
        for (const p of r.sentences)
            console.log(
                `${p.file}:${p.line}  ${p.maker}  ${p.landsIn}${p.inFunction ? ` in ${p.inFunction}` : ''}  "${p.text}"`
            );
    } else if (args.list === 'own') {
        const shown = r.sites.filter(
            (x) => x.kind !== 'internalInvariant' && (!args.area || x.area === args.area)
        );
        for (const x of shown) console.log(`${x.file}:${x.line}  ${x.kind}  ${x.text}`);
        console.log(`${shown.length} site(s)`);
    } else {
        printBreaks(s);
        for (const b of s.titleCaseToCheck)
            console.log(`  ${b.at}  ${b.rule} (reported only)  "${b.text}"`);
        console.log(
            `\nOwn sentences not yet plain that already break a rule (${s.ownBreaks.length}):`
        );
        for (const b of s.ownBreaks)
            console.log(`  ${b.at}  ${b.breaks.map((x) => x.rule).join(', ')}  "${b.words}"`);
    }
}

function printDrift(d) {
    console.log(driftLine(d));
    for (const row of d.addUnderOwn) console.log(`  new: "${row.key}": "${row.kind}"`);
    for (const row of d.wrongKind)
        console.log(`  kind changed: "${row.key}" listed ${row.listed}, now ${row.read}`);
    for (const key of d.deleteRows) console.log(`  gone: "${key}"`);
}

const SUBCOMMANDS = ['scan', ...Object.keys(jobs.COMMANDS)];

const HELP = `plain_words: Demo Builder's failure words (PL-124).

The report (scan, also what no subcommand means):
  scan                          the summary, for a person
  scan --list plain             every plain sentence and where it lands
  scan --list own [--area A]    every own sentence not yet plain
  scan --list breaks            every rule break, with the Title Case ones
  scan --drift                  code and ledger out of step: rows to add or delete
  scan --json                   everything, for an agent

The jobs:
  ledger-sync [--dry-run] [--json]       write the ledger's own map in step with the scan
  gaps [FILE...] [--area A] [--json]     our sentences not yet plain and notYetPlain uses,
                                         file by file; FILE narrows it to those files
  gaps --debt [FILE...] [--area A]       only the notYetPlain uses (raw text reaching a screen)
  split N [--debt] [--area A] [--out DIR] [--json]
                                         that list in N groups sharing no file, each family
                                         (feature, first name word) kept whole
  mark FILE:LINE... [--dry-run]          mark our sentences there plain
  unmark FILE:LINE... [--dry-run]        take the plain mark off there
  help                                   this text

The report exits 0 (2 on a bad argument): read its output, not its exit code.`;

/**
 * Run a job subcommand and return undefined, or return the report's arguments (no subcommand
 * means `scan`). A job never calls process.exit on success: that can drop a large `--json`
 * answer still being written to a pipe.
 */
function runJob(argv) {
    const [name, ...rest] = argv;
    if (['help', '--help', '-h'].includes(name)) {
        console.log(HELP);
        return undefined;
    }
    if (!name || name.startsWith('--') || name === 'scan') return name === 'scan' ? rest : argv;
    const job = jobs.COMMANDS[name];
    try {
        if (!job) throw new jobs.UsageError(`unknown subcommand ${name}.`);
        job(ROOT, rest);
    } catch (error) {
        if (!(error instanceof jobs.UsageError)) throw error;
        process.stderr.write(
            `plain:words: ${error.message} Subcommands: ${SUBCOMMANDS.join(', ')}. See plain_words help.\n`
        );
        process.exitCode = 2;
    }
    return undefined;
}

function report(argv) {
    const args = parseArgs(argv);
    const reading = read();
    const summary = summarise(reading);
    if (args.json) {
        const payload = args.list
            ? { ...summary, sentences: reading.sentences, sites: reading.sites }
            : summary;
        console.log(JSON.stringify(payload, null, 2));
    } else if (args.drift) printDrift(summary.ledgerDrift);
    else if (args.list) printList(reading, summary, args);
    else printSummary(summary);
}

const reportArgs = runJob(process.argv.slice(2));
if (reportArgs) report(reportArgs);
