/**
 * What installing a pack again would change (step 05, owner 2026-10-27; `previewChanges`): for
 * each kind, how many things this engine made would be brought up to the pack, taken out, or kept
 * because the SC changed them, and how many rows are new, with a few names each. Reads only.
 *
 * "Save store changes" is its sibling (`saveStore.ts`); both open the store the same way
 * (`storeAccess.ts`): the project's own signed Commerce client and the install target's ids.
 *
 * @module features/data-installer/services/demoBuilderEngine/storeChanges
 */

import { layerNotAskedLine } from '../settingsLayer';
import { madeByEngine } from './adoptedObjects';
import { type StoreHasInputs, attributeOfOption, storeHas } from './alreadyInStore';
import { askedRows } from './askedKinds';
import { takesOptions } from './attributeInputs';
import { ATTRIBUTE_OPTION_KIND, INSTALLS_WITH } from './attributesKind';
import { CATALOG_KIND, CUSTOMER_KIND } from './b2bKeys';
import { underPackNames } from './catalogNames';
import { CUSTOMERS_EXPORT_KIND, exportedCustomerKeys } from './customersExportKind';
import { type CreatedObject, type InstallRecord, nodeRecordFiles, readInstallRecord, removalOrder } from './installRecord';
import type { KindContext } from './kindContext';
import { type LayerLookup, layerLeftOutLine, layerProblems, layerRowsToApply, lookUpAskedLayer } from './layerStep';
import { placeCategories, rootPlacement } from './packRoot';
import { rootPreview } from './packRootStep';
import { type ProductLookups, productLookups } from './productLookups';
import { rememberComparison } from './recentComparison';
import { containersLine, decideRemovals } from './removers';
import { type KindPlan, type PlannedObject, keptLine, keptOf, ownedFrom, planRepeat, rebasedRecord, removalsOf } from './repeatInstall';
import { type Named, named } from './saveOutcome';
import { type StoreChangesDeps, StoreChangesError, openStore } from './storeAccess';
import { STORE_CONFIG_KIND, type SettingOutcome, packSettings, planSettings } from './storeConfigKind';
import { clashLine, placedClashes } from './urlKeyClashes';
import { andList } from '@/core/utils/andList';
import { plainJoin } from '@/core/utils/plainText';
import { configSetup } from '@/features/app-builder/services/storePreparation/configSetup';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';

/** What installing again would do to one kind. */
export interface KindChanges {
    kind: string;
    update: Named;
    /** Rows the store lacks: installing adds them. */
    add: Named;
    /**
     * Rows the store already has that this engine did not make: installing leaves them as they
     * are, matched as each kind's install matches them (`alreadyInStore.ts`). A switched-off source is
     * switched on, so it counts under `add`.
     */
    inStore: Named;
    remove: Named;
    keep: Named;
    /**
     * The data type this kind installs with, when the pack holds it as none of its own: an attribute's
     * options, counted apart here, go in when an install asks for `product_attributes`
     * (`INSTALLS_WITH`); companies' admins with `b2b_companies`, in a pack with no customers.
     */
    installsWith?: string;
}

/** What installing a pack again would change. */
export interface ChangePreview {
    /** False when Demo Builder never installed the pack here: each row is new, or the store's own (`inStore`). */
    installed: boolean;
    kinds: KindChanges[];
    /** The one line the install would end with, when it would keep something. */
    kept?: string;
    /**
     * Where the pack's own root would go, when it has one (step 12): under the store's root, or a
     * root of its own with the one Admin step it leaves.
     */
    root?: string;
    /** What installing would do to store configuration (step 09), when the pack or its layer has any. */
    settings?: SettingsPreview;
    /** Asked for with `rebase`: the compared record's objects, each one the store holds as the pack's row hashed afresh. */
    rebased?: CreatedObject[];
}

