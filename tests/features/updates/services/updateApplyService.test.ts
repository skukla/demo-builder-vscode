/**
 * updateApplyService.applyUpdatesHeadless — the modal-free apply orchestration.
 *
 * Underlying services + the shared addon core are mocked; this asserts the
 * per-category result shaping, failure collection, what each block library
 * setting does with nobody to ask, the template-sync → add-on dedup thread,
 * and the aggregate totals.
 */

import * as vscode from 'vscode';
import { applyUpdatesHeadless } from '@/features/updates/services/updateApplyService';
import type { UpdateSelections } from '@/features/updates/services/updateSelections';
import {
    applyBlockLibraryUpdateResolved,
} from '@/features/updates/services/updateCore';
import { shouldSkipBlockLibrary } from '@/features/updates/services/updateSources';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import { plain } from '@/core/utils/plainText';

const syncForkMock = jest.fn();
const syncWithTemplateMock = jest.fn();
const updateLastSyncedCommitMock = jest.fn();
const updateComponentMock = jest.fn();
const executeMock = jest.fn();


jest.mock('@/features/updates/services/forkSyncService', () => ({
    ForkSyncService: jest.fn(() => ({ syncFork: syncForkMock })),
}));
jest.mock('@/features/updates/services/templateSyncService', () => ({
    TemplateSyncService: jest.fn(() => ({
        syncWithTemplate: syncWithTemplateMock,
        updateLastSyncedCommit: updateLastSyncedCommitMock,
    })),
}));
jest.mock('@/features/updates/services/componentUpdater', () => ({
    ComponentUpdater: jest.fn(() => ({ updateComponent: updateComponentMock })),
}));
jest.mock('@/features/project-creation/services/aiBundle/aiBundleService', () => ({
    generateAIContextFiles: jest.fn(),
}));

jest.mock('@/features/project-creation/services/aiBundle/aiDefaultsInstaller', () => ({
    // The MCP packages live in a per-project ISOLATED tools dir, never the
    // storefront's node_modules — `aiDefaultsInstaller` calls this resolver
    // "the single source of truth" for that location.
    resolveMcpToolsDir: (projectPath: string) => `${projectPath}/.demo-builder-mcp`,
}));
// The tools' Node via fnm (AI-13): stubbed, or it runs a real `fnm install`.
jest.mock('@/core/shell/ensureNodeVersion', () => ({
    ensureFnmNodeVersion: jest.fn(async () => undefined),
}));
/**
 * CONVERTED 2026-08-28 (ADR-015): the executor arrives in the context, so this
 * suite no longer mocks the service registry.
 */
const executor = createMockCommandExecutor({ execute: executeMock });
jest.mock('@/features/updates/services/updateCore', () => ({
    applyBlockLibraryUpdateResolved: jest.fn(),
}));
jest.mock('@/features/updates/services/updateSources', () => ({
    shouldSkipBlockLibrary: jest.fn(() => false),
}));

const applyBlockResolvedMock = applyBlockLibraryUpdateResolved as jest.Mock;
const shouldSkipMock = shouldSkipBlockLibrary as unknown as jest.Mock;
const getConfigMock = vscode.workspace.getConfiguration as jest.Mock;

function setSyncBehavior(value: 'ask' | 'enabled' | 'disabled'): void {
    getConfigMock.mockReturnValue({ get: jest.fn((_k: string, def: unknown) => value ?? def) });
}

/**
 * `secrets: {}` was a standing claim that an empty object is a `SecretStorage`, and
 * the one-method `stateManager` beside it the same claim about a class with twenty.
 * Both held only because the whole object was cast at every call site, which also
 * meant nothing checked the OTHER members against `UpdateContext`.
 */
const ctx = {
    secrets: createMockSecretStorage().secrets,
    extensionPath: '/ext',
    stateManager: createMockStateManager(),
    commandManager: executor,
    logger: createMockLogger(),
};

/** A real `Project` — `created`, `lastModified` and `status` are required. */
const project = createMockProject({
    name: 'demo',
    path: '/p/demo',
});

