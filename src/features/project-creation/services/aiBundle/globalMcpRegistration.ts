/**
 * Demo Builder's tools in every window's AI chat: keep the `demo-builder` entry in each agent's own
 * MCP settings, at every start-up.
 *
 * A chat in Demo Builder's own window finds the tools in the projects folder's `.mcp.json`. A chat in
 * any other window finds them only through the agent's user-level config (`~/.claude.json`,
 * `~/.copilot/mcp-config.json`, top-level `mcpServers`), so the entry is always there: the owner
 * decided on 2026-12-08 that this is how the extension works, not an option the SC turns on (AI-84).
 * Uninstalling Demo Builder takes it out again (`src/uninstall.ts`).
 *
 * The entry points at the stdio→UDS proxy with NO socket env, so the proxy resolves its target at
 * launch: the cwd-derived socket inside a workspace, otherwise live-socket discovery (see
 * `@/features/ai/server/mcpSocketDiscovery`).
 *
 * The files are user-owned: the helpers in `globalMcpEntries.ts` read-merge-write ONLY
 * `mcpServers['demo-builder']`, preserve everything else, and refuse to overwrite a file they cannot
 * parse.
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { readEntry, upsertServerEntry } from './globalMcpEntries';
import { resolveNodePath } from './mcpConfigWriter';
import { globalMcpConfigPaths } from '@/features/ai/engine/agentEngine';

/**
 * Make sure every agent's user config has a current `demo-builder` entry: add it where it is
 * missing, rewrite it where it no longer points at this build.
 *
 * The entry embeds `context.extensionPath`, and VS Code names that directory with the version, so
 * every extension update invalidates whatever was written. A stale entry once made a colleague's
 * CLI refuse to add any MCP server, reporting conflicting scopes.
 *
 * Cheap on the COMMON path: a read, a parse and two comparisons per file, with no write unless
 * something differs, so it never churns a user-owned file on every start. Node is resolved (two
 * spawns) only when a file needs writing.
 *
 * Staleness is judged on BOTH halves of the entry:
 *   - `args` must be exactly this build's `mcp-proxy.js`
 *   - `command` must still exist, when it is an absolute path (a bare `node` is left alone:
 *     PATH lookup is not something `access` can answer)
 *
 * @param extensionDistPath Absolute path to THIS build's `dist/` directory.
 * @param nodePath Node binary; resolved via `resolveNodePath` when omitted.
 * @returns The paths written, in order; empty when every entry was already current.
 * @throws When a config file exists but is malformed, after the others were done. A malformed file
 *         is never overwritten.
 */
export async function ensureGlobalMcp(
    extensionDistPath: string,
    nodePath?: string,
): Promise<string[]> {
    const proxy = path.join(extensionDistPath, 'mcp-proxy.js');
    const written: string[] = [];
    let failure: unknown;
    let node = nodePath;
    for (const configPath of globalMcpConfigPaths()) {
        try {
            if (await isCurrent(configPath, proxy)) continue;
            node ??= await resolveNodePath();
            // Deliberately NO env: an explicit DEMO_BUILDER_MCP_SOCKET would pin the entry to one
            // workspace; omitting it enables per-launch discovery.
            await upsertServerEntry(configPath, { command: node, args: [proxy] });
            written.push(configPath);
        } catch (error) {
            failure ??= error;
        }
    }
    if (failure) throw failure;
    return written;
}

/** True when this config already has an entry pointing at this build, with a node that exists. */
async function isCurrent(configPath: string, proxy: string): Promise<boolean> {
    const entry = await readEntry(configPath);
    if (entry?.args?.length !== 1 || entry.args[0] !== proxy) return false;
    // Correct args are not enough: the node binary can vanish independently (an fnm/nvm
    // multishell path that did not survive a reboot), and that entry is just as broken.
    const command = entry.command;
    if (!command || !path.isAbsolute(command)) return true;
    try {
        await fsPromises.access(command);
        return true;
    } catch {
        return false;
    }
}
