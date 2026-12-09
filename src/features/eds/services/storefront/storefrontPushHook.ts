/**
 * What the generated PostToolUse hook runs after an agent's Write or Edit in the storefront
 * (EDS-131).
 *
 * The hook in each project's `.claude/settings.json` decides WHETHER to push (the edited file
 * is in the project's own storefront, no update clash is kept in it) and then runs
 * `dist/storefront-push.js <storefront> <message>`, which calls this. It used to run its own
 * `git add -A && git commit && git push`, which skipped bringing the copy up to GitHub and
 * pushed whatever an `npm install` had put back over a Demo Builder fix. It now pushes through
 * `syncStorefrontForAgent`, the entry point `sync_storefront` uses, so the guard lives once.
 *
 * It pushes and does not publish, as the hook always has: `sync_storefront` and `republish`
 * publish.
 *
 * What it says reaches the agent. Claude Code reads a PostToolUse hook's stdout as JSON and
 * hands `hookSpecificOutput.additionalContext` to the agent; it hands over stderr only when the
 * hook exits 2. So: a fix put back is said on stdout with exit 0, and a push that did not happen
 * is said on stderr with exit 2. A push with nothing to say says nothing.
 *
 * Vscode-free: it runs in its own Node process.
 *
 * @module features/eds/services/storefront/storefrontPushHook
 */

import { syncStorefrontForAgent } from './agentStorefrontSync';
import type { SyncAndPublishInput } from './storefrontSyncService';
import { describePatchesPutBack } from './undonePatches';
import { plainOf } from '@/core/utils/plainText';

/** Where the hook's words go: stdout and stderr, in production. */
export interface HookOutput {
    out(text: string): void;
    err(text: string): void;
}

/** The exit code Claude Code reads as "show stderr to the agent". */
const TELL_THE_AGENT = 2;

/**
 * Push an agent's storefront edit and say what happened.
 *
 * @param args - `[storefrontPath, commitMessage]`, as the hook passes them
 * @param output - where to write what the agent should hear
 * @param extra - input a test supplies (the patch ledger) in place of the network read
 * @returns the process exit code
 */
export async function runStorefrontPushHook(
    args: readonly string[],
    output: HookOutput,
    extra: Partial<SyncAndPublishInput> = {},
): Promise<number> {
    const [storefrontPath, commitMessage = 'AI: sync files'] = args;
    if (!storefrontPath) {
        output.err('storefront-push: no storefront path was given, so nothing was pushed.\n');
        return 0;
    }
    try {
        const result = await syncStorefrontForAgent({
            storefrontPath,
            commitMessage,
            skipHelix: true,
            ...extra,
        });
        const putBack = describePatchesPutBack(result.patchesPutBack, result.pushed);
        if (putBack) {
            output.out(
                JSON.stringify({
                    hookSpecificOutput: {
                        hookEventName: 'PostToolUse',
                        additionalContext: putBack,
                    },
                }),
            );
        }
        return 0;
    } catch (error) {
        const said = plainOf(error) ?? (error instanceof Error ? error.message : String(error));
        output.err(
            `Demo Builder did not push this edit to GitHub. ${said} The edit is saved in the local copy.\n`,
        );
        return TELL_THE_AGENT;
    }
}
