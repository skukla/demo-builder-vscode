/**
 * Demo Builder's tools in every window's AI chat (AI-84): kept at every start-up, with no question.
 *
 * A chat in Demo Builder's own window finds the tools in the projects folder's `.mcp.json`. A chat
 * in any other window finds them only in the agents' own settings, so Demo Builder keeps its entry
 * there. The owner decided on 2026-12-08 that this is how the extension works, not an option.
 * Uninstalling Demo Builder takes the entry out again (`src/uninstall.ts`).
 *
 * @module commands/toolsInEveryWindow
 */

import * as path from 'path';
import type * as vscode from 'vscode';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { showPlainError } from '@/core/vscode/plainNotice';
import { ensureGlobalMcp } from '@/features/project-creation/services/aiBundle/globalMcpRegistration';
import type { Logger } from '@/types/logger';

/**
 * The failure last shown to the SC. A settings file that cannot be read fails the same way at every
 * start; saying so once is enough until it works again or fails differently.
 */
const SHOWN_FAILURE_KEY = 'demoBuilder.ai.everyWindowFailureShown';

/**
 * Add or refresh Demo Builder's entry in each agent's own settings. Never throws: a start-up is
 * never stopped by it. A failure is logged every time and shown once.
 *
 * @param context - the extension's context: where this build lives, and what was shown before
 * @param logger - where every outcome is written
 * @param nodePath - the Node binary for the entry; found on the machine when omitted
 */
export async function keepToolsInEveryWindow(
    context: vscode.ExtensionContext,
    logger: Logger,
    nodePath?: string,
): Promise<void> {
    try {
        const written = await ensureGlobalMcp(path.join(context.extensionPath, 'dist'), nodePath);
        if (written.length > 0) logger.info(`[MCP] tools in every window written to ${written.join(', ')}`);
        await context.globalState.update(SHOWN_FAILURE_KEY, undefined);
    } catch (error) {
        const message = (error as Error).message;
        logger.warn(`[MCP] could not add the tools to every window: ${message}`);
        if (context.globalState.get<string>(SHOWN_FAILURE_KEY) === message) return;
        await context.globalState.update(SHOWN_FAILURE_KEY, message);
        void showPlainError(
            failureSentence(plain("Could not add Demo Builder's tools to every window's AI chat"), error),
        );
    }
}
