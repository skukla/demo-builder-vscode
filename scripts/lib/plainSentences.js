/**
 * Every plain sentence Demo Builder has, where it lands, and the wording rules it breaks
 * (PL-124 slice 1, owner decision 7: "There should be a tool for managing plain English
 * sentences").
 *
 * A plain sentence is a `PlainText` made where it is written (`src/core/utils/plainText.ts`):
 * `plain('…')`, plainLine`…`, the first argument of `new PlainError(…)`, and a translator's own
 * `translated('…')`. `plainName(x)` is counted apart: it marks a name, not a sentence.
 *
 * "Where it lands" is read off the code around it: the field, prop, constant or call it is
 * given to, and the function it is in. It is not a traced screen; the file's area and whether it
 * is webview code (`ui/`) say which side draws it.
 *
 * Plain CommonJS for the same reason as `ownSentences.js`. Declarations: `plainSentences.d.ts`.
 */

const ts = require('typescript');
const { areaOf } = require('./ownSentences');
const { templateText } = require('./ownSentenceWords');
const { parse, enclosingFunctionName } = require('./ownSentenceProgram');

/**
 * A status code as a server gives it. Same pattern as `tests/sop/datapack-words.test.ts`
 * `RAW_STATUS`, which applies it to the data installer only; this applies it to every plain
 * sentence.
 */
const RAW_STATUS =
    /\b(answered|status|HTTP|code|returned|responded)\s*:?\s*([1-5]\d\d\b|\$\{\})|\b[45]\d\d (Bad Request|Unauthorized|Forbidden|Not Found|Conflict|Unprocessable)/i;
/** A snake_case key as an API names a field: "answered no total_count". */
const FIELD_NAME = /\b[a-z]+_[a-z][a-z_]*\b/;
const ROUTE = /\bV\d+\/|\/rest\/|\/api\/|\bgraphql\b|\w+\/\w+\/\w+/i;
const NODE_CODE =
    /\b(ENOENT|EACCES|EPERM|EEXIST|ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|EISDIR|ENOTDIR)\b/;
