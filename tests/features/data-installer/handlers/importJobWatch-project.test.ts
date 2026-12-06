/**
 * What `runAndWatch` leaves on the PROJECT and on the job record: an import replacing the demo's
 * pack names the new pack only once the old one is gone (walk F97), the record carries what the
 * import replaces, the store a pack came from is kept, a reset clears only the project it started
 * from, a failed install keeps the run's own words, and a refusal adds agent detail only when it
 * says something the SC's sentence does not. New tests (2026-12-05), kept in their own file
 * because `importJobWatch.test.ts` is already over the size limit.
 *
 * Imports the harness first: it owns the runner's mock, which `runAndWatch` must bind to.
 */

import {
    PAAS_PROJECT,
    PAYLOAD,
    happyEngine,
    makeImportHarness,
    mockedWatch,
    resetImportHandlerMocks,
} from './importHandlers.testUtils';
import { JOB_KEY, runAndWatch } from '@/features/data-installer/handlers/importJobWatch';
import type { ImportRequest } from '@/features/data-installer/services/importRequest';
import type { ImportJobRecord, ValidationResult } from '@/features/data-installer/types';
import { plain } from '@/core/utils/plainText';
import type { Project } from '@/types/base';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

const REQUEST: ImportRequest = {
    id: { name: PAYLOAD.datapackName, version: PAYLOAD.version },
    commerceInstance: PAYLOAD.commerceInstance,
    dataTypes: PAYLOAD.dataTypes,
};

/** The pack the demo used, which the import replaces. */
const OLD = { name: 'frescopa', version: 'main' };

