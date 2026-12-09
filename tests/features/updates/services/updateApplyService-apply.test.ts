/**
 * updateApplyService.applyUpdatesHeadless — what each category core hands its
 * service, what it reports back, and how failures are worded.
 *
 * The sibling `updateApplyService.test.ts` pins the orchestration shape with the
 * REAL Adobe MCP core; this one mocks every collaborator so the arguments and
 * the per-item wording are the subject. The dedup uses the REAL
 * shouldSkipBlockLibrary, so "covered by template sync" is decided by project
 * metadata, not by a mock's answer.
 */

// FIRST: this module owns the jest.mock calls the imports below must see.
import {
    ComponentUpdaterCtor,
    ForkSyncServiceCtor,
    TemplateSyncServiceCtor,
    edsProject,
    emptySelections,
    installedLibrary,
    makeCtx,
    mockApplyAdobeMcpUpdate,
    mockApplyBlockLibraryUpdateResolved,
    mockSyncFork,
    mockSyncWithTemplate,
    mockUpdateComponent,
    mockUpdateLastSyncedCommit,
    resetFakes,
} from './updateApplyService.testUtils';
import * as vscode from 'vscode';
import { classifyTransience } from '@/core/errors';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { applyUpdatesHeadless } from '@/features/updates/services/updateApplyService';
import { resolveByomOverlayConfig } from '@/features/eds/handlers/byomOverlay';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { PlainError, plain } from '@/core/utils/plainText';
import type { UpdateSelections } from '@/features/updates/services/updateSelections';

const getConfigMock = vscode.workspace.getConfiguration as jest.Mock;

function setSyncBehavior(value: 'ask' | 'enabled' | 'disabled'): void {
    getConfigMock.mockReturnValue({ get: jest.fn((_k: string, def: unknown) => value ?? def) });
}

const fork = { owner: 'me', repo: 'a', branch: 'main' };

beforeEach(() => {
    resetFakes();
    setSyncBehavior('enabled');
});

describe('fork sync', () => {
    it('builds the service from the context and syncs owner/repo/branch, reporting progress', async () => {
        const ctx = makeCtx();
        const onProgress = jest.fn();
        const sel = { ...emptySelections(), forkSync: [fork] };

        const res = await applyUpdatesHeadless(sel, ctx, onProgress);

        expect(ForkSyncServiceCtor).toHaveBeenCalledWith(ctx.secrets, ctx.logger);
        expect(mockSyncFork).toHaveBeenCalledWith('me', 'a', 'main');
        expect(onProgress).toHaveBeenCalledWith(S.syncingSourceRepos.label, 'me/a');
        expect(res.forkSync).toEqual({ successCount: 1, failCount: 0, errors: [] });
    });

    it('does not even build the service when nothing is selected', async () => {
        await applyUpdatesHeadless(emptySelections(), makeCtx());

        expect(ForkSyncServiceCtor).not.toHaveBeenCalled();
    });

    it('a fork with changes of its own is said so, GitHub\'s wording kept for an agent', async () => {
        const message = 'Fork has diverged from upstream and cannot be fast-forwarded';
        mockSyncFork.mockResolvedValue({ success: false, conflict: true, message });

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), forkSync: [fork] },
            makeCtx()
        );

        expect(res.forkSync).toEqual({
            successCount: 0,
            failCount: 1,
            errors: ['me/a: this repository has changes of its own, so it was not updated.'],
            agentDetail: [message],
        });
    });

    it('a thrown error is recorded sanitized, logged, and the loop continues', async () => {
        const ctx = makeCtx();
        mockSyncFork
            .mockRejectedValueOnce(new Error('network down\nat stack'))
            .mockResolvedValueOnce({ success: true, message: 'ok' });

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), forkSync: [fork, { ...fork, repo: 'b' }] },
            ctx
        );

        expect(res.forkSync).toEqual({
            successCount: 1,
            failCount: 1,
            errors: ['me/a: The repository was not updated.'],
            agentDetail: ['network down\nat stack'],
        });
        expect(ctx.logger.error).toHaveBeenCalledTimes(1);
        expect(mockSyncFork).toHaveBeenLastCalledWith('me', 'b', 'main');
    });
});

