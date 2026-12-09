/**
 * Human names for the service's data-type codes.
 *
 * The service ships no display name. Both catalogue calls answer with a
 * `description` instead, and it is a sentence about the operation rather than a
 * label: `get-export-data-types` says "Export product attributes", and
 * `get-processor-order` says "Import attribute sets with loop processing and
 * group creation". One is mode-flavoured, the other leaks the processor's
 * internals, and neither belongs on a checkbox.
 *
 * So the label is DERIVED from the code. The alternative — a hand-written map
 * of the 21 current types — reads better for one or two awkward names and then
 * goes stale the moment the service adds a type, showing a raw code again in
 * the one case nobody is watching for. Derivation degrades gracefully instead.
 * The one exception is a code with no underscore to split on (`giftcards`).
 *
 * This is presentation only. The code stays the value sent.
 *
 * @module features/data-installer/ui/dataTypeLabel
 */

/**
 * Words mechanical casing gets wrong. `b2b` covers five of the 21 codes, so it
 * is the rule rather than the exception it looks like.
 */
const ACRONYMS: Record<string, string> = {
    b2b: 'B2B',
    // Adobe Commerce Optimizer's kinds: `aco_price_books` → "ACO Price Books".
    aco: 'ACO',
};

/**
 * Codes casing alone cannot name: words that run together, or a Commerce name an SC would not
 * recognise. The code stays the value sent. `source_items` is how many of each product sit in each
 * warehouse: "Stock Quantities" (owner, 2026-11-09, walk F125), not "Sources" (the warehouses, a kind
 * of their own) nor "Stocks" (groups of warehouses, also their own).
 */
const JOINED_CODES: Record<string, string> = {
    giftcards: 'Gift Cards',
    source_items: 'Stock Quantities',
};

/**
 * A data type's code as a human name: `attribute_sets` → "Attribute Sets".
 *
 * Title Case, as anything that names a thing is here (dialog design rules).
 */
export function dataTypeLabel(code: string): string {
    const joined = JOINED_CODES[code];
    if (joined) {
        return joined;
    }
    const words = code.split('_').filter(Boolean);
    if (words.length === 0) {
        return code;
    }
    return words.map(renderWord).join(' ');
}

/** The label as a sentence writes it: small letters, but for the acronyms ("B2B companies", never "b2b"). */
export function dataTypeWords(code: string): string {
    const kept = new Set(Object.values(ACRONYMS));
    return dataTypeLabel(code)
        .split(' ')
        .map((word) => (kept.has(word) ? word : word.toLowerCase()))
        .join(' ');
}

/** Words a Title Case name keeps small unless it leads. */
const SMALL_WORDS = new Set(['to', 'of', 'and']);

/** Acronyms stay upper wherever they fall; every other word leads with a capital, bar the small ones. */
function renderWord(word: string, index: number): string {
    const acronym = ACRONYMS[word.toLowerCase()];
    if (acronym) {
        return acronym;
    }
    if (index > 0 && SMALL_WORDS.has(word)) {
        return word;
    }
    return word.charAt(0).toUpperCase() + word.slice(1);
}
