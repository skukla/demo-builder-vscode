/**
 * Review Records for an uninstall (walk F151, owner yes 2026-11-16): what the uninstall would take
 * out and what it would keep, by data type and by name, before the one step that deletes.
 *
 * Read-only. The names come from the install record (each object's `key`, the name the pack gives
 * it); which stay is the uninstall's own decision, made the way the uninstall makes it
 * (`decideRemovals`, which reads the store and writes nothing): a category still holding products
 * the SC added, a root a store still uses. Settings are put back, never deleted, so they count as
 * going.
 *
 * @module features/data-installer/handlers/removalRecords
 */

import { madeByEngine } from '../services/demoBuilderEngine/adoptedObjects';
import { detachingOf, planDetach } from '../services/demoBuilderEngine/catalogDetach';
import { type CreatedObject, nodeRecordFiles, readInstallRecord, removalOrder } from '../services/demoBuilderEngine/installRecord';
import { ROOT_KEY } from '../services/demoBuilderEngine/packForm';
import { decideRemovals, keptObjects } from '../services/demoBuilderEngine/removers';
import type { PackItems } from '../services/demoBuilderEngine/runPack';
import { storeRefused } from '../services/demoBuilderEngine/storeAccess';
import { STORE_CONFIG_KIND } from '../services/demoBuilderEngine/storeConfigKind';
import { packKindOf } from '../services/demoBuilderEngine/storeCopies';
import { categoryTreeOfKeys, packRootName, productNamesOf } from '../services/packRecords';
import { failure } from './packSave';
import { openProjectStore } from './storeChangesHandlers';
import { plain } from '@/core/utils/plainText';
import type { DatapackId } from '@/types/datapack';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';
import type { DatapackRecordsResult } from '@/types/webviewRequests';

/** A root category the datapack does not name, as Commerce's Admin labels the field. */
const ROOT_CATEGORY = 'Root Category';

/** Each object's name by its data type, as the uninstall's table counts them (`packKindOf`). */
function namesByKind(objects: readonly CreatedObject[], named: (o: CreatedObject) => string): Record<string, string[]> {
    const byKind: Record<string, string[]> = {};
    for (const object of objects) (byKind[packKindOf(object.kind)] ??= []).push(named(object));
    return byKind;
}

/**
 * What an uninstall of `pack` would take and keep, or why it could not be read.
 *
 * @param pack - the datapack the demo holds, as its install record names it
 * @param readPack - its rows, for the products' names (walk F147); a failed read leaves them out
 */
export async function readRemovalRecords(
    context: HandlerContext,
    pack: DatapackId,
    readPack?: () => Promise<PackItems>,
): Promise<HandlerResponse> {
    const project = await context.stateManager.getCurrentProject();
    const record = project ? await readInstallRecord(nodeRecordFiles, project.path, pack) : undefined;
    if (!record) return { success: true, data: { records: {}, kept: {} } satisfies DatapackRecordsResult };
    // The uninstall's check reads Commerce, and keeps it for the uninstall after it (walk F128).
    const store = await openProjectStore(context, 'remember');
    if ('response' in store) return store.response;
    try {
        const commerce = await store.deps.commerce();
        if ('refusal' in commerce) return { success: false, error: storeRefused(commerce.refusal), agentDetail: commerce.refusal };
        // What the store had before stays (walk F187): not the uninstall's to take.
        const objects = removalOrder({ ...record, created: madeByEngine(record.created) });
        const settings = objects.filter((o) => o.kind === STORE_CONFIG_KIND);
        const ordered = objects.filter((o) => o.kind !== STORE_CONFIG_KIND);
        // DI-25: a shared catalog the uninstall empties first, then deletes, shows going, as the
        // uninstall decides it; the plan reads only, and nothing is taken out here.
        const plans = await planDetach(commerce.get, ordered, undefined, (line) => context.debugLogger.debug(line));
        const { take, kept } = plans.length > 0 ? await decideRemovals(commerce.get, ordered, { detaching: detachingOf(plans) }) : await decideRemovals(commerce.get, ordered);
        // A kept container by the name the store gives it; anything else by the pack's name for it.
        const keptNames = new Map(kept.map((k) => [k.object, k.name]));
        const items: PackItems = readPack ? await readPack().catch(() => ({})) : {};
        // The pack's root by its name, never its record key "(root)" (owner, 2026-11-16).
        const rootLabel = packRootName(items) ?? ROOT_CATEGORY;
        const named = (o: CreatedObject): string => keptNames.get(o) ?? (o.key === ROOT_KEY ? rootLabel : (o.key ?? o.id));
        const records = namesByKind([...settings, ...take], named);
        // The categories as a tree, as Install, Switch and Save show them (owner, 2026-11-16).
        const categoryKeys = take.filter((o) => o.kind === 'categories').map((o) => o.key ?? o.id);
        const data: DatapackRecordsResult = {
            records,
            kept: namesByKind(keptObjects(kept), named),
            productNames: productNamesOf(items),
            ...(categoryKeys.length > 0 ? { trees: { categories: categoryTreeOfKeys(categoryKeys, rootLabel) } } : {}),
        };
        return { success: true, data };
    } catch (error) {
        return failure(context, error, plain('What the uninstall would take could not be read.'));
    }
}