/**
 * A faithful `InstalledBlockLibrary`. The fixtures below named only `name`; nothing
 * broke because these tests hand the library to a MOCKED applier and assert on the
 * call, but a fixture the real type rejects is not evidence about the real type.
 */
function installedLibrary(name: string): InstalledBlockLibrary {
    return {
        name,
        installedAt: '2026-01-01T00:00:00.000Z',
        source: { owner: 'acme', repo: 'blocks', branch: 'main' },
        commitSha: 'aaa',
        blockIds: ['hero'],
    };
}

function emptySelections(): UpdateSelections {
    return {
        forkSync: [],
        template: [],
        boilerplate: [],
        finish: [],
        component: [],
        adobeMcp: [],
        blockLibrary: [],
        blockLibraryInstall: [],
        integration: [],
    };
}

describe('applyUpdatesHeadless', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        setSyncBehavior('enabled');
        syncForkMock.mockResolvedValue({ success: true });
        syncWithTemplateMock.mockResolvedValue({
            success: true,
            syncedCommit: 'c1',
            strategy: 'merge',
        });
        updateComponentMock.mockResolvedValue(undefined);
        executeMock.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
        applyBlockResolvedMock.mockResolvedValue({ removedByHand: [], replaced: [], left: [], files: [], leftFiles: [] });
        shouldSkipMock.mockReturnValue(false);
    });

    it('returns all-zero with no failures when nothing is selected', async () => {
        const res = await applyUpdatesHeadless(emptySelections(), ctx);
        expect(res.totalApplied).toBe(0);
        expect(res.totalFailed).toBe(0);
        expect(syncForkMock).not.toHaveBeenCalled();
    });

    it('counts fork-sync success and records conflicts as failures', async () => {
        syncForkMock
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: false, conflict: true });
        const sel = emptySelections();
        sel.forkSync = [
            { owner: 'me', repo: 'a', branch: 'main' },
            { owner: 'me', repo: 'b', branch: 'main' },
        ];
        const res = await applyUpdatesHeadless(sel, ctx);
        expect(res.forkSync.successCount).toBe(1);
        expect(res.forkSync.failCount).toBe(1);
        expect(res.forkSync.errors[0]).toBe('me/b: this repository has changes of its own, so it was not updated.');
    });

    it('updates components and saves the project once', async () => {
        const sel = emptySelections();
        sel.component = [
            {
                project,
                componentId: 'mesh',
                latestVersion: '2.0.0',
                tag: 'v2.0.0',
            },
        ];
        const res = await applyUpdatesHeadless(sel, ctx);
        expect(res.component.successCount).toBe(1);
        expect(updateComponentMock).toHaveBeenCalledWith(
            project,
            'mesh',
            'v2.0.0',
            '2.0.0'
        );
        expect(
            ctx.stateManager.saveProject
        ).toHaveBeenCalledTimes(1);
    });

    it('applies a block library with the resolved behavior when syncBehavior is enabled', async () => {
        setSyncBehavior('enabled');
        const sel = emptySelections();
        sel.blockLibrary = [{ project, library: installedLibrary('Lib A'), latestCommit: 'bbb' }];
        const res = await applyUpdatesHeadless(sel, ctx);
        expect(applyBlockResolvedMock).toHaveBeenCalledWith(
            expect.objectContaining({ latestCommit: 'bbb' }),
            'enabled',
            ctx
        );
        expect(res.addon.successCount).toBe(1);
        expect(res.addon.deferred).toBeUndefined();
    });

    it('changes no block and lists the library as not applied when syncBehavior is disabled', async () => {
        setSyncBehavior('disabled');
        const sel = emptySelections();
        sel.blockLibrary = [{ project, library: installedLibrary('Lib A'), latestCommit: 'bbb' }];
        const res = await applyUpdatesHeadless(sel, ctx);
        expect(applyBlockResolvedMock).toHaveBeenCalledWith(expect.anything(), 'disabled', ctx);
        expect(res.addon.successCount).toBe(0);
        expect(res.addon.deferred).toEqual(['Lib A was not updated, because library updates are set to Off.']);
    });

    it('skips a block library covered by a successful template sync (dedup)', async () => {
        shouldSkipMock.mockReturnValue(true);
        const sel = emptySelections();
        sel.template = [{ project }];
        sel.blockLibrary = [{ project, library: installedLibrary('Lib A'), latestCommit: 'bbb' }];
        const res = await applyUpdatesHeadless(sel, ctx);
        // template succeeded → its path is threaded into the dedup check
        expect(shouldSkipMock).toHaveBeenCalledWith(expect.anything(), project, expect.any(Set));
        expect(applyBlockResolvedMock).not.toHaveBeenCalled();
        expect(res.template.successCount).toBe(1);
    });

    it('says a fix could not be put back, once, and tells the agent and the log which (EDS-51)', async () => {
        const line = plain('A Demo Builder fix could not be put back.');
        syncWithTemplateMock.mockResolvedValue({
            success: true,
            syncedCommit: 'c1',
            strategy: 'merge',
            notes: [{ line, raw: 'fix-gone (gone)' }, { line, raw: 'fix-two (gone)' }],
        });
        const sel = emptySelections();
        sel.template = [{ project }];

        const res = await applyUpdatesHeadless(sel, ctx);

        expect(res.template.successCount).toBe(1);
        // Read under the project's own heading, so no name in front (owner, 2026-10-22).
        expect(res.template.applied).toEqual([line]);
        expect(res.template.agentDetail).toEqual(['fix-gone (gone)', 'fix-two (gone)']);
        expect(ctx.logger.warn).toHaveBeenCalledTimes(2);
    });

    it('aggregates totals across categories', async () => {
        const sel = emptySelections();
        sel.forkSync = [{ owner: 'me', repo: 'a', branch: 'main' }];
        sel.component = [{ project, componentId: 'mesh', latestVersion: '2', tag: 'v2' }];
        const res = await applyUpdatesHeadless(sel, ctx);
        expect(res.totalApplied).toBe(2);
        expect(res.totalFailed).toBe(0);
    });
});

