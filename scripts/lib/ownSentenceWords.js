/**
 * What kind of words one expression gives (PL-124 slice 1): ours, ours around raw text, raw text
 * handed on, or words decided elsewhere. The reading `ownSentences.js` applies at every site.
 *
 * The raw-text lists are heuristics, stated here so they can be widened: raw text reached
 * through a variable with an ordinary name (`${reason}`) reads as ours.
 */

const ts = require('typescript');

/** Property reads that hold someone else's words (`detail` is the repo's raw-text field). */
const RAW_PROPS = new Set(['message', 'stderr', 'stdout', 'issues', 'statusText', 'detail']);
/**
 * Read INSIDE one of our sentences, these are raw too: a result's `error` or `failed` and a
 * response `body` are someone else's words in this codebase far more often than ours. Handed on
 * bare (`error: result.error`) they are not a site at all, so they are only counted here.
 */
const EMBEDDED_RAW_PROPS = new Set([...RAW_PROPS, 'error', 'failed', 'body']);
/** Methods whose result is a server's own words (`await response.text()`). */
const RAW_METHODS = new Set(['text']);
/** Calls that return someone else's words. */
// Not `formatError`: configServiceRequest's is a formatter of OUR sentences per status code.
const RAW_CALLS = new Set([
    'String',
    'errorText',
    'extractErrorMessage',
    'getErrorMessage',
    'describeError',
    'messageOf',
]);
/** Variable names that by convention hold raw text. */
const RAW_NAMES =
    /^(stderr|stdout|errorText|errText|errorMessage|errMsg|errorMsg|responseText|errorBody|detail|cliError|sanitizedError|rawError|body)$/;
/** Calls that make plain words: their result is marked, not an own site. */
const PLAIN_MAKERS = new Set([
    'plain',
    'plainLine',
    'plainName',
    'plainJoin',
    'plainFailure',
    'notYetPlain',
    'translated',
]);
/** Names an error or a server's answer goes by, whose `.message` is someone else's words. */
const ERRORISH = /^(e|err|error|cause|failure|reason|body|parsed|json|payload)$/;
/** A constant's name: `NOT_JSON`, `ERROR_MESSAGES.REPO_EXISTS`. */
const CONSTANT = /^[A-Z][A-Z0-9_]*[A-Z0-9]$/;

/** The ranking used when one site has several possible words (`a ? b : c`): worst wins. */
const RANK = { ownLiteral: 0, passedOn: 1, rethrowRaw: 2, ownTemplateRaw: 3 };

function unwrap(node) {
    let at = node;
    while (
        ts.isParenthesizedExpression(at) ||
        ts.isAsExpression(at) ||
        ts.isNonNullExpression(at) ||
        ts.isAwaitExpression(at)
    )
        at = at.expression;
    return at;
}

/** The expressions a value can end up as: both arms of `a ? b : c`, both sides of `??` and `||`. */
function valueLeaves(node) {
    const at = unwrap(node);
    if (ts.isConditionalExpression(at))
        return [...valueLeaves(at.whenTrue), ...valueLeaves(at.whenFalse)];
    if (
        ts.isBinaryExpression(at) &&
        [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
            at.operatorToken.kind
        )
    ) {
        return [...valueLeaves(at.left), ...valueLeaves(at.right)];
    }
    return [at];
}

function readsRaw(at, props, rawCalls) {
    if (ts.isPropertyAccessExpression(at)) return props.has(at.name.text);
    if (ts.isCallExpression(at) && ts.isIdentifier(at.expression))
        return rawCalls.has(at.expression.text);
    if (ts.isCallExpression(at) && ts.isPropertyAccessExpression(at.expression))
        return RAW_METHODS.has(at.expression.name.text);
    return ts.isIdentifier(at) && RAW_NAMES.test(at.text);
}

/**
 * Whether anything under `node` reads raw text. `inSentence` widens the list for a read inside our
 * words; `rawCalls` adds the tree's own raw-text helpers (`ownSentenceProgram.js` finds them).
 */
function embedsRaw(node, inSentence = false, rawCalls = RAW_CALLS) {
    const props = inSentence ? EMBEDDED_RAW_PROPS : RAW_PROPS;
    let found = false;
    const visit = (at) => {
        if (found) return;
        if (readsRaw(at, props, rawCalls)) found = true;
        else ts.forEachChild(at, visit);
    };
    visit(node);
    return found;
}

function isPlainMaker(node) {
    if (ts.isTaggedTemplateExpression(node))
        return ts.isIdentifier(node.tag) && PLAIN_MAKERS.has(node.tag.text);
    return (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        PLAIN_MAKERS.has(node.expression.text)
    );
}

function isWordsLiteral(node) {
    return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

/** `NOT_JSON` or `ERROR_MESSAGES.REPO_EXISTS`: a sentence of ours kept in a constant. */
function isConstantRef(node) {
    const at = unwrap(node);
    if (ts.isIdentifier(at)) return CONSTANT.test(at.text);
    return ts.isPropertyAccessExpression(at) && CONSTANT.test(at.name.text);
}

function worst(a, b) {
    if (!a) return b;
    if (!b) return a;
    return RANK[a] >= RANK[b] ? a : b;
}

/** What a bare variable or call counts as at an Error: words decided elsewhere. */
const AT_AN_ERROR = () => 'passedOn';
/** At a field or a call: only a constant is words decided elsewhere; anything else is handed on. */
const AT_A_FIELD = (node) => (isConstantRef(node) ? 'passedOn' : undefined);

function binaryKind(node, passOn, rawCalls) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.PlusToken) {
        const parts = [node.left, node.right];
        if (parts.some((p) => isWordsLiteral(p) || ts.isTemplateExpression(p)))
            return embedsRaw(node, true, rawCalls) ? 'ownTemplateRaw' : 'ownLiteral';
    }
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) {
        return worst(
            wordsKind(node.left, passOn, rawCalls),
            wordsKind(node.right, passOn, rawCalls)
        );
    }
    return embedsRaw(node, false, rawCalls) ? 'rethrowRaw' : passOn(node);
}

