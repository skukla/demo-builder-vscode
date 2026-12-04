/**
 * Where Demo Builder writes its own failure sentence (PL-124 slice 1).
 *
 * WHAT THIS IS FOR. The list is slice 2's worklist: the sentences to mark plain, area by area. It is
 * NOT what keeps slice 5 safe. A static read always has gaps; the guarantee is slice 4 (every field
 * a failure is drawn from typed `PlainText`, so the compiler sees every flow) and slice 5's
 * two-way enforcer. So every shape this read knows it misses is COUNTED (`ownSentenceGaps.js`),
 * and nothing is silent.
 *
 * Read with the TypeScript parser, not a regex, so a `throw` over several lines counts. Shared by
 * `tests/sop/own-sentences.test.ts` (which holds the ledger to the tree) and `scripts/plainWords.mjs`.
 *
 * A SITE (its `sink`) is one of, outside `ui/` unless it says otherwise:
 * - `thrown`: an Error built with words, anywhere, kinded by its constructor's message argument.
 *   `PlainError` and classes built on it are not sites: their words are already plain.
 * - `errorField` / `reasonField`: an `error` or `reason` field, or `const error` / `const reason`,
 *   given words. `reason` is where a skipped or stopped run explains itself, and it reaches a screen
 *   as often as `error` does (`projectDatapackInstall.ts`).
 * - `assignment`: `x.error = …`, `x.reason = …`, `error = …`.
 * - `failureList`: `x.errors.push('…')`, `warnings.push('…')`.
 * - `errorNotification` / `warningNotification`: the words given to `showErrorMessage`, and to
 *   `showWarningMessage` unless it is `{ modal: true }` (a question asked before work starts).
 * - `helperArgument`: words passed to a failure helper whose parameter becomes a failure's words
 *   (`refuse('…')`), calls resolved through imports. A parameter that reaches a pop-up counts, so
 *   `this.showError('…')` in a command is a row: `this.` is resolved through the class's `extends`
 *   chain to `BaseCommand.showError` (`src/core/base/baseCommand.ts`). A pop-up handed a variable
 *   or a call it cannot follow is a counted gap.
 * - `returnedWords`: a `return` in a function whose RESULT becomes a failure's words
 *   (`error: clearRefusal(state)`): its literals are our sentences.
 * - `rawReturn`: any other function returning a caught error's words as is (`return
 *   errorText(error)`), which its caller stores as a reason. Raw-text helpers are not sites.
 * - `class`: a custom error class.
 * A name is followed to a `const` in the same function or file (`const why = '…'; error: why`); a
 * constant from elsewhere counts as `passedOn`. Handing on a `const error` / `const reason`
 * (`error: reason`) is never a second row: given words, the const is the site; given none
 * (`const reason = result.why`), what it holds is counted as a gap where it is handed on, like any
 * other value followed through a const. Anything else handed on writes no words
 * there and is counted as a gap, not a site; so are a wording function's returns that hand words on
 * (`return outcome.why`). Nothing inside a log call is a site.
 *
 * KINDS: `ownLiteral` (our words only), `ownTemplateRaw` (our words around raw text), `rethrowRaw`
 * (raw text handed on), `passedOn` (words decided elsewhere), `customClass`. The sixth,
 * `internalInvariant`, is a ledger section (owner decision 3), never read off the code.
 *
 * Plain CommonJS, like `pipelineLast.js`, so a jest suite and a `.mjs` script can both load it
 * without a build. Declarations: `ownSentences.d.ts`.
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const words = require('./ownSentenceWords');
const program = require('./ownSentenceProgram');
const { gapsIn, emptyGaps } = require('./ownSentenceGaps');

const { parse, isInLogCall, isModal, calleeName, fieldName, enclosingFunctionName } = program;
const KEY_TEXT_MAX = 200;
// Maps, not object literals: a field named `toString` must not find Object.prototype's.
const FIELD_SINKS = new Map([
    ['error', 'errorField'],
    ['reason', 'reasonField'],
]);
const NOTIFICATIONS = new Map([
    ['showErrorMessage', 'errorNotification'],
    ['showWarningMessage', 'warningNotification'],
    // The plain-words door VS Code's pop-ups go through (`core/vscode/plainNotice.ts`).
    ['showPlainError', 'errorNotification'],
    ['showPlainWarning', 'warningNotification'],
]);

/** `src/features/eds/…` → `eds`; `src/core/validation/…` → `core/validation`; else the top folder. */
function areaOf(file) {
    const parts = file.split('/');
    if (parts[1] === 'features') return parts[2];
    if (parts[1] === 'core') return parts.length > 3 ? `core/${parts[2]}` : 'core';
    return parts.length > 2 ? parts[1] : parts[1].replace(/\.tsx?$/, '');
}

const isUi = (file) => /\/ui\//.test(file);

/**
 * `const reason = '…'` is a site already, so `error: reason` handed on in the same scope is not a
 * second one: the words are counted once, where they are written.
 */
