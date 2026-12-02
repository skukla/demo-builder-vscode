/**
 * Which changed stylesheets really changed, for `scripts/check-css-baseline.mjs` (reflect proposal
 * R-283): one that differs only in comments, or in the spacing around them, cannot have moved
 * anything on a screen.
 *
 * Plain CommonJS so a jest suite and a `.mjs` script can both load it. Declarations: `cssComments.d.ts`.
 */

const { execFileSync } = require('child_process');
const { readFileSync } = require('fs');
const { join } = require('path');

/**
 * What CSS reads as one piece, first match wins: a string, an unquoted `url(...)`, an escape (the
 * blank that ends `\31 ` is part of it), or a run of blanks and comments. Comment-like text inside
 * the first two is their text, not a comment. Blanks are CSS's five, not `\s`: a non-breaking space
 * is an ordinary character to CSS.
 */
const PIECES =
    /"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|\burl\((?!\s*["'])(?:\\[\s\S]|[^)\\])*\)|\\[0-9a-f]{1,6}[ \t\r\n\f]?|\\[\s\S]|(?:[ \t\r\n\f]|\/\*[\s\S]*?(?:\*\/|$))+/gi;

/**
 * The stylesheet with its comments out and every run of blanks as one space.
 *
 * A run of comments with no blank in it stays a mark, because CSS reads `1px` and `1p`, comment, `x`
 * as different things, and `.a.b` and `.a .b` too. So an odd edit is refused, never waved through.
 */
function withoutComments(css) {
    return css
        .replace(PIECES, (piece) => {
            if (!/^([ \t\r\n\f]|\/\*)/.test(piece)) return piece;
            return /[ \t\r\n\f]/.test(piece.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '')) ? ' ' : '/**/';
        })
        .trim();
}

/** The two sides a range names, as `git diff` reads it. No `after`: the files on disk. */
function sidesOf(range, git) {
    const [, from, dots, to] = /^(.*?)(\.{2,3})(.*)$/.exec(range) ?? [];
    if (!dots) return { before: range };
    const [a, b] = [from || 'HEAD', to || 'HEAD'];
    return { before: dots === '...' ? git('merge-base', a, b).trim() : a, after: b };
}

/** The files of `files` that differ across `range` in more than comments and spacing. One with only one side does. */
function changedBeyondComments(root, range, files) {
    // The push hook runs with GIT_DIR set; inherited, it would read another repository than `root`.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    const git = (...args) =>
        execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const { before, after } = sidesOf(range, git);
    const textOf = (read) => {
        try {
            return withoutComments(read());
        } catch {
            return undefined;
        }
    };
    return files.filter((file) => {
        const was = textOf(() => git('show', `${before}:${file}`));
        const is = textOf(() => (after ? git('show', `${after}:${file}`) : readFileSync(join(root, file), 'utf8')));
        return was === undefined || is === undefined || was !== is;
    });
}

module.exports = { changedBeyondComments, withoutComments };
