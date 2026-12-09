/**
 * The `sync_storefront` MCP tool handler.
 *
 * Commit + push the agent's local storefront edits and publish via Helix,
 * through `syncStorefrontForAgent`, the entry point it shares with the hook that
 * pushes an agent's edits (EDS-131): the copy is brought up to GitHub first, a
 * Demo Builder fix an `npm install` undid is put back, and a push that loses the
 * race with the extension's own GitHub writes is rebased and retried once.
 *
 * Split from `mcp-server.ts` (god-file decomposition, 2026-08-23); the
 * combined `toolHandlers` object there spreads this map back in.
 *
 * @module mcp/storefrontSyncHandler
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import type { McpToolCredentials } from './credentials';
import { assertInsideProject, resolveProjectPath, resolveStorefrontPath } from './projectSecurity';
import { syncStorefrontForAgent } from '@/features/eds/services/storefront/agentStorefrontSync';
import {
    PushRejectedError,
    type SyncAndPublishInput,
    type SyncAndPublishResult,
} from '@/features/eds/services/storefront/storefrontSyncService';
import { describePatchesPutBack } from '@/features/eds/services/storefront/undonePatches';

/**
 * Read the project manifest and extract the storefront's GitHub repo (owner, repo, branch).
 * Returns undefined if the storefront has no `githubRepo` recorded.
 */
async function readStorefrontGithubRepo(
    projectPath: string,
): Promise<{ owner: string; site: string; branch?: string } | undefined> {
    try {
        const raw = await fsPromises.readFile(
            path.join(projectPath, '.demo-builder.json'),
            'utf-8',
        );
        const manifest = JSON.parse(raw);
        const repo = manifest?.componentInstances?.['eds-storefront']?.metadata?.githubRepo;
        const branch = manifest?.componentInstances?.['eds-storefront']?.metadata?.edsBranch;
        if (typeof repo !== 'string' || !repo.includes('/')) return undefined;
        const [owner, site] = repo.split('/');
        return { owner, site, branch: typeof branch === 'string' ? branch : undefined };
    } catch {
        return undefined;
    }
}

/**
 * What the agent is told about a sync that went through. Keyed on `pushed`, not
 * `committed`: the rebase-and-retry path re-enters syncAndPublish with skipCommit,
 * so it reports committed=false for a sync that pushed a real commit. Reading that
 * as "nothing to commit" told the caller its work had evaporated at exactly the
 * moment it had just been saved.
 *
 * It names the commit pushed. Publishing reaches the CDN edge on a delay, so an
 * agent that syncs and then looks at the live site sees the OLD page, and one that
 * has nothing to weigh that against has talked itself into believing its commits
 * were being discarded. The sha is what `git log` can confirm in one command.
 *
 * A Demo Builder fix put back before the push (EDS-131) is said last.
 */
function describeAgentSync(result: SyncAndPublishResult): string {
    const putBack = describePatchesPutBack(result.patchesPutBack, result.pushed);
    const tail = putBack ? ` ${putBack}` : '';
    if (!result.pushed && !result.helixPublished) return `Nothing to commit.${tail}`;
    const at = result.commitSha ? ` (commit ${result.commitSha})` : '';
    if (result.helixPublished) {
        return (
            `Storefront synced and published successfully${at}. Publishing reaches the ` +
            `CDN edge on a delay — if the live site still shows the old content, that is ` +
            `propagation, not lost work. Confirm with \`git log\` in the storefront ` +
            `before changing anything.${tail}`
        );
    }
    return (
        `Storefront synced successfully${at} — pushed to GitHub, not published. ` +
        `Call republish (the dashboard's Republish) to publish it to the CDN.${tail}`
    );
}

/** The storefront-sync tool handler (spread into `toolHandlers` in mcp-server). */
export const storefrontSyncHandler = {
    async syncStorefront(
        projectsDir: string,
        projectName: string,
        commitMessage: string,
        tokens?: McpToolCredentials,
    ): Promise<string> {
        const projectPath = resolveProjectPath(projectsDir, projectName);
        const storefrontPath = await resolveStorefrontPath(projectPath);
        if (!path.isAbsolute(storefrontPath)) {
            throw new Error(`storefrontPath must be an absolute path: ${storefrontPath}`);
        }
        await assertInsideProject(projectPath, storefrontPath);
        try {
            await fsPromises.stat(path.join(storefrontPath, '.git'));
        } catch {
            throw new Error(`storefrontPath is not a git repository root: ${storefrontPath}`);
        }

        // Credentials come from the live extension session (DaLiveAuthService /
        // GitHubTokenService), injected by registerProjectTools. Absence is fine:
        // git falls back to ambient auth and the Helix publish step is skipped.
        const githubToken = tokens?.githubToken ?? undefined;
        const daLiveToken = tokens?.daLiveToken ?? undefined;

        const githubRepo = await readStorefrontGithubRepo(projectPath);

        const input: SyncAndPublishInput = {
            storefrontPath,
            commitMessage,
            githubRepo,
            githubToken,
            daLiveToken,
        };

        try {
            return describeAgentSync(await syncStorefrontForAgent(input));
        } catch (err) {
            if (err instanceof PushRejectedError && err.reason === 'ruleset') {
                // Nothing this surface can do — and nothing VS Code can do
                // either. The content itself has to change.
                throw new Error(err.message);
            }
            if (err instanceof PushRejectedError) {
                throw new Error(
                    `${err.message} Resolve from VS Code (Demo Builder dashboard → Sync Storefront) — ` +
                        `rebase/merge editor is not available in the AI tool surface.`,
                );
            }
            throw err;
        }
    },
};
