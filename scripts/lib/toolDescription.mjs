/**
 * A tool's description as its source writes it, whole (AI-96).
 *
 * The catalog generator took the first string literal after `description:`, and at most 200
 * characters of it, so a description written as several strings joined with `+`, or one long
 * string, ended mid-sentence in docs/systems/mcp-tools.md. This reads every joined piece.
 * A helper of scripts/generate-tool-catalog.mjs, not an instrument of its own.
 */

/** One string literal at the cursor: single, double or backtick quotes, escapes included. */
const LITERAL = /'(?:[^'\\]|\\[\s\S])*'|"(?:[^"\\]|\\[\s\S])*"|`(?:[^`\\]|\\[\s\S])*`/y;

/** The `+` that joins one literal to the next, with the space around it. */
const PLUS = /\s*\+\s*/y;

/**
 * The literal's text, without its quotes: a line or tab escape as a space, any other escape as
 * the character it escapes (`\'` to `'`), and a template's `${...}` as "…", since what it holds
 * is known only when the code runs.
 *
 * @param {string} literal
 * @returns {string}
 */
function textOf(literal) {
    return literal
        .slice(1, -1)
        .replace(/\$\{[^}]*\}/g, '…')
        .replace(/\\[ntr]/g, ' ')
        .replace(/\\([\s\S])/g, (_, ch) => (ch === '\n' ? '' : ch));
}

/**
 * The description written after the first `description:` in a tool's source window: every
 * string literal joined by `+`, in order. Empty when the description is not written as
 * literals (a constant, a call).
 *
 * @param {string} window - the tool's source, from its name to the next tool's
 * @returns {string}
 */
export function readDescription(window) {
    const key = /description:\s*/.exec(window);
    if (!key) return '';
    const parts = [];
    let at = key.index + key[0].length;
    for (;;) {
        LITERAL.lastIndex = at;
        const literal = LITERAL.exec(window);
        if (!literal) break;
        parts.push(textOf(literal[0]));
        PLUS.lastIndex = LITERAL.lastIndex;
        if (!PLUS.exec(window)) break;
        at = PLUS.lastIndex;
    }
    return parts.join('');
}
