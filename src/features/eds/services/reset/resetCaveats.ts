/**
 * What a reset says at its end beside "it worked" or "it failed", in the words the SC reads.
 *
 * @module features/eds/services/reset/resetCaveats
 */

import { lostGrantsMessage } from '../configService/lostGrantsMessage';
import type { EdsResetResult } from './edsResetParams';
import { datapackLeftSomething, datapackStepLine } from './resetDatapackStep';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';

/**
 * Put the site admins a reset lost on its result (EDS-95). It can lose them when it moves a storefront
 * to its new name and when it writes the site configuration, and said so only on a progress line the
 * next step replaced. Nothing in the app can give them back, so a failure names them in the failure
 * itself, and a success among what it finished around (`resetCaveats`).
 *
 * @param result - the reset's result
 * @param lostGrants - their masked addresses, none when nobody lost access. A list, not a set: two
 *   people can have the same masked address
 * @param configWritten - the site has its new configuration: Repair Site Configuration's two wordings
 */
export function withLostAdmins(
    result: EdsResetResult,
    lostGrants: string[],
    configWritten: boolean,
): EdsResetResult {
    if (lostGrants.length === 0) return result;
    const done = configWritten
        ? plain('The site configuration was updated')
        : plain('The old site configuration was removed');
    const lostAdmins = lostGrantsMessage(lostGrants, done);
    const named = { ...result, lostGrants, lostAdmins };
    if (result.success) return named;
    return { ...named, error: result.error ? plainLine`${result.error} ${lostAdmins}` : lostAdmins };
}

/**
 * A reset that finished, and what it finished around, in the words the SC reads, in this order:
 * the site admins it lost, that the code could not be published (the site serves nothing until it
 * is), a step the reset finished around (the site configuration not written, the mesh not
 * redeployed: a success that carries an `error`), a page step that left something undone, what the
 * content pipeline could not do (EDS-55), and a datapack a batch asked to uninstall that did not all
 * come out. The agent's `caveats` and a batch row's warnings both read it (step-05, 2026-11-13: the
 * batch had dropped them).
 *
 * @returns the lines, none when the reset did all it set out to
 */
export function resetCaveats(
    result: Pick<
        EdsResetResult,
        | 'lostAdmins'
        | 'codeNotPublished'
        | 'error'
        | 'pageWarnings'
        | 'pipelineWarnings'
        | 'contentKept'
        | 'datapackRemoval'
    >,
): PlainText[] {
    return [
        ...(result.lostAdmins ? [result.lostAdmins] : []),
        ...(result.codeNotPublished ? [result.codeNotPublished] : []),
        ...(result.error ? [result.error] : []),
        ...(result.pageWarnings ?? []),
        ...(result.pipelineWarnings ?? []),
        ...(result.contentKept ? [result.contentKept] : []),
        ...(datapackLeftSomething(result.datapackRemoval)
            ? [datapackStepLine(result.datapackRemoval)]
            : []),
    ];
}
