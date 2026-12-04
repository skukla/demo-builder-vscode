/**
 * What a removal says about the changes it found (datapack-engine step 05): the SC's edits to what
 * a pack made, from the preview's own `keep`: counted by type for the save question, and as the one
 * sentence `uninstall_datapack` reads. Pure, so the webview and the extension share it.
 *
 * @module features/data-installer/removalChanges
 */

import { KIND_NOUNS } from './pickableKinds';
import type { ChangePreview } from './services/demoBuilderEngine/storeChanges';
import { dataTypeWords } from './ui/dataTypeLabel';
import { plainJoin, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';

/** How a removal answers for the changes it found: save them first, or lose them. */
export type ChangesAnswer = 'keep' | 'drop';

/** The SC's changes in one kind: how many, and at most a few of their names. */
export interface ChangedKind {
    kind: string;
    count: number;
    names: string[];
}

/**
 * One thing that keeps part of the datapack in the store, as the question names it (DI-40): its kind and
 * name, how many more go with it, and where it was found.
 */
export interface RemovalHolder {
    kind: string;
    name: string;
    /** A company's customers, a product's variants. */
    others?: number;
    /** The datapack's container it is in, by the store's name. */
    where?: { kind: string; name: string };
}

/** The SC's answer about them: everything goes, or they stay and so does what they hold. */
export type AddedAnswer = 'remove' | 'keep';

/** What a removal would lose, as the confirm is told it (`get-datapack-removal-changes`). */
export interface DatapackRemovalChanges {
    count: number;
    kinds: ChangedKind[];
    /** "You changed 3 things since it was installed: …"; none with nothing changed. */
    sentence?: PlainText;
    /** The demo's pack by the name the SC knows it, when it is theirs: saving goes there (Save). */
    packName?: string;
    /** `demoBuilder.dataInstaller.changesOnRemoval` is `save`, so nobody needs asking. */
    alwaysSave: boolean;
    /**
     * What the SC added by hand since the install, by type: what a save would take that the pack does
     * not hold (`addedSinceInstall`, step-07 E1). Only when asked for (`added: true`): Save Changes.
     */
    added?: ChangedKind[];
    /** What keeps part of the datapack in the store (DI-40). Only when asked for (`holders: true`): an uninstall, and a switch to a different datapack. */
    holders?: RemovalHolder[];
    /** The website the demo's pack is on, by its name in the store: the Switch question names it (walk F146). */
    websiteName?: string;
}

/** One data type on an install record, and how many things of it the record lists. */
export interface RecordedKind {
    kind: string;
    count: number;
}

/**
 * What an uninstall of a pack takes (`get-datapack-removal-scope`): what its install record lists,
 * counted by data type in install order, whatever is sent; the Uninstall question's type table
 * (step 03, S7). Null when there is no record: the Data Installer service installed it, and its
 * removal points to Clear Demo Data.
 */
export interface DatapackRemovalScope {
    kinds: RecordedKind[] | null;
}

/** The nouns for the kinds an SC cannot pick but a pack can make. */
const OTHER_NOUNS: Readonly<Record<string, readonly [string, string]>> = {
    attribute_options: ['attribute option', 'attribute options'],
    attribute_assign_to_set: ['attribute placement', 'attribute placements'],
    sources: ['source', 'sources'],
    stocks: ['stock', 'stocks'],
    stock_source_links: ['stock link', 'stock links'],
    coupons: ['coupon', 'coupons'],
    store_config: ['setting', 'settings'],
    b2b_shared_catalog_company_assignments: ['B2B shared catalog company assignment', 'B2B shared catalog company assignments'],
    b2b_shared_catalog_categories: ['B2B shared catalog category', 'B2B shared catalog categories'],
    b2b_shared_catalog_products: ['B2B shared catalog product', 'B2B shared catalog products'],
};

/** The most kinds a sentence names in full, and how many it names past that (dialog design rules). */
const KINDS_IN_FULL = 7;
const KINDS_PAST_THAT = 3;

function nouns(kind: string): readonly [string, string] {
    const known = (KIND_NOUNS as Readonly<Record<string, readonly [string, string]>>)[kind] ?? OTHER_NOUNS[kind];
    if (known) return known;
    const label = dataTypeWords(kind);
    return [label, label];
}

/** A category's key is its place under its root; the SC knows it by its own name. */
function shownName(kind: string, name: string): string {
    return kind === 'categories' ? (name.split('/').pop() ?? name) : name;
}

/** "the category Critical Power", or "2 products". */
function phrase({ kind, count, names }: ChangedKind): PlainText {
    const [one, many] = nouns(kind);
    if (count === 1 && names[0] !== undefined) return plainLine`the ${plainName(one)} ${plainName(shownName(kind, names[0]))}`;
    return plainLine`${count} ${plainName(count === 1 ? one : many)}`;
}

/** "a, b, and c", as the owner writes it; "a, and b" for two. */
function listed(parts: PlainText[]): PlainText {
    if (parts.length < 2) return plainJoin(parts);
    return plainLine`${plainList(parts.slice(0, -1))}, and ${parts[parts.length - 1]}`;
}

/** The SC's changes, from what installing again would keep (`previewChanges`). */
export function changesFromPreview(preview: ChangePreview): { count: number; kinds: ChangedKind[] } {
    const kinds = preview.kinds.filter((k) => k.keep.count > 0).map((k) => ({ kind: k.kind, count: k.keep.count, names: k.keep.names }));
    return { count: kinds.reduce((sum, k) => sum + k.count, 0), kinds };
}

/**
 * The sentence the confirm and the agent read, by the dialog design rules: up to seven kinds in
 * full; past that, three and how many more.
 */
export function changesSentence(kinds: readonly ChangedKind[]): PlainText {
    const total = kinds.reduce((sum, k) => sum + k.count, 0);
    const parts = kinds.map(phrase);
    const shown = parts.length > KINDS_IN_FULL ? [...parts.slice(0, KINDS_PAST_THAT), plainLine`${parts.length - KINDS_PAST_THAT} more data types`] : parts;
    return total === 1
        ? plainLine`${total} item changed since install: ${listed(shown)}.`
        : plainLine`${total} items changed since install: ${listed(shown)}.`;
}
