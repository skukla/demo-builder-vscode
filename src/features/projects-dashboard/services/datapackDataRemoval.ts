/**
 * "Uninstall Datapack" on a project delete (owner, 2026-11-09, walk F96): the data the project's
 * datapack put in Commerce, removed before the project's files, the SC's changes in it settled
 * first, as a reset removes it (`removeProjectSampleDataOutcome`: saved into the SC's own pack, else the
 * reset's Save As question). Without it the data stays in Commerce, and the delete says so.
 *
 * Offered only where a removal can work: the project has a datapack Demo Builder installed (an
 * install record), and a Commerce backend to remove it from. Unticked, and never chosen by the
 * `cleanupBehavior` setting: it writes to a store.
 *
 * Deleting the datapack itself is the library's job (its Remove), never a project delete's (owner,
 * 2026-11-09: the delete question offered "Delete Datapack, every version" until then).
 *
 * @module features/projects-dashboard/services/datapackDataRemoval
 */

import { plain, plainLine, type PlainText } from '@/core/utils/plainText';
import type { ReportStage } from '@/core/vscode/withOperationProgress';
import { installedByDemoBuilder } from '@/features/data-installer/services/buildDatapackEngine';
import { commerceBackendOf } from '@/features/data-installer/services/commerceBackend';
import { removeProjectSampleDataOutcome, type SaveAsAnswering } from '@/features/eds/services/reset/edsResetDatapack';
import type { AddedAnswering } from '@/features/eds/services/reset/resetDatapackAdded';
import { datapackNote, removalSays, type DatapackRemoval } from '@/features/eds/services/reset/resetDatapackStep';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/** The delete's stop when the removal left part of the datapack in the store on purpose. */
const LEFT_IN_COMMERCE = plain('Part of its datapack was left in Commerce, so the project was kept');

/**
 * Whether a delete of this project may remove datapack data: not when the project has no datapack,
 * none Demo Builder installed, or no Commerce backend. The batch and the agent tool read the rest
 * themselves.
 */
export async function hasRemovableData(project: Project): Promise<boolean> {
    const held = project.datapack;
    if (!held || commerceBackendOf(project) === undefined) return false;
    return installedByDemoBuilder(project.path, { name: held.name, version: held.version });
}

/** How the removal's two questions are answered. */
export interface DataAnswers {
    askName?: SaveAsAnswering;
    added?: AddedAnswering;
}

/** What the removal before a delete says: why the delete stops, or its note. */
export interface DeleteDataRemoval {
    stopped?: PlainText;
    /** The batch row's line: where the changes went first, and what the uninstall took out of a shared catalog (DI-25). */
    note?: PlainText;
    /** Nothing ran: no install record and no website and store view, so nothing was installed. */
    nothingInstalled?: true;
    /** It stopped for want of an agent's answer about these, which keep part of the datapack in the store (DI-40). */
    added?: PlainText[];
}

/**
 * Remove it, the changes settled first.
 *
 * @param answers.askName - the SC's answer about a pack that is not theirs: asked in the window, or
 *   given up front (a batch, an agent)
 * @param answers.added - and about what of theirs keeps part of it in the store (DI-40)
 * @returns `stopped`, why the data was not all removed, so the delete stops; `note`, for the batch row
 *   (owner, 2026-11-14): where the changes went first, and what stays in the store, out of a shared
 *   catalog (DI-25). A removal that stopped
 *   partway says part of it came out (step-05 S7), never "was not uninstalled"; one that left part
 *   in Commerce on purpose names what, in its plain words; `nothingInstalled` when nothing ran,
 *   since nothing of the pack was ever installed (an agent must not read it as removed).
 */
export async function removeDataBeforeDelete(context: HandlerContext, project: Project, report: ReportStage, { askName, added }: DataAnswers = {}): Promise<DeleteDataRemoval> {
    const removal = await removeProjectSampleDataOutcome(project, context, report, askName, added ? { added } : {});
    const stopped = stopOf(removal);
    if (stopped) return { stopped, ...(removal.added ? { added: removal.added } : {}) };
    if (removal.noTarget) return { nothingInstalled: true };
    const note = datapackNote(removal);
    return note ? { note } : {};
}

/** Why the delete stops, or undefined when the data all came out. */
function stopOf(removal: DatapackRemoval): PlainText | undefined {
    const { kept, partly, leftInStore } = removal;
    // Part left in Commerce on purpose: deleting the files would leave it with no project naming it (step-07 D1).
    if (leftInStore) {
        const says = removalSays(removal);
        return says ? plainLine`${LEFT_IN_COMMERCE}: ${says}` : plainLine`${LEFT_IN_COMMERCE}.`;
    }
    if (kept === undefined) return undefined;
    return partly
        ? plainLine`Part of its datapack was uninstalled, so the project was kept: ${kept}`
        : plainLine`Its datapack was not uninstalled, so the project was kept: ${kept}`;
}
