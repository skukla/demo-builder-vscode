/**
 * The reader behind `plain-text-ban.test.ts`: the places raw text could still reach a screen that the
 * `PlainText` type alone cannot refuse. Read with the TypeScript parser, so a comment or a string that
 * names one of these shapes is not a finding. (`own-sentences.test.ts` lists our own sentences not yet
 * marked, `agent-detail-off-screen.test.ts` one field's reads, `plain-notices.test.ts` the pop-ups; none
 * reads a thrown error's words or a field's type.)
 *
 * It reads names, not types: a thrown error is known by how it is bound (a `catch` clause, the
 * parameter of `.catch(…)`) or by what it is called, and a failure field by its name. It does not follow
 * a variable: `const why = error.message; plainName(why)` passes, so a reviewer reads `plainName` for that.
 */

import * as ts from 'typescript';

export interface BanFinding {
    readonly file: string;
    readonly line: number;
    readonly code: string;
}

/** What a thrown error is called where no `catch` binds it: a hook's `error`, a parameter. */
const ERROR_NAME = /^(e|err|error)$/;
/** Fields only a failure's own words come in. */
const RAW_FIELDS = new Set(['message', 'stderr', 'agentDetail']);
/** Calls that answer a failure's own words, or the error they are read from. */
const RAW_CALLS = /^(rawWords|toError|extractErrorMessage)$/;
/** A field, prop or state a screen draws a failure from. `reason` is left out: it is the raw half beside `shown`. */
const FAILURE_FIELD = /^(error|errorMessage|problem|failure|\w+Error|\w+Problem)$/;

export function parse(file: string, text: string): ts.SourceFile {
    return ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
}

function findingAt(source: ts.SourceFile, node: ts.Node): BanFinding {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    return {
        file: source.fileName,
        line,
        code: node.getText(source).replace(/\s+/g, ' ').slice(0, 120),
    };
}

function walk(source: ts.SourceFile, visit: (node: ts.Node) => void): void {
    const step = (node: ts.Node): void => {
        visit(node);
        ts.forEachChild(node, step);
    };
    step(source);
}

/** The expression under its casts and brackets: `(error as Error)` is `error`. */
function bare(node: ts.Expression): ts.Expression {
    if (
        ts.isParenthesizedExpression(node) ||
        ts.isAsExpression(node) ||
        ts.isNonNullExpression(node)
    ) {
        return bare(node.expression);
    }
    return node;
}

/** A name a `catch` clause or a `.catch(…)` callback around this node binds. */
function boundByCatch(name: string, from: ts.Node): boolean {
    for (let at: ts.Node | undefined = from.parent; at; at = at.parent) {
        if (ts.isCatchClause(at) && at.variableDeclaration?.name.getText() === name) return true;
        if (!ts.isArrowFunction(at) && !ts.isFunctionExpression(at)) continue;
        if (at.parameters[0]?.name.getText() !== name) continue;
        const call = at.parent;
        if (ts.isCallExpression(call) && /\.catch$/.test(call.expression.getText())) return true;
    }
    return false;
}

/** A thrown error: bound by a catch, called one, or the `error` a request hook holds. */
function isThrown(node: ts.Expression): boolean {
    const value = bare(node);
    if (ts.isCallExpression(value)) return RAW_CALLS.test(value.expression.getText());
    if (ts.isIdentifier(value))
        return ERROR_NAME.test(value.text) || boundByCatch(value.text, value);
    return ts.isPropertyAccessExpression(value) && value.name.text === 'error';
}

/** Inside a log call, or wrapped back into an error: the two places raw words belong. */
function staysOffScreen(node: ts.Node): boolean {
    for (let at: ts.Node | undefined = node.parent; at && !ts.isStatement(at); at = at.parent) {
        if (ts.isNewExpression(at) && /Error$/.test(at.expression.getText())) return true;
        if (
            ts.isCallExpression(at) &&
            /(^|\.)(log|logger|console)(\.|$)/.test(at.expression.getText())
        )
            return true;
    }
    return false;
}

