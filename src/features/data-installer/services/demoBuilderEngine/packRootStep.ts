/**
 * The one Admin step a pack can leave (datapack-engine step 12, owner 2026-10-30): when the
 * store's root is shared with another store, the pack keeps its own root (`packRoot.ts`), and only
 * the SC can point the store at it, in the Admin. No API can (`POST/PUT /V1/store/storeGroups`
 * answer 404 on ACCS, measured 2026-10-30).
 *
 * So the install asks, mid-way, through `askDuringOperation` (PL-59: the progress modal when one
 * hosts the install, a notification when none does, a VS Code modal under an agent): Open the
 * Admin, I've Done It, Skip for now. "I've Done It" runs the read-only check (`checkPackRoot`):
 * set, the install carries on; not set, the question comes back saying what the store shows now.
 * "Skip for now" (or a dismissed question) finishes the install with the step left open on the
 * install record, in the setup guide's step format (`packRootGuideStep`), where its Check runs the
 * same read; a repeat install reaches the same check and asks again.
 *
 * @module features/data-installer/services/demoBuilderEngine/packRootStep
 */

import { knownFailure } from '../../plainFailure';
import type { KeptRootStep } from '../../types';
import type { PackRootStep } from './installRecord';
import { type KindContext, readOrNull, segment } from './kindContext';
import { type RootPlacement, type StoreRoot, packRootOf } from './packRoot';
import { failureSentence } from '@/core/utils/failureSentence';
import { type PlainText, plain, plainLine, plainName } from '@/core/utils/plainText';
import type { Question } from '@/core/vscode/operationPrompt';
import type { SetupStep } from '@/types/appBuilderComponents';
import type { CommerceGet } from '@/types/commerceWire';

export type { PackRootStep };

/** How the install asks the SC, and opens the Admin for them: handed in, so tests need no VS Code. */
export interface RootStepAsker {
    ask: (question: Question, ...actions: string[]) => Promise<string | undefined>;
    openAdmin: () => Promise<void>;
}

/** The three answers, the first being the one that continues the work. */
export const OPEN_ADMIN = 'Open Admin';
export const DONE_IT = "I've Done It";
export const SKIP = 'Skip for Now';

/** What the read-only check found. `done` undefined: it could not tell. */
export interface RootCheck {
    done?: boolean;
    note: PlainText;
}

/** The step's id, in the guide and on the project's Finish Setup record (PL-101). */
export const PACK_ROOT_STEP_ID = 'pack-root-category';

/** The step, in the setup guide's own format (`SetupStep`, the shape `app-builder-components.json` declares). */
export function packRootGuideStep(step: PackRootStep): Omit<SetupStep, 'check'> {
    return {
        id: PACK_ROOT_STEP_ID,
        label: 'Root category',
        title: 'Set the Root Category',
        why: `The store ${step.storeName} shares its root category with another store, so ${step.rootName}'s categories are a root of their own, and a store shows only its root's categories. No API can change a store's root.`,
        where: `Stores > All Stores > ${step.storeName}`,
        path: ['Stores', 'All Stores', step.storeName],
        enter: [`Root Category: ${step.rootName}`],
        then: 'Save Store.',
    };
}

/** "In Stores > All Stores > Tailspin Test Store, set Root Category to Frescopa, then Save Store." */
function instruction(step: PackRootStep): PlainText {
    return plainLine`In ${plainName(packRootGuideStep(step).where)}, set Root Category to ${plainName(step.rootName)}, then Save Store.`;
}

/** The store's root by name, when the category can be read (no ids: the SC reads this). */
async function rootLabel(get: CommerceGet, id: number): Promise<string> {
    const category = await readOrNull<{ name?: string }>(get, `categories/${segment(id)}`).catch(() => null);
    return category?.name ?? 'another category';
}

/**
 * Whether the store shows the pack's root now. Reads only: `GET store/storeGroups`, the store by
 * `code`, its `root_category_id` against the pack root's id.
 */
export async function checkPackRoot(get: CommerceGet, step: PackRootStep): Promise<RootCheck> {
    let groups: Array<{ code?: string; root_category_id?: number | string }>;
    try {
        groups = ((await get('store/storeGroups')) ?? []) as typeof groups;
    } catch (error) {
        return { note: failureSentence(plain('Could not read the stores'), error, knownFailure) };
    }
    const group = groups.find((g) => g.code === step.storeCode);
    const store = plainName(step.storeName);
    const root = plainName(step.rootName);
    if (!group) return { note: plainLine`${store} is not in Commerce any more.` };
    if (Number(group.root_category_id) === step.rootId) return { done: true, note: plainLine`${store} now shows the categories under ${root}.` };
    const now = plainName(await rootLabel(get, Number(group.root_category_id)));
    return { done: false, note: plainLine`${store} still uses the root category ${now}, not ${root}.` };
}

/**
 * Why the pack's root must stay, when a store shows it as its root: removing it would leave that
 * store with none, and only the SC can point the store back, in the Admin. Reads
 * `GET store/storeGroups` (`root_category_id`, `name`); a read that fails keeps the root too.
 *
 * @returns the reason, for the removal's "Kept the category …" line, and the store as the Admin
 *   names it when one was read; undefined when no store shows it
 */
