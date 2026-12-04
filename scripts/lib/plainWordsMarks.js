/**
 * `plain_words mark` and `unmark` (reflect proposal R-276): mark our own sentences plain where
 * they are written, or take the mark off one that turned out to be agent-only words.
 *
 * Marking works from the SCAN, not from the line's text: a site from `ownSentences.scanTree`
 * carries `wordsAt`, the exact expression its words are read from, so only those words are
 * wrapped and a button label or a log string on the same line is left alone. Only a site the
 * scan reads as `ownLiteral` (our words only) is marked; anything else is refused with the reason,
 * because wrapping raw text in `plain()` would hide it from the very check this work is for.
 *
 *   'No site.'               becomes  plain('No site.')
 *   `No site ${name}.`       becomes  plainLine`No site ${plainName(name)}.`
 *
 * Each `${…}` wrapped in plainName is listed in the result so a person can confirm it is a name;
 * the compiler catches one that is not text. Unmark is the reverse, read off the code. Both keep
 * the plainText import in step: add the names marking needs, drop the ones unmarking frees.
 *
 * Pure functions from a source to a source. Declarations: `plainWordsMarks.d.ts`.
 */

const ts = require('typescript');
const { parse } = require('./ownSentenceProgram');
const words = require('./ownSentenceWords');

const PLAIN_MODULE = '@/core/utils/plainText';
const PLAIN_FILE = 'src/core/utils/plainText.ts';
const MARKERS = ['plain', 'plainLine', 'plainName'];

const REFUSALS = {
    ownTemplateRaw:
        'our words around raw text: write the sentence by hand and keep the raw text out of it',
    rethrowRaw: 'raw text handed on: there are no words of ours here to mark',
    passedOn: 'the words are decided elsewhere: mark them where they are written',
    customClass: 'an error class, not a sentence',
    internalInvariant:
        'the ledger keeps it as an internal invariant (a programmer error no person sees): leave it as it is',
};

const lineOf = (sourceFile, pos) => sourceFile.getLineAndCharacterOfPosition(pos).line + 1;

/** The node spanning exactly [start, end), or undefined. */
function nodeAt(sourceFile, start, end) {
    let found;
    const visit = (node) => {
        if (found || node.getStart(sourceFile) > start || node.getEnd() < end) return;
        if (node.getStart(sourceFile) === start && node.getEnd() === end) found = node;
        else ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
}

/** Text insertions applied from the end backwards, so earlier offsets stay true. */
function applyEdits(source, edits) {
    return [...edits]
        .sort((a, b) => b.start - a.start || b.end - a.end)
        .reduce((text, e) => text.slice(0, e.start) + e.text + text.slice(e.end), source);
}

const insert = (at, text) => ({ start: at, end: at, text });

const isEmptyValue = (node) =>
    node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === 'undefined');

/** The edits that mark one leaf, or a refusal reason when it cannot be marked here. */
function leafEdits(leaf, sourceFile, names) {
    // `cond ? 'Upload failed.' : undefined`: the empty branch writes no words, as the scan reads it.
    if (words.isPlainMaker(leaf) || isEmptyValue(leaf)) return { edits: [] };
    if (words.isWordsLiteral(leaf)) {
        names.add('plain');
        return {
            edits: [insert(leaf.getStart(sourceFile), 'plain('), insert(leaf.getEnd(), ')')],
        };
    }
    if (ts.isTemplateExpression(leaf)) {
        names.add('plainLine');
        const edits = [insert(leaf.getStart(sourceFile), 'plainLine')];
        const wrapped = [];
        for (const span of leaf.templateSpans) {
            const e = span.expression;
            if (words.isPlainMaker(e) || ts.isNumericLiteral(e)) continue;
            names.add('plainName');
            wrapped.push(e.getText(sourceFile));
            edits.push(insert(e.getStart(sourceFile), 'plainName('), insert(e.getEnd(), ')'));
        }
        return { edits, wrapped };
    }
    const why = ts.isBinaryExpression(leaf)
        ? 'built with +: rewrite it as one template, then mark it'
        : `part of it is not written here (${leaf.getText(sourceFile).slice(0, 60)}): mark it where it is written`;
    return { why };
}

