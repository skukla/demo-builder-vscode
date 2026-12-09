/**
 * The shapes the own-sentences scan knows it does not list, COUNTED (PL-124 slice 1), so its limit
 * is a number on every run and never a silence. The safety net for these is slice 4 (every field a
 * failure is drawn from typed `PlainText`) and slice 5's enforcer, not this list.
 *
 * - `uiWords`: words written in `ui/` code (`error`/`reason` fields, `setError('…')`).
 * - `modalWarnings`: `showWarningMessage(…, { modal: true })`, a question asked before work starts.
 * - `messageFields`: words in a `message` field, mostly success and progress lines.
 * - `handedOn`: a failure's words given as a variable, parameter or field whose words are written
 *   somewhere the scan does not follow (`error: result.error`, `reason: outcome.why`), including a
 *   pop-up handed a variable and a wording function's `return outcome.why`. A failure helper's own
 *   parameter is not counted: its words are rows at its callers.
 * - `callsNotFollowed`: a failure's words given as the result of a call the scan cannot resolve to a
 *   function of the tree (a method on another object, a library call).
 */

const ts = require('typescript');
const words = require('./ownSentenceWords');
const program = require('./ownSentenceProgram');

const FIELD_SINKS = new Set(['error', 'reason']);

function emptyGaps() {
    return { uiWords: 0, modalWarnings: 0, messageFields: 0, handedOn: 0, callsNotFollowed: 0 };
}

const BASE = { rawCalls: words.RAW_CALLS };

function writesWords(expr, facts = BASE) {
    return Boolean(expr && words.wordsKind(expr, words.AT_A_FIELD, facts.rawCalls));
}

/** Which counted-out sink a node is, if it writes words. */
function outOfScopeSink(node, file) {
    const ui = /\/ui\//.test(file);
    const field =
        ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)
            ? program.fieldName(node)
            : '';
    const call = ts.isCallExpression(node) ? program.calleeName(node) : '';
    if (ui && FIELD_SINKS.has(field) && writesWords(node.initializer)) return 'uiWords';
    if (ui && /^set\w*(Error|Reason|Failure)$/.test(call) && writesWords(node.arguments[0]))
        return 'uiWords';
    const asks = ['showWarningMessage', 'showPlainWarning', 'showPlainQuestion'].includes(call);
    if (asks && program.isModal(node) && writesWords(node.arguments[0]))
        return 'modalWarnings';
    if (!ui && field === 'message' && ts.isPropertyAssignment(node) && !program.isInLogCall(node)) {
        return writesWords(node.initializer) ? 'messageFields' : undefined;
    }
    return undefined;
}

/** Every name a parameter binds, destructured ones included (`{ title, message }`). */
function boundNames(name) {
    if (ts.isIdentifier(name)) return [name.text];
    return name.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : boundNames(e.name)));
}

/** The names bound by the parameters of every function `node` sits in, arrows included. */
function enclosingParameterNames(node) {
    const names = [];
    for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
        if (ts.isFunctionLike(at)) names.push(...at.parameters.flatMap((p) => boundNames(p.name)));
    }
    return names;
}

/** A failure helper's own parameter: its words are rows at the helper's callers. */
function isHelperParameter(leaf, file, facts) {
    if (!ts.isIdentifier(leaf)) return false;
    const params = facts.helpers.get(`${file}::${program.enclosingFunctionName(leaf)}`);
    return Boolean(params) && params.size > 0 && enclosingParameterNames(leaf).includes(leaf.text);
}

/**
 * Field names whose main declarations are typed `PlainText`: `PlainError.plain` (`plainText.ts`),
 * `JobStanding.shown` (`data-installer/types.ts`), `SampleDataResult.said` (`projectDatapackInstall.ts`).
 * Read BY NAME, since this scan has no types: two `string` fields share a name
 * (`EngineActivityEntry.shown`, `ErpRefreshed.said`) and reach no failure field today. A wrong
 * excuse here only lowers a gap count; slice 4's typed sinks are the guarantee, not this list.
 */
const PLAIN_FIELDS = new Set(['plain', 'shown', 'said']);

function isPlainField(leaf) {
    return ts.isPropertyAccessExpression(leaf) && PLAIN_FIELDS.has(leaf.name.text);
}

/** A leaf at a failure's words that no row covers, or undefined when it is covered or not words. */
function uncoveredLeaf(leaf, file, facts) {
    if (writesWords(leaf, facts) || words.isPlainMaker(leaf) || ts.isNewExpression(leaf))
        return undefined;
    if (isPlainField(leaf)) return undefined;
    if (leaf.kind === ts.SyntaxKind.NullKeyword || leaf.kind === ts.SyntaxKind.UndefinedKeyword)
        return undefined;
    if (ts.isCallExpression(leaf))
        return facts.resolve(file, leaf) ? undefined : 'callsNotFollowed';
    if (ts.isIdentifier(leaf) && leaf.text === 'undefined') return undefined;
    if (
        ts.isIdentifier(leaf) ||
        ts.isPropertyAccessExpression(leaf) ||
        ts.isElementAccessExpression(leaf)
    ) {
        return isHelperParameter(leaf, file, facts) ? undefined : 'handedOn';
    }
    return undefined;
}

/** Add one file's gaps to `gaps`. */
function gapsIn(file, sourceFile, facts, gaps) {
    const visit = (node) => {
        const sink = outOfScopeSink(node, file);
        if (sink) gaps[sink] += 1;
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    if (/\/ui\//.test(file)) return;
    // A wording function's returns are a failure's words too: `return reason;` hands words on.
    const returned = program
        .functionsIn(sourceFile)
        .filter(({ name }) => facts.wording.has(`${file}::${name}`))
        .flatMap(({ fn }) => program.returnedValues(fn));
    const positions = [...program.wordPositions(file, sourceFile, facts), ...returned];
    for (const leaf of positions.flatMap(program.followedLeaves)) {
        const gap = uncoveredLeaf(leaf, file, facts);
        if (gap) gaps[gap] += 1;
    }
}

module.exports = { emptyGaps, gapsIn };
