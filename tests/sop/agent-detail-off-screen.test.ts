/**
 * SOP (PL-124 slice 3): a response's `agentDetail` is the agent's field. It holds raw text and words
 * meant only for an agent ("Call again with changes:\"drop\""), so no screen ever draws it.
 *
 * Over every webview bundle, reached from `WEBVIEW_ENTRIES` in `esbuild.config.js` by the compiler's
 * module graph. The name is used for nothing else (the owner chose it over `detail`, which
 * screens use for a row's second line), so any read of it in a webview file is a break, whatever the
 * value's type: an answer typed inline is caught as surely as a `HandlerResponse`. Declaring the field
 * (the shared types are in the bundles' graph) is not a read.
 */

import { join } from 'path';
import * as ts from 'typescript';

const ROOT = join(__dirname, '..', '..');
const FIELD = 'agentDetail';

function isRead(node: ts.Node): boolean {
    if (ts.isPropertyAccessExpression(node)) return node.name.text === FIELD;
    if (ts.isElementAccessExpression(node)) {
        return ts.isStringLiteralLike(node.argumentExpression) && node.argumentExpression.text === FIELD;
    }
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const key = node.propertyName ?? node.name;
        return (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) && key.text === FIELD;
    }
    return false;
}

/** Every read of `agentDetail` in these files, as `file:line`. */
function agentDetailReads(sources: readonly ts.SourceFile[], root: string): string[] {
    const found: string[] = [];
    const visit = (node: ts.Node, source: ts.SourceFile): void => {
        if (isRead(node)) {
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
            found.push(`${source.fileName.replace(root, '')}:${line}`);
        }
        ts.forEachChild(node, (child) => visit(child, source));
    };
    sources.forEach((source) => visit(source, source));
    return found;
}

/** The build's own list of bundles, read from the build file as `webviewBundleClasses.ts` reads it. */
function webviewEntries(): string[] {
    const { WEBVIEW_ENTRIES } = require('../../esbuild.config.js') as { WEBVIEW_ENTRIES: Record<string, string> };
    return Object.values(WEBVIEW_ENTRIES).map((entry) => join(ROOT, entry));
}

function bundleSources(): ts.SourceFile[] {
    const parsed = ts.parseJsonConfigFileContent(
        ts.readConfigFile(join(ROOT, 'tsconfig.json'), ts.sys.readFile).config,
        ts.sys,
        ROOT,
    );
    const options = { ...parsed.options, noEmit: true, skipLibCheck: true };
    // `true`: parse with each node's `parent` set, which the destructuring check reads.
    const program = ts.createProgram(webviewEntries(), options, ts.createCompilerHost(options, true));
    return program
        .getSourceFiles()
        .filter((file) => file.fileName.startsWith(join(ROOT, 'src')) && !file.isDeclarationFile);
}

/** The same reader over one in-memory file, so the controls go through the real rule. */
function plantedReads(sourceText: string): string[] {
    const source = ts.createSourceFile('/planted.tsx', sourceText, ts.ScriptTarget.ES2020, true, ts.ScriptKind.TSX);
    return agentDetailReads([source], '');
}

describe("a response's agentDetail never reaches a screen (PL-124 slice 3)", () => {
    let sources: ts.SourceFile[];

    beforeAll(() => {
        sources = bundleSources();
    }, 180_000);

    it('reads every webview bundle, by the build list', () => {
        expect(webviewEntries().length).toBeGreaterThanOrEqual(9);
        expect(sources.length).toBeGreaterThan(100);
    });

    it('CONTROL, at the real scope: the walk reaches the declarations the bundles load and counts none as a read', () => {
        const declarations: string[] = [];
        const visit = (node: ts.Node, source: ts.SourceFile): void => {
            if (ts.isPropertySignature(node) && ts.isIdentifier(node.name) && node.name.text === FIELD) {
                declarations.push(source.fileName.replace(ROOT, ''));
            }
            ts.forEachChild(node, (child) => visit(child, source));
        };
        sources.forEach((source) => visit(source, source));

        expect(declarations).toEqual(
            // `SimpleResult` (src/types/results.ts) is in no bundle's graph, so only these two are reached.
            expect.arrayContaining(['/src/types/handlers.ts', '/src/core/vscode/withOperationProgress.ts']),
        );
        expect(agentDetailReads(sources.filter((s) => declarations.includes(s.fileName.replace(ROOT, ''))), ROOT)).toStrictEqual([]);
    });

    it('no webview file reads agentDetail', () => {
        expect(agentDetailReads(sources, ROOT)).toStrictEqual([]);
    });

    it('CONTROL: a read is found by property, by index, by destructuring, and on an inline type', () => {
        const planted = [
            'declare const res: { success: boolean; agentDetail?: string };',
            'const a = res.agentDetail;',
            "const b = res['agentDetail'];",
            'const { agentDetail } = res;',
            'const { agentDetail: renamed } = res;',
        ].join('\n');

        expect(plantedReads(planted)).toStrictEqual(['/planted.tsx:2', '/planted.tsx:3', '/planted.tsx:4', '/planted.tsx:5']);
    });

    it("CONTROL: a screen's own detail and the field's declaration are not breaks", () => {
        const planted = [
            'interface HandlerResponse { success: boolean; agentDetail?: string }',
            'declare const props: { label: string; detail?: string };',
            'const line = props.detail;',
        ].join('\n');

        expect(plantedReads(planted)).toStrictEqual([]);
    });
});
