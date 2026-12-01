/**
 * SOP (PL-124 slice 3): a response's `detail` is the agent's field. It holds raw text and words
 * meant only for an agent ("Call again with changes:\"drop\""), so no screen ever draws it.
 *
 * Over every webview bundle, reached from `WEBVIEW_ENTRIES` in `esbuild.config.js` by the compiler's
 * module graph. "Detail" is a common word on screens (a row's second line, a checkbox's hint), so the
 * rule asks the type checker which `detail` is read: only one declared on `HandlerResponse`,
 * `SimpleResult` or `OperationOutcome` is a break.
 */

import { join } from 'path';
import * as ts from 'typescript';

const ROOT = join(__dirname, '..', '..');

/** The answer types whose `detail` is for agents only. */
const AGENT_ONLY = new Set(['HandlerResponse', 'SimpleResult', 'OperationOutcome']);

function declaredOnAgentType(symbol: ts.Symbol | undefined): boolean {
    return (symbol?.declarations ?? []).some((declaration) => {
        const owner = declaration.parent;
        return ts.isInterfaceDeclaration(owner) && AGENT_ONLY.has(owner.name.text);
    });
}

function detailSymbolOfBinding(element: ts.BindingElement, checker: ts.TypeChecker): ts.Symbol | undefined {
    const key = element.propertyName ?? element.name;
    if (!ts.isIdentifier(key) || key.text !== 'detail') return undefined;
    return checker.getTypeAtLocation(element.parent).getProperty('detail');
}

/** Every read of an agent-only `detail` in these files, as `file:line`. */
function agentDetailReads(sources: readonly ts.SourceFile[], checker: ts.TypeChecker, root: string): string[] {
    const found: string[] = [];
    const visit = (node: ts.Node, source: ts.SourceFile): void => {
        let symbol: ts.Symbol | undefined;
        if (ts.isPropertyAccessExpression(node) && node.name.text === 'detail') {
            symbol = checker.getSymbolAtLocation(node.name);
        } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
            symbol = detailSymbolOfBinding(node, checker);
        }
        if (declaredOnAgentType(symbol)) {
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

/**
 * Where the bundle program says `HandlerResponse` is declared, read off every use of the name.
 * The rule matches by declaration, so a program that cannot resolve the type would pass silently.
 */
function handlerResponseHomes(sources: readonly ts.SourceFile[], checker: ts.TypeChecker): Set<string> {
    const homes = new Set<string>();
    const visit = (node: ts.Node): void => {
        if (ts.isIdentifier(node) && node.text === 'HandlerResponse') {
            let symbol = checker.getSymbolAtLocation(node);
            if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
            symbol?.declarations?.forEach((d) => homes.add(d.getSourceFile().fileName.replace(ROOT, '')));
        }
        ts.forEachChild(node, visit);
    };
    sources.forEach(visit);
    return homes;
}

function bundleProgram(): { sources: ts.SourceFile[]; checker: ts.TypeChecker } {
    const parsed = ts.parseJsonConfigFileContent(
        ts.readConfigFile(join(ROOT, 'tsconfig.json'), ts.sys.readFile).config,
        ts.sys,
        ROOT,
    );
    const program = ts.createProgram(webviewEntries(), { ...parsed.options, noEmit: true, skipLibCheck: true });
    const sources = program
        .getSourceFiles()
        .filter((file) => file.fileName.startsWith(join(ROOT, 'src')) && !file.isDeclarationFile);
    return { sources, checker: program.getTypeChecker() };
}

/** The same reader over one in-memory file, so the controls go through the real rule. */
function plantedReads(sourceText: string): string[] {
    const name = '/planted.tsx';
    const options: ts.CompilerOptions = { jsx: ts.JsxEmit.Preserve, noLib: true, target: ts.ScriptTarget.ES2020, noResolve: true };
    const host = ts.createCompilerHost(options);
    const original = host.getSourceFile.bind(host);
    host.getSourceFile = (fileName, languageVersion) =>
        fileName === name
            ? ts.createSourceFile(name, sourceText, languageVersion, true, ts.ScriptKind.TSX)
            : original(fileName, languageVersion);
    const program = ts.createProgram([name], options, host);
    const source = program.getSourceFile(name);
    return source ? agentDetailReads([source], program.getTypeChecker(), '') : [];
}

describe("a response's detail never reaches a screen (PL-124 slice 3)", () => {
    let bundle: { sources: ts.SourceFile[]; checker: ts.TypeChecker };

    beforeAll(() => {
        bundle = bundleProgram();
    }, 180_000);

    it('reads every webview bundle, by the build list', () => {
        expect(webviewEntries().length).toBeGreaterThanOrEqual(9);
        expect(bundle.sources.length).toBeGreaterThan(100);
    });

    it('CONTROL, at the real scope: the bundles resolve HandlerResponse to its declaration', () => {
        expect([...handlerResponseHomes(bundle.sources, bundle.checker)]).toContain('/src/types/handlers.ts');
    });

    it('no webview file reads the detail of HandlerResponse, SimpleResult or OperationOutcome', () => {
        expect(agentDetailReads(bundle.sources, bundle.checker, ROOT)).toStrictEqual([]);
    });

    it('CONTROL: a read of a response detail is found, by property and by destructuring', () => {
        const planted = [
            'interface HandlerResponse { success: boolean; error?: string; detail?: string }',
            'declare const res: HandlerResponse;',
            'const shown = res.detail;',
            'const { detail } = res;',
        ].join('\n');

        expect(plantedReads(planted)).toEqual(['/planted.tsx:3', '/planted.tsx:4']);
    });

    it("CONTROL: a screen's own detail (a row's second line) is not a break", () => {
        const planted = [
            'interface WorkRowProps { label: string; detail?: string }',
            'declare const props: WorkRowProps;',
            'const line = props.detail;',
            'const { detail } = props;',
        ].join('\n');

        expect(plantedReads(planted)).toStrictEqual([]);
    });
});
