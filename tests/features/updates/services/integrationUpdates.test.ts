/**
 * integrationUpdates — integration pairs with newer code, across projects, as the
 * extension's update check and `apply_updates` see them (AB-73).
 *
 * The probe (the per-project check, the org step of the guard chain, the catalog)
 * is handed in; links are STORED on the records, so the catalog is empty. The
 * apply loop is driven with a fake pair updater on the context.
 */

import {
    OTHER_ORG_NOTE,
    applyIntegrationUpdates,
    describeIntegrationUpdate,
    findIntegrationPairUpdates,
    type IntegrationPairUpdate,
    type IntegrationUpdateProbe,
} from '@/features/updates/services/integrationUpdates';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { emptyResult, mergeInto, outcomeOf } from '@/features/updates/services/updateApplyResult';
import type { IntegrationPairUpdater } from '@/features/updates/services/updateCore';
import type { AppBuilderComponentState, Project } from '@/types/base';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { PlainError, plain } from '@/core/utils/plainText';

const SOURCE = { owner: 'skukla', repo: 'commerce-erp-integration', branch: 'main' };
const NEWER = { commit: 'abc', checkedAt: '2026-10-09T00:00:00.000Z' };

function deployed(overrides: Partial<AppBuilderComponentState> = {}): AppBuilderComponentState {
    return { kind: 'integration', status: 'deployed', name: 'ERP Integration', source: SOURCE, ...overrides };
}

function pairProject(name: string, erp: Partial<AppBuilderComponentState> = {}, integration: Partial<AppBuilderComponentState> = {}): Project {
    return createMockProject({
        name,
        path: `/p/${name.toLowerCase()}`,
        appBuilderComponents: {
            'erp-integration': deployed({ systems: ['demo-erp'], ...integration }),
            'demo-erp': deployed({ kind: 'system', name: `${name} ERP`, usedBy: 'erp-integration', ...erp }),
        },
        componentInstances: {
            'erp-integration': { id: 'erp-integration', name: 'ERP Integration', status: 'ready', path: '/p/erp' },
            'demo-erp': { id: 'demo-erp', name: `${name} ERP`, status: 'ready', path: '/p/erp-system' },
        },
    });
}

/** The probe as the handler module binds it, with both answers scriptable. */
function probe() {
    const check: jest.MockedFunction<IntegrationUpdateProbe['check']> = jest.fn(async (project) => ({
        reports: Object.entries(project.appBuilderComponents ?? {}).map(([id, state]) => ({
            id,
            available: Boolean(state.updateAvailable),
        })),
        changed: false,
    }));
    const inOtherOrg = jest.fn<Promise<boolean>, [Project]>(async () => false);
    const p: IntegrationUpdateProbe = { check, inOtherOrg, catalog: [] };
    return { p, check, inOtherOrg };
}

function makeCtx() {
    const updateIntegrationPair = jest.fn<ReturnType<IntegrationPairUpdater>, Parameters<IntegrationPairUpdater>>(
        async () => ({ success: true, detail: plain('Updated from a to b.') }),
    );
    return {
        secrets: createMockSecretStorage().secrets,
        extensionPath: '/ext',
        stateManager: createMockStateManager(),
        commandManager: createMockCommandExecutor(),
        logger: createMockLogger(),
        updateIntegrationPair,
    };
}

function pair(overrides: Partial<IntegrationPairUpdate> = {}): IntegrationPairUpdate {
    return {
        project: pairProject('Tailspin', { updateAvailable: NEWER }),
        componentId: 'demo-erp',
        members: ['demo-erp'],
        label: 'ERP Integration and Tailspin ERP',
        otherOrg: false,
        ...overrides,
    };
}

