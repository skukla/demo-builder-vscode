/**
 * The module wall and the context every `projectsBatch` suite shares: the batch's own half of
 * Reset Selected and Delete Selected (`projectsBatch.test.ts`) and its API Mesh and integrations
 * box (`projectsBatch-adobe.test.ts`, AB-87). The single delete and reset it reuses are faked;
 * their own suites test them.
 *
 * This file owns the SUBJECT import, so the `jest.mock` calls above it hoist above it
 * (webview-test-authoring §3): a suite imports `projectsBatch`'s functions from here, first.
 */

import * as vscode from 'vscode';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import type { Project } from '@/types/base';

jest.mock('@/features/projects-dashboard/services/projectDeletionService', () => ({
    runProjectDelete: jest.fn(),
}));
jest.mock('@/features/projects-dashboard/services/datapackDataRemoval', () => ({
    hasRemovableData: jest.fn(),
}));
jest.mock('@/features/data-installer/handlers/removalChanges', () => ({
    readRemovalChangesOf: jest.fn(),
}));
jest.mock('@/features/eds/services/storefront/sharedRepoProjects', () => ({
    sharedOnlineOf: jest.fn(),
}));
jest.mock('@/features/data-installer/handlers/ownDatapackNames', () => ({ ownNames: jest.fn() }));
// The library, for a pack's display name: unreachable unless a test says otherwise.
jest.mock('@/features/data-installer/handlers/libraryWriter', () => ({
    openLibraryWriter: jest.fn(async () => ({ ok: false, reason: 'not in this test' })),
    libraryDisplayName: jest.fn(async () => undefined),
    heldDisplayName: jest.fn(async (_context: unknown, held: { name: string }) => held.name),
}));

// Below the mocks on purpose — see the note above about hoisting.
export {
    byOrganization,
    prepareDeleteBatch,
    prepareResetBatch,
    runDeleteBatch,
    runResetBatch,
    saveNamesOf,
} from '@/features/projects-dashboard/services/projectsBatch';
// The row type travels from here too, so a suite's only `@/` import named `projectsBatch` is the
// subject's: mirror-placement reads the first such import as the suite's subject.
export type { ProjectsBatchRowStatus } from '@/types/projectsBatch';

/** A context whose state manager knows these projects: by path, and in its list of all projects. */
export function contextWith(...projects: Project[]) {
    const context = createMockHandlerContext();
    (context.stateManager.loadProjectFromPath as jest.Mock).mockImplementation(
        async (path: string) => projects.find((p) => p.path === path) ?? null
    );
    (context.stateManager.getAllProjects as jest.Mock).mockResolvedValue(
        projects.map((p) => ({ name: p.name, path: p.path, lastModified: new Date() }))
    );
    return context;
}

/** Put the SC's `cleanupBehavior` setting where the batch reads it. */
export const setting = (value: string) =>
    (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({ get: () => value });
