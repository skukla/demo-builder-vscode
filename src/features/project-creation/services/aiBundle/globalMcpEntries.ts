/**
 * Demo Builder's entry in each agent's own MCP settings file: read, write and remove it.
 *
 * Kept apart from `globalMcpRegistration.ts` because it must run with plain Node and no VS Code:
 * VS Code runs `dist/uninstall.js` (`src/uninstall.ts`) after the extension is uninstalled, and that
 * script removes the entry through {@link unregisterGlobalMcp}, and a file or `~/.copilot/` folder
 * that held nothing else. Nothing here may import `vscode`,
 * directly or through another module; `globalMcpEntries.test.ts` loads it with `vscode` refusing to
 * load.
 *
 * The files belong to the user and to their agent: only `mcpServers['demo-builder']` is touched,
 * everything else is preserved, and a file that cannot be parsed is refused, never replaced.
 *
 * @module features/project-creation/services/aiBundle/globalMcpEntries
 */

import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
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
 * Read-merge-write our entry into one agent's user config. Everything else in it is preserved.
 *
 * @throws When the file exists but is malformed.
 */
export async function upsertServerEntry(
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
    await writeConfig(configPath, config);
}

/**
 * Write a whole config through a temporary file and a rename, so another window (every window
 * runs this at start-up, all at once after an update) or the agent itself never reads it half
 * written and takes it for malformed.
 */
async function writeConfig(configPath: string, config: Record<string, unknown>): Promise<void> {
    const temporary = `${configPath}.${process.pid}.demo-builder.tmp`;
    await fsPromises.writeFile(temporary, JSON.stringify(config, null, 2), 'utf-8');
    await fsPromises.rename(temporary, configPath);
}

/**
 * Take our entry out of every agent's user config. Run when Demo Builder is uninstalled.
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
    if (holdsNothing(config)) {
        await removeLeftover(configPath);
    } else {
        await writeConfig(configPath, config);
    }
    return true;
}

/** A config with nothing in it but an empty `mcpServers`: what start-up makes when none existed. */
function holdsNothing(config: Record<string, unknown>): boolean {
    const servers = config.mcpServers as Record<string, unknown>;
    return Object.keys(config).length === 1 && Object.keys(servers).length === 0;
}

/**
 * Delete a config that held only our entry, and its folder when that is now empty and is not the
 * home folder itself (`~/.copilot/` is made at start-up when Copilot was never installed).
 */
async function removeLeftover(configPath: string): Promise<void> {
    await fsPromises.rm(configPath, { force: true });
    const folder = path.dirname(configPath);
    if (folder === os.homedir()) return;
    try {
        await fsPromises.rmdir(folder);
    } catch {
        // Not empty: other files of the agent's live there, so the folder stays.
    }
}

/**
 * The agents whose user config has our entry: their chats have the tools in every window.
 * Diagnostics shows it.
 */
export async function agentsWithGlobalMcp(): Promise<GlobalMcpAgent[]> {
    const entries = await Promise.all(globalMcpConfigPaths().map(readEntry));
    return GLOBAL_MCP_AGENTS.filter((_, i) => entries[i]);
}

/** Our entry in one agent's user config; none when the file is absent, unreadable or malformed. */
export async function readEntry(configPath: string): Promise<ServerEntry | undefined> {
    try {
        const config = JSON.parse(await fsPromises.readFile(configPath, 'utf-8')) as {
            mcpServers?: Record<string, ServerEntry | undefined>;
        };
        return config.mcpServers?.[SERVER_ID];
    } catch {
        return undefined;
    }
}
