/**
 * The apply cores' context built from a handler's: the one builder the Updates window's handlers
 * and the update MCP tools share.
 *
 * A boundary (ADR-015): it fetches the command executor here so the services take it as a parameter.
 *
 * @module features/updates/handlers/handlerUpdateContext
 */

import { ServiceLocator } from '@/core/di/serviceLocator';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { HandlerContext } from '@/types/handlers';

/** What the apply cores need, under a handler's (or a headless tool's) context. */
export function updateContextOf(ctx: HandlerContext): UpdateContext {
    return {
        secrets: ctx.context.secrets,
        extensionPath: ctx.context.extensionPath,
        stateManager: ctx.stateManager,
        logger: ctx.logger,
        commandManager: ServiceLocator.getCommandExecutor(),
    };
}
