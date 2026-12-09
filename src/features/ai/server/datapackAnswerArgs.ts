/**
 * The datapack arguments `delete_project` and `reset_project` share (step-05 S7, owner 2026-11-13:
 * the agent's reset gets the window's uninstall choice "with the save answers, as `delete_project`
 * has them"): `removeData`, the Uninstall Datapack box, and `changes` with `saveAs`, the answer
 * about the user's changes in a pack that is not theirs. One reading of them and one refusal, so
 * the two tools cannot drift apart.
 *
 * @module features/ai/server/datapackAnswerArgs
 */

import { z } from 'zod';
import { type PlainText, plain, plainLine } from '@/core/utils/plainText';
import { answerAdded } from '@/features/data-installer/holderWords';
import {
    beginSampleDataRemovalCheck,
    type SaveAsAnswer,
} from '@/features/eds/services/reset/edsResetDatapack';
import type { AddedAnswering } from '@/features/eds/services/reset/resetDatapackAdded';
import {
    datapackStepLine,
    savedIntoLine,
    type AnsweredDatapack,
    type DatapackRemoval,
} from '@/features/eds/services/reset/resetDatapackStep';
import type { Project } from '@/types/base';
import type { ClearInstanceRequest } from '@/types/demoDataWipe';

/** The arguments as a call carries them, unchecked: a tool's handler receives what the agent sent. */
export interface DatapackAnswerArgs {
    removeData?: unknown;
    changes?: unknown;
    saveAs?: { displayName?: unknown };
    added?: unknown;
}

/** What `added` means, for the tools whose uninstall asks about it (DI-40). */
export const ADDED_ARG = {
    added: z.enum(['remove', 'keep']).optional().describe(
        'Only after a call answered code ADDED_NEED_ANSWER and the user saw its list: remove deletes everything on that list with the datapack (a thing added to the store since is kept); keep leaves them, and the part of the datapack they hold, in Commerce. Never answer for the user',
    ),
};

/** The call's answer about what the user added; with none, the uninstall hands the list back and removes nothing. */
export const addedAnswer = (args: DatapackAnswerArgs | undefined): AddedAnswering =>
    args?.added === 'remove' || args?.added === 'keep' ? args.added : 'refuse';

/**
 * What `changes` means, said once for every tool that uninstalls a datapack: what the window's
 * answers mean (step-05 S1, Phase 8: agents match the screen). Delete Without Saving sends `drop` for
 * every pack, the SC's own included, so `drop` here does too.
 *
 * @param when - when the answer applies: "With removeData" for delete and reset; Clear's names its check
 */
export function changesDescriptionFor(when: string): string {
    return `${when}: keep saves the user's changes in the pack as a new datapack named by saveAs; drop loses them, in the user's own pack too. Left out, changes in the user's own pack are saved into it`;
}

/** `delete_project`'s and `reset_project`'s, whose uninstall is `removeData`. */
export const CHANGES_DESCRIPTION = changesDescriptionFor('With removeData');

/** `clear_demo_data`'s, which uninstalls the datapack its check named, with no `removeData` (step-06 C3). */
export const CLEAR_CHANGES_DESCRIPTION = changesDescriptionFor('When check_demo_data named a datapack');

/**
 * The call's answer about the user's changes, handed to the removal as given, as the window hands
 * its answer: a name to save them as, or `drop` (which reaches the user's own pack too). None until
 * the call gives one: `keep` without a name is no answer, so the user's own pack is saved into.
 */
export function changesAnswer(args: DatapackAnswerArgs | undefined): SaveAsAnswer {
    if (args?.changes === 'drop') return 'drop';
    const name = args?.saveAs?.displayName;
    return args?.changes === 'keep' && typeof name === 'string' && name.trim()
        ? { saveAs: name.trim() }
        : undefined;
}

/** `clear_commerce_instance`'s arguments as a call carries them, unchecked: the answers are by project path. */
export interface InstanceAnswerArgs {
    token?: unknown;
    confirm?: unknown;
    understood?: unknown;
    changes?: unknown;
    saveAs?: unknown;
}