describe('template sync', () => {
    it('builds the service from the context, syncs with merge, records the commit', async () => {
        const ctx = makeCtx();
        const project = edsProject();
        const onProgress = jest.fn();

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), template: [{ project }] },
            ctx,
            onProgress
        );

        // The extension's own GitHub services for this context, handed in (EDS-49), and the
        // overlay lookup the resets use, so the update puts the first-visit script in 404.html.
        expect(TemplateSyncServiceCtor).toHaveBeenCalledWith(
            getGitHubServices(ctx.secrets),
            ctx.logger,
            ctx.commandManager,
            resolveByomOverlayConfig,
        );
        expect(mockSyncWithTemplate).toHaveBeenCalledWith(project, { strategy: 'merge' });
        expect(mockUpdateLastSyncedCommit).toHaveBeenCalledWith(project, 'c1', ctx.stateManager);
        expect(onProgress).toHaveBeenCalledWith(S.updatingTemplate.label, 'demo');
        expect(res.template).toEqual({ successCount: 1, failCount: 0, errors: [] });
    });

    it('does not build the service when nothing is selected', async () => {
        await applyUpdatesHeadless(emptySelections(), makeCtx());

        expect(TemplateSyncServiceCtor).not.toHaveBeenCalled();
    });

    it('applies an explicitly selected source reset without attempting a merge', async () => {
        const ctx = makeCtx();
        const project = edsProject();
        mockSyncWithTemplate.mockResolvedValueOnce({
            success: true,
            strategy: 'reset',
            syncedCommit: 'reset-head',
        });

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), template: [{ project, sourceReset: true }] },
            ctx,
        );

        expect(mockSyncWithTemplate.mock.calls).toStrictEqual([[project, { strategy: 'reset' }]]);
        expect(mockUpdateLastSyncedCommit).toHaveBeenCalledWith(project, 'reset-head', ctx.stateManager);
        expect(res.template).toStrictEqual({ successCount: 1, failCount: 0, errors: [] });
    });

    it('does not record a source reset that failed or fall back to merging it', async () => {
        const project = edsProject();
        mockSyncWithTemplate.mockResolvedValueOnce({
            success: false,
            strategy: 'reset',
            error: 'Could not fetch the template.',
            said: plain('Could not fetch the template.'),
        });

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), template: [{ project, sourceReset: true }] },
            makeCtx(),
        );

        expect(mockSyncWithTemplate.mock.calls).toStrictEqual([[project, { strategy: 'reset' }]]);
        expect(mockUpdateLastSyncedCommit).not.toHaveBeenCalled();
        expect(res.template).toStrictEqual({
            successCount: 0,
            failCount: 1,
            errors: ['demo: Could not fetch the template.'],
        });
    });

    it.each([
        [
            'its own sentence, the raw words for an agent',
            { success: false, error: 'git exited 128', said: plain('Could not fetch the template.') },
            { errors: ['demo: Could not fetch the template.'], agentDetail: ['git exited 128'] },
        ],
        [
            'that it did not finish, when it has no sentence',
            { success: false, error: 'merge aborted' },
            { errors: ['demo: The template update could not finish.'], agentDetail: ['merge aborted'] },
        ],
        ['the same, when it says nothing', { success: false }, { errors: ['demo: The template update could not finish.'] }],
    ])('a failed result records %s, and no commit', async (_label, answer, recorded) => {
        mockSyncWithTemplate.mockResolvedValue(answer);

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), template: [{ project: edsProject() }] },
            makeCtx()
        );

        expect(res.template).toEqual({ successCount: 0, failCount: 1, ...recorded });
        expect(mockUpdateLastSyncedCommit).not.toHaveBeenCalled();
    });

    describe('merge conflicts', () => {
        const STOPPED = plain(
            'The update stopped on 1 file that was edited (blocks/hero/hero.js, an edit made in this storefront). Nothing was changed: the storefront on GitHub is as it was.',
        );
        const CONFLICTED = {
            success: false,
            strategy: 'merge',
            syncedCommit: '',
            conflicts: ['blocks/hero/hero.js'],
            error: STOPPED,
            said: STOPPED,
        };

        it('by default STOP: reported as a failure naming the file, no reset, no commit recorded', async () => {
            mockSyncWithTemplate.mockResolvedValue(CONFLICTED);
            const project = edsProject();

            const res = await applyUpdatesHeadless(
                { ...emptySelections(), template: [{ project }] },
                makeCtx()
            );

            expect(mockSyncWithTemplate.mock.calls).toEqual([[project, { strategy: 'merge' }]]);
            expect(mockUpdateLastSyncedCommit).not.toHaveBeenCalled();
            expect(res.template).toEqual({
                successCount: 0,
                failCount: 1,
                errors: [`demo: ${CONFLICTED.error}`],
                // The files, for the agent, without parsing the sentence (EDS-57).
                clashes: [{ project: 'demo', projectName: 'demo', track: 'template', files: ['blocks/hero/hero.js'] }],
            });
        });

        it("with templateConflicts 'reset': runs the reset strategy as a second call", async () => {
            mockSyncWithTemplate
                .mockResolvedValueOnce(CONFLICTED)
                .mockResolvedValueOnce({ success: true, strategy: 'reset', syncedCommit: 'r1' });
            const project = edsProject();

            const res = await applyUpdatesHeadless(
                { ...emptySelections(), template: [{ project }] },
                makeCtx(),
                undefined,
                { templateConflicts: 'reset' }
            );

            expect(mockSyncWithTemplate.mock.calls).toEqual([
                [project, { strategy: 'merge' }],
                [project, { strategy: 'reset' }],
            ]);
            expect(mockUpdateLastSyncedCommit).toHaveBeenCalledWith(project, 'r1', expect.anything());
            expect(res.template).toEqual({ successCount: 1, failCount: 0, errors: [] });
        });

        it("'reset' never runs a reset for a merge that failed WITHOUT conflicts", async () => {
            mockSyncWithTemplate.mockResolvedValue({ success: false, strategy: 'merge', error: 'clone failed' });

            const res = await applyUpdatesHeadless(
                { ...emptySelections(), template: [{ project: edsProject() }] },
                makeCtx(),
                undefined,
                { templateConflicts: 'reset' }
            );

            expect(mockSyncWithTemplate).toHaveBeenCalledTimes(1);
            expect(res.template.errors).toEqual(['demo: The template update could not finish.']);
        });
    });

    it('a thrown error is kept whole for an agent', async () => {
        mockSyncWithTemplate.mockRejectedValue(new Error('git exploded\nat stack'));

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), template: [{ project: edsProject() }] },
            makeCtx()
        );

        expect(res.template.errors).toEqual(['demo: The template update could not finish.']);
        expect(res.template.agentDetail).toEqual(['git exploded\nat stack']);
    });

    it('a synced project has its template-sourced library skipped by the add-on step', async () => {
        const project = edsProject();
        const fromTemplate = installedLibrary('Template Blocks', {
            owner: 'adobe',
            repo: 'aem-boilerplate-commerce',
            branch: 'main',
        });
        const other = installedLibrary('Other Blocks');

        const res = await applyUpdatesHeadless(
            {
                ...emptySelections(),
                template: [{ project }],
                blockLibrary: [
                    { project, library: fromTemplate, latestCommit: 'bbb' },
                    { project, library: other, latestCommit: 'ccc' },
                ],
            },
            makeCtx()
        );

        expect(mockApplyBlockLibraryUpdateResolved).toHaveBeenCalledTimes(1);
        expect(mockApplyBlockLibraryUpdateResolved).toHaveBeenCalledWith(
            expect.objectContaining({ library: other }),
            'enabled',
            expect.anything()
        );
        expect(res.addon.successCount).toBe(1);
    });

    it('a FAILED template sync does not shield its library from the add-on step', async () => {
        mockSyncWithTemplate.mockResolvedValue({ success: false, error: 'nope' });
        const project = edsProject();
        const fromTemplate = installedLibrary('Template Blocks', {
            owner: 'adobe',
            repo: 'aem-boilerplate-commerce',
            branch: 'main',
        });

        await applyUpdatesHeadless(
            {
                ...emptySelections(),
                template: [{ project }],
                blockLibrary: [{ project, library: fromTemplate, latestCommit: 'bbb' }],
            },
            makeCtx()
        );

        expect(mockApplyBlockLibraryUpdateResolved).toHaveBeenCalledTimes(1);
    });
});