/** Mark one ownLiteral site: its edits, or the reason it cannot be marked. */
function siteEdits(site, sourceFile, names) {
    const expr = site.wordsAt && nodeAt(sourceFile, site.wordsAt.start, site.wordsAt.end);
    if (!expr) return { why: 'its words could not be found again: run the scan and try again' };
    const local = new Set();
    const edits = [];
    const wrapped = [];
    for (const leaf of words.valueLeaves(expr)) {
        const done = leafEdits(leaf, sourceFile, local);
        if (done.why) return { why: done.why };
        edits.push(...done.edits);
        wrapped.push(...(done.wrapped ?? []));
    }
    if (!edits.length) return { why: 'already marked plain' };
    for (const name of local) names.add(name);
    return { edits, wrapped };
}

function plainImportOf(sourceFile) {
    return sourceFile.statements.find(
        (s) =>
            ts.isImportDeclaration(s) &&
            !s.importClause?.isTypeOnly &&
            /(^|\/)plainText$/.test(s.moduleSpecifier.text) &&
            s.importClause?.namedBindings &&
            ts.isNamedImports(s.importClause.namedBindings)
    );
}

/** The source with `names` imported from plainText, added to its import when it has one. */
function withImports(file, source, names) {
    if (!names.size || file === PLAIN_FILE) return source;
    const sourceFile = parse(file, source);
    const found = plainImportOf(sourceFile);
    if (found) {
        const bindings = found.importClause.namedBindings;
        const have = new Set(bindings.elements.map((e) => e.name.text));
        const missing = [...names].filter((n) => !have.has(n)).sort();
        if (!missing.length) return source;
        const all = [...bindings.elements.map((e) => e.getText(sourceFile)), ...missing];
        return applyEdits(source, [
            { start: bindings.getStart(sourceFile), end: bindings.getEnd(), text: `{ ${all.join(', ')} }` },
        ]);
    }
    const imports = sourceFile.statements.filter(ts.isImportDeclaration);
    const at = imports.length ? imports[imports.length - 1].getEnd() : 0;
    const line = `import { ${[...names].sort().join(', ')} } from '${PLAIN_MODULE}';`;
    return applyEdits(source, [insert(at, imports.length ? `\n${line}` : `${line}\n`)]);
}

/**
 * Mark the sites on the given lines. `sites` are the scan's sites for THIS source (their
 * `wordsAt` offsets must match it). Returns the new source, what was marked and what was refused.
 */
function markSource(file, source, sites, lines) {
    const sourceFile = parse(file, source);
    const names = new Set();
    const edits = [];
    const marked = [];
    const refused = [];
    for (const line of lines) {
        const here = sites.filter((s) => s.file === file && s.line === line);
        if (!here.length) refused.push({ line, why: 'no own sentence the scan reads starts on this line' });
        for (const site of here) {
            const done =
                site.kind === 'ownLiteral'
                    ? siteEdits(site, sourceFile, names)
                    : { why: REFUSALS[site.kind] ?? `a ${site.kind} site` };
            if (done.why) refused.push({ line, why: done.why, text: site.text });
            else {
                edits.push(...done.edits);
                marked.push({ line, text: site.text, wrappedAsNames: done.wrapped });
            }
        }
    }
    const unique = [...new Map(edits.map((e) => [`${e.start}:${e.text}`, e])).values()];
    return { source: withImports(file, applyEdits(source, unique), names), marked, refused };
}

/** `plain('…')` with one literal, or plainLine`…`: a mark unmark can take off. */
function isRemovableMark(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const [arg, ...rest] = node.arguments;
        return node.expression.text === 'plain' && arg && !rest.length && words.isWordsLiteral(arg);
    }
    return ts.isTaggedTemplateExpression(node) && ts.isIdentifier(node.tag) && node.tag.text === 'plainLine';
}

