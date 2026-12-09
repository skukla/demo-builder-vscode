/**
 * Replace Changed Files under an update (EDS-130): the question names the files before anything
 * is replaced, a no changes nothing, and a yes runs the step again and pushes its new status.
 * The replace itself is `replaceProjectLocalChanges`, faked here; its git is proven in
 * `localStorefrontRefresh.test.ts` against real git.
 */

jest.mock('@/features/updates/services/localCopyReplace', () => ({
    replaceProjectLocalChanges: jest.fn(),
}));

import * as vscode from 'vscode';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { plain } from '@/core/utils/plainText';
import {
    handleReplaceLocalChanges,
    localCopyStatus,
} from '@/features/updates/handlers/localCopyReplaceHandler';
import { localCopyNote } from '@/features/updates/services/localCopyNote';
import {
    replaceProjectLocalChanges,
    type AskToReplace,
} from '@/features/updates/services/localCopyReplace';
import type { HandlerContext } from '@/types/handlers';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';

const replaceMock = replaceProjectLocalChanges as jest.Mock;
const warn = vscode.window.showWarningMessage as jest.Mock;
const PROJECT = createMockProject({ name: 'tailspin', path: '/p/tailspin' });
const NOTE = plain('Not refreshed.');

function context(): jest.Mocked<HandlerContext> {
    const ctx = createMockHandlerContext();
    (ctx.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(PROJECT);
    return ctx;
}

/** Run the handler, answering the question with `answer`, and hand back what it asked. */
async function press(ctx: HandlerContext, answer: string | undefined, files = ['scripts/aem.js']) {
    let asked: readonly string[] | undefined;
    replaceMock.mockImplementation(async (_project, _ctx, ask: AskToReplace) => {
        asked = await ask(files);
        return asked.length > 0
            ? { kind: 'replaced', outcome: { state: 'done' } }
            : { kind: 'declined', files };
    });
    warn.mockResolvedValue(answer);
    const result = await handleReplaceLocalChanges(ctx, { projectPath: '/p/tailspin' });
    return { result, asked };
}

beforeEach(() => {
    jest.clearAllMocks();
    warn.mockReset();
    ServiceLocator.setCommandExecutor(createMockCommandExecutor({ execute: jest.fn() }));
});

describe('replaceLocalChanges', () => {
    it('asks first, naming the file, with the status in the title', async () => {
        await press(context(), undefined);

        const [title, options, button] = warn.mock.calls[0];
        expect(title).toBe("Replace the changed file with GitHub's version?");
        expect(options).toMatchObject({ modal: true });
        expect(options.detail).toContain('scripts/aem.js');
        expect(options.detail).toContain('will be lost');
        expect(button).toBe('Replace File');
    });

    it('names how many files when there are several', async () => {
        await press(context(), undefined, ['scripts/aem.js', 'head.html']);

        const [title, options, button] = warn.mock.calls[0];
        expect(title).toBe("Replace 2 changed files with GitHub's version?");
        expect(options.detail).toContain('head.html');
        expect(button).toBe('Replace Files');
    });

    it('replaces nothing and pushes nothing on a no', async () => {
        const ctx = context();

        const { result, asked } = await press(ctx, undefined);

        expect(asked).toStrictEqual([]);
        expect(ctx.sendMessage).not.toHaveBeenCalled();
        expect(result).toEqual({ success: true, data: { replaced: false } });
    });

    it('on a yes, runs the step again and ends it with its new status', async () => {
        const ctx = context();

        const { result, asked } = await press(ctx, 'Replace File');

        expect(asked).toEqual(['scripts/aem.js']);
        expect((ctx.sendMessage as jest.Mock).mock.calls).toEqual([
            ['updateRowStatus', { id: 'localCopy:/p/tailspin', state: 'running' }],
            ['updateRowStatus', { id: 'localCopy:/p/tailspin', state: 'done' }],
        ]);
        expect(result).toEqual({ success: true, data: { replaced: true } });
    });

    it('ends the row it set running when the replace fails after the yes', async () => {
        const ctx = context();
        replaceMock.mockImplementation(async (_project, _ctx, ask: AskToReplace) => {
            await ask(['scripts/aem.js']);
            throw new Error('Command timed out');
        });
        warn.mockResolvedValue('Replace File');

        const result = await handleReplaceLocalChanges(ctx, { projectPath: '/p/tailspin' });

        const calls = (ctx.sendMessage as jest.Mock).mock.calls;
        expect(calls[0]).toEqual([
            'updateRowStatus',
            { id: 'localCopy:/p/tailspin', state: 'running' },
        ]);
        expect(calls[1][1]).toMatchObject({ id: 'localCopy:/p/tailspin', state: 'done' });
        expect(calls[1][1].message).toBe(localCopyNote(undefined));
        expect(result).toStrictEqual({ success: false, error: localCopyNote(undefined) });
    });

    it('leaves the row alone when the replace fails before anything was asked', async () => {
        const ctx = context();
        replaceMock.mockRejectedValue(new Error('Command timed out'));

        const result = await handleReplaceLocalChanges(ctx, { projectPath: '/p/tailspin' });

        expect(ctx.sendMessage).not.toHaveBeenCalled();
        expect(result).toStrictEqual({ success: false, error: localCopyNote(undefined) });
    });

    it('refreshes without asking when no file is changed any more', async () => {
        const ctx = context();
        replaceMock.mockResolvedValue({ kind: 'nothingToReplace', outcome: { state: 'done' } });

        const result = await handleReplaceLocalChanges(ctx, { projectPath: '/p/tailspin' });

        expect(warn).not.toHaveBeenCalled();
        expect((ctx.sendMessage as jest.Mock).mock.calls).toEqual([
            ['updateRowStatus', { id: 'localCopy:/p/tailspin', state: 'done' }],
        ]);
        expect(result).toEqual({ success: true, data: { replaced: false } });
    });

    it('acts on the project the window names, read from disk', async () => {
        const ctx = context();

        await press(ctx, undefined);

        expect(ctx.stateManager.loadProjectFromPath).toHaveBeenCalledWith('/p/tailspin');
        expect(replaceMock.mock.calls[0][0]).toBe(PROJECT);
    });

    it('says so when the project is not on this computer', async () => {
        const ctx = context();
        (ctx.stateManager.loadProjectFromPath as jest.Mock).mockResolvedValue(null);

        const result = await handleReplaceLocalChanges(ctx, { projectPath: '/p/gone' });

        expect(result.success).toBe(false);
        expect(replaceMock).not.toHaveBeenCalled();
    });
});

describe('localCopyStatus', () => {
    it('carries the note and the changed files of a copy left as it is', () => {
        expect(
            localCopyStatus('/p/t', { state: 'done', note: NOTE, changedFiles: ['a.js'] })
        ).toEqual({
            id: 'localCopy:/p/t',
            state: 'done',
            message: NOTE,
            changedFiles: ['a.js'],
        });
    });

    it('is a plain done for a copy brought up to GitHub', () => {
        expect(localCopyStatus('/p/t', { state: 'done' })).toEqual({
            id: 'localCopy:/p/t',
            state: 'done',
        });
    });
});
