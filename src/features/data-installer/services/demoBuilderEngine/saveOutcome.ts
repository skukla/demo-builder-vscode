/**
 * What a save says: the line under its saving step, and the sentence it ends on (step 05,
 * step 07, step 14): where it saved, what it left out of the store because nothing picked it, and
 * which ids it kept because the store could not name them.
 *
 * Each step's line is a fact of its own, not the end of the step's sentence (owner, 2026-11-04:
 * "Reading from Commerce / The data you selected" broke one sentence across two lines).
 *
 * @module features/data-installer/services/demoBuilderEngine/saveOutcome
 */

import { KIND_NOUNS, type LeftOut } from '../../pickableKinds';
import { dataTypeLabel } from '../../ui/dataTypeLabel';
import { plainJoin, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import type { DatapackId } from '@/types/datapack';

/** How many, and at most a few of their names. */
export interface Named {
    count: number;
    names: string[];
}

/** The names shown per count: enough to recognise, never the rows. */
const NAMES_SHOWN = 3;

/** How many, with the first few names: every count an agent or the SC reads is this shape. */
export const named = (names: string[]): Named => ({ count: names.length, names: names.slice(0, NAMES_SHOWN) });

/** "3 products (A, B, C and 1 more)". */
function counted(each: LeftOut): PlainText {
    const [one, many] = KIND_NOUNS[each.kind];
    const names = plainList(each.names.map(plainName));
    const shown = each.count > each.names.length ? plainLine`${names} and ${each.count - each.names.length} more` : names;
    return plainLine`${each.count} ${plainName(each.count === 1 ? one : many)} (${shown})`;
}

/**
 * The saving step's line: what is going into the pack (owner, 2026-11-05: "New datapack" said nothing
 * the window's title had not). A count once the names would not read at a glance.
 */
export function savingLine(kinds: readonly string[]): string {
    return kinds.length > NAMES_SHOWN ? `${kinds.length} data types` : kinds.map(dataTypeLabel).join(', ');
}

/**
 * "Saved to Acme Test." into the same pack (J3-1, owner 2026-11-12: the SC never manages versions);
 * "Saved as Acme Test. Luma is unchanged." as a new one (owner, 2026-11-09, the save mockup).
 */
export function savedSentence(saveAs: { id: DatapackId; displayName: string }, installed?: { id: DatapackId; displayName: string }): PlainText {
    if (installed && saveAs.id.name === installed.id.name) return plainLine`Saved to ${plainName(saveAs.displayName)}.`;
    const where = plainLine`Saved as ${plainName(saveAs.displayName)}.`;
    return installed ? plainLine`${where} ${plainName(installed.displayName)} is unchanged.` : where;
}

/**
 * The save window's sentence (owner, 2026-11-09, F83 then F85): a new pack says where it went and
 * that the demo now uses it. A save into the pack it started from has none: its title, "Saved to My
 * Luma", says where it went (J3-1, owner 2026-11-12; rule 3, say a fact once).
 *
 * @param saved - the version written, as the SC knows it
 * @param from - the pack the save started from, when it started from one
 * @param projectName - the demo, by its display name
 * @returns the sentence, or nothing for a save into the pack it started from
 */
export function saveNote(saved: { name: string; displayName: string }, from: { name: string } | undefined, projectName: string): PlainText | undefined {
    if (from && from.name === saved.name) return undefined;
    const project = plainName(projectName);
    if (!from) return plainLine`${project} now uses ${plainName(saved.displayName)}.`;
    // "Saved as" says where it went; the pack it came from is never written to (owner, 2026-11-09, F85).
    return plainLine`Saved as ${plainName(saved.displayName)}. ${project} now uses it.`;
}

/**
 * What the store has that the saved version does not (step 14, item 11); nothing when it left
 * nothing out.
 */
export function leftOutLine(leftOut: readonly LeftOut[]): PlainText | undefined {
    const any = leftOut.filter((each) => each.count > 0);
    if (any.length === 0) return undefined;
    return plainLine`Left out, because nothing selected them: ${plainList(any.map(counted))}.`;
}

/**
 * What a save into the demo's own pack left out, counted, for the result window: its names made a
 * wall of text there (owner, 2026-11-05). The agent's sentence keeps the names (`leftOutLine`).
 */
export function leftOutCountLine(leftOut: readonly LeftOut[]): PlainText | undefined {
    const any = leftOut.filter((each) => each.count > 0);
    if (any.length === 0) return undefined;
    const counts = any.map((each) => plainLine`${each.count} ${plainName(KIND_NOUNS[each.kind][each.count === 1 ? 0 : 1])}`);
    return plainLine`Left out, because nothing selected them: ${plainList(counts)}.`;
}

/** The ids kept as they are, named (step 14, item 14); nothing when every one was named. */
export function unnamedLine(unnamed: readonly string[]): PlainText | undefined {
    if (unnamed.length === 0) return undefined;
    const { names } = named([...unnamed]);
    const shown = plainList(names.map(plainName));
    const ids = unnamed.length > names.length ? plainLine`${shown} and ${unnamed.length - names.length} more` : shown;
    if (unnamed.length === 1) {
        return plainLine`1 id could not be turned into a name and was kept as it is (${ids}); on another store it may point at something else.`;
    }
    return plainLine`${unnamed.length} ids could not be turned into a name and were kept as they are (${ids}); on another store they may point at something else.`;
}

/** Where the settings went, when they went beside the pack (step 09); nothing when none did. */
export function layerLine(layer: { datapackName: string; settings: number } | undefined): PlainText | undefined {
    if (!layer) return undefined;
    const where = plainName(layer.datapackName);
    return layer.settings === 1
        ? plainLine`Its store configuration (1 setting) is saved beside it, in ${where}.`
        : plainLine`Its store configuration (${layer.settings} settings) is saved beside it, in ${where}.`;
}

/** The save's whole sentence: its parts that have something to say, in order. */
export const saveSentence = (...parts: Array<PlainText | undefined>): PlainText =>
    plainJoin(parts.filter((part): part is PlainText => Boolean(part)));

/** The result window's lines, in the sentence's order; each only when it has something to say. */
export function resultLines(
    leftOut: readonly LeftOut[],
    layer: { datapackName: string; settings: number } | undefined,
    unnamed: readonly string[],
): PlainText[] {
    return [leftOutCountLine(leftOut), layerLine(layer), unnamedLine(unnamed)].filter((line): line is PlainText => Boolean(line));
}