/** The store configuration an install would change, by path with old and new value. */
export interface SettingsPreview {
    /** The settings layer they come from; absent when the pack holds them itself. */
    layer?: DatapackId;
    /** Each in the settings fix's words: "catalog/frontend/grid_per_page: 12 → 24". */
    changes: string[];
    /** Why some are not there: a layer the library could not be asked for, or a setting that would not be set. */
    note?: string;
}

/** The options an install would look at: none with no label, and none of an attribute the store holds as a yes/no (DI-32). */
async function optionsToTake(lk: ProductLookups, keys: string[]): Promise<string[]> {
    const named = keys.filter((key) => !isBlankOption(key));
    const taken = await Promise.all(named.map(async (key) => takesOptions((await attributeOfOption(lk, key))?.frontend_input)));
    return named.filter((_key, i) => taken[i]);
}

const keyOfObject = (object: CreatedObject) => object.key ?? object.id;

/**
 * An option with no label (`manufacturer/`): Commerce's own empty choice, which every select
 * attribute has and a pack copied from a store carries. Install matches it to the store's and sends
 * nothing (`addMissingOptions`), so the preview neither counts nor names it (F61, 2026-11-07).
 */
const isBlankOption = (key: string): boolean => key.slice(key.indexOf('/') + 1).trim() === '';

/** Every name, for an update's spot check (step-07 U1), rather than the first few. */
const allNamed = (names: string[]): Named => ({ count: names.length, names });

/** Customers in the import form, which keep no plan of their own: those not on the record yet. */
function exportedPlans({ items, scope }: StoreHasInputs): KindPlan[] {
    if (!(CUSTOMERS_EXPORT_KIND in items)) return [];
    const recorded = new Set(scope.created.filter((o) => o.kind === CUSTOMER_KIND).map((o) => o.key));
    const added = exportedCustomerKeys(items[CUSTOMERS_EXPORT_KIND]).filter((key) => !recorded.has(key));
    return [{ kind: CUSTOMERS_EXPORT_KIND, packKind: CUSTOMERS_EXPORT_KIND, objects: [], added }];
}

/** The data type a kind installs with, when the pack holds it as none of its own: an option's attribute, an admin's company. */
const installsWith = ({ kind, packKind }: KindPlan): Pick<KindChanges, 'installsWith'> => {
    if (kind in INSTALLS_WITH) return { installsWith: INSTALLS_WITH[kind] };
    return kind === CUSTOMER_KIND && packKind !== kind ? { installsWith: packKind } : {};
};

/** Counted by kind; `taken` is what the removal would take out, so all else it was asked about stays. */
async function summarize(ctx: KindContext, plans: readonly KindPlan[], taken: readonly CreatedObject[], inputs: StoreHasInputs, allNames = false): Promise<KindChanges[]> {
    const name = allNames ? allNamed : named;
    const keptHere = (o: PlannedObject) => o.outcome === 'remove' && !taken.includes(o.object);
    const lk = productLookups(ctx);
    const has = storeHas(ctx, lk, inputs);
    // A pack with companies and no customers has customers to say only when it made their admins (DI-37).
    const said = plans.filter((p) => p.kind !== CUSTOMER_KIND || p.packKind === p.kind || p.objects.length > 0);
    return Promise.all(
        [...said, ...exportedPlans(inputs)].map(async (plan) => {
            const { kind, objects, added: asked } = plan;
            const added = kind === ATTRIBUTE_OPTION_KIND ? await optionsToTake(lk, asked) : asked;
            const keyed = (test: (o: PlannedObject) => boolean) => objects.filter(test).map((o) => keyOfObject(o.object));
            const there = await has(kind, added);
            return {
                kind,
                update: name(keyed((o) => o.outcome === 'update')),
                add: name(added.filter((key) => !there.has(key))),
                inStore: name(added.filter((key) => there.has(key))),
                remove: name(keyed((o) => o.outcome === 'remove' && !keptHere(o))),
                keep: name(keyed((o) => o.outcome === 'leave-edited' || o.outcome === 'create' || keptHere(o))),
                ...installsWith(plan),
            };
        }),
    );
}

