/**
 * Which of a pack's kinds a request installs: what it asks for and what those need, and nothing else
 * (`IMPORT_DEPENDENCIES`, the map the import form ticks by). One answer for the install, its dry run
 * and its preview, so the three never disagree. Unticked means left alone: a kind not asked for is
 * not installed, not compared, and stays on the record if it was there.
 *
 * Store configuration is the one kind a form may hold no box for, since a pack's settings layer is a
 * pack of its own (`layerStep.ts`). It is in when `store_config` is asked for by name, or when
 * every kind the pack holds is: an install of the whole pack is what its flyout's Store Configuration row says.
 * Part of a pack leaves it alone, set or not.
 *
 * @module features/data-installer/services/demoBuilderEngine/askedKinds
 */

import { nounsOf } from '../../plainFailure';
import { dataTypeLabel } from '../../ui/dataTypeLabel';
import { withDependencies } from '../../ui/importDependencies';
import { STORE_CONFIG_KIND } from '../datapackCatalog';
import type { ImportRequest } from '../importRequest';
import { andList } from '@/core/utils/andList';
import { type PlainText, plainLine } from '@/core/utils/plainText';

type Rows = Record<string, unknown>;

/** The kinds a request installs, in the pack's own rows: `dataTypes` absent means all of them. */
export function askedRows(all: Rows, dataTypes: readonly string[] | undefined): Rows {
    if (!dataTypes) return all;
    const asked = withDependencies(dataTypes, Object.keys(all));
    return Object.fromEntries(Object.entries(all).filter(([kind]) => asked.includes(kind)));
}

/** The kinds a request installs because what it asks for needs them; the form ticks these itself. */
export function kindsAddedFor(all: Rows, dataTypes: readonly string[]): string[] {
    return withDependencies(dataTypes, Object.keys(all)).filter((kind) => !dataTypes.includes(kind));
}

/** Whether a request touches store configuration (see the module comment). */
export function settingsAsked(all: Rows, dataTypes: readonly string[] | undefined): boolean {
    if (!dataTypes || dataTypes.includes(STORE_CONFIG_KIND)) return true;
    return Object.keys(all).every((kind) => dataTypes.includes(kind));
}

/** Why the pack cannot answer the request, when it lacks a kind the request asks for. */
export function missingKinds(request: Pick<ImportRequest, 'dataTypes'>, items: Rows): PlainText | undefined {
    const missing = request.dataTypes.filter((kind) => !(kind in items));
    return missing.length > 0 ? plainLine`The datapack holds no ${nounsOf(missing)}.` : undefined;
}

/** The note's line for what an install added because the kinds asked for need it; the form ticks these itself. */
export function addedKindsLine(all: Rows, dataTypes: readonly string[]): string | undefined {
    const added = kindsAddedFor(all, dataTypes);
    return added.length > 0 ? `Also installed ${andList(added.map((kind) => dataTypeLabel(kind).toLowerCase()))}: the data types asked for need them.` : undefined;
}
