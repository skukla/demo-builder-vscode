/**
 * Which attributes take options from a pack, by how they are entered (`frontend_input`).
 *
 * Only a dropdown, a multi-select and a swatch do. A yes/no attribute has Yes and No from Commerce:
 * an option sent to one is stored and never listed (Magento 2.4.7, `Eav/Model/Entity/Attribute/
 * OptionManagement.php` `add`, whose list is `Source/Boolean.php`'s), so nothing can choose it. Five
 * packs of ours gave every yes/no attribute an API reference's sample option, "string", and an install
 * over a store that had the attributes stopped when it was not listed (DI-32). Every path that reads a
 * pack's options asks here, of the pack's row and, where it is known, of the store's attribute.
 *
 * @module features/data-installer/services/demoBuilderEngine/attributeInputs
 */

import type { StoreAttribute } from './productLookups';
import { SWATCH_INPUTS } from './swatchCarry';

/** Inputs whose stored values are option ids, and whose values a pack writes as option labels. */
export const OPTION_INPUTS: ReadonlySet<string> = new Set(['select', 'multiselect']);

/** Whether an attribute entered this way takes options; one whose input is not said does. */
export function takesOptions(input: unknown): boolean {
    if (input === undefined) return true;
    return OPTION_INPUTS.has(String(input)) || SWATCH_INPUTS.has(String(input));
}

/** The same of an attribute row, a pack's or a store's copy in pack form. */
export function rowTakesOptions(row: unknown): boolean {
    return takesOptions(
        (row as { attribute?: { frontend_input?: unknown } } | undefined)?.attribute?.frontend_input,
    );
}

/** The values Commerce's own Yes and No have. */
const YES_NO_VALUES = new Set(['1', '0']);

/** A store's attribute as a save reads it: a yes/no one with Yes and No alone, whatever else it answers. */
export function withOwnYesNo<T extends StoreAttribute>(attribute: T): T {
    if (attribute.frontend_input !== 'boolean' || !attribute.options) return attribute;
    return {
        ...attribute,
        options: attribute.options.filter((o) => YES_NO_VALUES.has(String(o.value))),
    };
}

/** An attribute's flags: `is_unique`, `is_searchable`, `used_in_product_listing`. */
const FLAG = /^(?:is|used)_/u;

/**
 * An attribute without the flags that say "string", the sample text of an API reference, so Commerce
 * uses its own default. It would store one as 0, no (the same source: the column is a number), which
 * happens to be that default for each flag seen so; leaving it out says what the pack says, nothing.
 */
export function withoutSampleFlags<T extends Record<string, unknown>>(attribute: T): T {
    return Object.fromEntries(
        Object.entries(attribute).filter(
            ([name, value]) => !(FLAG.test(name) && value === 'string'),
        ),
    ) as T;
}