describe('findIntegrationPairUpdates', () => {
    it('a project with no deployed integrations is never checked', async () => {
        const { p, check, inOtherOrg } = probe();

        const found = await findIntegrationPairUpdates([createMockProject({ name: 'plain' })], p);

        expect(found).toStrictEqual([]);
        expect(check).not.toHaveBeenCalled();
        expect(inOtherOrg).not.toHaveBeenCalled();
    });

    it('one row per pair, named integration first, asked for the member with newer code', async () => {
        const project = pairProject('Tailspin', { updateAvailable: NEWER });

        const found = await findIntegrationPairUpdates([project], probe().p);

        expect(found).toEqual([
            {
                project,
                componentId: 'demo-erp',
                members: ['demo-erp'],
                label: 'ERP Integration and Tailspin ERP',
                otherOrg: false,
            },
        ]);
    });

    it('asks for the integration when it has newer code, so its ERP with newer code goes first', async () => {
        const project = pairProject('Tailspin', { updateAvailable: NEWER }, { updateAvailable: NEWER });

        const [found] = await findIntegrationPairUpdates([project], probe().p);

        expect(found.componentId).toBe('erp-integration');
        expect(found.members).toEqual(['demo-erp', 'erp-integration']);
    });

    it('lists every project, in order, and leaves a current pair out', async () => {
        const tailspin = pairProject('Tailspin', { updateAvailable: NEWER });
        const bodea = pairProject('Bodea');
        const acme = pairProject('Acme', {}, { updateAvailable: NEWER });

        const found = await findIntegrationPairUpdates([tailspin, bodea, acme], probe().p);

        expect(found.map((f) => [f.project.name, f.componentId])).toEqual([
            ['Tailspin', 'demo-erp'],
            ['Acme', 'erp-integration'],
        ]);
    });

    it("marks a pair whose project's Adobe org the token does not reach, asking the chain's org step once per project", async () => {
        const project = pairProject('Tailspin', { updateAvailable: NEWER });
        const { p, inOtherOrg } = probe();
        inOtherOrg.mockResolvedValue(true);

        const [found] = await findIntegrationPairUpdates([project], p);

        expect(found.otherOrg).toBe(true);
        expect(inOtherOrg).toHaveBeenCalledTimes(1);
        expect(inOtherOrg).toHaveBeenCalledWith(project);
    });

    it('does not ask about the org when nothing is newer', async () => {
        const { p, check, inOtherOrg } = probe();

        await findIntegrationPairUpdates([pairProject('Bodea')], p);

        expect(check).toHaveBeenCalledTimes(1);
        expect(inOtherOrg).not.toHaveBeenCalled();
    });

    it('a check that is not wired lists nothing', async () => {
        const { p, check } = probe();
        check.mockResolvedValue(undefined);

        const found = await findIntegrationPairUpdates([pairProject('Tailspin', { updateAvailable: NEWER })], p);

        expect(found).toStrictEqual([]);
    });
});

describe('describeIntegrationUpdate', () => {
    it('is the pair, with the other-org note when the project must be opened', () => {
        expect(describeIntegrationUpdate(pair())).toBe('ERP Integration and Tailspin ERP');
        expect(describeIntegrationUpdate(pair({ otherOrg: true }))).toBe(
            `ERP Integration and Tailspin ERP (${OTHER_ORG_NOTE})`,
        );
    });
});

