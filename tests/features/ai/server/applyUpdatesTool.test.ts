/**
 * apply_updates tool — check mode (no confirm), the up-to-date short-circuit, the
 * running-demo guard, and the apply path. The headless updateSelections and
 * updateApplyService are mocked; this verifies the tool's gating + shaping, not
 * the check or apply mechanics.
 */

jest.mock('@/features/updates/services/updateApplyService', () => ({
    applyUpdatesHeadless: jest.fn(),
}));
jest.mock('@/features/updates/services/updateSelections', () => ({
    computeProjectUpdateSelections: jest.fn(),
    countSelections: jest.fn(),
}));

jest.mock('@/core/vscode/agentConsentSetting', () => ({ agentConsentRequired: jest.fn(() => true) }));

// Only the pair update is replaced: the probe the check uses stays real.
jest.mock('@/features/dashboard/handlers/integrationUpdateHandlers', () => ({
    ...jest.requireActual('@/features/dashboard/handlers/integrationUpdateHandlers'),
    updateIntegrationPairFor: jest.fn(),
}));

import { outcomeOf, type AgentOutcome } from '@/features/ai/server/agentOutcome';
import { registerApplyUpdatesTool } from '@/features/ai/server/applyUpdatesTool';
import { updateIntegrationPairFor } from '@/features/dashboard/handlers/integrationUpdateHandlers';
import { withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { agentConsentRequired } from '@/core/vscode/agentConsentSetting';
import { OPERATION_STAGES as S } from '@/core/utils/operationStages';
import { applyUpdatesHeadless } from '@/features/updates/services/updateApplyService';
import {
    computeProjectUpdateSelections,
    countSelections,
} from '@/features/updates/services/updateSelections';
import type { HandlerContext } from '@/types/handlers';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockCommandExecutor } from '../../../helpers/commandExecutorFake';
import { callRequestsConsent } from '@/features/ai/server/inExtensionMcpServer';
import { emptyResult, type ApplyUpdatesResult } from '@/features/updates/services/updateApplyResult';
import { plain } from '@/core/utils/plainText';

const computeMock = computeProjectUpdateSelections as jest.Mock;
const applyMock = applyUpdatesHeadless as jest.Mock;
const countMock = countSelections as jest.Mock;

/** A whole apply result, typed to the real one: every category the tool reads is there. */
function applyResult(overrides: Partial<ApplyUpdatesResult> = {}): ApplyUpdatesResult {
    return {
        forkSync: emptyResult(),
        template: emptyResult(),
        boilerplate: emptyResult(),
        finish: emptyResult(),
        component: emptyResult(),
        adobeMcp: emptyResult(),
        addon: emptyResult(),
        blockLibraryInstall: emptyResult(),
        integration: emptyResult(),
        totalApplied: 0,
        totalFailed: 0,
        ...overrides,
    };
}

const EMPTY = { forkSync: [], template: [], boilerplate: [], finish: [], component: [], adobeMcp: [], blockLibrary: [], blockLibraryInstall: [], integration: [] };

function fakeServer() {

    const tools = new Map<string, (args: any) => Promise<{ content: Array<{ text: string }> }>>();
    const defs = new Map<string, any>();
    return {

        registerTool(name: string, def: unknown, handler: (args: any) => Promise<{ content: Array<{ text: string }> }>) {
            tools.set(name, handler);
            defs.set(name, def);
        },
        /** What the tool DECLARES to the client — auth, annotations, schema. */
        definition(): any {
            return defs.get('apply_updates');
        },
        async call(args?: unknown): Promise<any> {
            return JSON.parse((await tools.get('apply_updates')!(args)).content[0].text);
        },
        /** The same call, as the window reports it (`agentOutcome`). */
        async outcome(args?: unknown): Promise<AgentOutcome> {
            const confirmed = (args as { confirm?: boolean } | undefined)?.confirm === true;
            return outcomeOf(await tools.get('apply_updates')!(args), { confirmed, waits: true });
        },
    };
}

