/**
 * Extension Activation - Navigation Tests
 *
 * Tests for navigation behavior during extension activation:
 * - Extension always opens Projects List as the entry point on reload
 * - shouldReHomeToRoot decides when a window moves to the projects root
 *
 * The projectLoaded context variable, with and without a project, is
 * pinned in extension-context.test.ts (PL-42 removed the copies here).
 *
 * Step 5 of Projects Navigation Architecture plan.
 *
 * Mock scaffold + SUT come from extension.testUtils (shared with
 * extension-context.test.ts) — import nothing from '../src/extension' or
 * 'vscode' directly, or it binds before the mocks register.
 */

import {
    activate,
    deactivate,
    shouldReHomeToRoot,
    vscode,
    createActivationContext,
    mockHasProject,
    mockGetCurrentProject,
} from './extension.testUtils';
import { resolveProjectsRoot } from '@/core/utils/projectsRoot';

describe('Extension Activation - Navigation', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.useFakeTimers();
        mockHasProject.mockResolvedValue(false);
        mockGetCurrentProject.mockResolvedValue(undefined);
    });

    // The test below calls the REAL activate(); deactivate() releases the MCP
    // server and managers it starts, as in extension-context.test.ts.
    afterEach(() => {
        deactivate();
        jest.useRealTimers();
    });

    describe('Given the window is anchored to a Demo Builder project on cold start', () => {
        const PROJECT_PATH = `${resolveProjectsRoot()}/my-demo`;

        beforeEach(() => {
            (vscode.workspace as unknown as { workspaceFolders: unknown }).workspaceFolders = [
                { uri: { fsPath: PROJECT_PATH } },
            ];
        });

        afterEach(() => {
            (vscode.workspace as unknown as { workspaceFolders: unknown }).workspaceFolders = [];
        });

        it('does NOT land on the project dashboard (always the projects list is home)', async () => {
            mockHasProject.mockResolvedValue(true);
            mockGetCurrentProject.mockResolvedValue({ name: 'My Demo', path: PROJECT_PATH });

            const context = createActivationContext();
            await activate(context);

            // Cold start never opens the project dashboard, even when the window
            // is still anchored to a project folder (decoupling Phase 1 reverses
            // the prior landOnProjectDashboardForWorkspace behavior). The projects
            // list is always home.
            expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith(
                'demoBuilder.showProjectDashboard'
            );
        });
    });
});

describe('shouldReHomeToRoot', () => {
    const ROOT = '/home/user/.demo-builder/projects';

    it('returns false when no workspace folder is open', () => {
        expect(shouldReHomeToRoot(undefined, ROOT)).toBe(false);
    });

    it('returns false when the workspace IS the projects root', () => {
        expect(shouldReHomeToRoot(ROOT, ROOT)).toBe(false);
    });

    it('returns true when the workspace is a project subdir of the root', () => {
        expect(shouldReHomeToRoot(`${ROOT}/my-demo`, ROOT)).toBe(true);
    });

    it('returns false for an unrelated path outside the root', () => {
        expect(shouldReHomeToRoot('/somewhere/else', ROOT)).toBe(false);
    });

    it('returns false for a sibling path that only shares the root prefix string', () => {
        // `${ROOT}-other` starts with `${ROOT}` as a string but is NOT a child
        // of the root directory — the path.sep guard rejects it.
        expect(shouldReHomeToRoot(`${ROOT}-other`, ROOT)).toBe(false);
    });
});
