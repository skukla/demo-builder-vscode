/**
 * The words of the question an uninstall asks when the SC's own things keep part of the datapack in the store
 * (DI-40): one set for the Datapacks screen's window, the question a Reset, a Delete, an Edit or Configure
 * asks, and the answer an agent reads to its user. Pure, so the webview and the extension share it.
 *
 * @module features/data-installer/holderWords
 */

import type { RemovalHolder } from './removalChanges';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';

/** The question, as the window's title. */
export const REMOVE_EVERYTHING_QUESTION = plain('Remove Everything?');

/** The answer that deletes them with the datapack. */
export const REMOVE_EVERYTHING = 'Remove Everything';

/** The answer that leaves them, and the part of the datapack they hold. */
export const KEEP_THESE = 'Keep These';

/**
 * How an agent answers it: words only an agent reads.
 *
 * @param list - where its answer holds the lines
 * @param call - what the call again passes, up to the answer's own value
 */
export const answerAdded = (list: string, call: string): string =>
    `Show the user every line of ${list}, and ask. Commerce does not record who made a thing, so on a shared store ` +
    `one may be a colleague's. Then call again with ${call}:"remove" to delete all of them with the datapack, or ${call}:"keep" ` +
    'to leave them, and the part of the datapack they hold, in Commerce. Never answer for the user.';

/** Each kind's name, and what goes with one of it. */
const KINDS: Readonly<
    Record<string, { name: PlainText; others?: readonly [PlainText, PlainText] }>
> = {
    b2b_companies: { name: plain('Company'), others: [plain('customer'), plain('customers')] },
    customers: { name: plain('Customer') },
    products: { name: plain('Product'), others: [plain('variant'), plain('variants')] },
    cart_rules: { name: plain('Cart Rule') },
    coupons: { name: plain('Coupon') },
    categories: { name: plain('Category') },
};

/** How a thing is tied to the datapack's container it was found in: "in" unless it only uses it. */
function tiedTo(kind: string, container: string): PlainText {
    if (container === 'attribute' || container === 'attribute option') return plain('using');
    return kind === 'cart_rules' ? plain('for') : plain('in');
}

/** "Company: Acme Industrial (3 customers)"; "Product: Acme Test Rack, in the category Racks". */
export function holderLine({ kind, name, others = 0, where }: RemovalHolder): PlainText {
    const words = KINDS[kind] ?? { name: plain('Item') };
    const [one, many] = words.others ?? [plain('more'), plain('more')];
    const with_ = others > 0 ? plainLine` (${others} ${others === 1 ? one : many})` : plain('');
    const container = where?.kind === 'set' ? 'attribute set' : where?.kind;
    const place =
        where && container
            ? plainLine`, ${tiedTo(kind, container)} the ${plainName(container)} ${plainName(where.name)}`
            : plain('');
    return plainLine`${words.name}: ${plainName(name)}${with_}${place}`;
}

/** What they do, and what Remove Everything does with them. */
export function holdersLead(datapack: string, count: number): PlainText {
    const pack = plainName(datapack);
    return count === 1
        ? plainLine`This keeps part of ${pack} in Commerce. Remove Everything deletes it too, for good.`
        : plainLine`These keep part of ${pack} in Commerce. Remove Everything deletes them too, for good.`;
}
