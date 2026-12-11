/**
 * SOP (PL-124 slice 3): a response's `agentDetail` is the agent's field. It holds raw text and words
 * meant only for an agent ("Call again with changes:\"drop\""), so no screen ever draws it.
 *
 * Over every webview bundle, reached from `WEBVIEW_ENTRIES` in `esbuild.config.js` by following value
 * imports, as the build does: esbuild drops an `import type`, so a file reached only through one ships
 * in no bundle. (The compiler's own graph follows type imports too, and so counted extension code such
 * as `withOperationProgress.ts`, which reads the field to decide whether a retry can help, as screen
 * code; PL-106, 2026-12-10.) The name is used for nothing else (the owner chose it over `detail`, which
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

/** Whether an import or re-export brings in types only, which the build drops. */
function isTypeOnly(statement: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
    if (ts.isExportDeclaration(statement)) {
        const named = statement.exportClause && ts.isNamedExports(statement.exportClause) ? statement.exportClause : undefined;
        return statement.isTypeOnly || (!!named && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly));
    }
    const clause = statement.importClause;
    if (!clause) return false;
    if (clause.isTypeOnly) return true;
    if (clause.name) return false;
    const bindings = clause.namedBindings;
    return !!bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0 && bindings.elements.every((e) => e.isTypeOnly);
}

function bundleSources(): ts.SourceFile[] {
    const parsed = ts.parseJsonConfigFileContent(
        ts.readConfigFile(join(ROOT, 'tsconfig.json'), ts.sys.readFile).config,
        ts.sys,
        ROOT,
    );
    const options = { ...parsed.options, noEmit: true, skipLibCheck: true };
    const host = ts.createCompilerHost(options, true);
    const reached = new Map<string, ts.SourceFile>();
    const queue = [...webviewEntries()];
    while (queue.length > 0) {
        const file = queue.shift() as string;
        if (reached.has(file)) continue;
        // `true`: parse with each node's `parent` set, which the destructuring check reads.
        const source = ts.createSourceFile(file, ts.sys.readFile(file) ?? '', ts.ScriptTarget.Latest, true);
        reached.set(file, source);
        for (const statement of source.statements) {
            if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
            if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier) || isTypeOnly(statement)) continue;
            const resolved = ts.resolveModuleName(statement.moduleSpecifier.text, file, options, host).resolvedModule;
            if (resolved && !resolved.isExternalLibraryImport && resolved.resolvedFileName.startsWith(join(ROOT, 'src'))) {
                queue.push(resolved.resolvedFileName);
            }
        }
    }
    return [...reached.values()].filter((file) => !file.isDeclarationFile);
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

    it('CONTROL, at the real scope: the walk ships what a value import reaches, and skips a type-only one', () => {
        const files = sources.map((s) => s.fileName.replace(ROOT, ''));
        // The progress window and the module it imports a value from, both in the dashboard bundles.
        expect(files).toEqual(
            expect.arrayContaining([
                '/src/core/ui/components/feedback/OperationProgressModal.tsx',
                '/src/core/utils/fixWithAi.ts',
            ]),
        );
        // Reached only through `import type` (packSave.ts), which the build drops.
        expect(files).not.toContain('/src/core/vscode/withOperationProgress.ts');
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