/** `error.message`, `String(error)` or the `${error}` of a template. */
function isThrownWords(node: ts.Node, source: ts.SourceFile): boolean {
    if (ts.isPropertyAccessExpression(node))
        return node.name.text === 'message' && isThrown(node.expression);
    if (ts.isTemplateSpan(node))
        return ts.isIdentifier(node.expression) && isThrown(node.expression);
    if (!ts.isCallExpression(node) || node.expression.getText(source) !== 'String') return false;
    return node.arguments.length > 0 && isThrown(node.arguments[0]);
}

/**
 * Every place a screen takes a thrown error's own words.
 *
 * @param source - one webview file, parsed
 */
export function thrownWordsIn(source: ts.SourceFile): BanFinding[] {
    const found: BanFinding[] = [];
    walk(source, (node) => {
        if (isThrownWords(node, source) && !staysOffScreen(node))
            found.push(findingAt(source, node));
    });
    return found;
}

/** `string`, alone or in a union: a value that can hold raw text. A function that answers one is not. */
function holdsString(type: ts.TypeNode | undefined): boolean {
    if (!type) return false;
    if (type.kind === ts.SyntaxKind.StringKeyword) return true;
    return ts.isUnionTypeNode(type) && type.types.some(holdsString);
}

/** The name and declared type of a field, a prop, a parameter or a `useState` state. */
function declared(
    node: ts.Node,
    source: ts.SourceFile
): { name: string; type?: ts.TypeNode } | undefined {
    if (ts.isPropertySignature(node) || ts.isParameter(node) || ts.isPropertyDeclaration(node)) {
        return { name: node.name.getText(source), type: node.type };
    }
    if (!ts.isVariableDeclaration(node) || !ts.isArrayBindingPattern(node.name)) return undefined;
    const call = node.initializer;
    if (!call || !ts.isCallExpression(call) || call.expression.getText(source) !== 'useState')
        return undefined;
    return { name: node.name.elements[0]?.getText(source) ?? '', type: call.typeArguments?.[0] };
}

/**
 * Every field, prop, parameter or state named for a failure and typed `string`.
 *
 * @param source - one webview or shared-type file, parsed
 */
export function untypedFailureFieldsIn(source: ts.SourceFile): BanFinding[] {
    const found: BanFinding[] = [];
    walk(source, (node) => {
        const field = declared(node, source);
        if (field && FAILURE_FIELD.test(field.name) && holdsString(field.type))
            found.push(findingAt(source, node));
    });
    return found;
}

/** Text only a failure gives: its raw fields, what `rawWords` reads, or the error made a string. */
function isErrorText(node: ts.Node, source: ts.SourceFile): boolean {
    if (ts.isPropertyAccessExpression(node) && RAW_FIELDS.has(node.name.text)) {
        return node.name.text !== 'message' || isThrown(node.expression);
    }
    if (ts.isCallExpression(node) && RAW_CALLS.test(node.expression.getText(source))) return true;
    return isThrownWords(node, source);
}

function holdsErrorText(node: ts.Node, source: ts.SourceFile): boolean {
    if (isErrorText(node, source)) return true;
    return ts.forEachChild(node, (child) => holdsErrorText(child, source) || undefined) ?? false;
}

/**
 * Every `plainName(…)` handed a failure's own words. `plainName` marks any string, so it is the one
 * maker the compiler cannot hold: it is for a name, an id or a path the SC knows.
 *
 * @param source - one source file, parsed
 */
export function namesMadeOfErrorsIn(source: ts.SourceFile): BanFinding[] {
    const found: BanFinding[] = [];
    const isMaker = (node: ts.Node): boolean => node.getText(source) === 'plainName';
    walk(source, (node) => {
        if (!ts.isCallExpression(node)) return;
        const called = isMaker(node.expression) && node.arguments.some((arg) => holdsErrorText(arg, source));
        // The maker handed on: `errors.map((e) => e.message).map(plainName)`.
        const handedOn = node.arguments.some(isMaker) && holdsErrorText(node.expression, source);
        if (called || handedOn) found.push(findingAt(source, node));
    });
    return found;
}
