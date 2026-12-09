/**
 * What a removal outside the Datapacks screen does about the SC's own things that keep part of the datapack in
 * the store (DI-40): a reset, a delete, an Edit or Configure asks, an agent's call carries the answer, and a
 * clearing or a run with nobody to ask keeps them. Beside `edsResetDatapack.ts`, which runs the removal.
 *
 * @module features/eds/services/reset/resetDatapackAdded
 */

import type { DatapackRemoval } from './resetDatapackStep';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { AddedAnswer } from '@/features/data-installer/removalChanges';
import { takesOnWhatStays } from '@/features/data-installer/services/importRequest';
import type { RemovalContext } from '@/features/data-installer/services/projectDatapackInstall';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/**
 * How the question is answered: `ask`, a person is there; an agent's own answer, or `refuse` with none given,
 * which removes nothing and hands the list back. Absent, they are kept: nobody can be asked, or a clearing's
 * own window listed them.
 */
export type AddedAnswering = AddedAnswer | 'ask' | 'refuse';

/** What follows a removal, and that answer. */
export type RemovalOptions = Omit<RemovalContext, 'agreed'> & { added?: AddedAnswering };

/**
 * Settle it, before the SC's changes are saved.
 *
 * @returns what the removal itself is told: what follows it and what was agreed to; or why the datapack must
 *   stay, marked when it was for want of an agent's answer
 */
export async function settleAddedFor(
    project: Project,
    context: HandlerContext,
    { added, ...after }: RemovalOptions,
): Promise<{ after: RemovalContext } | { kept: DatapackRemoval }> {
    const held = project.datapack;
    const pack = held && { name: held.name, version: held.version };
    if (!pack || added === undefined || added === 'keep' || takesOnWhatStays(pack, after.next))
        return { after };
    const { contextForProject } = await import('@/features/data-installer/handlers/removalChanges');
    const { askAboutAdded, settleAdded } = await import(
        '@/features/data-installer/handlers/removalAdded'
    );
    const forProject = contextForProject(context, project);
    const request = { pack, ...(after.next ? { next: after.next.pack } : {}) };
    if (added === 'ask') {
        const asked = await askAboutAdded(forProject, project, request);
        return 'canceled' in asked
            ? { kept: { kept: asked.canceled, canceled: true } }
            : { after: { ...after, ...asked } };
    }
    const settled = await settleAdded(forProject, project, { ...request, answer: added });
    if (!('response' in settled)) return { after: { ...after, ...settled } };
    const { error, data } = settled.response;
    const lines = (data as { added?: PlainText[] } | undefined)?.added ?? [];
    return {
        kept: { kept: error ?? plain('Nothing was uninstalled.'), unanswered: true, added: lines },
    };
}
