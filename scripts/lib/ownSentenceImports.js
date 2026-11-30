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
/** Per file: class name → the name its `extends` clause gives. */
function classBases(sourceFile) {
    const out = new Map();
    const visit = (node) => {
        if (ts.isClassDeclaration(node) && node.name) {
            const ext = (node.heritageClauses ?? []).find(
                (h) => h.token === ts.SyntaxKind.ExtendsKeyword
            );
            const base = ext && ext.types[0] ? ext.types[0].expression.getText() : undefined;
            out.set(node.name.text, base);
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return out;
}

function enclosingClassName(node) {
    for (let at = node.parent; at; at = at.parent) {
        if (ts.isClassDeclaration(at)) return at.name ? at.name.text : undefined;
    }
    return undefined;
}

/**
 * A resolver over the whole tree: `resolve(file, call)` gives the `file::name` key of the function a
 * call reaches, when it is one of the tree's own (`defined` holds those keys). `this.x(…)` is the
 * class's own method, or its base class's (`this.showError(…)` in a command reaches
 * `BaseCommand.showError`), followed up the `extends` chain through imports.
 */
function callResolver(parsed, defined) {
    const files = new Set(parsed.map((p) => p.file));
    const tables = new Map(
        parsed.map(({ file, sourceFile }) => [file, moduleTable(file, sourceFile, files)])
    );
    const bases = new Map(parsed.map(({ file, sourceFile }) => [file, classBases(sourceFile)]));
    /**
     * Where a name used in `file` is defined, as `{ file, name }` (an import or a barrel can rename
     * it). `has(file, name)` says what counts as defined: a function, or a class.
     */
    const definedBy = (has) => {
        const follow = (file, name, depth = 0) => {
            if (has(file, name)) return { file, name };
            const table = tables.get(file);
            if (!table || depth > BARREL_DEPTH) return undefined;
            const named = table.reexports.named.get(name);
            if (named) return follow(named.from, named.name, depth + 1);
            for (const from of table.reexports.star) {
                const found = follow(from, name, depth + 1);
                if (found) return found;
            }
            return undefined;
        };
        return (file, name) => {
            if (has(file, name)) return { file, name };
            const imported = tables.get(file)?.imports.get(name);
            return imported ? follow(imported.from, imported.name) : undefined;
        };
    };
    const functionAt = definedBy((file, name) => defined.has(`${file}::${name}`));
    const classAt = definedBy((file, name) => bases.get(file)?.has(name) ?? false);
    const method = (file, className, name, depth = 0) => {
        if (!className || depth > BARREL_DEPTH) return undefined;
        if (defined.has(`${file}::${name}`)) return `${file}::${name}`;
        const base = bases.get(file)?.get(className);
        const at = base && classAt(file, base);
        return at ? method(at.file, at.name, name, depth + 1) : undefined;
    };
    return (file, call) => {
        const callee = call.expression;
        if (ts.isPropertyAccessExpression(callee)) {
            if (callee.expression.kind !== ts.SyntaxKind.ThisKeyword) return undefined;
            return method(file, enclosingClassName(call), callee.name.text);
        }
        if (!ts.isIdentifier(callee)) return undefined;
        const at = functionAt(file, callee.text);
        return at ? `${at.file}::${at.name}` : undefined;
    };
}

module.exports = { callResolver };
