/**
 * The read_debug_logs family's shared setup: a fake server that keeps each registered tool's
 * handler and definition, and a writer for the debug channel's on-disk mirror.
 */

import * as fs from 'fs';
import * as path from 'path';
import type { ZodTypeAny } from 'zod';

export { registerDiagnosticsTools } from '@/features/ai/server/diagnosticsTools';

/** The tool DEFINITION, as the registrar declares it. */
export interface ToolDefinition {
    needsAuth?: boolean;
    annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
    title?: string;
    description?: string;
    inputSchema?: Record<string, ZodTypeAny>;
}

type ToolHandler = (args: any) => Promise<{ content: Array<{ text: string }> }>;

export function fakeServer() {
    const tools = new Map<string, ToolHandler>();
    const defs = new Map<string, ToolDefinition>();
    return {
        registerTool(name: string, def: unknown, handler: ToolHandler) {
            tools.set(name, handler);
            defs.set(name, def as ToolDefinition);
        },
        text(name: string, args?: unknown) {
            return tools.get(name)!(args);
        },
        def(name: string): ToolDefinition {
            return defs.get(name)!;
        },
        tools,
    };
}

/** Write the debug channel's mirror file in `logDir`, one entry per line. */
export function writeDebugLog(logDir: string, lines: string[]): void {
    fs.writeFileSync(path.join(logDir, 'Demo Builder Debug Logs.log'), lines.join('\n'));
}