/** What installing would do to the pack's store configuration (step 09), planned as the install plans them. */
async function settingsChanges(ctx: KindContext, records: unknown, created: readonly CreatedObject[]): Promise<{ counts: KindChanges; preview: Omit<SettingsPreview, 'layer'> }> {
    const plan = await planSettings(ctx.get, packSettings(records, ctx.session.websiteCode), created, ctx.session.websiteCode);
    const keys = (...outcomes: SettingOutcome[]) => named(plan.filter((p) => outcomes.includes(p.outcome)).map((p) => p.key));
    const counts = { kind: STORE_CONFIG_KIND, update: keys('update'), add: keys('set', 'unknown-before'), inStore: keys('already'), remove: keys('remove'), keep: keys('kept') };
    // The fix's own preview words each one, as the install's note will.
    const writing = plan.flatMap((p) => (p.item && (p.outcome === 'set' || p.outcome === 'update') ? [p.item] : []));
    const { changes } = writing.length > 0 ? await configSetup({ kind: 'config', items: writing }).preview({ commerce: ctx, websiteCode: ctx.session.websiteCode, erpNames: [] }) : { changes: [] };
    const unknown = plan.filter((p) => p.outcome === 'unknown-before').map((p) => p.key);
    return { counts, preview: { changes, ...(unknown.length > 0 ? { note: `Demo Builder cannot read what ${andList(unknown)} holds now, so it would not set it.` } : {}) } };
}

/** The preview's rows of store configuration, its own or its layer's; none when neither has any. */
function settingRows(items: Record<string, unknown>, lookup: LayerLookup, created: readonly CreatedObject[]): unknown {
    return STORE_CONFIG_KIND in items ? items[STORE_CONFIG_KIND] : layerRowsToApply(lookup, created);
}

/** What the preview says of the layer: nothing when there is none to speak of. */
async function layerSettings(ctx: KindContext, items: Record<string, unknown>, lookup: LayerLookup, created: readonly CreatedObject[]): Promise<{ counts?: KindChanges; preview?: SettingsPreview }> {
    if (lookup.state === 'left-out') return { preview: { layer: lookup.layer.id, changes: [], note: layerLeftOutLine() } };
    if (lookup.state === 'unasked') return { preview: { changes: [], note: layerNotAskedLine('is not counted here') } };
    const rows = settingRows(items, lookup, created);
    if (rows === undefined) return {};
    const { counts, preview } = await settingsChanges(ctx, rows, created);
    return { counts, preview: { ...(lookup.state === 'found' ? { layer: lookup.layer.id } : {}), ...preview } };
}

/** The record a preview compares against: the pack's own, else the version installed's (`recordOf`). */
async function recordCompared(deps: StoreChangesDeps, pack: DatapackId, recordOf: DatapackId | undefined): Promise<InstallRecord | undefined> {
    const files = deps.files ?? nodeRecordFiles;
    const own = await readInstallRecord(files, deps.projectPath, pack);
    if (own || !recordOf) return own;
    return readInstallRecord(files, deps.projectPath, recordOf);
}

/**
 * What goes before this pack installs, when it replaces one (`PreviewOptions.replaces`): what that one
 * made here. Another version of the same pack that made a shared catalog leaves one holding the SC's
 * things (`removeRecordedPack`'s `next`), so there it is what the removal's own decision would take.
 */
async function madeByReplaced(deps: StoreChangesDeps, get: KindContext['get'], pack: DatapackId, { replaces }: PreviewOptions): Promise<readonly CreatedObject[]> {
    const record = replaces && (await recordCompared(deps, replaces, undefined));
    if (!record) return [];
    if (replaces.name !== pack.name || !record.created.some((o) => o.kind === CATALOG_KIND)) return record.created;
    const ordered = removalOrder({ ...record, created: madeByEngine(record.created) }).filter((o) => o.kind !== STORE_CONFIG_KIND);
    return (await decideRemovals(get, ordered)).take;
}

