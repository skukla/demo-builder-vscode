/**
 * Runs when Demo Builder is uninstalled: VS Code calls `vscode:uninstall` (package.json), which is
 * `node ./dist/uninstall.js`, built from this file by esbuild.
 *
 * Demo Builder keeps its entry in each AI agent's own MCP settings at every start-up, so its tools
 * are in every window's chat (AI-84). This takes the entry out again, and deletes a file (and the
 * `~/.copilot/` folder) that held nothing else, so uninstalling leaves the machine as it was.
 *
 * Plain Node, no VS Code: VS Code runs this outside the extension host, after the window restarts.
 * Only `globalMcpEntries` may be imported, and it loads no `vscode`.
 *
 * @module uninstall
 */

import { unregisterGlobalMcp } from '@/features/project-creation/services/aiBundle/globalMcpEntries';

/**
 * Take Demo Builder's entry out of every agent's settings. A file it cannot read is left as it is,
 * and the script ends with exit code 1 so the failure is not silent; nobody is there to see more.
 */
export async function runUninstall(): Promise<void> {
    try {
        const changed = await unregisterGlobalMcp();
        process.stdout.write(
            `Demo Builder removed its AI tools entry from: ${changed.join(', ') || 'no file'}\n`,
        );
    } catch (error) {
        console.error(`Demo Builder could not remove its AI tools entry: ${(error as Error).message}`);
        process.exitCode = 1;
    }
}

if (require.main === module) {
    void runUninstall();
}
