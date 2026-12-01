/**
 * Facts the own-sentences scan needs from the WHOLE tree before it reads one file (PL-124 slice 1):
 *
 * - Error classes: which classes extend Error (by name, through each other), which build on
 *   `PlainError` (their words are already plain), and which constructor argument is the message.
 *   `new DaLiveError(message, 'HTTP_404', 404)` is kinded by `message`, not by the first literal.
 *   The message argument is the constructor parameter handed to `super(…)` as is; a class with no
 *   constructor inherits its base's; a class that writes its own sentence around its parameters
 *   (`super(\`Nothing ${verb} installed: …\`)`) is kinded by its first argument.
 * - Failure helpers: functions whose parameter becomes a failure's words, so a literal passed to
 *   them is an own sentence (`refuse('That is not an email address.')`, `failure(context, error,
 *   'The records could not be read.')`). A parameter becomes the words when it is set, as is or as
 *   one arm of `a ? b : c` / `??` / `||`, into an `error` or `reason` field (also as `{ error }`
 *   or `x.error = …`), into an Error's message argument, or into another such helper's parameter.
 *   A call reaches a helper through the caller's own functions and imports
 *   (`ownSentenceImports.js`), never by a shared name alone. Helpers in `ui/` are left out, as
 *   `error` fields there are.
 * - Raw-text helpers: one-parameter functions that return their argument's words as is
 *   (`messageOf`, `describeError`, and a dozen more under other names). A call to one is raw text.
 */

const ts = require('typescript');
const { RAW_CALLS, constInitializer, isRawRead, valueLeaves } = require('./ownSentenceWords');
const { callResolver } = require('./ownSentenceImports');

const SINK_FIELDS = new Set(['error', 'reason']);
const FAILURE_LISTS = new Set(['errors', 'warnings']);
// VS Code's own calls, and the plain-words door they now go through (`core/vscode/plainNotice.ts`).
const POP_UPS = new Set(['showErrorMessage', 'showWarningMessage', 'showPlainError', 'showPlainWarning']);
const LOG_CALLEE = /(^|\.)(logger|debugLogger|console|log)\.(debug|info|warn|error|trace|log)$/;
/** The module that makes plain words: its helpers are not wording functions. */
const PLAIN_TEXT_MODULE = 'src/core/utils/plainText.ts';

function parse(file, source) {
    return ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
}

function isInLogCall(node) {
    for (let at = node.parent; at; at = at.parent) {
        if (ts.isCallExpression(at) && LOG_CALLEE.test(at.expression.getText())) return true;
        if (ts.isFunctionLike(at) || ts.isSourceFile(at)) return false;
    }
    return false;
}

/**
 * `showWarningMessage(…, { modal: true })`: a question asked before work starts. The options may be
 * a same-scope const (`const options = { modal: true, … }`, `askAsModal` in `operationPrompt.ts`).
 */
function isModal(call) {
    return call.arguments.some((a) => {
        const at = ts.isIdentifier(a) ? constInitializer(a) : a;
        return (
            Boolean(at) && ts.isObjectLiteralExpression(at) && /\bmodal:\s*true\b/.test(at.getText())
        );
    });
}

/** The name a call or `new` is made by: `refuse(…)`, `this.refuse(…)`, `new errors.X(…)`. */
function calleeName(node) {
    const callee = node.expression;
    if (ts.isIdentifier(callee)) return callee.text;
    return ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
}

/** Which parameter `super(…)` receives as its message, as is; undefined when the class words it itself. */
function superMessageIndex(ctor) {
    const names = ctor.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : ''));
    let index;
    const visit = (node) => {
        if (index !== undefined) return;
        if (
            ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.SuperKeyword &&
            node.arguments[0]
        ) {
            const leaf = valueLeaves(node.arguments[0]).find(
                (l) => ts.isIdentifier(l) && names.includes(l.text)
            );
            index = leaf ? names.indexOf(leaf.text) : -1;
        } else ts.forEachChild(node, visit);
    };
    if (ctor.body) visit(ctor.body);
    return index;
}