const STACK =
    /\bat \S+ \(|\b(TypeError|SyntaxError|ReferenceError|RangeError)\b|\[object Object\]|\bundefined\b|\bnull\b/;
const ZOD = /Expected \w+, received \w+|\binvalid_type\b|Invalid enum value|String must contain/;

/** Words that are capitalised wherever they sit in a sentence. */
const PROPER = new Set(
    (
        'Demo Builder Commerce Adobe GitHub DA.live App API Mesh VS Code Edge Delivery Services ' +
        'Console Claude Helix Node I Admin Catalog Service Data Installer Datapacks My ACO ACCS ' +
        'PaaS SaaS Cloud Manager Experience Manager Assets Configuration Store Stores Activity ' +
        'Dashboard Integrations Storefront Reset Delete Edit Configure Clear OK Sync Update'
    ).split(' ')
);

const LIBRARY_RULES = [
    ['a status code', RAW_STATUS],
    ['an API route', ROUTE],
    // Also catches an agent tool's name (`list_orgs`): words only an agent should read (slice 3's `detail`).
    ['a field or tool name', FIELD_NAME],
    ['a Node error code', NODE_CODE],
    ['stack or runtime words', STACK],
    ['a zod message', ZOD],
];

/**
 * The rules a plain sentence breaks. `titleCase` is a heuristic and only reported: a sentence
 * (it ends in . ? or !) with two capitalised words beside each other, mid-sentence, that are not
 * names and not inside quotes. Labels (no end mark) may be Title Case by the owner's rule.
 */
function ruleBreaks(text) {
    const found = [];
    if (text.includes('·')) found.push({ rule: 'middle dot', enforced: true });
    for (const [rule, pattern] of LIBRARY_RULES) {
        if (pattern.test(text)) found.push({ rule: `library words: ${rule}`, enforced: true });
    }
    if (looksTitleCased(text)) found.push({ rule: 'Title Case in a sentence', enforced: false });
    return found;
}

function looksTitleCased(text) {
    if (!/[.?!]["']?$/.test(text.trim())) return false;
    const unquoted = text.replace(/"[^"]*"|“[^”]*”|'[^'\s][^']*'/g, ' ');
    const sentences = unquoted.split(/[.?!:]\s+/);
    return sentences.some((sentence) => {
        const words = sentence.trim().split(/\s+/).slice(1);
        let run = 0;
        for (const word of words) {
            const bare = word.replace(/[^\w.'-]/g, '');
            const capital = /^[A-Z][a-z]/.test(bare) && !PROPER.has(bare);
            run = capital ? run + 1 : 0;
            if (run >= 2) return true;
        }
        return false;
    });
}

const MAKERS = new Set(['plain', 'translated', 'plainName']);

function literalText(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isTemplateExpression(node)) return templateText(node);
    return undefined;
}

/** What the words are given to: a field, a prop, a constant, a call. */
function landing(node) {
    for (let at = node.parent; at && !ts.isSourceFile(at); at = at.parent) {
        if (ts.isPropertyAssignment(at) && at.name) return `field ${at.name.getText()}`;
        if (ts.isJsxAttribute(at)) return `prop ${at.name.getText()}`;
        if (ts.isVariableDeclaration(at)) return `const ${at.name.getText()}`;
        if (ts.isNewExpression(at)) return `new ${at.expression.getText()}`;
        if (ts.isCallExpression(at)) return `${at.expression.getText().replace(/\s+/g, '')}(…)`;
        if (ts.isReturnStatement(at) || ts.isArrowFunction(at)) return 'returned';
        if (ts.isStatement(at)) break;
    }
    return 'in place';
}

function sentenceOf(node) {
    if (
        ts.isTaggedTemplateExpression(node) &&
        ts.isIdentifier(node.tag) &&
        node.tag.text === 'plainLine'
    ) {
        return { maker: 'plainLine', text: literalText(node.template), at: node };
    }
    if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        MAKERS.has(node.expression.text)
    ) {
        const arg = node.arguments[0];
        const text = arg && literalText(arg);
        if (node.expression.text === 'plainName')
            return { maker: 'plainName', text: arg ? arg.getText() : '', at: node };
        return text === undefined ? undefined : { maker: node.expression.text, text, at: node };
    }
    if (
        ts.isNewExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'PlainError'
    ) {
        const arg = node.arguments && node.arguments[0];
        // Its words are listed where they are made (`plain(…)` inside); only a constant is listed here.
        if (
            !arg ||
            literalText(arg) !== undefined ||
            ts.isCallExpression(arg) ||
            ts.isTaggedTemplateExpression(arg)
        )
            return undefined;
        return { maker: 'PlainError', text: `(${arg.getText()})`, at: node };
    }
    return undefined;
}

/** Every plain sentence and name in one source (its text, or the file already parsed). */
function plainSentencesIn(file, source) {
    const sourceFile = typeof source === 'string' ? parse(file, source) : source;
    const out = [];
    const visit = (node) => {
        const found = sentenceOf(node);
        if (found) {
            const line =
                sourceFile.getLineAndCharacterOfPosition(found.at.getStart(sourceFile)).line + 1;
            const inPlainError =
                ts.isNewExpression(found.at.parent) &&
                found.at.parent.expression.getText() === 'PlainError';
            out.push({
                file,
                line,
                area: areaOf(file),
                side: /\/ui\//.test(file) || file.endsWith('.tsx') ? 'webview' : 'extension',
                maker: inPlainError ? 'PlainError' : found.maker,
                text: found.text,
                landsIn: landing(found.at),
                inFunction: enclosingFunctionName(found.at) || undefined,
                breaks:
                    found.maker === 'plainName' || found.maker === 'PlainError'
                        ? []
                        : ruleBreaks(found.text),
            });
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return out;
}

/** Sentences written the same way in two or more places: each group could be one constant. */
function duplicates(sentences) {
    const byText = new Map();
    for (const s of sentences) {
        if (s.maker === 'plainName' || s.maker === 'PlainError') continue;
        byText.set(s.text, [...(byText.get(s.text) ?? []), s]);
    }
    return [...byText.entries()]
        .filter(([, at]) => at.length > 1)
        .map(([text, at]) => ({ text, at: at.map((s) => `${s.file}:${s.line}`) }));
}

/**
 * Own sentences not yet plain that ALREADY break a wording rule (`HTTP ${status}`, "answered no
 * total_count"): slice 2's worklist, since marking them plain as they are would carry the break.
 * Read from each site's fixed words; a site with none of its own is skipped.
 */
function ownRuleBreaks(sites) {
    return sites
        .filter((s) => s.words)
        .map((s) => ({
            at: `${s.file}:${s.line}`,
            kind: s.kind,
            words: s.words,
            breaks: ruleBreaks(s.words).filter((b) => b.enforced),
        }))
        .filter((s) => s.breaks.length > 0);
}

/**
 * The file that defines `notYetPlain`: its definition and doc comment are not uses, so every count
 * of the debt leaves it out (`plain-text-debt.test.ts`, the report and the worklist alike).
 */
const DEBT_DEFINED_IN = 'src/core/utils/plainText.ts';

/** The two shapes a use of `notYetPlain` takes: a call, or the function handed on. */
const DEBT_SHAPES = [
    { kind: 'call', pattern: /\bnotYetPlain\(/gu },
    { kind: 'handedOn', pattern: /\(notYetPlain\)/gu },
];

/**
 * Where each use of `notYetPlain` sits in a source (`.map(notYetPlain)` counts as one use, the
 * import does not): `{ line, kind }`, in source order. `plain_words gaps --debt` lists these.
 */
function debtSites(source) {
    const lineAt = (index) => source.slice(0, index).split('\n').length;
    return DEBT_SHAPES.flatMap(({ kind, pattern }) =>
        [...source.matchAll(pattern)].map((m) => ({ at: m.index, kind }))
    )
        .sort((a, b) => a.at - b.at)
        .map(({ at, kind }) => ({ line: lineAt(at), kind }));
}

/**
 * How many uses of `notYetPlain` a source holds: `debtSites`, counted, so the listing and the
 * count cannot disagree. `tests/sop/plain-text-debt.test.ts` counts its ceiling with this.
 */
function debtUses(source) {
    return debtSites(source).length;
}

module.exports = {
    ruleBreaks,
    plainSentencesIn,
    duplicates,
    ownRuleBreaks,
    debtUses,
    debtSites,
    DEBT_DEFINED_IN,
};