describe('components', () => {
    const item = (project = edsProject(), componentId = 'mesh') => ({
        project,
        componentId,
        latestVersion: '2.0.0',
        tag: 'v2.0.0',
    });

    it('builds the updater from the context and hands it project, id, tag, version', async () => {
        const ctx = makeCtx();
        const project = edsProject();
        const onProgress = jest.fn();

        await applyUpdatesHeadless(
            { ...emptySelections(), component: [item(project)] },
            ctx,
            onProgress
        );

        expect(ComponentUpdaterCtor).toHaveBeenCalledWith(ctx.logger, '/ext', ctx.commandManager);
        expect(mockUpdateComponent).toHaveBeenCalledWith(
            project,
            'mesh',
            'v2.0.0',
            '2.0.0'
        );
        expect(onProgress).toHaveBeenCalledWith(S.updatingComponents.label, 'mesh in demo');
    });

    // Line 2 names the component as the SC knows it, not by its id (owner, 2026-10-16).
    it("names the component on line 2 by its display name, not its id", async () => {
        const onProgress = jest.fn();

        await applyUpdatesHeadless(
            { ...emptySelections(), component: [item(edsProject(), 'eds-storefront')] },
            makeCtx(),
            onProgress
        );

        expect(onProgress).toHaveBeenCalledWith(S.updatingComponents.label, 'EDS Storefront in demo');
    });

    it('does not build the updater or save anything when nothing is selected', async () => {
        const ctx = makeCtx();

        await applyUpdatesHeadless(emptySelections(), ctx);

        expect(ComponentUpdaterCtor).not.toHaveBeenCalled();
        expect(ctx.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('groups by project: each project saved once, after all of its components', async () => {
        const ctx = makeCtx();
        const a = edsProject({ name: 'a', path: '/p/a' });
        const b = edsProject({ name: 'b', path: '/p/b' });

        const res = await applyUpdatesHeadless(
            {
                ...emptySelections(),
                component: [item(a, 'mesh'), item(b, 'mesh'), item(a, 'eds-storefront')],
            },
            ctx
        );

        expect(mockUpdateComponent).toHaveBeenCalledTimes(3);
        expect(ctx.stateManager.saveProject.mock.calls).toEqual([[a], [b]]);
        expect(res.component.successCount).toBe(3);
    });

    it('an item without a release tag is skipped, but its project is still saved', async () => {
        const ctx = makeCtx();
        const project = edsProject();

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), component: [{ ...item(project), tag: undefined }] },
            ctx
        );

        expect(mockUpdateComponent).not.toHaveBeenCalled();
        expect(ctx.stateManager.saveProject).toHaveBeenCalledWith(project);
        expect(res.component).toEqual({ successCount: 0, failCount: 0, errors: [] });
    });

    it('a failed component is recorded with its name and project, and the rest proceed', async () => {
        const ctx = makeCtx();
        const project = edsProject();
        mockUpdateComponent.mockRejectedValueOnce(new Error('git fetch failed\nat stack'));

        const res = await applyUpdatesHeadless(
            {
                ...emptySelections(),
                component: [item(project, 'mesh'), item(project, 'eds-storefront')],
            },
            ctx
        );

        expect(res.component).toEqual({
            successCount: 1,
            failCount: 1,
            errors: ['mesh in demo: The component was not updated. No answer came in time.'],
            agentDetail: ['git fetch failed\nat stack'],
        });
        expect(ctx.logger.error).toHaveBeenCalledTimes(1);
    });

    // git prints "Cloning into" first and the cause below it: the Retry check reads the whole.
    it('keeps every line of the raw words, so the Retry check sees a cause below the first, and no secret', async () => {
        const raw = "Cloning into 'x'...\nfatal: unable to access: Operation timed out\nBearer abcdefghijklmnopqrstuvwxyz0123456789";
        mockUpdateComponent.mockRejectedValueOnce(new PlainError(plain('Update failed: GitHub timed out.'), raw));

        const res = await applyUpdatesHeadless({ ...emptySelections(), component: [item(edsProject())] }, makeCtx());

        const [kept] = res.component.agentDetail ?? [];
        expect(classifyTransience(kept).retryable).toBe(true);
        expect(kept).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
    });
});

