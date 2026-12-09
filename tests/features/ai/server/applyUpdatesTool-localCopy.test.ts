/**
 * apply_updates and the project's local storefront copy (EDS-130): the agent reads what the
 * Updates window says, word for word, and its `replaceLocalChanges` takes the button's own path,
 * replacing only the files the call names, and only on confirm:true.
 */

jest.mock('@/features/updates/services/updateApplyService', () => ({
    applyUpdatesHeadless: jest.fn(),
}));
jest.mock('@/features/updates/services/updateSelections', () => ({
    computeProjectUpdateSelections: jest.fn(),
    countSelections: jest.fn(),
}));
jest.mock('@/features/updates/services/localCopyReplace', () => ({
    checkProjectLocalCopy: jest.fn(),
    replaceProjectLocalChanges: jest.fn(),
}));
jest.mock('@/core/vscode/agentConsentSetting', () => ({
    agentConsentRequired: jest.fn(() => true),
}));

import { AGENT_ALERT_COPY } from '@/features/ai/server/agentAlertCopy';
import { registerApplyUpdatesTool } from '@/features/ai/server/applyUpdatesTool';
import { callRequestsConsent } from '@/features/ai/server/inExtensionMcpServer';
import type { McpToolServer } from '@/features/ai/server/mcpToolServer';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { plain } from '@/core/utils/plainText';
import {
    checkProjectLocalCopy,
    replaceProjectLocalChanges,
} from '@/features/updates/services/localCopyReplace';
import { applyUpdatesHeadless } from '@/features/updates/services/updateApplyService';
import {
    computeProjectUpdateSelections,
    countSelections,
} from '@/features/updates/services/updateSelections';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { applyResult, EMPTY_SELECTIONS } from './applyUpdatesTool.testUtils';

const NOTE = plain(
    "The storefront's copy on this computer was not refreshed because a file there was changed. The storefront itself is updated."
);
const PROJECT = { name: 'tailspin', path: '/p/tailspin', status: 'stopped' };
const checkMock = checkProjectLocalCopy as jest.Mock;
const replaceMock = replaceProjectLocalChanges as jest.Mock;
const applyMock = applyUpdatesHeadless as jest.Mock;

type ToolHandler = (args: unknown) => Promise<{ content: Array<{ text: string }> }>;

function tool(): (args?: unknown) => Promise<Record<string, unknown>> {
    let handler: ToolHandler | undefined;
    const server = {
        registerTool: (_name: string, _def: unknown, h: ToolHandler) => {
            handler = h;
        },
    } as unknown as McpToolServer;
    const ctx = createMockHandlerContext();
    (ctx.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(PROJECT);
    registerApplyUpdatesTool(server, () => ctx);
    return async (args) => JSON.parse((await handler!(args)).content[0].text);
}

beforeEach(() => {
    jest.clearAllMocks();
    ServiceLocator.setCommandExecutor(createMockCommandExecutor({ execute: jest.fn() }));
    (computeProjectUpdateSelections as jest.Mock).mockResolvedValue(EMPTY_SELECTIONS);
    (countSelections as jest.Mock).mockReturnValue(0);
    checkMock.mockResolvedValue(undefined);
});

describe('apply_updates and the local copy', () => {
    it("says up to date with the local copy note and its changed files, in the window's words", async () => {
        checkMock.mockResolvedValue({
            state: 'done',
            note: NOTE,
            changedFiles: ['scripts/aem.js'],
        });

        const answer = await tool()({});

        expect(answer).toMatchObject({
            upToDate: true,
            localCopy: { refreshed: false, note: NOTE, changedFiles: ['scripts/aem.js'] },
        });
        expect((answer.localCopy as { next: string }).next).toMatch(/replaceLocalChanges/);
    });

    it('says nothing about a copy that would refresh cleanly', async () => {
        const answer = await tool()({});

        expect(answer).not.toHaveProperty('localCopy');
    });

    it('reports what it would replace without confirm, replacing nothing', async () => {
        checkMock.mockResolvedValue({
            state: 'done',
            note: NOTE,
            changedFiles: ['scripts/aem.js'],
        });

        const answer = await tool()({ replaceLocalChanges: ['scripts/aem.js'] });

        expect(replaceMock).not.toHaveBeenCalled();
        expect(answer).toMatchObject({ localCopy: { changedFiles: ['scripts/aem.js'] } });
    });

    it('replaces exactly the files the call names, on confirm, and applies no update', async () => {
        replaceMock.mockResolvedValue({ kind: 'replaced', outcome: { state: 'done' } });

        const answer = await tool()({ confirm: true, replaceLocalChanges: ['scripts/aem.js'] });

        const [project, , ask] = replaceMock.mock.calls[0];
        expect(project).toBe(PROJECT);
        await expect(ask(['scripts/aem.js', 'head.html'])).resolves.toEqual(['scripts/aem.js']);
        expect(applyMock).not.toHaveBeenCalled();
        expect(answer).toEqual({ success: true, replaced: true, localCopy: { refreshed: true } });
    });

    it('says which files are changed when the call names none of them', async () => {
        replaceMock.mockResolvedValue({ kind: 'declined', files: ['head.html'] });

        const answer = await tool()({ confirm: true, replaceLocalChanges: ['scripts/aem.js'] });

        expect(answer).toMatchObject({
            success: false,
            replaced: false,
            changedFiles: ['head.html'],
        });
    });

    it('carries the copy note beside what an apply applied, never as a failure', async () => {
        (computeProjectUpdateSelections as jest.Mock).mockResolvedValue({
            ...EMPTY_SELECTIONS,
            component: [{ componentId: 'mesh', latestVersion: '2.0.0' }],
        });
        (countSelections as jest.Mock).mockReturnValue(1);
        applyMock.mockImplementation(async (_s, _c, _r, options) => {
            options.onLocalCopy(PROJECT, { state: 'running' });
            options.onLocalCopy(PROJECT, {
                state: 'done',
                note: NOTE,
                changedFiles: ['scripts/aem.js'],
            });
            return applyResult({
                component: { successCount: 1, failCount: 0, errors: [] },
                totalApplied: 1,
            });
        });

        const answer = await tool()({ confirm: true });

        expect(answer).toMatchObject({
            applied: 1,
            localCopy: { refreshed: false, note: NOTE, changedFiles: ['scripts/aem.js'] },
        });
        expect(answer).not.toHaveProperty('success');
    });

    it('names the files in the consent dialog before anything is replaced', () => {
        expect(
            callRequestsConsent('apply_updates', {
                confirm: true,
                replaceLocalChanges: ['scripts/aem.js'],
            })
        ).toBe(true);
        const lines = AGENT_ALERT_COPY.apply_updates.describe?.({
            replaceLocalChanges: ['scripts/aem.js'],
        });
        expect(lines).toContain('scripts/aem.js');
        expect(lines).toMatch(/losing the changes made to them here/);
    });
});
