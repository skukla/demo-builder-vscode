/**
 * When a template update deletes one of the Universal Editor files (EDS-71: Adobe removed
 * `component-definition.json`, `component-models.json` and `component-filters.json` from its
 * Commerce templates). Nothing in Demo Builder reads them any more, so the update takes the
 * deletion; but a storefront's copy can hold what a block library install before EDS-71 added.
 *
 * `onlyLibraryEntriesDiffer` says whether the storefront's copy is the template's (at the
 * update's base) plus block library entries and nothing else. The proof comes from
 * `authoringFileEvidence.ts`, in two passes:
 *   1. the entries recorded in `InstalledBlockLibrary.addedEntries` come out by the uninstall's
 *      own rule (`blockLibraryRemovalEntries.ts`: an entry leaves only while it is still
 *      deep-equal to the library's at the commit it was installed from), and an HTML example
 *      the install filled into one of the template's entries leaves while it is still the
 *      library's;
 *   2. (EDS-135) for a storefront made before that record existed, or one holding entries it
 *      does not name: each entry the storefront has beyond the template's that a known library
 *      ships comes out by the same rule, against that library's own files.
 * What remains is compared with the template's file as JSON content, because an install wrote
 * the file back in its own indentation. Anything else left (the SC's edit, an entry no library
 * ships as it stands, a library that cannot be read) means the file is not Demo Builder's to
 * delete.
 *
 * `forgetEntriesOfFilesGone` keeps the record true after an update: it stops tracking entries
 * in a file the storefront no longer has.
 *
 * @module features/updates/services/authoringFileDeletion
 */

import { isDeepStrictEqual } from 'util';
import { plainLine, plainName } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import {
    DEFINITION_FILE,
    FILTERS_FILE,
    MODELS_FILE,
    removeAddedEntries,
    type AuthoringFileContents,
} from '@/features/eds/services/blockLibraryRemovalEntries';
import { AUTHORING_FILES, type EntryAuthorship } from '@/features/updates/services/authoringFileEvidence';
import type { GitStep } from '@/features/updates/services/templateMergeBase';
import { TemplateSyncStepError } from '@/features/updates/services/templateSyncStepError';
import type { Project } from '@/types/base';
import type { AddedComponentEntries, InstalledBlockLibrary } from '@/types/blockLibraries';

type WithEntries = InstalledBlockLibrary & { addedEntries: AddedComponentEntries };
type Entry = { id?: unknown; plugins?: unknown; components?: unknown };
/** The id lists of a record that `removeAddedEntries` reads. */
type EntryKind = 'definition' | 'sectionFilter' | 'filters' | 'models';

const ENTRY_KINDS: readonly EntryKind[] = ['definition', 'sectionFilter', 'filters', 'models'];

