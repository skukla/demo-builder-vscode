/**
 * aiPromptHandlers: one list of prompts, for every project and with none open (AI-85).
 *
 * The library, the prompts picker and the agent's three prompt tools all come through here.
 */

// The mock preamble lives in aiHandlers.testUtils, so it must be required BEFORE
// the module under test — hence this import first. The subjects then come from the
// module that DECLARES them, which is also what pairs this suite to that module in
// the mutation configs (tests/sop/mutation-config-pairing.test.ts).
import { makePromptContext } from './aiHandlers.testUtils';
import {
    handleDeleteAiPrompt,
    handleListAiPrompts,
    handleSaveAiPrompt,
    listAiPrompts,
} from '@/features/dashboard/handlers/aiPromptHandlers';
import { DRAFT_BLOCK_EXAMPLES_PROMPT } from '@/features/dashboard/services/draftBlockExamplesPrompt';
import type { AiPrompt } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import { createMockProject, edsStorefrontInstance } from '../../../helpers/projectFake';

const A: AiPrompt = { id: 'a', title: 'A', prompt: 'a' };
const B: AiPrompt = { id: 'b', title: 'B', prompt: 'b' };
const PINNED: AiPrompt = { id: 'p', title: 'P', prompt: 'p', pinned: true };

const HEADLESS = createMockProject({ selectedStack: 'headless-paas' });
const STOREFRONT = createMockProject({
    selectedStack: 'eds-paas',
    componentInstances: { 'eds-storefront': edsStorefrontInstance() },
});

describe.each([
    ['with no project open', undefined],
    ['with a project open', HEADLESS],
])('the prompt list, %s', (_, project) => {
    it('shows the pinned first, then the order they were saved in', async () => {
        const { context } = makePromptContext([A, PINNED, B], project);

        expect(await handleListAiPrompts(context)).toEqual({ success: true, aiPrompts: [PINNED, A, B] });
    });

    it('adds a new one, and writes no project file', async () => {
        const { context, stored, saveProject } = makePromptContext([A], project);

        const result = await handleSaveAiPrompt(context, { prompt: B });

        expect(result).toMatchObject({ success: true, aiPrompts: [A, B] });
        expect(stored()).toEqual([A, B]);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('changes one in its place, matched by its id', async () => {
        const { context, stored } = makePromptContext([A, B], project);

        await handleSaveAiPrompt(context, { prompt: { ...A, title: 'Changed' } });

        expect(stored().map((p) => p.title)).toEqual(['Changed', 'B']);
    });

    it('deletes one, and only that one', async () => {
        const { context, stored } = makePromptContext([A, B], project);

        expect(await handleDeleteAiPrompt(context, { promptId: 'a' })).toEqual({ success: true, aiPrompts: [B] });
        expect(stored()).toEqual([B]);
    });
});

describe('the pin', () => {
    it('is only shown first: the prompt stays in the list when it goes', async () => {
        const { context, stored } = makePromptContext([A, PINNED]);

        const result = await handleSaveAiPrompt(context, { prompt: { ...PINNED, pinned: false } });

        expect(result).toMatchObject({ aiPrompts: [A, { ...PINNED, pinned: false }] });
        expect(stored()).toHaveLength(2);
    });

    // The edit form has a title and the words. Until AI-85 saving it unpinned the prompt.
    it('is kept by a change that says nothing about it', async () => {
        const { context, stored } = makePromptContext([PINNED]);

        await handleSaveAiPrompt(context, { prompt: { id: 'p', title: 'Changed', prompt: 'p' } });

        expect(stored()).toEqual([{ ...PINNED, title: 'Changed' }]);
    });
});

describe('what a project decides', () => {
    it.each([
        ['no project', undefined, false],
        ['a project with no storefront', HEADLESS, false],
        ['a storefront', STOREFRONT, true],
    ])('the storefront-only prompt, with %s: %s', async (_, project, shows) => {
        const { context, stored } = makePromptContext([DRAFT_BLOCK_EXAMPLES_PROMPT, A], project);

        const listed = listAiPrompts(context, project).map((p) => p.id);
        expect(listed).toEqual(shows ? [DRAFT_BLOCK_EXAMPLES_PROMPT.id, 'a'] : ['a']);

        // Hidden, not gone: a save made here must not lose it.
        await handleSaveAiPrompt(context, { prompt: B });
        expect(stored()).toHaveLength(3);
    });
});

it.each([[undefined], [{}], [{ promptId: '' }]])('refuses to delete with %p', async (payload) => {
    const { context, globalState } = makePromptContext([A]);

    expect(await handleDeleteAiPrompt(context, payload)).toMatchObject({
        success: false,
        error: 'Choose the prompt to delete.',
        code: ErrorCode.CONFIG_INVALID,
    });
    expect(globalState.update).not.toHaveBeenCalled();
});

it('answers the list when there was none with that id', async () => {
    const { context } = makePromptContext([A]);

    expect(await handleDeleteAiPrompt(context, { promptId: 'gone' })).toEqual({ success: true, aiPrompts: [A] });
});
