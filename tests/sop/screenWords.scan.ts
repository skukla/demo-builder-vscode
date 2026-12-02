/**
 * The reader behind `datapack-words.test.ts` and `rejected-words.test.ts`: every string literal,
 * template literal and JSX text that could reach a screen, held to a list of word rules.
 *
 * Read with the TypeScript parser. Skipped, because no screen draws them: comments (not literals at
 * all), module paths, type names, property keys, comparisons, identifier-shaped tokens (`'import'`,
 * `'dryRun'`) and log lines. A string that looks like a sentence but never reaches a screen is
 * marked where it stands with a comment holding the caller's own marker.
 */

import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import * as ts from 'typescript';

export interface WordRule {
    readonly rule: string;
    readonly test: (text: string) => boolean;
}

export interface WordFinding {
    file: string;
    line: number;
    rule: string;
    text: string;
}

/** A token with no space that starts lower case: an id, a key, a path, a mode. Never a sentence. */
const IDENTIFIER_SHAPED = /^[a-z@./_][\w.\-/:@*]*$/;

const LOG_CALLEE = /(^|\.)(log|logger|debugLogger|console|info|debug|warn|trace|error)\b/i;

/** Every .ts and .tsx file under a folder, declarations left out. */
export function listFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) return listFiles(full);
        return /\.tsx?$/.test(entry) && !entry.endsWith('.d.ts') ? [full] : [];
    });
}

function isLogCall(node: ts.Node): boolean {
    for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
        if (ts.isCallExpression(at) && LOG_CALLEE.test(at.expression.getText())) {
            const callee = at.expression.getText();
            // `logger.error(…)`, `this.logger.info(…)`, `console.warn(…)`: the object is a logger.
            if (/(^|\.)(logger|debugLogger|console|log)(\.|$)/i.test(callee)) return true;
        }
        if (ts.isStatement(at) || ts.isFunctionLike(at)) break;
    }
    return false;
}

function isMarkedNotOnScreen(node: ts.Node, source: ts.SourceFile, marker: string): boolean {
    const text = source.getFullText();
    for (let at: ts.Node | undefined = node; at && !ts.isSourceFile(at); at = at.parent) {
        const ranges = ts.getLeadingCommentRanges(text, at.getFullStart()) ?? [];
        if (ranges.some((range) => text.slice(range.pos, range.end).includes(marker))) return true;
        if (ts.isStatement(at) && !ts.isBlock(at) && !ts.isReturnStatement(at)) {
            // Stop at the statement, but let a marker on a whole declaration cover everything in it.
            if (!ts.isVariableStatement(at)) break;
        }
    }
    return false;
}

/** Whether this literal sits where nothing is drawn: a path, a type, a key, a comparison. */
function isStructural(node: ts.Node): boolean {
    const parent = node.parent;
    if (!parent) return true;
    if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isExternalModuleReference(parent)) return true;
    if (ts.isLiteralTypeNode(parent)) return true;
    if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)) && parent.name === node) return true;
    if (ts.isElementAccessExpression(parent) && parent.argumentExpression === node) return true;
    if (ts.isCaseClause(parent)) return true;
    if (ts.isJsxAttribute(parent) && /^(className|key|id|data-[\w-]+|aria-controls|htmlFor|role)$/.test(parent.name.getText())) return true;
    if (ts.isBinaryExpression(parent) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(parent.operatorToken.kind)) return true;
    if (ts.isCallExpression(parent) && /^(require|jest\.mock|import)$/.test(parent.expression.getText())) return true;
    return false;
}

/** One child's words: `{' '}` is the space it holds, any other value is `${}`. */
function jsxChildWords(child: ts.JsxChild): string {
    if (ts.isJsxText(child)) return child.text;
    if (!ts.isJsxExpression(child) || !child.expression) return ' ';
    return ts.isStringLiteralLike(child.expression) ? child.expression.text : '${}';
}

/** A JSX element whose own text has values in it: `<Text>{count} selected</Text>`. */
function isMixedJsx(node: ts.Node | undefined): node is ts.JsxElement | ts.JsxFragment {
    if (!node || !(ts.isJsxElement(node) || ts.isJsxFragment(node))) return false;
    const has = (test: (child: ts.JsxChild) => boolean) => node.children.some(test);
    return has((c) => ts.isJsxText(c) && c.getText().trim() !== '') && has((c) => ts.isJsxExpression(c) && c.expression !== undefined);
}

/** The words a literal puts on screen, with `${}` where a value goes. */
function wordsOf(node: ts.Node): string | undefined {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
        return [node.head.text, ...node.templateSpans.map((span) => `\${}${span.literal.text}`)].join('');
    }
    if (isMixedJsx(node)) {
        const words = node.children.map((c) => (jsxChildWords(c)));
        return words.join('').replace(/\s+/g, ' ').trim();
    }
    // Already read as part of the element around it.
    if (ts.isJsxText(node) && isMixedJsx(node.parent)) return undefined;
    if (ts.isJsxText(node)) return node.getText().replace(/\s+/g, ' ').trim();
    return undefined;
}

/** How a suite reads: its rules, its own marker, and any literal it knows no screen draws. */
export interface WordScan {
    readonly rules: readonly WordRule[];
    /** In a comment on a string, says no screen draws it. */
    readonly marker: string;
    readonly skip?: (node: ts.Node) => boolean;
}

export function scanSource(source: ts.SourceFile, file: string, scan: WordScan): WordFinding[] {
    const findings: WordFinding[] = [];
    const visit = (node: ts.Node): void => {
        const text = wordsOf(node);
        if (text !== undefined && text.trim() !== '' && !IDENTIFIER_SHAPED.test(text.trim())) {
            const failed = scan.rules.filter((rule) => rule.test(text));
            const offScreen = (): boolean =>
                isStructural(node) || isLogCall(node) || isMarkedNotOnScreen(node, source, scan.marker) || (scan.skip?.(node) ?? false);
            if (failed.length > 0 && !offScreen()) {
                const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
                for (const { rule } of failed) findings.push({ file, line, rule, text });
            }
        }
        // A template's spans are read as part of it, not again on their own.
        if (!ts.isTemplateExpression(node)) ts.forEachChild(node, visit);
        else node.templateSpans.forEach((span) => ts.forEachChild(span.expression, visit));
    };
    visit(source);
    return findings;
}

export function parse(fileName: string, text: string): ts.SourceFile {
    return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** Every finding in these files, and how many strings were read. */
export function scanFiles(root: string, files: readonly string[], scan: WordScan): { findings: WordFinding[]; strings: number } {
    let strings = 0;
    const findings = files.flatMap((full) => {
        const source = parse(full, readFileSync(full, 'utf8'));
        const count = (node: ts.Node): void => {
            if (wordsOf(node) !== undefined) strings += 1;
            ts.forEachChild(node, count);
        };
        count(source);
        return scanSource(source, relative(root, full), scan);
    });
    return { findings, strings };
}