const hasEntries = (library: InstalledBlockLibrary): library is WithEntries => library.addedEntries !== undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function parseJson(text: string | null | undefined): unknown {
    if (!text) return undefined;
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

/** Every `groups[].components[]` entry of a parsed `component-definition.json`. */
function definitionEntries(definition: unknown): Entry[] {
    const groups = isRecord(definition) && Array.isArray(definition.groups) ? definition.groups : [];
    return groups.flatMap((group: unknown) =>
        isRecord(group) && Array.isArray(group.components) ? group.components.filter(isRecord) : [],
    );
}

/** The string ids of a list of entries (or of a filter's bare component names). */
function idsOf(entries: unknown[]): string[] {
    return entries.flatMap((entry) => {
        const id = isRecord(entry) ? entry.id : entry;
        return typeof id === 'string' ? [id] : [];
    });
}

/**
 * Every entry `file` holds, named the way a record names them. The `main` and `section`
 * filters are the template's own containers, so only the section's components are counted.
 */
function entryIds(file: string, text: string | null | undefined): AddedComponentEntries {
    const ids: AddedComponentEntries = { definition: [], sectionFilter: [], filters: [], models: [] };
    const parsed = parseJson(text);
    const list = Array.isArray(parsed) ? parsed.filter(isRecord) : [];
    if (file === DEFINITION_FILE) ids.definition = idsOf(definitionEntries(parsed));
    if (file === MODELS_FILE) ids.models = idsOf(list);
    if (file === FILTERS_FILE) {
        ids.filters = idsOf(list).filter((id) => id !== 'main' && id !== 'section');
        const section = (list.find((filter) => filter.id === 'section') as Entry | undefined)?.components;
        ids.sectionFilter = Array.isArray(section) ? idsOf(section) : [];
    }
    return ids;
}

/**
 * The entries `storefront` has beyond `template`; with `library`, only those it ships under
 * the same id.
 */
function extrasBeyond(file: string, storefront: string, template: string, library?: AuthoringFileContents): AddedComponentEntries {
    const [have, had] = [entryIds(file, storefront), entryIds(file, template)];
    const ships = library && entryIds(file, library[file]);
    const extras = (kind: EntryKind): string[] =>
        have[kind].filter((id) => !had[kind].includes(id) && (!ships || ships[kind].includes(id)));
    return { definition: extras('definition'), sectionFilter: extras('sectionFilter'), filters: extras('filters'), models: extras('models') };
}

const isEmpty = (ids: AddedComponentEntries): boolean => ENTRY_KINDS.every((kind) => ids[kind].length === 0);

/** An entry's `plugins.da` object, when it has one. */
function daPluginOf(entry: Entry | undefined): Record<string, unknown> | undefined {
    const plugins = entry?.plugins;
    return isRecord(plugins) && isRecord(plugins.da) ? plugins.da : undefined;
}

/** Take the example out of an entry, and the containers it leaves empty. */
function dropExample(entry: Entry): void {
    const da = daPluginOf(entry);
    if (!da || !isRecord(entry.plugins)) return;
    delete da.unsafeHTML;
    if (Object.keys(da).length === 0) delete entry.plugins.da;
    if (Object.keys(entry.plugins).length === 0) delete entry.plugins;
}

/**
 * The definition without the HTML examples the install filled into existing entries, where
 * each is still exactly the library's. Text out, for the next library's turn.
 */
function withoutFilledExamples(text: string, ids: string[], libraryText: string | null | undefined): string {
    const dest = parseJson(text);
    if (ids.length === 0 || dest === undefined) return text;
    const library = definitionEntries(parseJson(libraryText));
    for (const entry of definitionEntries(dest)) {
        if (typeof entry.id !== 'string' || !ids.includes(entry.id)) continue;
        const html = daPluginOf(entry)?.unsafeHTML;
        const original = daPluginOf(library.find((e) => e.id === entry.id))?.unsafeHTML;
        if (typeof html === 'string' && html === original) dropExample(entry);
    }
    return JSON.stringify(dest);
}

async function readBlob(git: GitStep, object: string, file: string): Promise<string> {
    const read = await git(`git cat-file blob "${object}"`, TIMEOUTS.QUICK);
    if (read.code !== 0) throw new TemplateSyncStepError(plainLine`Could not read ${plainName(file)}.`, read.stderr);
    return read.stdout;
}

/** The storefront's working-tree `file`, read through git, which runs in both shells. */
async function workingTreeText(git: GitStep, file: string): Promise<string> {
    const hashed = await git(`git hash-object -w -- "${file}"`, TIMEOUTS.QUICK);
    const sha = hashed.stdout.trim();
    if (hashed.code !== 0 || !sha) throw new TemplateSyncStepError(plainLine`Could not read ${plainName(file)}.`, hashed.stderr);
    return readBlob(git, sha, file);
}

function sameContent(a: string, b: string): boolean {
    const left = parseJson(a);
    return left !== undefined && isDeepStrictEqual(left, parseJson(b));
}

/** `text` without each library's recorded entries; undefined when one has been changed since. */
async function withoutRecordedEntries(file: string, text: string, authorship: EntryAuthorship): Promise<string | undefined> {
    let rest = text;
    for (const { ids, library } of await authorship.recorded()) {
        const removal = removeAddedEntries(ids, { [file]: rest }, library);
        if (removal.left.some((entry) => entry.file === file)) return undefined;
        rest = removal.files.find((written) => written.path === file)?.content ?? rest;
        if (file === DEFINITION_FILE) rest = withoutFilledExamples(rest, ids.htmlExamples ?? [], library[file]);
    }
    return rest;
}

/**
 * `text` without each entry beyond the template's that a known library ships exactly as it
 * stands. With no entry beyond the template's (an edit to one of its own), nothing is read.
 */
async function withoutLibraryEntries(file: string, text: string, template: string, authorship: EntryAuthorship): Promise<string> {
    if (isEmpty(extrasBeyond(file, text, template))) return text;
    let rest = text;
    for (const library of await authorship.libraries()) {
        const ids = extrasBeyond(file, rest, template, library);
        if (isEmpty(ids)) continue;
        rest = removeAddedEntries(ids, { [file]: rest }, library).files.find((written) => written.path === file)?.content ?? rest;
    }
    return rest;
}

/**
 * Whether the storefront's `file` differs from the template's at `base` only by block library
 * entries, each still as the library ships it: first those recorded, then (EDS-135) any a
 * known library ships. With nothing recorded and nothing extra, the content comparison still
 * decides: an older install rewrote the file in its own indentation, and a library
 * uninstalled since leaves only that. Known libraries are read only when entries remain
 * beyond the template's. False for any other file.
 * `file` must already be safe inside double quotes (`safeInQuotes`).
 */
export async function onlyLibraryEntriesDiffer(
    git: GitStep,
    base: string,
    file: string,
    authorship: EntryAuthorship,
): Promise<boolean> {
    if (!AUTHORING_FILES.includes(file)) return false;
    const unrecorded = await withoutRecordedEntries(file, await workingTreeText(git, file), authorship);
    if (unrecorded === undefined) return false;
    const template = await readBlob(git, `${base}:${file}`, file);
    if (sameContent(unrecorded, template)) return true;
    return sameContent(await withoutLibraryEntries(file, unrecorded, template, authorship), template);
}

/** The record without the entries of files the storefront no longer has; undefined when empty. */
function entriesInFiles(added: AddedComponentEntries, present: Set<string>): AddedComponentEntries | undefined {
    const kept = (file: string, ids: string[]): string[] => (present.has(file) ? ids : []);
    const next: AddedComponentEntries = {
        definition: kept(DEFINITION_FILE, added.definition),
        sectionFilter: kept(FILTERS_FILE, added.sectionFilter),
        filters: kept(FILTERS_FILE, added.filters),
        models: kept(MODELS_FILE, added.models),
        ...(added.htmlExamples && present.has(DEFINITION_FILE) ? { htmlExamples: added.htmlExamples } : {}),
    };
    return Object.values(next).some((ids) => ids.length > 0) ? next : undefined;
}

/**
 * After an update is committed: forget the recorded entries of every Universal Editor file the
 * storefront's commit no longer has, so the record says only what is still there. Changes the
 * project in memory; the caller saves it with the version it records. When git cannot list the
 * files, the record is left as it was.
 */
export async function forgetEntriesOfFilesGone(project: Project, git: GitStep): Promise<void> {
    const libraries: InstalledBlockLibrary[] = (project.installedBlockLibraries ?? []).filter(hasEntries);
    if (libraries.length === 0) return;
    const names = AUTHORING_FILES.map((file) => `"${file}"`).join(' ');
    const listed = await git(`git ls-tree -z --name-only HEAD -- ${names}`, TIMEOUTS.QUICK);
    if (listed.code !== 0) return;
    const present = new Set(listed.stdout.split('\0').filter(Boolean));
    for (const library of libraries) {
        const kept = library.addedEntries && entriesInFiles(library.addedEntries, present);
        if (kept) library.addedEntries = kept;
        else delete library.addedEntries;
    }
}
