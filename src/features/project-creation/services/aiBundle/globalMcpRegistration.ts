/**
 * Global MCP registration.
 *
 * Upserts the `demo-builder` MCP entry into Claude Code's user-scope config
 * (`~/.claude.json`, top-level `mcpServers` — verified against Claude Code
 * v2.1.x). The entry points at the stdio→UDS proxy with NO socket env, so the
 * proxy resolves its target at launch: the cwd-derived socket inside a
 * workspace, otherwise live-socket discovery (see
 * `@/features/ai/server/mcpSocketDiscovery`). This is what makes global ops
 * (`create_project`, `list_projects`) reachable from an arbitrary cwd — the
 * gap the in-extension migration left open.
 *
 * Explicit opt-in only: the SC runs "Turn On AI Tools in Every Window", or says yes
 * when asked once (`commands/toolsInEveryWindow.ts`). The default remains per-project
 * `.mcp.json`, which keeps the tools out of unrelated sessions. "Turn Off AI Tools in
 * Every Window" takes the entry out again.
 *
 * `~/.claude.json` is user-owned Claude Code state: this module read-merge-
 * writes ONLY `mcpServers['demo-builder']`, preserves everything else, and
 * refuses to overwrite a file it cannot parse.
 */

import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { resolveNodePath } from './mcpConfigWriter';
import { PlainError, plainLine, plainName } from '@/core/utils/plainText';
import {
    GLOBAL_MCP_AGENTS,
    globalMcpConfigPaths,
    type GlobalMcpAgent,
} from '@/features/ai/engine/agentEngine';

const SERVER_ID = 'demo-builder';

/** Our entry in one agent's user config, as far as it is read here. */
interface ServerEntry {
    command?: string;
    args?: string[];
}

/**
 * One agent's user config, to change and write back. Empty when there is no file; a file that
 * exists but cannot be parsed is REFUSED rather than replaced with something valid-looking.
 */
async function readForWriting(configPath: string): Promise<Record<string, unknown>> {
    try {
        const raw = await fsPromises.readFile(configPath, 'utf-8');
        try {
            return JSON.parse(raw) as Record<string, unknown>;
        } catch (err) {
            throw new PlainError(
                plainLine`${plainName(configPath)} is malformed — refusing to overwrite valid-but-unreadable user config.`,
                `${configPath} is malformed — refusing to overwrite valid-but-unreadable ` +
                    `user config: ${err instanceof Error ? err.message : String(err)}`,
            );
        }
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw err;
        }
        return {};
    }
}

/**
 * Read-merge-write our entry into one agent's user config. The file belongs to the user and to
 * their agent: everything else in it is preserved.
 */
async function upsertServerEntry(
    configPath: string,
    entry: Record<string, unknown>,
): Promise<void> {
    const config = await readForWriting(configPath);
    if (!config.mcpServers || typeof config.mcpServers !== 'object') {
        config.mcpServers = {};
    }
    (config.mcpServers as Record<string, unknown>)[SERVER_ID] = entry;

    // Copilot keeps its config in `~/.copilot/`, which may not exist yet.
    await fsPromises.mkdir(path.dirname(configPath), { recursive: true });
    await fsPromises.writeFile(configPath, JSON.stringify(config, null, 2), 'utf-8');
}

/**
 * Register (or refresh) the global `demo-builder` MCP entry.
 *
 * Written for EVERY agent CLI named, because a machine can have both and "make the
 * tools reachable" does not mean "from one of them". Copilot in VS Code keeps no
 * file of its own, but it reads the Copilot one, so this also reaches its chat in
 * any window (see `GLOBAL_MCP_CONFIGS`).
 *
 * @param extensionDistPath Absolute path to the extension's `dist/` directory.
 * @param nodePath Node binary for the entry; resolved via `resolveNodePath`
 *                 when omitted (tests inject it to stay hermetic).
 * @param agents Which agent CLIs to register for; defaults to all of them.
 * @returns The paths written, in order (for user-facing messaging).
 * @throws When a config file exists but is malformed — never overwrite a
 *         valid-but-unreadable user-curated config.
 */
export async function registerGlobalMcp(
    extensionDistPath: string,
    nodePath?: string,
    agents: GlobalMcpAgent[] = GLOBAL_MCP_AGENTS,
): Promise<string[]> {
    const resolvedNode = nodePath ?? (await resolveNodePath());
    // Deliberately NO env: an explicit DEMO_BUILDER_MCP_SOCKET would pin the
    // global entry to one workspace; omitting it enables per-launch discovery.
    const entry = {
        command: resolvedNode,
        args: [path.join(extensionDistPath, 'mcp-proxy.js')],
    };

    const written: string[] = [];
    for (const configPath of globalMcpConfigPaths(agents)) {
        await upsertServerEntry(configPath, entry);
        written.push(configPath);
    }
    return written;
}

/**
 * Take our entry out of every agent's user config: the reversal of {@link registerGlobalMcp}.
 *
 * @returns The paths changed; a config without the entry is left alone.
 * @throws When a config file exists but is malformed, after the others were done.
 */
export async function unregisterGlobalMcp(): Promise<string[]> {
    const removals = await Promise.allSettled(globalMcpConfigPaths().map(removeServerEntry));
    const failed = removals.find((one) => one.status === 'rejected');
    if (failed) throw failed.reason;
    return globalMcpConfigPaths().filter((_, i) => {
        const one = removals[i];
        return one.status === 'fulfilled' && one.value;
    });
}