/** Let the detached watch run to its end. */
const flush = async (): Promise<void> => {
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

interface Spec {
    operation?: ImportJobRecord['operation'];
    request?: ImportRequest;
    validate?: () => Promise<ValidationResult>;
    replaces?: string;
    savedAs?: string;
    replacesVersion?: string;
}

async function start(context: HandlerContext, spec: Spec = {}): Promise<HandlerResponse> {
    const { engine } = happyEngine();
    const operation = spec.operation ?? 'import';
    const response = await runAndWatch(context, engine, spec.request ?? REQUEST, {
        operation,
        purpose: operation === 'reset' ? 'uninstall' : 'install',
        validate: spec.validate ?? (async () => ({ valid: true })),
        begin: async () => ({ activationId: 'act-1' }),
        rejected: plain('The Data Installer rejected this install request.'),
        failed: plain('failed'),
        ...(spec.replaces ? { replaces: spec.replaces } : {}),
        ...(spec.savedAs ? { savedAs: spec.savedAs } : {}),
        ...(spec.replacesVersion ? { replacesVersion: spec.replacesVersion } : {}),
    });
    await flush();
    return response;
}

/** The datapacks the project was saved naming, in order. */
const savedPacks = (context: HandlerContext): unknown[] =>
    (context.stateManager.saveProject as jest.Mock).mock.calls.map(([p]) => (p as Project).datapack);

beforeEach(() => {
    resetImportHandlerMocks();
});

describe('an import replacing the demo pack (walk F97)', () => {
    const replacing = { ...REQUEST, replaces: OLD };
    const projectUsingOld = (): Partial<Project> => ({ ...PAAS_PROJECT, datapack: { ...OLD, store: 'installer' } });

    it('names the new pack once the old one is seen gone, and only once', async () => {
        mockedWatch.mockImplementation(async ({ onProgress }) => {
            onProgress?.({}, undefined, 'removing', 'processing');
            onProgress?.({}, undefined, 'removing', 'success');
            onProgress?.({ products: 'success' }, undefined, undefined, 'success');
            return { outcome: 'success', perType: { products: 'success' }, replacing: 'success' };
        });
        const { context } = makeImportHarness(projectUsingOld());

        await start(context, { request: replacing });

        expect(savedPacks(context)).toEqual([{ name: 'bodea', version: 'main', store: 'installer' }]);
    });

    it('leaves the project naming the old pack while its removal runs', async () => {
        mockedWatch.mockImplementation(async ({ onProgress }) => {
            onProgress?.({}, undefined, 'removing', 'processing');
            return new Promise(() => undefined);
        });
        const { context } = makeImportHarness(projectUsingOld());

        await start(context, { request: replacing });

        expect(context.stateManager.saveProject).not.toHaveBeenCalled();
    });

    it('names the new pack when only the finished job says the old one is gone', async () => {
        mockedWatch.mockResolvedValue({ outcome: 'success', perType: {}, replacing: 'success' });
        const { context } = makeImportHarness(projectUsingOld());

        await start(context, { request: replacing });

        expect(savedPacks(context)).toEqual([{ name: 'bodea', version: 'main', store: 'installer' }]);
    });

    // An agent that reads a success and then the project must find the new pack named there.
    it('reads as finished only once the project names the new pack', async () => {
        mockedWatch.mockImplementation(async ({ onProgress }) => {
            onProgress?.({}, undefined, 'removing', 'success');
            return { outcome: 'success', perType: { products: 'success' } };
        });
        const { context, stores } = makeImportHarness(projectUsingOld());
        let saved: () => void = () => undefined;
        (context.stateManager.saveProject as jest.Mock).mockImplementationOnce(
            () => new Promise<void>((resolve) => (saved = resolve))
        );

        await start(context, { request: replacing });
        const whileSaving = (stores.peek(JOB_KEY) as ImportJobRecord).outcome;
        saved();
        await flush();

        expect(whileSaving).toBe('watching');
        expect((stores.peek(JOB_KEY) as ImportJobRecord).outcome).toBe('success');
    });

    it('leaves the project naming the old pack when its removal fails', async () => {
        mockedWatch.mockResolvedValue({ outcome: 'error', perType: {}, reason: 'Refused.', replacing: 'error' });
        const project = projectUsingOld();
        const { context } = makeImportHarness(project);

        await start(context, { request: replacing });

        expect(project.datapack).toEqual({ ...OLD, store: 'installer' });
        expect(savedPacks(context)).not.toContainEqual(expect.objectContaining({ name: 'bodea' }));
    });

    it('records what it replaces, where the changes were saved and the version, as the job starts', async () => {
        mockedWatch.mockReturnValue(new Promise(() => undefined));
        const { context, stores } = makeImportHarness(projectUsingOld());

        await start(context, { request: replacing, replaces: 'Frescopa', savedAs: 'Frescopa (saved)', replacesVersion: 'v2' });

        expect(stores.peek(JOB_KEY)).toMatchObject({
            outcome: 'watching',
            replaces: 'Frescopa',
            replacing: 'pending',
            savedAs: 'Frescopa (saved)',
            replacesVersion: 'v2',
        });
    });
});

describe('the store a pack came from', () => {
    it('is recorded as the Data Installer when the request names none', async () => {
        const { context } = makeImportHarness();

        await start(context);

        expect(savedPacks(context)[0]).toEqual({ name: 'bodea', version: 'main', store: 'installer' });
    });

    it("is recorded as Demo Builder's library when the pack came from there", async () => {
        const { context } = makeImportHarness();

        await start(context, { request: { ...REQUEST, source: 'library' } });

        expect(savedPacks(context)[0]).toEqual({ name: 'bodea', version: 'main', store: 'library' });
    });
});

describe('a reset that finishes', () => {
    it('leaves another project alone even when it names the same pack', async () => {
        let finish: (value: { outcome: 'success'; perType: Record<string, never> }) => void = () => undefined;
        mockedWatch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
        const { context } = makeImportHarness({ ...PAAS_PROJECT, datapack: { name: 'bodea', version: 'main' } });
        const other = { ...PAAS_PROJECT, name: 'demo-b', path: '/nonexistent/projects/demo-b', datapack: { name: 'bodea', version: 'main' } };

        await start(context, { operation: 'reset' });
        (context.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(other);
        finish({ outcome: 'success', perType: {} });
        await flush();

        expect(other.datapack).toEqual({ name: 'bodea', version: 'main' });
        expect(context.stateManager.saveProject).not.toHaveBeenCalled();
    });
});

/** Step-04 S7: a failed creation install of the same pack, failed again, keeps the run's own words. */
describe('a failed install of the pack a failed creation install names', () => {
    const failedProject = (): Partial<Project> => ({
        ...PAAS_PROJECT,
        datapack: { name: 'bodea', version: 'main', store: 'installer' },
        datapackInstallFailure: { name: 'bodea', version: 'main', reason: 'Products refused.', at: '2026-11-12T10:00:00.000Z', retries: 0 },
    });
    const lastFailure = (context: HandlerContext): Project['datapackInstallFailure'] =>
        ((context.stateManager.saveProject as jest.Mock).mock.calls.at(-1)?.[0] as Project).datapackInstallFailure;

    it("keeps the run's reason for agents beside the sentence the SC was shown", async () => {
        mockedWatch.mockResolvedValue({ outcome: 'error', perType: {}, reason: 'raw: 400 from V1/products', shown: plain('Commerce refused the products.') });
        const { context } = makeImportHarness(failedProject());

        await start(context);

        expect(lastFailure(context)).toMatchObject({ reason: 'raw: 400 from V1/products', shown: 'Commerce refused the products.', retries: 1 });
    });

    it('gives the shown sentence as the reason when the run gave none', async () => {
        mockedWatch.mockResolvedValue({ outcome: 'error', perType: {} });
        const { context } = makeImportHarness(failedProject());

        await start(context);

        expect(lastFailure(context)).toMatchObject({ reason: 'The job did not finish.', shown: 'The job did not finish.', retries: 1 });
    });
});

describe('a start whose check refuses it', () => {
    it('carries no agent detail when the check gave no reason', async () => {
        const { context } = makeImportHarness();

        const response = await start(context, { validate: async () => ({ valid: false }) });

        expect(response).toStrictEqual({ success: false, error: 'The Data Installer rejected this install request.' });
    });

    it('carries no agent detail when the reason is the sentence the SC already reads', async () => {
        const { context } = makeImportHarness();
        const words = plain('Choose a store view first.');

        const response = await start(context, { validate: async () => ({ valid: false, reason: words, shown: words }) });

        expect(response).toStrictEqual({ success: false, error: words });
    });
});