/** The words a mark wraps, with each `${plainName(x)}` inside it back to `${x}`. */
function unmarkedText(node, sourceFile) {
    if (ts.isCallExpression(node)) return node.arguments[0].getText(sourceFile);
    const template = node.template;
    const base = template.getStart(sourceFile);
    const inner = ts.isTemplateExpression(template)
        ? template.templateSpans
              .map((span) => span.expression)
              .filter((e) => ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'plainName' && e.arguments.length === 1)
              .map((e) => ({
                  start: e.getStart(sourceFile) - base,
                  end: e.getEnd() - base,
                  text: e.arguments[0].getText(sourceFile),
              }))
        : [];
    return applyEdits(template.getText(sourceFile), inner);
}

/** The node shapes a site is read off (`ownSentences.siteOf`): its line is the site's line. */
const SITE_SHAPED = [
    ts.isNewExpression,
    ts.isCallExpression,
    ts.isReturnStatement,
    ts.isPropertyAssignment,
    ts.isVariableDeclaration,
    ts.isBinaryExpression,
    ts.isArrowFunction,
];

/**
 * The lines a mark answers to: its own, and the line of the nearest site-shaped node around it.
 * So `unmark FILE:LINE` takes the same line `mark` and `gaps` print, even when the call starts a
 * line above its words.
 */
function linesOfMark(node, sourceFile) {
    const lines = new Set([lineOf(sourceFile, node.getStart(sourceFile))]);
    for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
        if (SITE_SHAPED.some((is) => is(at))) {
            lines.add(lineOf(sourceFile, at.getStart(sourceFile)));
            break;
        }
    }
    return lines;
}

/** Marks answering to `line`, leaving out any inside another one found. */
function marksOn(sourceFile, line) {
    const found = [];
    const visit = (node) => {
        if (isRemovableMark(node) && linesOfMark(node, sourceFile).has(line)) {
            found.push(node);
            return;
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
}

/** Uses of `name` outside import declarations. */
function usesOf(sourceFile, name) {
    let count = 0;
    const visit = (node) => {
        if (ts.isImportDeclaration(node)) return;
        if (ts.isIdentifier(node) && node.text === name) count += 1;
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return count;
}

/** The source with plainText import names nothing uses any more taken out. */
function withoutUnused(file, source) {
    const sourceFile = parse(file, source);
    const found = plainImportOf(sourceFile);
    if (!found) return source;
    const elements = found.importClause.namedBindings.elements;
    const kept = elements.filter((e) => !MARKERS.includes(e.name.text) || usesOf(sourceFile, e.name.text) > 0);
    if (kept.length === elements.length) return source;
    if (!kept.length && !found.importClause.name) {
        const end = source[found.getEnd()] === '\n' ? found.getEnd() + 1 : found.getEnd();
        return applyEdits(source, [{ start: found.getStart(sourceFile), end, text: '' }]);
    }
    const bindings = found.importClause.namedBindings;
    const text = `{ ${kept.map((e) => e.getText(sourceFile)).join(', ')} }`;
    return applyEdits(source, [{ start: bindings.getStart(sourceFile), end: bindings.getEnd(), text }]);
}

/** Take the plain marks off the given lines. */
function unmarkSource(file, source, lines) {
    const sourceFile = parse(file, source);
    const edits = [];
    const unmarked = [];
    const refused = [];
    for (const line of lines) {
        const marks = marksOn(sourceFile, line);
        if (!marks.length) refused.push({ line, why: 'nothing marked plain starts on this line' });
        for (const node of marks) {
            const text = unmarkedText(node, sourceFile);
            edits.push({ start: node.getStart(sourceFile), end: node.getEnd(), text });
            unmarked.push({ line, text });
        }
    }
    return { source: withoutUnused(file, applyEdits(source, edits)), unmarked, refused };
}

module.exports = { markSource, unmarkSource };
