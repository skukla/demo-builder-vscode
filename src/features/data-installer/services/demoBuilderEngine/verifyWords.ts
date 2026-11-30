/**
 * The install check in words, for an install's note and the agent tools: what was checked, what
 * differs, and what was left out and why. Split out of `verifyInstall.ts`, which does the checking.
 *
 * @module features/data-installer/services/demoBuilderEngine/verifyWords
 */

import type { InstallCheck } from '../../types';
import { andList } from '@/core/utils/andList';

const productCount = (n: number): string => (n === 1 ? '1 product' : `${n.toLocaleString('en-US')} products`);

/** The check in one sentence, for the end of an install's note. */
export function checkLine(check: InstallCheck): string {
    const checked = `Checked ${check.checked.toLocaleString('en-US')} ${check.checked === 1 ? 'product' : 'products'} against the datapack`;
    return `${checked}: ${findingsOf(check)}.${leftOutOf(check)}${alreadyThereOf(check)}`;
}

/**
 * The products a reinstall kept, said beside the verdict. "All match" over 1,948 products once hid
 * 100 left out (2026-11-06): their values were blanked by the install itself, which reads the same
 * as an SC's edit, so only a check of every product shows them. Ones the SC deleted are said as
 * deleted, as the install note's "Left out 1 item deleted in the Admin." (`keptLine`).
 */
function leftOutOf(check: InstallCheck): string {
    const { leftOut: changed = 0, leftOutDeleted: deleted = 0 } = check;
    const parts = [[changed, 'kept as changed'], [deleted, 'deleted']] as const;
    const said = parts.filter(([n]) => n > 0).map(([n, how]) => `${productCount(n)} ${how} in the Admin`);
    if (said.length === 0) return '';
    return ` It left out ${said.join(' and ')}; verify_datapack_install checks those too.`;
}

/** What the store had before the install: left as it was and not checked (DI-19), never a difference. */
function alreadyThereOf(check: InstallCheck): string {
    const n = check.alreadyThere ?? 0;
    if (n === 0) return '';
    return ` ${productCount(n)} ${n === 1 ? 'was' : 'were'} already in your store, so it left ${n === 1 ? 'it as it is' : 'them as they are'} and did not check ${n === 1 ? 'it' : 'them'}.`;
}

/** Each kind of difference with its count, or "all match". */
function findingsOf(check: InstallCheck): string {
    if (check.verdict === 'matches') return 'all match';
    const counted = (count: number, one: string, many: string, rest: string) =>
        `${count.toLocaleString('en-US')} ${count === 1 ? one : many} ${rest}`;
    const rows: Array<[count: number, one: string, many: string, rest: string]> = [
        [check.missing.count, 'product', 'products', 'missing from Commerce'],
        [check.configurablesWithoutOptions.count, 'configurable product', 'configurable products', 'with no options'],
        [check.configurablesDiffer.count, 'configurable product', 'configurable products', 'with other options or children'],
        [check.valuesDiffer.count, 'attribute value', 'attribute values', 'not as in the datapack'],
        [check.pricesDiffer.count, 'price', 'prices', 'not as in the datapack'],
    ];
    return andList(rows.filter(([count]) => count > 0).map((row) => counted(...row)));
}
