/**
 * The worklist jobs of the `plain_words` tool (reflect proposal R-276): bring the ledger in step
 * with the scan, list what is not yet plain file by file, and split that list for helpers working
 * side by side. Each was a throwaway script before, and the counts those scripts got wrong are why
 * this module exists.
 *
 * Pure functions over a scan (`ownSentences.scanTree`) and the ledger; `scripts/plainWords.mjs`
 * reads and writes the files. Plain CommonJS, like `ownSentences.js`, so jest and the `.mjs` can
 * both load it. Declarations: `plainWordsWork.d.ts`.
 */

const { compareWithLedger } = require('./ownSentences');
const { debtSites } = require('./plainSentences');

/**
 * What counts as not yet plain: the same three kinds `own-sentences.test.ts` holds each area's
 * ceiling to, so `gaps --area X` and that ceiling count the same thing. `mark` handles only
 * `ownLiteral`; it refuses the other two with the reason.
 */
const UNMARKED = new Set(['ownLiteral', 'ownTemplateRaw', 'customClass']);

const fileOfKey = (key) => key.slice(0, key.indexOf(' | '));

/**
 * `own` with each new row placed after the last row of the same file, so the ledger stays
 * grouped by file; a file with no rows yet goes at the end.
 */
function withRowsAdded(own, added) {
    const entries = Object.entries(own);
    for (const site of added) {
        const file = fileOfKey(site.key);
        const last = entries.map(([key]) => fileOfKey(key)).lastIndexOf(file);
        const at = last >= 0 ? last + 1 : entries.length;
        entries.splice(at, 0, [site.key, site.kind]);
    }
    return Object.fromEntries(entries);
}

/**
 * The ledger with its `own` map in step with the sites, in both directions: a new site is added
 * (beside its file's other rows), a gone row deleted, a changed kind updated. Every other section
 * stays as it was. `internalInvariants` is never changed here: its keys are pinned by
 * `own-sentences.test.ts`, so a gone or wrong invariant is returned for a person to settle.
 */
function syncLedger(ledger, sites) {
    const drift = compareWithLedger(ledger, sites);
    const listed = ledger.own ?? {};
    const gone = new Set(drift.stale);
    const kindOf = new Map(drift.wrongKind.map((row) => [row.key, row.read]));
    const kept = {};
    for (const [key, kind] of Object.entries(listed)) {
        if (!gone.has(key)) kept[key] = kindOf.get(key) ?? kind;
    }
    const invariants = ledger.internalInvariants ?? {};
    return {
        ledger: { ...ledger, own: withRowsAdded(kept, drift.unlisted) },
        added: drift.unlisted.map((s) => ({ key: s.key, kind: s.kind })),
        removed: drift.stale.filter((key) => key in listed),
        rekinded: drift.wrongKind.map((r) => ({ key: r.key, from: r.listed, to: r.read })),
        forAPerson: {
            goneInvariants: drift.stale.filter((key) => key in invariants),
            unreasoned: drift.unreasoned,
            notAnInvariant: drift.notAnInvariant,
        },
    };
}

/** The ledger as written to disk: four-space JSON and a final newline, as the file is kept. */
function ledgerText(ledger) {
    return `${JSON.stringify(ledger, null, 4)}\n`;
}

/**
 * Sentences not yet plain (the kinds in UNMARKED), file by file, with what the scan counts but cannot list in each
 * file. `sites` carry the ledger's kind already, so an internal invariant is not on the list. A
 * file with only counted gaps is listed too: its sentences exist, the scan cannot point at them.
 */
