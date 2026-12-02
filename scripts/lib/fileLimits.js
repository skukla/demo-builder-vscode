/**
 * How long a source file of each kind may be: the thresholds `/sop-scan` Agent 11 and CLAUDE.md
 * state, with Agent 11's exclusions. Shared by `tests/sop/god-file-ratchet.test.ts`, which holds
 * the tree to them, and `quick_check check`, which shows them for the files being changed.
 *
 * `.claude/hooks/rules/49-god-file.rule` carries its own copy, because a hook is shell.
 *
 * Plain CommonJS so a jest suite and a `.mjs` script can both load it. Declarations: `fileLimits.d.ts`.
 */

const { basename } = require('path');

/** The kind of a source file and its limit in lines, or null where none is stated. */
function limitFor(path) {
    if (path.includes('/handlers/')) return { kind: 'handler', limit: 500 };
    if (path.includes('/services/')) return { kind: 'service', limit: 400 };
    if (path.endsWith('.tsx')) return { kind: 'component', limit: 350 };
    if (path.includes('/utils/') || path.includes('/helpers/')) return { kind: 'util', limit: 300 };
    return null;
}

/** Agent 11's exclusions: tests, type definitions, barrels, config. */
function excluded(path) {
    const base = basename(path);
    if (base.includes('.test.') || base.includes('.spec.')) return true;
    if (['types.ts', 'interfaces.ts', 'index.ts', 'index.tsx'].includes(base)) return true;
    return path.includes('/config/');
}

module.exports = { limitFor, excluded };