function isSiteConst(expr) {
    const at = words.unwrap(expr);
    const init = ts.isIdentifier(at) ? words.constInitializer(at) : undefined;
    const decl = init && init.parent;
    return Boolean(decl) && ts.isVariableDeclaration(decl) && FIELD_SINKS.has(fieldName(decl));
}

/** A site with words read from `expr`, or undefined when `expr` writes none. */
function wordsSite(expr, sink, facts, passOn = words.AT_A_FIELD) {
    if (!expr || isSiteConst(expr)) return undefined;
    const kind = words.wordsKind(expr, passOn, facts.rawCalls);
    // `wordsAt`: where the words expression sits, so `plainWordsMarks.js` can wrap exactly it.
    const wordsAt = { start: expr.getStart(), end: expr.getEnd() };
    return kind && { kind, sink, words: words.fixedWords(expr), wordsAt };
}

function errorSite(node, facts) {
    const { classes } = facts;
    const name = calleeName(node);
    if (!classes.errors.has(name) && !/Error$/.test(name)) return undefined;
    if (classes.plain.has(name)) return undefined;
    const at = classes.messageIndex(name);
    return wordsSite((node.arguments ?? [])[at >= 0 ? at : 0], 'thrown', facts, words.AT_AN_ERROR);
}

function listName(expr) {
    if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
    return ts.isIdentifier(expr) ? expr.text : '';
}

function callSite(node, file, facts) {
    const name = calleeName(node);
    const callee = node.expression;
    if ((ts.isPropertyAccessExpression(callee) || ts.isIdentifier(callee)) && NOTIFICATIONS.has(name)) {
        if (isModal(node)) return undefined;
        return wordsSite(node.arguments[0], NOTIFICATIONS.get(name), facts);
    }
    if (program.isFailureListPush(node)) return wordsSite(node.arguments[0], 'failureList', facts);
    const at = facts.helpers.get(facts.resolve(file, node));
    if (!at || isInLogCall(node)) return undefined;
    return [...at]
        .map((i) => wordsSite(node.arguments[i], 'helperArgument', facts))
        .filter(Boolean)
        .reduce((a, b) => (a && words.worst(a.kind, b.kind) === a.kind ? a : b), undefined);
}

/**
 * `return errorText(error)` outside a wording function: every value it can return is text, and one
 * is a caught error's own words read as is.
 */
function rawReturnSite(expr, facts) {
    if (facts.rawCalls.has(enclosingFunctionName(expr))) return undefined;
    const raw = (l) => words.isRawRead(l, facts.rawCalls);
    const leaves = words.valueLeaves(expr);
    const texty = (l) =>
        raw(l) || words.isWordsLiteral(l) || ts.isTemplateExpression(l) || ts.isIdentifier(l);
    if (!leaves.some(raw) || !leaves.every(texty)) return undefined;
    return { kind: 'rethrowRaw', sink: 'rawReturn', words: '' };
}

/** A returned value: our words when the function's result becomes a failure's words. */
function returnSite(expr, file, facts) {
    if (!expr || isInLogCall(expr)) return undefined;
    if (facts.wording.has(`${file}::${enclosingFunctionName(expr)}`)) {
        return wordsSite(expr, 'returnedWords', facts);
    }
    return rawReturnSite(expr, facts);
}

function fieldSite(node, file, facts) {
    if (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) {
        const name = fieldName(node);
        if (!FIELD_SINKS.has(name) || isInLogCall(node)) return undefined;
        return wordsSite(node.initializer, FIELD_SINKS.get(name), facts);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        return FIELD_SINKS.has(listName(node.left))
            ? wordsSite(node.right, 'assignment', facts)
            : undefined;
    }
    return undefined;
}

/** What a node is as a site, if it is one. */
function siteOf(node, file, facts) {
    if (ts.isNewExpression(node)) return errorSite(node, facts);
    if (ts.isClassDeclaration(node) && node.name && facts.classes.errors.has(node.name.text)) {
        return node.heritageClauses ? { kind: 'customClass', sink: 'class', words: '' } : undefined;
    }
    if (isUi(file)) return undefined;
    if (ts.isCallExpression(node)) return callSite(node, file, facts);
    if (ts.isReturnStatement(node)) return returnSite(node.expression, file, facts);
    // A one-line arrow kept as a function (`const why = (e) => errorText(e)`), not a callback.
    if (
        ts.isArrowFunction(node) &&
        !ts.isBlock(node.body) &&
        ts.isVariableDeclaration(node.parent)
    ) {
        return returnSite(node.body, file, facts);
    }
    return fieldSite(node, file, facts);
}

function siteText(node) {
    if (ts.isClassDeclaration(node)) {
        const heritage = node.heritageClauses.map((h) => h.getText()).join(' ');
        return `class ${node.name.text} ${heritage}`.replace(/\s+/g, ' ');
    }
    const text = node.getText().replace(/\s+/g, ' ').trim();
    return text.length > KEY_TEXT_MAX ? `${text.slice(0, KEY_TEXT_MAX - 1)}…` : text;
}