describe('applyIntegrationUpdates', () => {
    it('runs the pair update the card runs, for the project and member asked, reporting each step', async () => {
        const ctx = makeCtx();
        const item = pair();
        const onProgress = jest.fn();
        ctx.updateIntegrationPair.mockImplementation(async (_project, _id, report) => {
            report('Fetching the update');
            report('Deploying', 'Running aio app deploy');
            return { success: true, detail: plain('Updated from a to b.') };
        });

        const result = await applyIntegrationUpdates([item], ctx, onProgress);

        expect(ctx.updateIntegrationPair).toHaveBeenCalledWith(item.project, 'demo-erp', expect.any(Function));
        // The step from the stage table on line 1; which pair, and its own step, under it.
        expect(onProgress.mock.calls).toEqual([
            [S.updatingIntegrations.label, 'ERP Integration and Tailspin ERP in Tailspin'],
            [S.updatingIntegrations.label, 'ERP Integration and Tailspin ERP in Tailspin: Fetching the update'],
            [S.updatingIntegrations.label, 'ERP Integration and Tailspin ERP in Tailspin: Running aio app deploy'],
        ]);
        expect(result).toEqual({ successCount: 1, failCount: 0, errors: [], applied: ['Updated from a to b.'] });
    });

    // Which member is in flight goes with its step, so the Updates window can say it under the
    // bar (owner, 2026-11-19); the pair is already the row's name.
    it('passes on which member is deploying, with its step', async () => {
        const ctx = makeCtx();
        const onProgress = jest.fn();
        const position = { index: 2, total: 2, name: 'Tailspin ERP' };
        ctx.updateIntegrationPair.mockImplementation(async (_project, _id, report) => {
            report('Installing dependencies', 'npm install', position);
            return { success: true };
        });

        await applyIntegrationUpdates([pair()], ctx, onProgress);

        expect(onProgress).toHaveBeenLastCalledWith(S.updatingIntegrations.label, 'Installing dependencies', position);
    });

    it('a failed update is a failure in plain words, and the next pair still runs', async () => {
        const ctx = makeCtx();
        ctx.updateIntegrationPair
            .mockResolvedValueOnce({ success: false, error: plain('The folder has changes of its own (a.js).') })
            .mockResolvedValueOnce({ success: true });

        const result = await applyIntegrationUpdates(
            [pair(), pair({ project: pairProject('Bodea', { updateAvailable: NEWER }), label: 'ERP Integration and Bodea ERP' })],
            ctx,
        );

        expect(result).toEqual({
            successCount: 1,
            failCount: 1,
            errors: ['ERP Integration and Tailspin ERP in Tailspin did not update: The folder has changes of its own (a.js).'],
        });
        expect(ctx.updateIntegrationPair).toHaveBeenCalledTimes(2);
    });

    it('keeps the raw words of an update that landed, for an agent', async () => {
        const ctx = makeCtx();
        ctx.updateIntegrationPair.mockResolvedValue({ success: true, detail: plain('Updated.'), agentDetail: 'subscribe answered 400' });

        const result = await applyIntegrationUpdates([pair()], ctx);

        expect(result).toMatchObject({ successCount: 1, errors: [], agentDetail: ['ERP Integration and Tailspin ERP in Tailspin: subscribe answered 400'] });
        expect(outcomeOf(result)).toEqual({ state: 'done', note: 'Updated.' });
    });

    it('keeps the raw words of a failure beside its line, for an agent and the Retry check', async () => {
        const ctx = makeCtx();
        ctx.updateIntegrationPair.mockResolvedValue({
            success: false,
            error: plain("The app didn't deploy."),
            agentDetail: 'connect ETIMEDOUT',
        });

        const result = await applyIntegrationUpdates([pair()], ctx);

        expect(result.errors).toEqual(["ERP Integration and Tailspin ERP in Tailspin did not update: The app didn't deploy."]);
        expect(result.agentDetail).toEqual(['connect ETIMEDOUT']);
        expect(outcomeOf(result)).toMatchObject({ state: 'failed', agentDetail: 'connect ETIMEDOUT' });
        const total = emptyResult();
        mergeInto(total, result);
        expect(total.agentDetail).toEqual(['connect ETIMEDOUT']);
    });

    it("a pair in another Adobe org is not deployed from this one: it is deferred, saying to open the project", async () => {
        const ctx = makeCtx();

        const result = await applyIntegrationUpdates([pair({ otherOrg: true })], ctx);

        expect(ctx.updateIntegrationPair).not.toHaveBeenCalled();
        expect(result).toEqual({
            successCount: 0,
            failCount: 0,
            errors: [],
            deferred: [`ERP Integration and Tailspin ERP in Tailspin ${OTHER_ORG_NOTE}.`],
        });
    });

    it('a context that cannot run deploys says so instead of pretending', async () => {
        const { updateIntegrationPair: _unused, ...ctx } = makeCtx();

        const result = await applyIntegrationUpdates([pair()], ctx);

        expect(result).toEqual({
            successCount: 0,
            failCount: 1,
            errors: ['ERP Integration and Tailspin ERP in Tailspin did not update: Updating integrations is not available here.'],
        });
    });

    it('nothing selected: nothing reported', async () => {
        expect(await applyIntegrationUpdates([], makeCtx())).toEqual({ successCount: 0, failCount: 0, errors: [] });
    });

    it('a thrown sentence of ours is listed, and the raw words behind it reach the log (PL-124 slice 2d)', async () => {
        const ctx = makeCtx();
        const said = plain("Couldn't deploy the integration.");
        ctx.updateIntegrationPair.mockRejectedValueOnce(new PlainError(said, 'aio: 403 Forbidden'));

        const result = await applyIntegrationUpdates([pair()], ctx);

        expect(result.errors).toEqual([`ERP Integration and Tailspin ERP in Tailspin did not update: ${said}`]);
        const logged = ctx.logger.error.mock.calls.map(([, e]) => (e instanceof Error ? e.message : ''));
        expect(logged).toContain('aio: 403 Forbidden');
    });
});

describe('the versions a pair moves to', () => {
    const probeFor = (ids: string[]): IntegrationUpdateProbe => ({
        check: jest.fn(async () => ({
            reports: ids.map((id) => ({ id, available: true })),
            changed: false,
        })),
        inOtherOrg: jest.fn(async () => false),
        catalog: [],
    });

    it('names each release, by member', async () => {
        const project = pairProject(
            'Tailspin',
            { updateAvailable: { ...NEWER, release: '0.3.0' } },
            { updateAvailable: { ...NEWER, release: '0.2.0' } },
        );

        const [pair] = await findIntegrationPairUpdates(
            [project],
            probeFor(['erp-integration', 'demo-erp']),
        );

        expect(pair.releases).toEqual(
            expect.arrayContaining([
                { name: 'ERP Integration', version: '0.2.0' },
                { name: 'Tailspin ERP', version: '0.3.0' },
            ]),
        );
    });

    it('names none for code that has no release', async () => {
        const project = pairProject('Tailspin', {}, { updateAvailable: NEWER });

        const [pair] = await findIntegrationPairUpdates([project], probeFor(['erp-integration']));

        expect(pair.releases).toBeUndefined();
    });
});