function classFacts(sourceFile) {
    const found = [];
    const visit = (node) => {
        if (ts.isClassLike(node) && node.name && node.heritageClauses) {
            const base = node.heritageClauses
                .filter((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
                .flatMap((h) => h.types.map((t) => t.expression.getText()))[0];
            const ctor = node.members.find((m) => ts.isConstructorDeclaration(m));
            if (base)
                found.push({
                    name: node.name.text,
                    base,
                    messageIndex: ctor ? superMessageIndex(ctor) : undefined,
                    hasCtor: Boolean(ctor),
                });
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
}

function closure(declared, seed, joins) {
    const names = new Set(seed);
    for (let grew = true; grew; ) {
        grew = false;
        for (const c of declared) {
            if (!names.has(c.name) && joins(c, names)) {
                names.add(c.name);
                grew = true;
            }
        }
    }
    return names;
}

/** Error classes, PlainError's family, and each class's message argument (-1: it words its own). */
function errorClasses(declared) {
    const plain = closure(declared, ['PlainError'], (c, names) => names.has(c.base));
    const errors = closure(
        declared,
        ['Error'],
        (c, names) => names.has(c.base) || /Error$/.test(c.base)
    );
    for (const name of plain) errors.delete(name);
    const byName = new Map(declared.map((c) => [c.name, c]));
    const messageIndex = (name, depth = 0) => {
        const c = byName.get(name);
        if (!c || depth > 10) return 0;
        if (!c.hasCtor) return messageIndex(c.base, depth + 1);
        return c.messageIndex === undefined ? messageIndex(c.base, depth + 1) : c.messageIndex;
    };
    return { errors, plain, messageIndex };
}

function functionsIn(sourceFile) {
    const out = [];
    const visit = (node) => {
        let name;
        if (
            (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) &&
            node.name &&
            node.body
        )
            name = node.name.getText();
        if (
            (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
            ts.isVariableDeclaration(node.parent)
        )
            name = node.parent.name.getText();
        if (name)
            out.push({
                name,
                fn: node,
                params: node.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : '')),
            });
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return out;
}

function fieldName(node) {
    return node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
        ? node.name.text
        : '';
}

/** The argument a call hands a failure's words in, by the helper it resolves to. */
function helperArguments(call, at) {
    return [...(at ?? [])].map((i) => call.arguments[i]).filter(Boolean);
}

/** An error or warning pop-up that is not a modal question: its first argument is shown. */
function isPopUp(node) {
    if (!ts.isCallExpression(node)) return false;
    const callee = node.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
    return POP_UPS.has(name) && !isModal(node);
}

/** The expressions at one node that become a failure's words, if any. */
function positionsAt(node, file, facts) {
    if (isInLogCall(node)) return [];
    if (ts.isPropertyAssignment(node))
        return SINK_FIELDS.has(fieldName(node)) ? [node.initializer] : [];
    if (ts.isShorthandPropertyAssignment(node))
        return SINK_FIELDS.has(node.name.text) ? [node.name] : [];
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        return isSinkTarget(node.left) ? [node.right] : [];
    }
    if (ts.isNewExpression(node) && facts.classes.errors.has(calleeName(node))) {
        // A class that words its own sentence around its arguments (-1) takes no words as is.
        const at = facts.classes.messageIndex(calleeName(node));
        return at >= 0 && node.arguments && node.arguments[at] ? [node.arguments[at]] : [];
    }
    if (isFailureListPush(node)) return [...node.arguments];
    if (isPopUp(node)) return node.arguments.slice(0, 1);
    if (ts.isCallExpression(node)) {
        return helperArguments(node, facts.helpers.get(facts.resolve(file, node)));
    }
    return [];
}

/** The expressions in a function body (or a whole file) that become a failure's words. */
function wordPositions(file, body, facts) {
    const out = [];
    const visit = (node) => {
        out.push(...positionsAt(node, file, facts));
        ts.forEachChild(node, visit);
    };
    visit(body);
    return out;
}

/** `report.errors.push('…')`, `warnings.push(…)`: a list of failures a screen shows. */
function isFailureListPush(node) {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false;
    if (node.expression.name.text !== 'push') return false;
    const list = node.expression.expression;
    const name = ts.isPropertyAccessExpression(list)
        ? list.name.text
        : ts.isIdentifier(list)
          ? list.text
          : '';
    return FAILURE_LISTS.has(name);
}

/** The name of the function `node` is directly in, '' inside an unnamed callback. */
function enclosingFunctionName(node) {
    for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
        if ((ts.isFunctionDeclaration(at) || ts.isMethodDeclaration(at)) && at.name) {
            return at.name.getText();
        }
        if (
            (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) &&
            ts.isVariableDeclaration(at.parent)
        ) {
            return at.parent.name.getText();
        }
        if (ts.isFunctionLike(at)) return '';
    }
    return '';
}

/** A value leaf, with a same-scope `const` followed to what it holds. */
function followedLeaves(expr) {
    return valueLeaves(expr).flatMap((leaf) => {
        const init = ts.isIdentifier(leaf) ? constInitializer(leaf) : undefined;
        return init ? valueLeaves(init) : [leaf];
    });
}

/**
 * `file::name` of every function whose RESULT becomes a failure's words: a call to it sits where a
 * failure's words go (`error: clearRefusal(state)`, `refuse(nameProblem(name))`), directly, through
 * a same-scope const, or returned by another such function. Its returned literals are our sentences
 * (sink `returnedWords`). A function is never one by its name alone: only by where its result goes.
 */
function wordingFunctions(parsed, facts) {
    const fns = parsed.flatMap(({ file, sourceFile }) =>
        functionsIn(sourceFile).map((f) => ({ ...f, file }))
    );
    const wording = new Set();
    const mark = (file, leaves) => {
        let grew = false;
        for (const leaf of leaves) {
            const key = ts.isCallExpression(leaf) ? facts.resolve(file, leaf) : undefined;
            // A raw-text helper (`extractErrorMessage`) returns someone else's words, not ours; the
            // plain-text module's own helpers (`plainOf`, `knownPlain`) return plain words.
            const ours = key && !key.startsWith(`${PLAIN_TEXT_MODULE}::`);
            if (ours && !wording.has(key) && !facts.rawCalls.has(key.split('::')[1])) {
                wording.add(key);
                grew = true;
            }
        }
        return grew;
    };
    for (const { file, sourceFile } of parsed) {
        if (!/\/ui\//.test(file) && file !== PLAIN_TEXT_MODULE)
            mark(file, wordPositions(file, sourceFile, facts).flatMap(followedLeaves));
    }
    for (let grew = true; grew; ) {
        grew = false;
        for (const { file, name, fn } of fns) {
            if (
                wording.has(`${file}::${name}`) &&
                mark(file, returnedValues(fn).flatMap(followedLeaves))
            )
                grew = true;
        }
    }
    return wording;
}

function isSinkTarget(left) {
    if (ts.isPropertyAccessExpression(left)) return SINK_FIELDS.has(left.name.text);
    return ts.isIdentifier(left) && SINK_FIELDS.has(left.text);
}

/**
 * `file::name` → the parameter positions whose argument becomes a failure's words. Calls are
 * resolved through the caller's own functions and imports (`ownSentenceImports.js`), so an unrelated
 * function of the same name elsewhere never counts. Run to a fixed point, so a helper that hands its
 * parameter to another helper is one too.
 */
function failureHelpers(parsed, classes) {
    const fns = parsed
        .filter(({ file }) => !/\/ui\//.test(file))
        .flatMap(({ file, sourceFile }) => functionsIn(sourceFile).map((f) => ({ ...f, file })));
    const defined = new Set(fns.map((f) => `${f.file}::${f.name}`));
    const helpers = new Map();
    const facts = { classes, helpers, resolve: callResolver(parsed, defined) };
    for (let grew = true; grew; ) {
        grew = false;
        for (const { file, name, fn, params } of fns) {
            const leaves = wordPositions(file, fn.body, facts).flatMap(valueLeaves);
            const used = params
                .map((p, i) =>
                    p && leaves.some((l) => ts.isIdentifier(l) && l.text === p) ? i : -1
                )
                .filter((i) => i >= 0);
            const key = `${file}::${name}`;
            const had = helpers.get(key) ?? new Set();
            if (used.some((i) => !had.has(i))) {
                helpers.set(key, new Set([...had, ...used]));
                grew = true;
            }
        }
    }
    return { helpers, resolve: facts.resolve };
}

/** The value expressions a function can return: `return x` statements, or a one-line arrow's body. */
function returnedValues(fn) {
    if (!ts.isBlock(fn.body)) return [fn.body];
    const out = [];
    const visit = (node) => {
        if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
        if (!ts.isFunctionLike(node)) ts.forEachChild(node, visit);
    };
    ts.forEachChild(fn.body, visit);
    return out;
}

/**
 * The tree's own raw-text helpers: a one-parameter function that returns its argument's words as
 * is (`const messageOf = (e) => e instanceof Error ? e.message : String(e)`). There are a dozen
 * under different names; a call to any of them is raw text, like `errorText(e)`.
 */
function rawExtractors(parsed) {
    const names = new Set(RAW_CALLS);
    for (const { sourceFile } of parsed) {
        for (const { name, fn, params } of functionsIn(sourceFile)) {
            if (params.length !== 1 || !params[0]) continue;
            const leaves = returnedValues(fn).flatMap(valueLeaves);
            if (leaves.some((l) => isRawRead(l) && l.getText().includes(params[0])))
                names.add(name);
        }
    }
    return names;
}

/** Everything the per-file scan needs from the whole tree. */
function programFacts(sources) {
    const parsed = sources.map(({ file, source }) => ({ file, sourceFile: parse(file, source) }));
    const classes = errorClasses(parsed.flatMap(({ sourceFile }) => classFacts(sourceFile)));
    const { helpers, resolve } = failureHelpers(parsed, classes);
    const facts = { classes, helpers, resolve, rawCalls: rawExtractors(parsed), parsed };
    return { ...facts, wording: wordingFunctions(parsed, facts) };
}

module.exports = {
    parse,
    isInLogCall,
    calleeName,
    isModal,
    fieldName,
    enclosingFunctionName,
    followedLeaves,
    isFailureListPush,
    wordPositions,
    functionsIn,
    returnedValues,
    programFacts,
};