// The Adobe MCP packages are npm-installed into a per-project ISOLATED tools dir
// (`resolveMcpToolsDir`), not the storefront's node_modules.
//
// REGRESSION (found 2026-08-04 by a parallel-implementation audit): this headless
// path ran `npm update` in the STOREFRONT path while its sibling
// `performAdobeMcpUpdates` (updateExecutor.ts) ran it in the tools dir, carrying
// a comment naming that exact trap. npm updates nothing there and exits 0, so the
// MCP `apply_updates` tool reported success while changing nothing — and
// AdobeMcpUpdateChecker, which reads the version FROM the tools dir, kept
// re-offering the same update forever. A silent no-op on an agent-driven path.
describe('applyUpdatesHeadless — Adobe MCP update location', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        executeMock.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
    });

    function mcpSelection(): UpdateSelections {
        const sel = emptySelections();
        sel.adobeMcp = [
            {
                project: createMockProject({
                    name: 'demo',
                    path: '/p/demo',
                    componentInstances: {
                        // A real instance carries id/name/status; this one named only
                        // `path`. The service reads the path, so nothing broke — but
                        // the shape now matches what the loader actually produces.
                        'eds-storefront': {
                            id: 'eds-storefront',
                            name: 'EDS Storefront',
                            type: 'frontend',
                            status: 'ready',
                            path: '/p/demo/components/eds-storefront',
                        },
                    },
                }),
                packageName: '@adobe-commerce/commerce-extensibility-tools',
                latestVersion: '2.0.0',
            },
        ];
        return sel;
    }

    it('runs npm update in the isolated MCP tools dir', async () => {
        await applyUpdatesHeadless(mcpSelection(), ctx);

        const call = executeMock.mock.calls.find((c: unknown[]) =>
            String(c[0]).startsWith('npm update')
        );
        expect(call).toBeDefined();
        expect((call?.[1] as { cwd?: string })?.cwd).toBe('/p/demo/.demo-builder-mcp');
    });

    it('never runs it in the storefront path', async () => {
        await applyUpdatesHeadless(mcpSelection(), ctx);

        const cwds = executeMock.mock.calls.map((c: unknown[]) => (c[1] as { cwd?: string })?.cwd);
        expect(cwds).not.toContain('/p/demo/components/eds-storefront');
    });
});