describe('Adobe MCP', () => {
    const PKG = '@adobe-commerce/commerce-extensibility-tools';

    it('delegates each item to the shared core with the context, reporting progress', async () => {
        const ctx = makeCtx();
        const project = edsProject();
        const onProgress = jest.fn();

        const res = await applyUpdatesHeadless(
            {
                ...emptySelections(),
                adobeMcp: [{ project, packageName: PKG, latestVersion: '2.0.0' }],
            },
            ctx,
            onProgress
        );

        expect(mockApplyAdobeMcpUpdate).toHaveBeenCalledWith(project, PKG, '2.0.0', ctx);
        expect(onProgress).toHaveBeenCalledWith(S.updatingAiTools.label, `${PKG} 2.0.0 in demo`);
        expect(res.adobeMcp).toEqual({ successCount: 1, failCount: 0, errors: [] });
    });

    it('a failed item is recorded by project name', async () => {
        const ctx = makeCtx();
        mockApplyAdobeMcpUpdate.mockRejectedValue(new Error('npm update failed\nat stack'));

        const res = await applyUpdatesHeadless(
            {
                ...emptySelections(),
                adobeMcp: [{ project: edsProject(), packageName: PKG, latestVersion: '2.0.0' }],
            },
            ctx
        );

        expect(res.adobeMcp).toEqual({
            successCount: 0,
            failCount: 1,
            errors: ['demo: The AI tools were not updated.'],
            agentDetail: [expect.stringMatching(/^npm update failed/)],
        });
        expect(ctx.logger.error).toHaveBeenCalledTimes(1);
    });
});