const getCurrentProject = jest.fn();
const ctxFactory = () =>
    ({
        stateManager: { getCurrentProject },
        commandManager: createMockCommandExecutor({ execute: jest.fn() }),
        context: { secrets: {}, extensionPath: '/ext' },
        logger: createMockLogger(),
    }) as unknown as HandlerContext;


/**
 * ADR-015 (2026-08-28): this boundary fetches the shell executor from the
 * registry, which the shared node setup resets after EVERY test — so the fake
 * is seeded per-test rather than once at module scope.
 */
beforeEach(() => {
    ServiceLocator.setCommandExecutor(createMockCommandExecutor({
        execute: jest.fn(async () => ({ code: 0, stdout: '', stderr: '' })),
    }));
});

describe('apply_updates', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getCurrentProject.mockResolvedValue({ name: 'p', path: '/p', status: 'stopped' });
        computeMock.mockResolvedValue({ ...EMPTY, component: [{ componentId: 'mesh', latestVersion: '2.0.0' }] });
        countMock.mockReturnValue(1);
        applyMock.mockResolvedValue(
            applyResult({ component: { successCount: 1, failCount: 0, errors: [] }, totalApplied: 1 }),
        );
    });

    it('raises the consent dialog when it is told to apply (EDS-51)', () => {
        expect(callRequestsConsent('apply_updates', { confirm: true })).toBe(true);
        // A report-only call (no confirm) changes nothing and asks nothing.
        expect(callRequestsConsent('apply_updates', {})).toBe(false);
    });

    it('declares what it is: no read-only claim, github auth, and a confirm flag', async () => {
        // The annotation block travels to the client in tools/list and the dry run
        // gates on it, so a wrong declaration is a tool an agent applies blind.
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const def = s.definition();
        expect(def.needsAuth).toStrictEqual(['github']);
        // Destructive: it rewrites storefront code, and its conflict reset discards the
        // user's own edits, so it raises the consent dialog (EDS-51).
        expect(def.annotations).toStrictEqual({ readOnlyHint: false, destructiveHint: true });
        expect(def.description).toMatch(/apply available updates/);
        expect(def.inputSchema.confirm.isOptional()).toBe(true);
        expect(def.inputSchema.confirm.parse(true)).toBe(true);
    });

    it('errors when no project is open', async () => {
        getCurrentProject.mockResolvedValueOnce(undefined);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        expect(await s.call({})).toMatchObject({ error: expect.stringMatching(/No current project/) });
    });

    it('reports up-to-date when nothing is available', async () => {
        countMock.mockReturnValueOnce(0);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        expect(await s.call({ confirm: true })).toMatchObject({ upToDate: true, available: 0 });
        expect(applyMock).not.toHaveBeenCalled();
    });

    it('without confirm, reports available updates and does not apply', async () => {
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        const res = await s.call({});
        expect(res).toMatchObject({ available: 1 });
        expect(res.message).toMatch(/confirm:true/);
        expect(res.summary.component).toEqual(['mesh → 2.0.0']);
        expect(applyMock).not.toHaveBeenCalled();
    });

    it('treats a call with NO arguments as a check, not a crash', async () => {
        // MCP clients may send nothing at all for an all-optional schema.
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        expect(await s.call()).toMatchObject({ available: 1 });
        expect(applyMock).not.toHaveBeenCalled();
    });

    it('names every category in the summary, each in its own shape', async () => {
        // One category summarised wrongly reads to the agent as nothing pending
        // there — the per-category shapes are the whole content of the check mode.
        computeMock.mockResolvedValueOnce({
            forkSync: [{ owner: 'skukla', repo: 'a-store' }],
            template: [{ x: 1 }, { x: 2 }],
            boilerplate: [
                {
                    base: { template: { owner: 'adobe-commerce', repo: 'boilerplate-b2b-template' }, commit: '71a67e027b4b288a67f5cda1fc106d2df9a34805' },
                    tested: '48bed04d072fff094b49a46709b351bd719b287a',
                },
            ],
            finish: [{ clash: { track: 'boilerplate', files: ['blocks/header/header.js'] } }],
            component: [{ componentId: 'mesh', latestVersion: '2.0.0' }],
            adobeMcp: [{ packageName: '@adobe/aem-mcp', latestVersion: '3.1.0' }],
            blockLibrary: [{ library: { name: 'Bodea blocks' } }],
            blockLibraryInstall: [{ library: { name: 'Demo Builder Blocks' } }],
            integration: [{ label: 'ERP Integration and Tailspin ERP', otherOrg: false }],
        });
        countMock.mockReturnValueOnce(8);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const res = await s.call({});

        expect(res.summary).toStrictEqual({
            forkSync: ['skukla/a-store'],
            template: 2,
            templateSourceReset: 0,
            // A colleague's storefront's Adobe half: from its base to the tested version (EDS-56).
            boilerplate: ['adobe-commerce/boilerplate-b2b-template 71a67e0 → 48bed04'],
            // A clash kept to fix with AI, waiting to be finished (EDS-57).
            finish: ['boilerplate: blocks/header/header.js'],
            component: ['mesh → 2.0.0'],
            adobeMcp: ['@adobe/aem-mcp → 3.1.0'],
            blockLibrary: ['Bodea blocks'],
            // Reads as an INSTALL, not an update (EDS-28).
            blockLibraryInstall: ['Demo Builder Blocks: install'],
            // The pair by name (AB-73); an other-org pair carries the open-the-project note.
            integration: ['ERP Integration and Tailspin ERP'],
        });
    });

    it('says in its description that it installs a selected block library, and reports the install', async () => {
        const installResult = {
            successCount: 1,
            failCount: 0,
            errors: [],
            installed: [plain('Added 1 block from Demo Builder Blocks to test-storefront.')],
        };
        applyMock.mockResolvedValueOnce(applyResult({ blockLibraryInstall: installResult, totalApplied: 1 }));
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        expect(s.definition().description).toMatch(/install any block library the project has selected/);
        const res = await s.call({ confirm: true });

        expect(res.categories.blockLibraryInstall).toStrictEqual(installResult);
    });

    it("says in its description that a colleague's storefront can get the tested Adobe boilerplate, and reports it", async () => {
        const boilerplate = { successCount: 1, failCount: 0, errors: [] };
        applyMock.mockResolvedValueOnce(applyResult({ boilerplate, totalApplied: 1 }));
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        expect(s.definition().description).toMatch(/categories\.boilerplate/);
        const res = await s.call({ confirm: true });

        expect(res.categories.boilerplate).toStrictEqual(boilerplate);
    });

    // A colleague's demo reset since it was last taken replaces the storefront (owner, 2026-11-03).
    it.each([
        [undefined, 0],
        [true, 1],
    ])('leaves out a reset source unless includeSourceReset is %s', async (includeSourceReset, applied) => {
        const reset = { project: { name: 'p' }, sourceReset: true };
        computeMock.mockResolvedValue({ ...EMPTY, template: [reset] });
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        expect((await s.call({})).summary).toMatchObject({ template: 1, templateSourceReset: 1 });
        await s.call({ confirm: true, ...(includeSourceReset ? { includeSourceReset } : {}) });

        expect(applyMock.mock.calls.at(-1)[0].template).toHaveLength(applied);
    });

    // Tailspin, 2026-10-30: the boilerplate update stopped on a clash, the answer led with
    // counts, and the agent calling it read the run as done.
    it('puts a stopped update FIRST, with the files, whose edit each holds, and that nothing was pushed', async () => {
        const boilerplate = {
            successCount: 0,
            failCount: 1,
            errors: [plain('Tailspin (Adobe boilerplate): The update stopped on 1 file that was edited (…).')],
            clashes: [{
                project: 'Tailspin',
                projectName: 'tailspin',
                track: 'boilerplate' as const,
                files: ['blocks/header/header.js'],
                edits: [{ file: 'blocks/header/header.js', whose: 'copied-demo' as const, from: 'org-e/tailspin' }],
            }],
        };
        applyMock.mockResolvedValueOnce(applyResult({ boilerplate, totalFailed: 1 }));
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const res = await s.call({ confirm: true });

        expect(Object.keys(res).slice(0, 2)).toEqual(['stopped', 'message']);
        expect(res.stopped).toStrictEqual([{
            project: 'Tailspin',
            projectName: 'tailspin',
            update: 'Adobe boilerplate',
            files: ['blocks/header/header.js'],
            edits: [{ file: 'blocks/header/header.js', whose: 'copied-demo', from: 'org-e/tailspin' }],
            pushed: false,
        }]);
        expect(res.message).toBe(
            '1 storefront update did NOT apply and changed nothing on GitHub. Tailspin (Adobe boilerplate) stopped on '
                + 'blocks/header/header.js, an edit that came with org-e/tailspin.',
        );
        expect(s.definition().description).toMatch(/top-level stopped/);
    });

    it('says nothing about stopping when nothing stopped', async () => {
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const res = await s.call({ confirm: true });

        expect(res).not.toHaveProperty('stopped');
        expect(res).not.toHaveProperty('message');
    });

    it('refuses to apply while the demo is running', async () => {
        getCurrentProject.mockResolvedValueOnce({ name: 'p', path: '/p', status: 'running' });
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({ success: false, error: expect.stringMatching(/Stop the running demo/), available: 1 });
        expect(applyMock).not.toHaveBeenCalled();
    });

    // AI-90: "Applying updates, done" used to show after each of these.
    it('an update refused before it starts reads as failed in the window, and says why', async () => {
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        getCurrentProject.mockResolvedValueOnce({ name: 'p', path: '/p', status: 'running' });
        expect(await s.outcome({ confirm: true })).toMatchObject({ kind: 'failed', said: '"p" is running.' });

        getCurrentProject.mockResolvedValueOnce(undefined);
        expect(await s.outcome({ confirm: true })).toMatchObject({ kind: 'failed', said: 'No project is open.' });
    });

    // AI-91: an apply that applied nothing answered `applied: 0`, and the window said done.
    describe('what the window says of an apply', () => {
        const FAILED = { successCount: 0, failCount: 1, errors: [plain('The mesh could not be updated.')] };
        const DEFERRED = { ...emptyResult(), deferred: [plain('Open Tailspin to update its ERP.')] };
        const KEPT = {
            ...FAILED,
            clashes: [{ project: 'P', projectName: 'p', track: 'template' as const, files: ['a.js'], keptIn: '/p/a' }],
        };
        const outcomeWith = async (result: Partial<ApplyUpdatesResult>): Promise<AgentOutcome> => {
            applyMock.mockResolvedValueOnce(applyResult(result));
            const s = fakeServer();
            registerApplyUpdatesTool(s, ctxFactory);
            return s.outcome({ confirm: true });
        };

        it.each([
            ['every update failed', { component: FAILED, totalFailed: 1 }, 'The mesh could not be updated.'],
            ['the only one was left out', { integration: DEFERRED }, 'Open Tailspin to update its ERP.'],
            ['nothing was chosen', {}, 'No update was applied.'],
        ])('failed, and why, when %s', async (_, result, said) => {
            expect(await outcomeWith(result)).toMatchObject({ kind: 'failed', said });
        });

        it.each([
            ['some were applied and one failed', { component: FAILED, totalApplied: 2, totalFailed: 1 }],
            ['a clash was kept to fix, as asked', { template: KEPT, totalFailed: 1 }],
        ])('done when %s', async (_, result) => {
            expect(await outcomeWith(result)).toEqual({ kind: 'done' });
        });

        it('nothing when the call only asked what there is', async () => {
            const s = fakeServer();
            registerApplyUpdatesTool(s, ctxFactory);

            expect(await s.outcome({})).toEqual({ kind: 'askedAgent' });
            countMock.mockReturnValue(0);
            expect(await s.outcome({})).toEqual({ kind: 'askedAgent' });
        });
    });

    it('applies on confirm and returns per-category counts + phases', async () => {
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);
        const res = await s.call({ confirm: true });
        expect(res).toMatchObject({ applied: 1, failed: 0 });
        expect(res.categories.component).toMatchObject({ successCount: 1 });
        expect(applyMock).toHaveBeenCalledTimes(1);
        // UpdateContext is assembled from the handler context.
        expect(applyMock).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ extensionPath: '/ext' }),
            expect.any(Function),
            { templateConflicts: 'stop', librariesConfirmed: true },
        );
    });

    // EDS-112: the SC's confirmation in VS Code answers for a library under Ask First.
    it('counts as confirmed only when VS Code asks before an agent changes anything', async () => {
        jest.mocked(agentConsentRequired).mockReturnValueOnce(false);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        await s.call({ confirm: true });

        expect(applyMock.mock.calls[0][3]).toMatchObject({ librariesConfirmed: false });
    });

    // Owner, 2026-10-22: the window says what is still waiting after a run; so does the
    // agent's answer, by the same check run again on the project as it now is.
    it('says how many updates the same check still finds once it has applied', async () => {
        const after = { name: 'p', path: '/p', status: 'stopped', version: 'after' };
        getCurrentProject.mockResolvedValueOnce({ name: 'p', path: '/p', status: 'stopped' }).mockResolvedValueOnce(after);
        countMock.mockReturnValueOnce(2).mockReturnValueOnce(1);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const res = await s.call({ confirm: true });

        expect(res.remaining).toBe(1);
        expect(computeMock).toHaveBeenCalledTimes(2);
        expect(computeMock.mock.calls[1][0]).toBe(after);
        expect(s.definition().description).toMatch(/remaining/);
    });

    it('answers remaining 0 when nothing is left', async () => {
        countMock.mockReturnValueOnce(1).mockReturnValueOnce(0);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        expect((await s.call({ confirm: true })).remaining).toBe(0);
    });

    it('a clash stops by default; onClash says keep or reset, and nothing else is inferred', async () => {
        // A reset discards the user's edits to the clashing files and a keep leaves
        // markers in the local copy, so neither is the default: the agent has to say so.
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        await s.call({ confirm: true });
        await s.call({ confirm: true, onClash: 'keep' });
        await s.call({ confirm: true, onClash: 'reset' });

        expect(applyMock.mock.calls.map((c) => c[3])).toEqual([
            { templateConflicts: 'stop', librariesConfirmed: true },
            { templateConflicts: 'keep', librariesConfirmed: true },
            { templateConflicts: 'reset', librariesConfirmed: true },
        ]);
        expect(s.definition().inputSchema.onClash.isOptional()).toBe(true);
        expect(s.definition().inputSchema.resetTemplateOnConflict).toBeUndefined();
    });

    it('hands the updater the selections it just computed', async () => {
        const selections = { ...EMPTY, template: [{ x: 1 }] };
        computeMock.mockResolvedValueOnce(selections);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        await s.call({ confirm: true });

        // A mock cannot see a malformed call: assert the ARGUMENT, or the tool
        // could be recomputing or passing something else entirely.
        expect(applyMock.mock.calls[0][0]).toBe(selections);
    });

    it('records each item for the agent and reports each step live, once', async () => {
        // The array is the after-the-fact record, an item per line; the live phase
        // is what the user sees while the wait is happening: the step's name from
        // the stage table, once as it starts, as the dashboard apply shows it
        // (progress vocabulary slice 8). Dropping either leaves one audience with nothing.
        type Report = (stage: string, item?: string) => void;
        applyMock.mockImplementationOnce(async (_sel: unknown, _ctx: unknown, report: Report) => {
            report(S.syncingSourceRepos.label, 'me/a');
            report(S.syncingSourceRepos.label, 'me/b');
            report(S.updatingComponents.label, 'mesh in demo');
            return applyResult({ component: { successCount: 1, failCount: 0, errors: [] }, totalApplied: 1 });
        });
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const heard: string[] = [];
        const res = await withPhaseSinks([(m) => heard.push(m)], () => s.call({ confirm: true }));

        expect(res.phases).toStrictEqual([
            `${S.syncingSourceRepos.label}: me/a`,
            `${S.syncingSourceRepos.label}: me/b`,
            `${S.updatingComponents.label}: mesh in demo`,
        ]);
        expect(heard).toStrictEqual([S.syncingSourceRepos.label, S.updatingComponents.label]);
    });
});

