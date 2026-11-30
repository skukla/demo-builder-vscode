/**
 * Which function a call reaches (PL-124 slice 1), by the file's own functions and its imports, so a
 * failure helper is the one actually called and not another function of the same name.
 *
 * Resolves `@/…` and relative specifiers to tracked files (`.ts`, `.tsx`, `/index.ts`), follows a
 * barrel's `export { x } from` and `export * from` a few steps, and reads `this.x(…)` as the file's
 * own method. A call through any other object (`client.x(…)`) is not resolved.
 */

const path = require('path');
const ts = require('typescript');

const BARREL_DEPTH = 4;

function resolveSpecifier(file, spec, files) {
    let base;
    if (spec.startsWith('@/')) base = `src/${spec.slice(2)}`;
    else if (spec.startsWith('.')) base = path.posix.join(path.posix.dirname(file), spec);
    else return undefined;
    return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base].find((candidate) =>
        files.has(candidate)
    );
}

/** Per file: imported local name → { from, name }, and re-exports for barrels. */
function moduleTable(file, sourceFile, files) {
    const imports = new Map();
    const reexports = { named: new Map(), star: [] };
    for (const statement of sourceFile.statements) {
        const spec =
            statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
                ? statement.moduleSpecifier.text
                : undefined;
        const from = spec && resolveSpecifier(file, spec, files);
        if (!from) continue;
        if (ts.isImportDeclaration(statement)) {
            const bindings = statement.importClause?.namedBindings;
            if (bindings && ts.isNamedImports(bindings)) {
                for (const el of bindings.elements)
                    imports.set(el.name.text, { from, name: (el.propertyName ?? el.name).text });
            }
        } else if (ts.isExportDeclaration(statement)) {
            if (!statement.exportClause) reexports.star.push(from);
            else if (ts.isNamedExports(statement.exportClause)) {
                for (const el of statement.exportClause.elements)
                    reexports.named.set(el.name.text, {
                        from,
                        name: (el.propertyName ?? el.name).text,
                    });
            }
        }
    }
    return { imports, reexports };
}

/**
 * A resolver over the whole tree: `resolve(file, call)` gives the `file::name` key of the function a
 * call reaches, when it is one of the tree's own (`defined` holds those keys).
 */
function callResolver(parsed, defined) {
    const files = new Set(parsed.map((p) => p.file));
    const tables = new Map(
        parsed.map(({ file, sourceFile }) => [file, moduleTable(file, sourceFile, files)])
    );
    const exported = (file, name, depth = 0) => {
        if (defined.has(`${file}::${name}`)) return `${file}::${name}`;
        const table = tables.get(file);
        if (!table || depth > BARREL_DEPTH) return undefined;
        const named = table.reexports.named.get(name);
        if (named) return exported(named.from, named.name, depth + 1);
        for (const from of table.reexports.star) {
            const found = exported(from, name, depth + 1);
            if (found) return found;
        }
        return undefined;
    };
    return (file, call) => {
        const callee = call.expression;
        if (ts.isPropertyAccessExpression(callee)) {
            const own = `${file}::${callee.name.text}`;
            return callee.expression.kind === ts.SyntaxKind.ThisKeyword && defined.has(own)
                ? own
                : undefined;
        }
        if (!ts.isIdentifier(callee)) return undefined;
        const local = `${file}::${callee.text}`;
        if (defined.has(local)) return local;
        const imported = tables.get(file)?.imports.get(callee.text);
        return imported ? exported(imported.from, imported.name) : undefined;
    };
}

module.exports = { callResolver };