const byPath = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/**
 * `clear_commerce_instance`'s call as `clear-commerce-instance` reads it (step-06 C6): each project's
 * answer read by {@link changesAnswer}, so `drop` and `keep` with a name mean here what they mean for
 * reset, delete and Clear Demo Data. A project with no answer is left out, as the window leaves it:
 * changes in the SC's own pack are saved into it, changes in another's stop the clearing.
 */
export function instanceClearRequest(args: InstanceAnswerArgs | undefined): ClearInstanceRequest {
    const changes = byPath(args?.changes);
    const names = byPath(args?.saveAs);
    const answers: NonNullable<ClearInstanceRequest['changes']> = {};
    for (const path of Object.keys(changes)) {
        const answer = changesAnswer({ changes: changes[path], saveAs: { displayName: names[path] } });
        if (answer !== undefined) answers[path] = answer;
    }
    return {
        ...(typeof args?.token === 'string' ? { token: args.token } : {}),
        confirm: args?.confirm === true,
        understood: args?.understood === true,
        changes: answers,
    };
}

/** The call's Uninstall Datapack, as a reset reads it: only `removeData: true` removes anything. */
export function answeredOf(args: DatapackAnswerArgs | undefined): AnsweredDatapack | undefined {
    return args?.removeData === true
        ? { removeDatapack: true, changes: changesAnswer(args), added: addedAnswer(args) }
        : undefined;
}

/**
 * The refusal when the user's changes had no answer: nothing was done, and how to answer. Clear has
 * no `removeData` (its check names the datapack), so its call again leaves it out.
 *
 * @param why - what the user changed, in the removal's words
 * @param undone - what was not done, past tense ("deleted", "reset", "cleared")
 */
export function changesNeedAnswer(
    why: string,
    undone: 'deleted' | 'reset' | 'cleared',
): { code: 'CHANGES_NEED_ANSWER'; error: string } {
    const removeData = undone === 'cleared' ? '' : 'removeData:true and ';
    return {
        code: 'CHANGES_NEED_ANSWER',
        error: `${why} Nothing was ${undone}. Tell the user, then call again with ${removeData}changes:"keep" with saveAs (the name the user gives the new datapack), or changes:"drop" to lose them.`,
    };
}

/**
 * The refusal of a removal that waits on the user, whichever of its two questions it was: what they changed,
 * or what they added that keeps part of the datapack in the store (DI-40), with that list.
 */
export function removalNeedsAnswer(
    { kept, added }: Pick<DatapackRemoval, 'kept' | 'added'>,
    undone: 'deleted' | 'reset',
): { code: string; error: PlainText | string; agentDetail?: string; added?: string[] } {
    if (!added) return changesNeedAnswer(kept ?? '', undone);
    return {
        code: 'ADDED_NEED_ANSWER',
        error: plainLine`${kept ?? plain('')} Nothing was ${undone === 'reset' ? plain('reset') : plain('deleted')}.`,
        agentDetail: answerAdded('added', 'removeData:true and added'),
        added,
    };
}

/** Said when the call asked to uninstall a datapack the project does not have in a Commerce instance. */
const NONE_TO_UNINSTALL =
    'This project has no datapack in a Commerce instance, so there was none to uninstall.';

/**
 * What a reset did to the datapack, in the window row's words (`datapackStepLine`), for the answer.
 * Nothing when the call did not ask, or when the reset stopped before the step ran.
 */
export async function datapackAnswer(
    project: Project,
    answered: AnsweredDatapack | undefined,
    removal: DatapackRemoval | undefined,
): Promise<{ datapack?: string }> {
    if (!answered) return {};
    // A save into the SC's own pack first leads, as the batch row says it (live run 6, 2026-11-15).
    if (removal) return { datapack: [savedIntoLine(removal), datapackStepLine(removal)].filter(Boolean).join(' ') };
    return (await beginSampleDataRemovalCheck(project)) === true
        ? {}
        : { datapack: NONE_TO_UNINSTALL };
}