describe('add-ons', () => {
    const lib = () => ({
        project: edsProject(),
        library: installedLibrary('Lib A'),
        latestCommit: 'bbb',
    });

    it.each([
        ['enabled', false, 'enabled', { successCount: 1, failCount: 0, errors: [] }],
        // Off changes nothing, so it is not counted as applied, whoever confirmed the call.
        ['disabled', true, 'disabled', { successCount: 0, failCount: 0, errors: [], deferred: ['Lib A was not updated, because library updates are set to Off.'] }],
        // The SC's confirmation of an agent's call is the answer (EDS-112).
        ['ask', true, 'enabled', { successCount: 1, failCount: 0, errors: [] }],
        ['ask', false, 'disabled', { successCount: 0, failCount: 0, errors: [], deferred: ['Lib A was not updated, because library updates are set to Ask First and nobody was asked.'] }],
    ] as const)('with nobody to ask, %s and a confirmed call %s applies as %s', async (setting, librariesConfirmed, resolved, expected) => {
        setSyncBehavior(setting);
        const ctx = makeCtx();
        const onProgress = jest.fn();
        const item = lib();

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), blockLibrary: [item] },
            ctx,
            onProgress,
            { librariesConfirmed }
        );

        expect(mockApplyBlockLibraryUpdateResolved).toHaveBeenCalledWith(item, resolved, ctx);
        expect(onProgress).toHaveBeenCalledWith(S.updatingAddOns.label, 'Lib A');
        expect(res.addon).toEqual(expected);
    });

    it('says which entries an update left out because the SC removed them (EDS-36)', async () => {
        const ctx = makeCtx();
        mockApplyBlockLibraryUpdateResolved.mockResolvedValue({
            removedByHand: [{ library: 'Lib A', file: 'component-models.json', id: 'promo' }],
            replaced: [],
            left: [],
            files: [],
            leftFiles: [],
        });

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), blockLibrary: [lib()] },
            ctx
        );

        expect(res.addon).toEqual({
            successCount: 1,
            failCount: 0,
            errors: [],
            leftOut: [
                'Left out 1 block entry removed by hand: promo (component-models.json).',
            ],
        });
    });

    // Owner's walk, 2026-12-05: under the library's own row, "Bodea Blocks in bodea:" twice and a run
    // of file paths was noise. One count on screen; the files go to the agent.
    it('counts the blocks and files it brought, names each block and file it left, and gives an agent the files (EDS-91, EDS-113)', async () => {
        mockApplyBlockLibraryUpdateResolved.mockResolvedValue({
            removedByHand: [],
            replaced: ['hero', 'tabs'],
            left: [{ id: 'quote', reason: 'changed' }, { id: 'promo', reason: 'unverified' }],
            files: ['styles/a.css', 'head.html'],
            leftFiles: [{ id: 'scripts/a.js', reason: 'removed' }],
        });

        const res = await applyUpdatesHeadless({ ...emptySelections(), blockLibrary: [lib()] }, makeCtx());

        expect(res.addon).toEqual({
            successCount: 1,
            failCount: 0,
            errors: [],
            applied: ['2 blocks and 2 files brought up to date.'],
            leftOut: [
                'Left 2 blocks as they are: quote (changed since it was added), promo (could not be compared with the library).',
                'Left 1 file as it is: scripts/a.js (removed since it was added).',
            ],
            agentDetail: ['files brought up to date: styles/a.css, head.html'],
        });
    });

    it('over several libraries, starts each line with the library and its project', async () => {
        mockApplyBlockLibraryUpdateResolved.mockResolvedValue({
            removedByHand: [],
            replaced: ['hero'],
            left: [],
            files: ['styles/a.css'],
            leftFiles: [],
        });
        // Named by its name, never its folder ("demo").
        const titled = { ...lib(), project: { ...edsProject(), title: 'Demo Store' } };
        const other = { ...titled, library: installedLibrary('Lib B') };

        const res = await applyUpdatesHeadless({ ...emptySelections(), blockLibrary: [titled, other] }, makeCtx());

        expect(res.addon.applied).toEqual([
            'Lib A in Demo Store: 1 block and 1 file brought up to date.',
            'Lib B in Demo Store: 1 block and 1 file brought up to date.',
        ]);
        expect(res.addon.agentDetail).toEqual([
            'Lib A in Demo Store: files brought up to date: styles/a.css',
            'Lib B in Demo Store: files brought up to date: styles/a.css',
        ]);
    });

    it('a failed block library is recorded by name', async () => {
        const ctx = makeCtx();
        mockApplyBlockLibraryUpdateResolved.mockRejectedValue(new Error('upstream 404\nat stack'));

        const res = await applyUpdatesHeadless(
            { ...emptySelections(), blockLibrary: [lib()] },
            ctx
        );

        expect(res.addon).toEqual({
            successCount: 0,
            failCount: 1,
            errors: ['Lib A: The block library was not updated.'],
            agentDetail: ['upstream 404\nat stack'],
        });
        expect(ctx.logger.error).toHaveBeenCalledTimes(1);
    });

});

