/**
 * SOP (PL-124 slice 4): VS Code's error and warning pop-ups are screens the SC reads, so they take
 * plain words through one door, `src/core/vscode/plainNotice.ts` (`showPlainError`,
 * `showPlainWarning`). VS Code's own `showErrorMessage` and `showWarningMessage` accept any string,
 * so the compiler cannot refuse raw text there; this test refuses the call instead.
 *
 * Read from the syntax tree, not the text: a call, or the method handed on as a value, counts; a
 * comment naming it does not. A new direct use fails here: call the door with `plain`, `plainLine`
 * or `plainFailure` words.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import { workingTreeFiles } from './architectureScan';

const ROOT = join(__dirname, '..', '..');
const DOOR = 'src/core/vscode/plainNotice.ts';
const METHODS = new Set(['showErrorMessage', 'showWarningMessage']);

/** The node that names one of the two pop-ups, when `node` is a way of reaching it. */
function namingNode(node: ts.Node): ts.Node | undefined {
    // vscode.window.showWarningMessage, called or handed on.
    if (ts.isPropertyAccessExpression(node) && METHODS.has(node.name.text)) return node.name;
    // vscode.window['showErrorMessage'], called or handed on.
    if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        METHODS.has(node.argumentExpression.text)
    ) {
        return node.argumentExpression;
    }
    // const { showWarningMessage } = vscode.window, or { showWarningMessage: warn }.
    if (ts.isBindingElement(node)) {
        const property = node.propertyName ?? node.name;
        if ((ts.isIdentifier(property) || ts.isStringLiteralLike(property)) && METHODS.has(property.text)) return property;
    }
    return undefined;
}

/** Every direct use of VS Code's error or warning pop-up in `source`, as line numbers. */
function directUses(file: string, source: string): number[] {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const lines: number[] = [];
    const visit = (node: ts.Node): void => {
        const naming = namingNode(node);
        if (naming) lines.push(tree.getLineAndCharacterOfPosition(naming.getStart()).line + 1);
        ts.forEachChild(node, visit);
    };
    visit(tree);
    return lines;
}

describe("VS Code's error and warning pop-ups go through the plain-words door", () => {
    it('has no direct use anywhere else in src/', () => {
        const found = workingTreeFiles('src')
            .filter((f) => /\.tsx?$/.test(f) && f !== DOOR)
            .flatMap((f) => directUses(f, readFileSync(join(ROOT, f), 'utf8')).map((line) => `${f}:${line}`));
        // Move each to `showPlainError` / `showPlainWarning` (src/core/vscode/plainNotice.ts).
        expect(found).toStrictEqual([]);
    });

    it('CONTROL: finds a call, a method handed on, a destructured name and a bracketed name, and skips a comment', () => {
        const planted = [
            "await vscode.window.showErrorMessage('Raw');",
            '// vscode.window.showWarningMessage is named here only',
            'const pop = vscode.window.showWarningMessage;',
            'const { showWarningMessage } = vscode.window;',
            'const { showErrorMessage: warn } = vscode.window;',
            "await vscode.window['showErrorMessage']('Raw');",
        ].join('\n');
        expect(directUses('src/x.ts', planted)).toStrictEqual([1, 3, 4, 5, 6]);
    });

    it('CONTROL: the door itself, read through the same file list, is the one place that calls VS Code', () => {
        const files = workingTreeFiles('src');
        expect(files).toContain(DOOR);
        expect(directUses(DOOR, readFileSync(join(ROOT, DOOR), 'utf8')).length).toBeGreaterThan(0);
    });
});