/** Take our entry out of one agent's user config. True when it was there. */
async function removeServerEntry(configPath: string): Promise<boolean> {
    const config = await readForWriting(configPath);
    const servers = config.mcpServers as Record<string, unknown> | null | undefined;
    if (!servers?.[SERVER_ID]) return false;
    delete servers[SERVER_ID];
    await fsPromises.writeFile(configPath, JSON.stringify(config, null, 2), 'utf-8');
    return true;
}

/**
 * The agents whose user config has our entry: their chats have the tools in every window. It can be
 * some of them: VS Code's chat reads only the Copilot one, and an SC may have registered before that
 * one was written.
 */
export async function agentsWithGlobalMcp(): Promise<GlobalMcpAgent[]> {
    const entries = await Promise.all(globalMcpConfigPaths().map(readEntry));
    return GLOBAL_MCP_AGENTS.filter((_, i) => entries[i]);
}

/** Our entry in one agent's user config; none when the file is absent, unreadable or malformed. */
async function readEntry(configPath: string): Promise<ServerEntry | undefined> {
    try {
        const config = JSON.parse(await fsPromises.readFile(configPath, 'utf-8')) as {
            mcpServers?: Record<string, ServerEntry | undefined>;
        };
        return config.mcpServers?.[SERVER_ID];
    } catch {
        return undefined;
    }
}

/**
 * Correct an EXISTING global entry that no longer points at this build.
 *
 * The entry embeds `context.extensionPath`, and VS Code names that directory with
 * the version — so every extension update invalidates whatever was written, and
 * until 2026-08-13 nothing re-wrote it. A colleague's CLI ended up refusing to
 * add any MCP server, reporting user scope (beta.111, the retired
 * `mcp-server.js`) and project scope (beta.128, `mcp-proxy.js`) as conflicting
 * endpoints with separate OAuth tokens.
 *
 * The rule is narrow on purpose: **correct what the user already opted into, and
 * never opt them in.** An absent entry stays absent — global registration remains
 * the SC's explicit choice.
 *
 * Safe on the COMMON path: a read, a parse and two comparisons, with no write
 * unless something actually differs, so it cannot churn a user-owned file on
 * every launch. The repair path is heavier — `registerGlobalMcp` calls
 * `resolveNodePath`, which spawns `which` and `realpath` — but that runs only
 * when the entry is genuinely stale, i.e. once per extension update.
 *
 * Staleness is judged on BOTH halves of the entry:
 *   - `args[0]` must be this build's `mcp-proxy.js`
 *   - `command` must still exist, when it is an absolute path
 *
 * The command check uses `access`, not a fresh `resolveNodePath`: re-resolving
 * node to compare would put those two spawns on every activation, and the point
 * is to keep the common path cheap. A bare `node` is left alone — PATH lookup is
 * not something `access` can answer, and a phantom repair is worse than a missed
 * one.
 *
 * @param extensionDistPath Absolute path to THIS build's `dist/` directory.
 * @param nodePath Node binary; resolved via `resolveNodePath` when omitted.
 * @returns True when the entry was repaired; false when absent, already correct,
 *          or the config could not be read.
 */
export async function refreshGlobalMcpIfPresent(
    extensionDistPath: string,
    nodePath?: string,
): Promise<boolean> {
    // Every agent that keeps a user-level config can hold a stale entry, and an
    // extension update invalidates all of them at once.
    let repaired = false;
    for (const configPath of globalMcpConfigPaths()) {
        if (await refreshOneConfig(configPath, extensionDistPath, nodePath)) {
            repaired = true;
        }
    }
    return repaired;
}

/** The staleness check for one agent's config; see {@link refreshGlobalMcpIfPresent}. */
async function refreshOneConfig(
    configPath: string,
    extensionDistPath: string,
    nodePath?: string,
): Promise<boolean> {
    // Absent, unreadable, or malformed: a repair pass is not the place to report that, and
    // never the place to overwrite it.
    const entry = await readEntry(configPath);
    if (!entry) return false;

    const expected = path.join(extensionDistPath, 'mcp-proxy.js');
    const argsCurrent = entry.args?.length === 1 && entry.args[0] === expected;
    if (!argsCurrent) {
        await repairEntry(configPath, extensionDistPath, nodePath);
        return true;
    }

    // Correct args are not enough: the node binary can vanish independently (an
    // fnm/nvm multishell path that did not survive a reboot), and that entry is
    // just as broken while looking current.
    const command = entry.command;
    if (command && path.isAbsolute(command)) {
        try {
            await fsPromises.access(command);
        } catch {
            await repairEntry(configPath, extensionDistPath, nodePath);
            return true;
        }
    }

    return false;
}

/** Rewrite one config's entry for this build (the repair half of the refresh). */
async function repairEntry(
    configPath: string,
    extensionDistPath: string,
    nodePath?: string,
): Promise<void> {
    const resolvedNode = nodePath ?? (await resolveNodePath());
    await upsertServerEntry(configPath, {
        command: resolvedNode,
        args: [path.join(extensionDistPath, 'mcp-proxy.js')],
    });
}
