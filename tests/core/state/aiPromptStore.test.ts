/**
 * The one prompt list, and the prompts project files still held moving into it (AI-85). The owner's
 * rule: none may be lost, duplicates are skipped, and which were pinned is kept.
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import {
    AI_PROMPTS_KEY,
    movePromptsFromProject,
    movePromptsFromProjects,
    readAiPrompts,
    writeAiPrompts,
    type PromptState,
} from '@/core/state/aiPromptStore';
import type { AiPrompt } from '@/types/base';

/** Extension storage, as VS Code's behaves: a read after an update sees it before it is saved. */
function storage(prompts: AiPrompt[] = []): PromptState {
    const values = new Map<string, unknown>();
    const state: PromptState = {
        get: <T>(key: string, defaultValue: T): T => (values.has(key) ? (values.get(key) as T) : defaultValue),
        update: async (key, value) => void values.set(key, value),
    };
    void writeAiPrompts(state, prompts);
    return state;
}

const prompt = (id: string, title: string, extra: Partial<AiPrompt> = {}): AiPrompt => ({
    id,
    title,
    prompt: `${title}, please`,
    ...extra,
});

describe('movePromptsFromProject', () => {
    it('adds them after the ones there are, and keeps which were pinned', async () => {
        const state = storage([prompt('g', 'Mine', { pinned: true })]);

        await movePromptsFromProject(state, [prompt('a', 'One'), prompt('b', 'Two', { pinned: true })]);

        expect(readAiPrompts(state)).toEqual([
            prompt('g', 'Mine', { pinned: true }),
            prompt('a', 'One'),
            prompt('b', 'Two', { pinned: true }),
        ]);
    });

    it('skips one with the same words, and carries its pin over', async () => {
        const state = storage([prompt('g', 'One')]);

        await movePromptsFromProject(state, [prompt('a', 'One', { pinned: true })]);

        expect(readAiPrompts(state)).toEqual([prompt('g', 'One', { pinned: true })]);
    });

    it('keeps both when a copied project changed the words under the same id', async () => {
        const state = storage();
        const changed = { ...prompt('a', 'One'), prompt: 'Changed in the copy' };

        await movePromptsFromProject(state, [prompt('a', 'One')]);
        await movePromptsFromProject(state, [changed]);

        const [first, second] = readAiPrompts(state);
        expect(first).toEqual(prompt('a', 'One'));
        expect(second).toEqual({ ...changed, id: expect.any(String) });
        expect(second.id).not.toBe('a');
    });

    // A file that can't be written is read again at every start.
    it('does not bring back one the SC has deleted or changed since', async () => {
        const state = storage();
        const inFile = [prompt('a', 'One'), prompt('b', 'Two')];
        await movePromptsFromProject(state, inFile);
        await writeAiPrompts(state, [{ ...prompt('b', 'Two'), title: 'Renamed' }]);

        await movePromptsFromProject(state, inFile);

        expect(readAiPrompts(state).map((p) => p.title)).toEqual(['Renamed']);
    });

    it('does not pin again what the SC has unpinned since', async () => {
        const state = storage();
        const inFile = [prompt('a', 'One', { pinned: true })];
        await movePromptsFromProject(state, inFile);
        await writeAiPrompts(state, [prompt('a', 'One', { pinned: false })]);

        await movePromptsFromProject(state, inFile);

        expect(readAiPrompts(state)[0].pinned).toBe(false);
    });

    // A window still on beta.153 takes a prompt it unpins out of extension storage and writes it to
    // the project file alone.
    it.each([
        ['not pinned in the file', {}],
        ['pinned in the file', { pinned: true }],
    ])('brings back one an older window moved to the project file (first %s)', async (_, first) => {
        const state = storage();
        await movePromptsFromProject(state, [prompt('a', 'One', first)]);
        await state.update(AI_PROMPTS_KEY, []);

        await movePromptsFromProject(state, [prompt('a', 'One', { pinned: false })]);

        expect(readAiPrompts(state)).toEqual([prompt('a', 'One', { pinned: false })]);
    });

    it('brings back one the SC deleted, then wrote again', async () => {
        const state = storage([prompt('a', 'One')]);
        await writeAiPrompts(state, []);
        await writeAiPrompts(state, [prompt('b', 'One')]);
        await state.update(AI_PROMPTS_KEY, []);

        await movePromptsFromProject(state, [prompt('b', 'One')]);

        expect(readAiPrompts(state)).toHaveLength(1);
    });

    it('loses none when projects are loaded at the same time', async () => {
        const state = storage();
        const names = ['One', 'Two', 'Three'];

        await Promise.all(names.map((name) => movePromptsFromProject(state, [prompt(name, name)])));

        expect(readAiPrompts(state).map((p) => p.title)).toEqual(names);
    });

    it.each([[undefined], ['text'], [[null, 'text', { title: 'No words' }, { title: 'T', prompt: ' ' }]]])(
        'a file with %p has none to move',
        async (fromFile) => {
            const state = storage();
            await movePromptsFromProject(state, fromFile);
            expect(readAiPrompts(state)).toStrictEqual([]);
        }
    );
});

describe('movePromptsFromProjects', () => {
    let root: string;

    beforeEach(async () => {
        root = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-prompts-'));
    });

    afterEach(() => fs.rm(root, { recursive: true, force: true }));

    it('reads every project, writes none, and goes on past one it cannot read', async () => {
        const state = storage();
        const files = {
            one: JSON.stringify({ aiPrompts: [prompt('a', 'One')] }),
            broken: '{',
            none: '{}',
            two: JSON.stringify({ aiPrompts: [prompt('b', 'Two')] }),
        };
        for (const [name, content] of Object.entries(files)) {
            await fs.mkdir(path.join(root, name));
            await fs.writeFile(path.join(root, name, '.demo-builder.json'), content);
        }

        await movePromptsFromProjects(state, [...Object.keys(files), 'gone'].map((name) => path.join(root, name)));

        expect(readAiPrompts(state).map((p) => p.title)).toEqual(['One', 'Two']);
        expect(await fs.readFile(path.join(root, 'one', '.demo-builder.json'), 'utf8')).toBe(files.one);
    });
});