/**
 * The kind of words an expression gives, or undefined when it writes none here. `passOn` says
 * what a bare variable or call counts as ({@link AT_AN_ERROR} or {@link AT_A_FIELD}).
 */
function wordsKind(node, passOn, rawCalls = RAW_CALLS) {
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
        return wordsKind(node.expression, passOn, rawCalls);
    // An empty string (`error ?? ''`) writes no words.
    if (isWordsLiteral(node)) return node.text.trim() ? 'ownLiteral' : undefined;
    if (isPlainMaker(node) || ts.isNewExpression(node)) return undefined;
    if (ts.isTemplateExpression(node))
        return embedsRaw(node, true, rawCalls) ? 'ownTemplateRaw' : 'ownLiteral';
    if (ts.isConditionalExpression(node))
        return worst(
            wordsKind(node.whenTrue, passOn, rawCalls),
            wordsKind(node.whenFalse, passOn, rawCalls)
        );
    if (ts.isBinaryExpression(node)) return binaryKind(node, passOn, rawCalls);
    if (
        node.kind === ts.SyntaxKind.NullKeyword ||
        (ts.isIdentifier(node) && node.text === 'undefined')
    )
        return undefined;
    // A name is read as the const it holds before its own name is judged: `errorMessage` set from
    // our formatter is ours, whatever the name suggests.
    const init = ts.isIdentifier(node) ? constInitializer(node) : undefined;
    if (!init && embedsRaw(node, false, rawCalls)) return 'rethrowRaw';
    if (init && resolving < MAX_RESOLVE) {
        resolving += 1;
        try {
            return wordsKind(init, passOn, rawCalls);
        } finally {
            resolving -= 1;
        }
    }
    return passOn(node);
}

/** How deep `const a = b; const b = '…'` is followed; guards a loop the parser would allow. */
const MAX_RESOLVE = 4;
let resolving = 0;

function constIn(statements, name) {
    for (const statement of statements) {
        if (!ts.isVariableStatement(statement)) continue;
        if (!(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
        const found = statement.declarationList.declarations.find(
            (d) => ts.isIdentifier(d.name) && d.name.text === name && d.initializer
        );
        if (found) return found.initializer;
    }
    return undefined;
}

/**
 * The value of a `const` this name refers to, in the same function or the same file
 * (`const why = \`…\`; return { error: why }`), so its words are read where they are used. A
 * `let`, a parameter or an import is not followed: its value is decided elsewhere.
 */
function constInitializer(id) {
    for (let at = id.parent; at; at = at.parent) {
        if (ts.isBlock(at) || ts.isSourceFile(at) || ts.isModuleBlock(at)) {
            const found = constIn(at.statements, id.text);
            if (found) return found;
        }
    }
    return undefined;
}

/** A caught error's own words read as is: `e.message`, `stderr`, `errorText(e)`, `String(error)`. */
function isRawRead(leaf, rawCalls = RAW_CALLS) {
    if (ts.isPropertyAccessExpression(leaf)) {
        if (['stderr', 'stdout'].includes(leaf.name.text)) return true;
        // `.message` of an error or a server's answer, not of a commit or a progress line.
        const of = unwrap(leaf.expression);
        const errorish =
            (ts.isIdentifier(of) && ERRORISH.test(of.text)) ||
            (ts.isCallExpression(of) && of.expression.getText() === 'toError');
        return leaf.name.text === 'message' && errorish;
    }
    if (
        !ts.isCallExpression(leaf) ||
        !ts.isIdentifier(leaf.expression) ||
        !rawCalls.has(leaf.expression.text)
    )
        return false;
    if (leaf.expression.text !== 'String') return true;
    const arg = leaf.arguments[0];
    return Boolean(arg) && ts.isIdentifier(arg) && /^(e|err|error|cause)$/.test(arg.text);
}

/** A template's words with each `${…}` kept as `${}`, so its fixed words can be read. */
function templateText(node) {
    return node.head.text + node.templateSpans.map((span) => `\${}${span.literal.text}`).join('');
}

/** The fixed words an expression writes here, joined, for the wording rules; '' when none. */
function fixedWords(node) {
    return valueLeaves(node)
        .map((leaf) => {
            if (isWordsLiteral(leaf)) return leaf.text;
            if (ts.isTemplateExpression(leaf)) return templateText(leaf);
            return '';
        })
        .filter(Boolean)
        .join(' / ');
}

module.exports = {
    RAW_CALLS,
    unwrap,
    valueLeaves,
    embedsRaw,
    isRawRead,
    isWordsLiteral,
    isConstantRef,
    isPlainMaker,
    constInitializer,
    worst,
    wordsKind,
    templateText,
    fixedWords,
    AT_AN_ERROR,
    AT_A_FIELD,
};