/** How a preview reads, beyond the pack: an update's (step-07 U1). */
export interface PreviewOptions {
    /**
     * The version installed whose record the pack is compared against, when it is not the pack's own:
     * an update installs a newer version over it, carrying its record over (`ImportRequest.updates`).
     */
    recordOf?: DatapackId;
    /** Every record's name in each count, not the first few: an update's spot check lists them. */
    allNames?: boolean;
    /** The pack the install would replace, which goes first: what it made is not the store's own (`alreadyInStore.ts`). */
    replaces?: DatapackId;
    /** Also the compared record's objects hashed afresh where the store matches the pack (`rebased`). */
    rebase?: boolean;
}

/** The compared record hashed afresh where the store holds the pack's rows, when asked for (`rebase`). */
function rebasedPart(options: PreviewOptions, record: InstallRecord | undefined, plans: readonly KindPlan[]): Pick<ChangePreview, 'rebased'> {
    return options.rebase && record ? { rebased: rebasedRecord(record.created, plans) } : {};
}

/**
 * What installing the pack again would do, by kind, as the install decides it (`askedKinds.ts`).
 * Writes nothing to the store or the record.
 *
 * @param dataTypes - the kinds asked for; all the pack holds when absent
 */
export async function previewChanges(deps: StoreChangesDeps, pack: DatapackId, source: DatapackStoreName, dataTypes?: string[], options: PreviewOptions = {}): Promise<ChangePreview> {
    const all = await deps.readPack(pack, source);
    const asked = askedRows(all, dataTypes);
    const record = await recordCompared(deps, pack, options.recordOf);
    const lookup = await lookUpAskedLayer(deps.findLayer, pack, all, dataTypes);
    const refused = layerProblems(lookup, 'website');
    if (refused.length > 0) throw new StoreChangesError(plainJoin(refused.map((problem) => problem.shown)), refused.map((problem) => problem.raw).join(' '));
    // The record compared is the one opened: an update reads the version installed's (`recordOf`).
    const ctx = await openStore(deps, record?.pack ?? pack, record, asked.categories);
    const placement = rootPlacement(asked.categories, record?.created ?? [], ctx.session.storeRoot);
    const items = placeCategories(asked, placement);
    const created = await underPackNames(ctx, productLookups(ctx), items, record?.created ?? []);
    const plans = await planRepeat(ctx, items, created);
    const scope = { storeRootId: ctx.session.rootCategory.id, created, owned: ownedFrom(plans) };
    const clash = clashLine(await placedClashes(ctx.get, items, placement, scope));
    const root = [rootPreview(placement, asked.categories, ctx.session.storeRoot, record?.rootStep), clash].filter(Boolean).join(' ');
    // The containers an install would keep, decided the way it decides them, read-only.
    const { take, kept: containers } = await decideRemovals(ctx.get, removalsOf(plans));
    const { counts: settings, preview: settingsPreview } = await layerSettings(ctx, items, lookup, created);
    const keptThings = [...keptOf(plans), ...(settings?.keep.names ?? []).map((key) => ({ kind: STORE_CONFIG_KIND, key }))];
    const kept = [keptLine(keptThings), containersLine(containers)].filter(Boolean).join(' ');
    const leaving = await madeByReplaced(deps, ctx.get, pack, options);
    const kinds = [...(await summarize(ctx, plans, take, { items, scope, leaving }, options.allNames)), ...(settings ? [settings] : [])];
    // The run that may follow uses these plans instead of reading again (walk F74).
    const target = record?.target ?? deps.target;
    if (target) rememberComparison({ projectPath: deps.projectPath, pack, target }, created, items, plans);
    const rebased = rebasedPart(options, record, plans);
    return { installed: record !== undefined, kinds, ...(kept ? { kept } : {}), ...(root ? { root } : {}), ...(settingsPreview ? { settings: settingsPreview } : {}), ...rebased };
}