// AB-73: integration pairs (an integration and its ERPs) are one more category,
// reported without confirm and applied with it through the same pair update the
// card's Update button runs.
describe('apply_updates — integrations', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getCurrentProject.mockResolvedValue({ name: 'p', path: '/p', status: 'stopped' });
        computeMock.mockResolvedValue({ ...EMPTY, component: [{ componentId: 'mesh', latestVersion: '2.0.0' }] });
        countMock.mockReturnValue(1);
    });

    const pair = (otherOrg: boolean) => ({
        project: { name: 'Tailspin', path: '/p' },
        componentId: 'demo-erp',
        members: ['demo-erp'],
        label: 'ERP Integration and Tailspin ERP',
        otherOrg,
    });

    it('says in its description that it covers integrations and their ERPs', () => {
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        expect(s.definition().description).toMatch(/integrations? and (its|their) ERPs?/);
    });

    it('without confirm, names each pair with newer code, and which must be updated from its own project', async () => {
        computeMock.mockResolvedValueOnce({ ...EMPTY, integration: [pair(false), pair(true)] });
        countMock.mockReturnValueOnce(2);
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const res = await s.call({});

        expect(res.summary.integration).toStrictEqual([
            'ERP Integration and Tailspin ERP',
            'ERP Integration and Tailspin ERP (uses a different Adobe organization: open that project and update it from its Integrations screen)',
        ]);
        expect(applyMock).not.toHaveBeenCalled();
        // The boundary binds the probe (the check and the guard chain's org step);
        // the service never reaches into the dashboard's handlers for it.
        expect(computeMock.mock.calls[0][2]).toMatchObject({
            check: expect.any(Function),
            inOtherOrg: expect.any(Function),
            catalog: expect.any(Array),
        });
    });

    it('with confirm, hands the apply a context that can run the pair update, and reports the category', async () => {
        const integration = { successCount: 1, failCount: 0, errors: [], applied: [plain('Updated from a to b.')] };
        applyMock.mockResolvedValueOnce(applyResult({ integration, totalApplied: 1 }));
        const s = fakeServer();
        registerApplyUpdatesTool(s, ctxFactory);

        const res = await s.call({ confirm: true });

        expect(applyMock.mock.calls[0][1]).toMatchObject({ updateIntegrationPair: expect.any(Function) });
        expect(res.categories.integration).toStrictEqual(integration);
    });

    it('the pair update it hands over runs the card\'s update under THIS call\'s context', async () => {
        // The updater only ever sees a function. What it forwards, and under which
        // context, is decided here and nowhere else.
        const pairUpdate = updateIntegrationPairFor as jest.Mock;
        const outcome = { success: true, message: 'Updated from a to b.' };
        pairUpdate.mockResolvedValueOnce(outcome);
        applyMock.mockResolvedValueOnce(applyResult());
        const ctx = ctxFactory();
        const s = fakeServer();
        registerApplyUpdatesTool(s, () => ctx);
        await s.call({ confirm: true });
        const handed = applyMock.mock.calls[0][1] as {
            updateIntegrationPair: (project: unknown, id: string, report: unknown) => Promise<unknown>;
        };
        const project = { name: 'Tailspin', path: '/p' };
        const report = jest.fn();

        const result = await handed.updateIntegrationPair(project, 'demo-erp', report);

        expect(pairUpdate.mock.calls).toStrictEqual([[ctx, project, 'demo-erp', report]]);
        expect(pairUpdate.mock.calls[0][0]).toBe(ctx);
        expect(pairUpdate.mock.calls[0][3]).toBe(report);
        expect(result).toBe(outcome);
    });
});