function gapsByFile(sites, fileGaps = {}, areaOf = () => '', area = undefined) {
    const wanted = (file) => !area || areaOf(file) === area;
    const byFile = new Map();
    const entry = (file) => {
        if (!byFile.has(file)) byFile.set(file, { file, sentences: [] });
        return byFile.get(file);
    };
    for (const site of sites) {
        if (UNMARKED.has(site.kind) && wanted(site.file)) entry(site.file).sentences.push(site);
    }
    for (const [file, gaps] of Object.entries(fileGaps)) {
        if (wanted(file)) entry(file).gaps = gaps;
    }
    return [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * The `notYetPlain` uses, file by file (`gaps --debt`): places that still hand raw text to a
 * screen. `sources` are `{ file, text }`; each use comes from `debtSites`, the counter the debt
 * ceiling in `plain-text-debt.test.ts` uses, so the listing and the ceiling cannot disagree. A
 * file with no use is left out. Sorted by area (each entry carries it), then by file.
 */
function debtByFile(sources, areaOf = () => '', area = undefined) {
    return sources
        .filter(({ file }) => !area || areaOf(file) === area)
        .map(({ file, text }) => {
            const lines = text.split('\n');
            const debt = debtSites(text).map((site) => ({
                ...site,
                code: lines[site.line - 1].trim(),
            }));
            return { file, area: areaOf(file), sentences: [], debt };
        })
        .filter((entry) => entry.debt.length > 0)
        .sort((a, b) => a.area.localeCompare(b.area) || a.file.localeCompare(b.file));
}

/**
 * The worklist with each file's `notYetPlain` uses added (`uses` is `debtByFile`'s list). They are
 * most of the work left, and invisible to the own-sentences scan, which reads only sentences that
 * were never marked. A file with uses and no listed sentence joins the list.
 */
function withDebt(worklist, uses) {
    const byFile = new Map(worklist.map((entry) => [entry.file, entry]));
    for (const { file, debt } of uses) {
        byFile.set(file, { ...(byFile.get(file) ?? { file, sentences: [] }), debt });
    }
    return [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * How much work a file is: its listed sentences, its `notYetPlain` uses, and one for each shape
 * the scan only counts. So `split` balances by work, not by files.
 */
function weightOf(entry) {
    const counted = Object.values(entry.gaps ?? {}).reduce((sum, n) => sum + n, 0);
    return entry.sentences.length + (entry.debt?.length ?? 0) + counted;
}

/**
 * The family a file belongs to: its feature and the first word of its name, so `erpAddHandler.ts`,
 * `erpCall.ts` and `useErpAssignOptions.ts` are one family (`dashboard:erp`). A hook's `use` is
 * skipped. Files of one family usually share builders, so one helper should change them all.
 */
function familyOf(file) {
    const parts = file.split('/');
    const feature = parts[1] === 'features' ? parts[2] : parts.slice(0, -1).join('/');
    // An `index` file names nothing: its folder is its family.
    const base = parts[parts.length - 1].replace(/\.\w+$/u, '');
    const name = base === 'index' && parts.length > 1 ? parts[parts.length - 2] : base;
    // A run of capitals is one word: `APIHandler` starts with `API`.
    const words = name.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/gu) ?? [''];
    const first = words[0] === 'use' && words.length > 1 ? words[1] : words[0];
    return `${feature}:${first.toLowerCase()}`;
}

/** The worklist as families, each with its files and its total weight. */
function familiesOf(worklist) {
    const byFamily = new Map();
    for (const entry of worklist) {
        const name = familyOf(entry.file);
        if (!byFamily.has(name)) byFamily.set(name, { name, weight: 0, files: [] });
        const family = byFamily.get(name);
        family.files.push(entry);
        family.weight += weightOf(entry);
    }
    return [...byFamily.values()];
}

/**
 * The worklist split into `groups` sets of files that share no file, balanced by work, with each
 * family (`familyOf`) kept whole in one group: heaviest family first, each into the lightest group
 * so far. A family heavier than a fair share still stays whole. Never an empty group: with fewer
 * families than groups, there are as many groups as families.
 */
function splitWork(worklist, groups) {
    if (!Number.isInteger(groups) || groups < 1) {
        throw new RangeError('split needs a whole number of groups, 1 or more.');
    }
    const families = familiesOf(worklist);
    const bins = Array.from({ length: Math.min(groups, families.length) }, () => ({
        weight: 0,
        families: [],
        files: [],
    }));
    const heaviestFirst = families.sort(
        (a, b) => b.weight - a.weight || a.name.localeCompare(b.name)
    );
    for (const family of heaviestFirst) {
        const lightest = bins.reduce((min, bin) => (bin.weight < min.weight ? bin : min));
        lightest.families.push(family.name);
        lightest.files.push(...family.files);
        lightest.weight += family.weight;
    }
    for (const bin of bins) {
        bin.files.sort((a, b) => a.file.localeCompare(b.file));
        bin.families.sort();
    }
    return bins;
}

module.exports = {
    syncLedger,
    ledgerText,
    gapsByFile,
    debtByFile,
    withDebt,
    familyOf,
    splitWork,
    weightOf,
    UNMARKED,
};
