/**
 * The one way an AGENT's storefront edits reach GitHub (EDS-131).
 *
 * Two doors push an agent's edits: the `sync_storefront` MCP tool, and the hook Demo Builder
 * writes into each project's AI settings, which pushes after every Write or Edit in the
 * storefront. Until EDS-131 the hook ran its own `git add -A && git commit && git push` and
 * skipped everything `syncAndPublish` does first: the kept-clash refusal, bringing the copy up
 * to GitHub, and putting back a Demo Builder fix an `npm install` undid. Both doors now call
 * this, so the guard lives once.
 *
 * What it adds to `syncAndPublish`: one rebase-and-retry for the non-fast-forward race the
 * extension's own GitHub API writes create (config.json, fstab), and nothing else. A clash with
 * GitHub's newer commits is NOT resolved here: `syncAndPublish` stops and names the files
 * (`refreshClash: 'stop'`, its default), because choosing between two versions of a file is a
 * person's call.
 *
 * Vscode-free: the hook runs it in its own Node process (`src/storefront-push.ts`).
 *
 * @module features/eds/services/storefront/agentStorefrontSync
 */

import {
    PushRejectedError,
    rebaseOntoRemote,
    syncAndPublish,
    type SyncAndPublishInput,
    type SyncAndPublishResult,
} from './storefrontSyncService';
import { plain, PlainError, plainLine } from '@/core/utils/plainText';

/**
 * Recover from a `non-fast-forward` push rejection: rebase onto the remote's new
 * commits and push again, once.
 *
 * The extension writes to the same branch this clone holds — `ConfigSync`
 * commits config.json straight through the GitHub API — so an agent editing
 * locally loses this race routinely. Left to itself it pulled and MERGED,
 * because "Pull and rebase, then retry" named a remedy and then handed the whole
 * thing back. The extension side already re-reads and retries
 * (`commitTreeToBranch`); this is the same remedy on the side that lacked it.
 *
 * Two things it deliberately does NOT do:
 *   - retry a `ruleset` rejection (filtered by the caller) — replaying a push
 *     that a repository rule refused changes nothing about why it was refused;
 *   - retry twice. A second loser of the same race is reported, not re-run.
 *
 * `rebaseOntoRemote` aborts on conflict, so the checkout is exactly as we found
 * it when this throws.
 */
async function retryAfterRebase(
    input: SyncAndPublishInput,
    first: PushRejectedError,
): Promise<SyncAndPublishResult> {
    const outcome = await rebaseOntoRemote(input.storefrontPath, input.githubToken);
    if (outcome === 'aborted') {
        throw new PlainError(
            plain(
                'git push was rejected because the remote has new commits, and rebasing onto them conflicts. The rebase was aborted — your storefront is exactly as it was, and nothing was lost. Resolve from VS Code (Demo Builder dashboard → Sync Storefront), which opens the merge editor.',
            ),
        );
    }

    // The commit already exists; skipCommit starts this attempt at push. Without
    // it, `git add -A` would re-stage and `git commit` would sit an empty commit
    // on top of the rebased head.
    try {
        // The first attempt put any undone fix back; the retry skips that step, so it carries
        // the first attempt's list, or the agent is never told (EDS-131).
        const retried = await syncAndPublish({ ...input, skipCommit: true });
        return { ...retried, patchesPutBack: first.patchesPutBack };
    } catch (err) {
        if (err instanceof PushRejectedError) {
            throw new PlainError(
                plainLine`${err.plain} Demo Builder already rebased onto the remote once and the push was rejected again; it does not retry a second time. Your commits are intact locally.`,
            );
        }
        throw err;
    }
}

/**
 * Bring the copy up to GitHub, commit, push and (when the input allows) publish an agent's
 * storefront edits, with one rebase-and-retry when the push loses a race.
 *
 * @throws `PushRejectedError` for a ruleset rejection, which no retry clears
 * @throws `GitOperationError` when the copy cannot be brought up to GitHub without a person's
 *   answer (`refresh-conflict`, `patch-lost`), or a kept clash is waiting (`kept-clash`)
 * @throws `Error` when the one rebase conflicts or the retried push is rejected again
 */
export async function syncStorefrontForAgent(
    input: SyncAndPublishInput,
): Promise<SyncAndPublishResult> {
    try {
        return await syncAndPublish(input);
    } catch (err) {
        if (!(err instanceof PushRejectedError) || err.reason !== 'non-fast-forward') throw err;
        return retryAfterRebase(input, err);
    }
}
