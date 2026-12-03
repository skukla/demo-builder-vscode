/**
 * Demo Builder's tools in every window's AI chat (AI-84): turn it on, turn it off, offer it once.
 *
 * A chat in Demo Builder's own window finds the tools in the projects folder's `.mcp.json`. A chat
 * in any other window finds them only when they are in the agents' own settings, which is the SC's
 * choice, so Demo Builder asks, once (owner, 2026-12-03).
 *
 * @module commands/toolsInEveryWindow
 */

import * as path from 'path';
import * as vscode from 'vscode';
import { failureSentence } from '@/core/utils/failureSentence';
import { showOneTimeTip } from '@/core/utils/oneTimeTip';
import { plain } from '@/core/utils/plainText';
import { showPlainError } from '@/core/vscode/plainNotice';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';
import { GLOBAL_MCP_AGENTS } from '@/features/ai/engine/agentEngine';
import {
    agentsWithGlobalMcp,
    registerGlobalMcp,
    unregisterGlobalMcp,
} from '@/features/project-creation/services/aiBundle/globalMcpRegistration';
import type { Logger } from '@/types/logger';
import type { StateManager } from '@/types/state';

/** Set once the SC was asked, or turned it off: either way they are not asked again. */
export const EVERY_WINDOW_ASKED_KEY = 'demoBuilder.ai.everyWindowAsked';

const TURN_ON = 'Turn On';
const NO_THANKS = 'No Thanks';

/** Add Demo Builder to each agent's own settings (`demoBuilder.registerGlobalMcp`). */
export async function turnOnInEveryWindow(
    context: vscode.ExtensionContext,
    logger: Logger,
): Promise<void> {
    try {
        const written = await registerGlobalMcp(path.join(context.extensionPath, 'dist'));
        logger.info(`[MCP] global registration written to ${written.join(', ')}`);
        // An open chat keeps the tools it started with.
        showSuccessInStatusBar(
            "Demo Builder's tools are on in every window. Start a new chat to use them",
        );
    } catch (error) {
        logger.error('[MCP] global registration failed', error as Error);
        void showPlainError(
            failureSentence(plain("Could not turn on Demo Builder's tools in every window"), error),
        );
    }
}

/** Take Demo Builder out of each agent's own settings again (`demoBuilder.unregisterGlobalMcp`). */
export async function turnOffInEveryWindow(
    context: vscode.ExtensionContext,
    logger: Logger,
): Promise<void> {
    try {
        // Their no stands, even when a file can't be changed.
        await context.globalState.update(EVERY_WINDOW_ASKED_KEY, true);
        const changed = await unregisterGlobalMcp();
        logger.info(`[MCP] global registration removed from ${changed.join(', ') || 'no file'}`);
        showSuccessInStatusBar("Demo Builder's tools are on in its own window only");
    } catch (error) {
        logger.error('[MCP] removing the global registration failed', error as Error);
        void showPlainError(
            failureSentence(plain("Could not turn off Demo Builder's tools in every window"), error),
        );
    }
}

/**
 * Ask once, in a window that is not Demo Builder's own. An SC with no project yet isn't asked:
 * they have nothing to use the tools on.
 *
 * @param context - the extension's context
 * @param stateManager - to see whether there is a project
 * @param logger - where a failed look is written; it is never shown
 */
export async function offerInEveryWindow(
    context: vscode.ExtensionContext,
    stateManager: Pick<StateManager, 'getAllProjects'>,
    logger: Logger,
): Promise<void> {
    try {
        if ((await agentsWithGlobalMcp()).length === GLOBAL_MCP_AGENTS.length) return;
        if ((await stateManager.getAllProjects()).length === 0) return;
        showOneTimeTip(context.globalState, {
            stateKey: EVERY_WINDOW_ASKED_KEY,
            message: plain('Use Demo Builder from AI chats in every window, not only its own?'),
            actions: [TURN_ON, NO_THANKS],
            onAction: (selection) => {
                if (selection !== TURN_ON) return;
                void vscode.commands.executeCommand('demoBuilder.registerGlobalMcp');
            },
        });
    } catch (error) {
        logger.warn(`[MCP] could not offer the tools in every window: ${(error as Error).message}`);
    }
}
