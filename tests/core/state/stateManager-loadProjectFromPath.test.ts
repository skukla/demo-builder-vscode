/**
 * Reading a project from a path, and opening one.
 *
 * `loadProjectFromPath` is a read: it writes nothing and leaves the open project alone.
 * `openProject` is what opening means: read, adopt as the current project, save, add to
 * the recent list. They were one call with a flag that defaulted to opening, and every
 * read that forgot the flag moved the open project (walk F206, 2026-11-17).
 *
 * The loader itself is mocked; the subject is what StateManager does with what it
 * returns.
 */

import { setupMocks, createStateManagerProject, type TestMocks } from './stateManager.testUtils';
import * as fs from 'fs/promises';
import { ProjectFileLoader } from '@/core/state/projectFileLoader';
import { createMockProject } from '../../helpers/projectFake';

jest.mock('@/core/state/projectFileLoader');

describe('StateManager.loadProjectFromPath', () => {
    const loaded = { ...createStateManagerProject(), path: '/projects/scanned' };

    /**
     * Build a StateManager whose file loader answers with `result`.
     *
     * The loader is constructed INSIDE the StateManager's constructor, so its stub has
     * to be in place before the manager is built — setting it afterwards leaves the
     * manager holding the bare automock, whose `loadProject` resolves undefined.
     */
    function managerLoading(result: unknown): TestMocks {
        (ProjectFileLoader as jest.Mock).mockImplementation(() => ({
            loadProject: jest.fn().mockResolvedValue(result),
        }));
        return setupMocks();
    }

    /** Writes that happened after the marker call count. */
    function writesSince(before: number): number {
        return (fs.writeFile as jest.Mock).mock.calls.length - before;
    }

    it('opening adopts and persists the project', async () => {
        const { stateManager } = managerLoading(loaded);
        await stateManager.initialize();
        const before = (fs.writeFile as jest.Mock).mock.calls.length;

        const project = await stateManager.openProject('/projects/scanned');

        expect(project).toMatchObject({ path: '/projects/scanned' });
        // Adopting means state.json and the recent-projects list both move.
        expect(writesSince(before)).toBeGreaterThan(0);
    });

    it('writes NOTHING on a read', async () => {
        const { stateManager } = managerLoading(loaded);
        await stateManager.initialize();
        const before = (fs.writeFile as jest.Mock).mock.calls.length;

        const project = await stateManager.loadProjectFromPath(
            '/projects/scanned',
            () => []
        );

        // The whole point: a scan that rewrote every manifest it opened would be a
        // write hiding in a read, and nothing about the returned project would differ.
        expect(project).toMatchObject({ path: '/projects/scanned' });
        expect(writesSince(before)).toBe(0);
    });

    /**
     * Some things about a project are only true while the extension is running — the
     * mesh status summary among them. They are not in the manifest, so re-reading the
     * manifest would drop them, and the dashboard would show a project whose mesh status
     * had silently gone blank.
     *
     * It is carried over for each project by its own path, open or not. Carrying it onto a
     * different project would put one project's mesh status on another's row.
     */
    describe('runtime-only state across a reload', () => {
        // A string union on Project, not an object — read from the type rather than
        // guessed; the guess did not compile.
        const SUMMARY = 'deployed' as const;

        /**
         * Start up holding `heldPath` as the current project, carrying a mesh summary.
         *
         * The summary is put there by SAVING a project that has one, which is how it
         * gets there in production — a mesh deployment updates the current project.
         * Seeding it through the state FILE does not work and that is the point of the
         * feature: `initialize` re-reads the manifest, which carries no summary, so
         * anything runtime-only is already gone by the time startup finishes.
         */
        async function holding(heldPath: string, result: unknown) {
            (ProjectFileLoader as jest.Mock).mockImplementation(() => ({
                loadProject: jest.fn().mockResolvedValue(result),
            }));
            const mocks = setupMocks();
            await mocks.stateManager.initialize();
            // The canonical builder returns a real `Project`, so no cast is needed —
            // and `as Project` is itself on a shrink-only ledger here, because a cast is
            // how a fake bypasses the builder in the first place.
            await mocks.stateManager.saveProject(
                createMockProject({ path: heldPath, meshStatusSummary: SUMMARY })
            );
            return mocks;
        }

        it('keeps the mesh status when the SAME project is re-read', async () => {
            const reread = { ...createStateManagerProject(), path: '/projects/held' };
            const { stateManager } = await holding('/projects/held', reread);

            const project = await stateManager.loadProjectFromPath('/projects/held', () => []);

            // The manifest carries no mesh summary; this one came from memory.
            expect(project?.meshStatusSummary).toEqual(SUMMARY);
        });

        it('does NOT put it on a different project', async () => {
            const other = { ...createStateManagerProject(), path: '/projects/other' };
            const { stateManager } = await holding('/projects/held', other);

            const project = await stateManager.loadProjectFromPath('/projects/other', () => []);

            expect(project?.meshStatusSummary).toBeUndefined();
        });

        // The projects list works out every project's mesh status and opens none of them.
        it('keeps the mesh status of a project saved without opening it', async () => {
            const listed = { ...createStateManagerProject(), path: '/projects/listed' };
            const { stateManager } = managerLoading(listed);
            await stateManager.initialize();
            await stateManager.saveProjectConfigOnly(
                createMockProject({ path: '/projects/listed', meshStatusSummary: 'stale' })
            );

            const project = await stateManager.loadProjectFromPath('/projects/listed', () => []);

            expect(project?.meshStatusSummary).toBe('stale');
            await expect(stateManager.hasProject()).resolves.toBe(false);
        });

        it('keeps it when a later save that opens nothing does not know it', async () => {
            const reread = { ...createStateManagerProject(), path: '/projects/held' };
            const { stateManager } = await holding('/projects/held', reread);
            await stateManager.saveProjectConfigOnly(createMockProject({ path: '/projects/held' }));

            const project = await stateManager.loadProjectFromPath('/projects/held', () => []);

            expect(project?.meshStatusSummary).toBe(SUMMARY);
        });
    });

    it('writes nothing, and says so plainly, when the manifest cannot be read', async () => {
        const { stateManager } = managerLoading(null);
        await stateManager.initialize();
        const before = (fs.writeFile as jest.Mock).mock.calls.length;

        const project = await stateManager.loadProjectFromPath('/projects/gone');

        expect(project).toBeNull();
        expect(writesSince(before)).toBe(0);
    });
});
