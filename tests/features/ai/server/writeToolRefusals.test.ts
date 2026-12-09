/**
 * No tool that changes something may read as "done" when it did nothing (AI-91).
 *
 * The window says "Agent: <what>, done" from a call's answer. AI-88, AI-89 and AI-90 each fixed the few
 * tools whose refusals read that way. This asks EVERY write tool, where nothing can be done: no project
 * is open, nobody is signed in, and the call names nothing. A new tool is asked too, on the day it is
 * registered.
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { registerWholeSurface } from './wholeSurface.testUtils';
import { outcomeOf } from '@/features/ai/server/agentOutcome';
import {
    declaredReadOnly,
    waitsForConfirm,
    type McpToolServer,
} from '@/features/ai/server/mcpToolServer';
import { registerProjectTools } from '@/mcp-server';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

interface WriteTool {
    name: string;
    waits: boolean;
    run: (args: Record<string, unknown>) => Promise<unknown>;
}

/** The write tools that do what they are for even here once they are confirmed, and why. */
const DONE_IS_TRUE: Record<string, string> = {
    open_view: 'opens a view of Demo Builder; no project is needed',
    reload_window: 'reloads the window; nothing else is needed',
    report_demo_builder_issue: 'opens the issue draft on GitHub for the SC to read',
    sign_in: 'opens the sign-in; its own lines say how that goes',
};

const tools: WriteTool[] = [];
const collect = {
    registerTool(name: string, definition: unknown, run: WriteTool['run']) {
        if (declaredReadOnly(definition)) return;
        tools.push({ name, waits: waitsForConfirm(name, definition), run });
    },
} as unknown as McpToolServer;

// Registered while the file loads, so each tool is a test of its own.
const projectsDir = path.join(os.tmpdir(), 'no-projects-here');
registerWholeSurface(
    collect,
    () => createMockHandlerContext({ sendMessage: async () => undefined }),
    createMockStateManager()
);
registerProjectTools(collect, projectsDir);

/** What the window would say: a throw is a failure too (`agentOperationNotifier`). */
async function kindOf(tool: WriteTool, confirmed: boolean): Promise<string> {
    try {
        const answer = await tool.run(confirmed ? { confirm: true } : {});
        return outcomeOf(answer, { confirmed, waits: tool.waits }).kind;
    } catch {
        return 'failed';
    }
}

beforeEach(() => {
    // Nothing here may reach a service.
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in this test'));
});
afterEach(() => jest.restoreAllMocks());

it('control: the write tools are all here', async () => {
    expect(tools.length).toBeGreaterThan(80);
    expect(tools.map((tool) => tool.name)).toEqual(
        expect.arrayContaining([
            'delete_project',
            'sync_storefront',
            'set_site_admin',
            'uninstall_datapack',
        ])
    );
    await expect(fs.readdir(projectsDir)).rejects.toThrow();
});

describe.each(tools)('$name, where nothing can be done', (tool) => {
    it('does not read as done before it is confirmed', async () => {
        expect(await kindOf(tool, false)).not.toBe('done');
    });

    it('does not read as done when it is confirmed', async () => {
        const done = (await kindOf(tool, true)) === 'done';
        expect(done).toBe(tool.name in DONE_IS_TRUE);
    });
});