describe('totals', () => {
    it('sums successes and failures across every category', async () => {
        mockSyncFork.mockResolvedValue({ success: false, message: 'x' });
        mockUpdateComponent.mockRejectedValue(new Error('y'));
        const project = edsProject();

        const res = await applyUpdatesHeadless(
            {
                forkSync: [fork],
                template: [{ project }],
                boilerplate: [],
                finish: [],
                component: [{ project, componentId: 'mesh', latestVersion: '2', tag: 'v2' }],
                adobeMcp: [{ project, packageName: 'p', latestVersion: '1' }],
                blockLibrary: [
                    { project, library: installedLibrary('Lib A'), latestCommit: 'bbb' },
                ],
                blockLibraryInstall: [],
                integration: [],
            },
            makeCtx()
        );

        expect(res.totalApplied).toBe(3);
        expect(res.totalFailed).toBe(2);
    });
});

describe('a failure carrying a sentence of ours (PL-124 slice 2d)', () => {
    const SAID = plain("Couldn't update the AI tools.");
    const RAW = 'npm ERR! code ERESOLVE';
    const project = edsProject();
    type Category = 'forkSync' | 'template' | 'component' | 'adobeMcp' | 'addon';
    const rows: Array<[string, jest.Mock, Partial<UpdateSelections>, Category, string]> = [
        ['fork sync', mockSyncFork, { forkSync: [fork] }, 'forkSync', 'me/a'],
        ['template', mockSyncWithTemplate, { template: [{ project }] }, 'template', 'demo'],
        [
            'component',
            mockUpdateComponent,
            { component: [{ project, componentId: 'mesh', latestVersion: '2', tag: 'v2' }] },
            'component',
            'mesh in demo',
        ],
        ['Adobe MCP', mockApplyAdobeMcpUpdate, { adobeMcp: [{ project, packageName: 'p', latestVersion: '1' }] }, 'adobeMcp', 'demo'],
        [
            'block library',
            mockApplyBlockLibraryUpdateResolved,
            { blockLibrary: [{ project, library: installedLibrary('Lib A'), latestCommit: 'bbb' }] },
            'addon',
            'Lib A',
        ],
    ];

    it.each(rows)('%s: the list shows the sentence and the raw words reach the log', async (_label, fake, picked, category, name) => {
        const ctx = makeCtx();
        fake.mockRejectedValueOnce(new PlainError(SAID, RAW));

        const res = await applyUpdatesHeadless({ ...emptySelections(), ...picked }, ctx);

        expect(res[category].errors).toEqual([`${name}: ${SAID}`]);
        const logged = (ctx.logger.error as jest.Mock).mock.calls.map(([, e]: unknown[]) =>
            e instanceof Error ? e.message : ''
        );
        expect(logged).toContain(RAW);
    });
});