function scanParsed(file, sourceFile, facts) {
    const sites = [];
    const seen = new Map();
    const visit = (node) => {
        const site = siteOf(node, file, facts);
        if (site) {
            const text = siteText(node);
            const count = (seen.get(text) ?? 0) + 1;
            seen.set(text, count);
            const line =
                sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
            const key = `${file} | ${text}${count > 1 ? ` #${count}` : ''}`;
            sites.push({ file, line, area: areaOf(file), ...site, text, key });
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return sites;
}

/**
 * Every site in one source, with keys that survive line moves: `file | text`, and ` #2`, ` #3` for
 * the second and third identical text in the same file. Classes and helpers come from this file
 * alone unless `facts` (from {@link scanTree}'s whole-tree pass) is given.
 */
function scanSource(file, source, facts) {
    const known = facts ?? program.programFacts([{ file, source }]);
    return scanParsed(file, parse(file, source), known);
}

/** The known gaps in one source, read the way {@link scanTree} reads the tree. */
function gapsOfSource(file, source) {
    const facts = program.programFacts([{ file, source }]);
    const gaps = emptyGaps();
    gapsIn(file, facts.parsed[0].sourceFile, facts, gaps);
    return gaps;
}

/**
 * The scanned tree: tracked and untracked-not-ignored `src/**\/*.ts(x)`, `.d.ts` left out. The same
 * listing as `tests/sop/architectureScan.ts`'s `workingTreeFiles`, which the jest suite uses; this
 * copy exists because that module is TypeScript and `scripts/` runs plain Node with no TS loader.
 */
function sourceFiles(root) {
    const specs = ['src/*.ts', 'src/**/*.ts', 'src/*.tsx', 'src/**/*.tsx'];
    const out = execFileSync(
        'git',
        ['ls-files', '--cached', '--others', '--exclude-standard', '--', ...specs],
        {
            encoding: 'utf8',
            cwd: root,
            maxBuffer: 16 * 1024 * 1024,
        }
    );
    return [...new Set(out.split('\n').filter(Boolean))]
        .filter((f) => !f.endsWith('.d.ts') && fs.existsSync(path.join(root, f)))
        .sort();
}

/**
 * One read of the tree: every site, every known gap counted, and the parsed files for whoever needs
 * them next (the plain-sentence listing), so nothing is parsed twice. `gapsByFile` holds each file
 * with any gap, for `plain_words gaps`.
 */
function scanTree(root, files) {
    const sources = files.map((file) => ({
        file,
        source: fs.readFileSync(path.join(root, file), 'utf8'),
    }));
    const facts = program.programFacts(sources);
    const sites = [];
    const gaps = emptyGaps();
    const gapsByFile = {};
    for (const { file, sourceFile } of facts.parsed) {
        sites.push(...scanParsed(file, sourceFile, facts));
        const mine = emptyGaps();
        gapsIn(file, sourceFile, facts, mine);
        for (const [shape, count] of Object.entries(mine)) gaps[shape] += count;
        if (Object.values(mine).some(Boolean)) gapsByFile[file] = mine;
    }
    return { sites, gaps, gapsByFile, parsed: facts.parsed };
}

/** Every site in the given files. */
function scanFiles(root, files) {
    return scanTree(root, files).sites;
}

/**
 * The tree against the ledger. A site listed under `internalInvariants` is that kind, and must be a
 * plain `Error` with our words only (owner decision 3); any other site must be listed under `own`
 * with the kind the scan reads. Both directions fail.
 */
function compareWithLedger(ledger, sites) {
    const own = ledger.own ?? {};
    const invariants = ledger.internalInvariants ?? {};
    const atKey = new Map(sites.map((s) => [s.key, s]));
    const isPlainError = (s) =>
        s.kind === 'ownLiteral' && s.sink === 'thrown' && /^new Error\(/.test(s.text);
    return {
        unlisted: sites.filter((s) => !(s.key in own) && !(s.key in invariants)),
        wrongKind: sites
            .filter((s) => s.key in own && own[s.key] !== s.kind)
            .map((s) => ({ key: s.key, listed: own[s.key], read: s.kind })),
        stale: [...Object.keys(own), ...Object.keys(invariants)].filter((key) => !atKey.has(key)),
        unreasoned: Object.entries(invariants)
            .filter(([, reason]) => typeof reason !== 'string' || reason.trim().length < 10)
            .map(([key]) => key),
        notAnInvariant: sites
            .filter((s) => s.key in invariants && !isPlainError(s))
            .map((s) => s.key),
    };
}

/** The kind a site counts as once the ledger is applied. */
function ledgerKind(ledger, site) {
    return site.key in (ledger.internalInvariants ?? {}) ? 'internalInvariant' : site.kind;
}

module.exports = {
    areaOf,
    scanSource,
    gapsOfSource,
    scanTree,
    scanFiles,
    sourceFiles,
    compareWithLedger,
    ledgerKind,
};
