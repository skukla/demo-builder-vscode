/**
 * The SC's saved AI prompts: one list, in VS Code's extension storage, for every project (AI-85).
 *
 * Until beta.154 a prompt that was not pinned lived in its project's file, so it was missing from
 * every other project and the library could not open without one. "Pinned" now only means shown
 * first.
 *
 * Prompts still in a project file move here whenever the file is read: at start-up for every
 * project, and by the project loader for one that turns up later. The loader drops the field, so the
 * next save leaves it out of the file. Until then the file is read again and again, so what the SC
 * deletes or changes here is remembered, and that does not come back. Nothing else is held back: a
 * window still running beta.153 puts a prompt it unpins in the project file, and only there.
 *
 * @module core/state/aiPromptStore
 */

import { createHash, randomUUID } from 'crypto';
import * as fsPromises from 'fs/promises';
import * as path from 'path';
import type { AiPrompt } from '@/types/base';

/** Where the list is kept. The name is from when only pinned prompts were here. */
export const AI_PROMPTS_KEY = 'demoBuilder.ai.globalPrompts';

/** The words, and the pins, the SC has taken out of the list, as `fingerprint` writes them. */
const DROPPED_KEY = 'demoBuilder.ai.droppedPrompts';

/** The part of `vscode.Memento` this needs. A read after an update sees it at once. */
export interface PromptState {
    get<T>(key: string, defaultValue: T): T;
    update(key: string, value: unknown): Thenable<void>;
}

/** The SC's prompts, in the order they were saved. */
export function readAiPrompts(state: PromptState): AiPrompt[] {
    return state.get<AiPrompt[]>(AI_PROMPTS_KEY, []);
}

/** A prompt's words, or its pin, as one short value. */
function fingerprint(prompt: AiPrompt, what: 'words' | 'pin'): string {
    const text = JSON.stringify([prompt.title.trim(), prompt.prompt.trim(), what]);
    return createHash('sha256').update(text).digest('hex');
}

/** Everything a list holds that a project file could bring back. */
function fingerprints(prompts: AiPrompt[]): string[] {
    return prompts.flatMap((prompt) => [
        fingerprint(prompt, 'words'),
        ...(prompt.pinned ? [fingerprint(prompt, 'pin')] : []),
    ]);
}

/**
 * Put the whole list back, and remember what is no longer in it.
 *
 * Both are handed over with no wait between them, so writes made at the same time can't undo each
 * other's.
 */
export async function writeAiPrompts(state: PromptState, prompts: AiPrompt[]): Promise<void> {
    const kept = new Set(fingerprints(prompts));
    const droppedBefore = state.get<string[]>(DROPPED_KEY, []);
    const all = new Set([...droppedBefore, ...fingerprints(readAiPrompts(state))]);
    const dropped = [...all].filter((one) => !kept.has(one));
    await Promise.all([
        state.update(AI_PROMPTS_KEY, prompts),
        dropped.join() === droppedBefore.join() ? undefined : state.update(DROPPED_KEY, dropped),
    ]);
}

const sameText = (a: AiPrompt, b: AiPrompt): boolean =>
    a.title.trim() === b.title.trim() && a.prompt.trim() === b.prompt.trim();

/** A project file is an SC's to edit, so what it holds may not be a prompt. */
function isPrompt(value: unknown): value is AiPrompt {
    const prompt = value as Partial<AiPrompt> | null;
    return (
        typeof prompt?.title === 'string' &&
        typeof prompt.prompt === 'string' &&
        Boolean(prompt.prompt.trim())
    );
}

/** The list with one more prompt in it: pinned if it is there already, under a new id if its id is taken. */
function withPrompt(prompts: AiPrompt[], incoming: AiPrompt): AiPrompt[] {
    const there = prompts.find((prompt) => sameText(prompt, incoming));
    if (there) {
        if (!incoming.pinned || there.pinned) return prompts;
        return prompts.map((prompt) => (prompt === there ? { ...prompt, pinned: true } : prompt));
    }
    const idTaken = !incoming.id || prompts.some((prompt) => prompt.id === incoming.id);
    return [...prompts, idTaken ? { ...incoming, id: randomUUID() } : incoming];
}

/**
 * Move a project file's prompts into the list, but for what the SC took out of it.
 *
 * @param state - extension storage
 * @param fromFile - the file's `aiPrompts`, as it is on disk
 */
export async function movePromptsFromProject(state: PromptState, fromFile: unknown): Promise<void> {
    const dropped = new Set(state.get<string[]>(DROPPED_KEY, []));
    const before = readAiPrompts(state);
    let prompts = before;
    for (const prompt of Array.isArray(fromFile) ? fromFile.filter(isPrompt) : []) {
        if (dropped.has(fingerprint(prompt, 'words'))) continue;
        const unpinned = dropped.has(fingerprint(prompt, 'pin'));
        prompts = withPrompt(prompts, unpinned ? { ...prompt, pinned: false } : prompt);
    }
    if (prompts !== before) await writeAiPrompts(state, prompts);
}

/**
 * Move every project's prompts, so the library has them all from the start.
 *
 * Reads the files and writes none: each project's next save leaves the field out, and the start-up
 * pass over old project files (`manifestFormatSweep`) sees to that save. A file that can't be read
 * is left for when its project is opened.
 *
 * @param state - extension storage
 * @param projectPaths - the project folders
 */
export async function movePromptsFromProjects(
    state: PromptState,
    projectPaths: string[],
): Promise<void> {
    for (const projectPath of projectPaths) {
        let fromFile: unknown;
        try {
            const raw = await fsPromises.readFile(
                path.join(projectPath, '.demo-builder.json'),
                'utf8',
            );
            fromFile = (JSON.parse(raw) as { aiPrompts?: unknown } | null)?.aiPrompts;
        } catch {
            continue;
        }
        await movePromptsFromProject(state, fromFile);
    }
}