export async function storeShowingRoot(get: CommerceGet, rootId: string): Promise<{ reason: PlainText; store?: string } | undefined> {
    let groups: Array<{ id?: number | string; name?: string; root_category_id?: number | string }>;
    try {
        groups = ((await get('store/storeGroups')) ?? []) as typeof groups;
    } catch {
        return { reason: plain('Demo Builder could not read which store shows it as its root category') };
    }
    const found = groups.find((g) => Number(g.id) !== 0 && String(g.root_category_id) === rootId);
    if (!found) return undefined;
    const store = String(found.name ?? found.id);
    return {
        store,
        reason: plainLine`the store ${plainName(store)} shows it as its root category. In the Admin, Stores > All Stores > ${plainName(store)}, set Root Category back to the one it had and Save Store, then uninstall the datapack again`,
    };
}

/**
 * The kept root's Admin step, for the removal's result to show as rows (owner, 2026-10-31): the
 * store, the category, and the root the store showed before the pack (from the install record's
 * step, read by name), when the removal kept the root for a store.
 *
 * @param kept - the containers the removal kept; the root is the one a store shows (`rootOfStore`)
 * @param before - the root the store showed before, from the install record's step
 */
export async function keptRootStep(
    get: CommerceGet,
    kept: ReadonlyArray<{ name: string; rootOfStore?: string }>,
    before: number | undefined,
): Promise<KeptRootStep | undefined> {
    const root = kept.find((k) => k.rootOfStore !== undefined);
    if (!root?.rootOfStore) return undefined;
    const restore = before === undefined ? undefined : await rootLabelOrNone(get, before);
    return { store: root.rootOfStore, category: root.name, ...(restore ? { restore } : {}) };
}

/** A category's name, or undefined when it cannot be read. */
async function rootLabelOrNone(get: CommerceGet, id: number): Promise<string | undefined> {
    const category = await readOrNull<{ name?: string }>(get, `categories/${segment(id)}`).catch(() => null);
    return category?.name;
}

/**
 * The question: the one thing to do, first (owner, 2026-10-30: the first wording led with why,
 * named store codes and buried the step). Why the store needs it stays in the setup step's `why`.
 * After a check found it not done, what the store uses now comes first.
 */
function question(step: PackRootStep, found?: PlainText): Question {
    const ask = plainLine`${instruction(step)} Demo Builder can't make this change for you.`;
    return {
        title: plainLine`One Step in the Admin to Show ${plainName(step.rootName)}'s Categories`,
        message: found ? plainLine`${found} ${ask}` : ask,
        tone: 'info',
        dismiss: SKIP,
    };
}

/** Ask until the check passes or the SC skips; the step as it stands at the end. */
async function askUntilSet(get: CommerceGet, step: PackRootStep, asker: RootStepAsker): Promise<PackRootStep> {
    let found: PlainText | undefined;
    for (;;) {
        const answer = await asker.ask(question(step, found), OPEN_ADMIN, DONE_IT, SKIP);
        if (answer === OPEN_ADMIN) {
            await asker.openAdmin();
            continue;
        }
        if (answer !== DONE_IT) return { ...step, state: 'open' };
        const check = await checkPackRoot(get, step);
        if (check.done) return { ...step, state: 'done', note: check.note };
        found = check.note;
    }
}

/**
 * After the categories kind, when the pack kept its own root: check, ask if it is not set, and
 * record where the step stands. Nothing when the pack made no root here (or the SC deleted it).
 *
 * @param storeRoot - the install target's store, read before the install
 * @param asker - how to ask; absent, the step is left open without a question
 */
export async function settlePackRoot(ctx: KindContext, storeRoot: StoreRoot, asker: RootStepAsker | undefined): Promise<PackRootStep | undefined> {
    const root = ctx.session.packRoot;
    if (!root) return undefined;
    const before = ctx.recorder.rootStep;
    const step: PackRootStep = {
        state: 'open',
        storeCode: storeRoot.storeCode,
        storeName: storeRoot.storeName,
        rootId: root.id,
        rootName: root.name,
        // What the store showed before, for putting it back before a removal (kept from the first install).
        storeRootId: before?.storeRootId ?? storeRoot.rootId,
        sharedWith: storeRoot.sharedWith.join(' and ') || 'another store',
    };
    const check = await checkPackRoot(ctx.get, step);
    const settled = check.done ? { ...step, state: 'done' as const, note: check.note } : asker ? await askUntilSet(ctx.get, step, asker) : step;
    await ctx.recorder.setRootStep(settled);
    return settled;
}

/** The one line an install ends with about the step: what is left, or that it is done. */
export function rootStepLine(step: PackRootStep | undefined): PlainText | undefined {
    if (!step) return undefined;
    const store = plainName(step.storeName);
    const root = plainName(step.rootName);
    if (step.state === 'done') return plainLine`${store} now shows the categories under ${root}.`;
    return plainLine`One step is left in the Admin: ${plainName(packRootGuideStep(step).where)}, Root Category: ${root}, then Save Store. Until then the storefront does not show ${root}'s categories.`;
}

/**
 * What installing would do with the pack's own root, for the preview (`preview_datapack_changes`):
 * the step the record holds, else where a first install would put the root.
 */
export function rootPreview(placement: RootPlacement | undefined, categories: unknown, storeRoot: StoreRoot | undefined, recorded: PackRootStep | undefined): string | undefined {
    if (recorded) return rootStepLine(recorded);
    const name = packRootOf(categories)?.name;
    if (!placement || !storeRoot || typeof name !== 'string') return undefined;
    if (placement === 'store') return `${name}'s categories would go under the root category of the store ${storeRoot.storeName}, so its storefront shows them.`;
    if (storeRoot.sharedWith.length === 0) return undefined;
    return `The store ${storeRoot.storeName} shares its root category with ${storeRoot.sharedWith.join(' and ')}, so ${name}'s categories would go in as a root of their own, and installing asks for one step in the Admin: Stores > All Stores > ${storeRoot.storeName}, Root Category: ${name}.`;
}
