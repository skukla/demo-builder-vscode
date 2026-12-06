/**
 * `runAndWatch` while the job runs and when it ends: every field a poll carries reaches the modal
 * and the record, an uninstall's step says what it takes out, a failed uninstall is worded as one,
 * and the finished record keeps every field the runner reported. New tests (2026-12-05), kept in
 * their own file because `importJobWatch.test.ts` is already over the size limit.
 *
 * Imports the harness first: it owns the runner's mock, which `runAndWatch` must bind to.
 */

import { PAYLOAD, happyEngine, makeImportHarness, mockedWatch, resetImportHandlerMocks } from './importHandlers.testUtils';
import { JOB_KEY, runAndWatch } from '@/features/data-installer/handlers/importJobWatch';
import type { ImportJobResult } from '@/features/data-installer/services/importJobRunner';
import type { ImportRequest } from '@/features/data-installer/services/importRequest';
import type { ImportJobRecord, InstallCheck } from '@/features/data-installer/types';
import { DATAPACK_OPERATION_ID } from '@/core/utils/operationIds';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain } from '@/core/utils/plainText';
import { startModalRun } from '@/core/vscode/operationProgress';
import type { HandlerContext } from '@/types/handlers';

const REQUEST: ImportRequest = {
    id: { name: PAYLOAD.datapackName, version: PAYLOAD.version },
    commerceInstance: PAYLOAD.commerceInstance,
    dataTypes: PAYLOAD.dataTypes,
    source: 'installer',
};

/** Let the detached watch run to its end. */
const flush = async (): Promise<void> => {
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

async function start(context: HandlerContext, operation: ImportJobRecord['operation']): Promise<void> {
    const { engine } = happyEngine();
    const response = await runAndWatch(context, engine, REQUEST, {
        operation,
        purpose: operation === 'reset' ? 'uninstall' : 'install',
        validate: async () => ({ valid: true }),
        begin: async () => ({ activationId: 'act-1' }),
        rejected: plain('rejected'),
        failed: plain('failed'),
    });
    expect(response.success).toBe(true);
    await flush();
}

/** A runner that reports one poll, then never ends: what is seen while the job runs. */
function onePoll(...poll: Parameters<NonNullable<Parameters<typeof mockedWatch>[0]['onProgress']>>): void {
    mockedWatch.mockImplementation(async ({ onProgress }) => {
        onProgress?.(...poll);
        return new Promise(() => undefined);
    });
}

let screen: jest.Mock;

/** Every payload pushed on the shared operation channel. */
function pushes(): Array<Record<string, unknown>> {
    return screen.mock.calls
        .filter(([type]) => type === 'operationProgress')
        .map(([, payload]) => payload as Record<string, unknown>);
}

beforeEach(() => {
    resetImportHandlerMocks();
    screen = jest.fn(async (_type: string, _payload?: unknown): Promise<void> => undefined);
    startModalRun(DATAPACK_OPERATION_ID, screen);
});

describe('what each poll carries', () => {
    it('reaches the modal with its detail, phase and replacement standing', async () => {
        onePoll({ products: 'processing' }, '50 of 330 products', 'removing', 'processing');
        const { context } = makeImportHarness();

        await start(context, 'import');

        expect(context.sendMessage).toHaveBeenCalledWith('datapack-import-progress', {
            activationId: 'act-1',
            operation: 'import',
            perType: { products: 'processing' },
            detail: '50 of 330 products',
            phase: 'removing',
            replacing: 'processing',
        });
    });

    it('is written to the record with its phase and replacement standing, for an agent reading the status', async () => {
        onePoll({ products: 'processing' }, undefined, 'removing', 'processing');
        const { context, stores } = makeImportHarness();

        await start(context, 'import');

        expect(stores.peek(JOB_KEY)).toMatchObject({ outcome: 'watching', phase: 'removing', replacing: 'processing' });
    });
});

describe("an uninstall's step on the shared channel", () => {
    it('names the type it takes out and how far, from the engine detail', async () => {
        onePoll({ products: 'pending', categories: 'pending' }, '1,200 of 2,046 products');
        const { context } = makeImportHarness();

        await start(context, 'reset');

        expect(pushes()).toContainEqual(
            expect.objectContaining({
                state: 'running',
                stage: OPERATION_STAGES.removingDatapack.label,
                step: 'Uninstalling Products, 1,200 of 2,046',
            })
        );
    });

    it("CONTROL: an install with the same detail is not worded as an uninstall", async () => {
        onePoll({ products: 'pending', categories: 'pending' }, '1,200 of 2,046 products');
        const { context } = makeImportHarness();

        await start(context, 'import');

        const running = pushes().filter((p) => p.state === 'running');
        expect(running).toHaveLength(1);
        expect(running[0]).toMatchObject({ stage: OPERATION_STAGES.installingDatapack.label });
        expect(String(running[0].step)).not.toMatch(/^Uninstalling/);
    });
});

describe('a failed uninstall', () => {
    // Walk F221: the notification says where it stopped, and that it was taking the data out.
    it('says the data was being uninstalled when Commerce stopped answering', async () => {
        mockedWatch.mockResolvedValue({
            outcome: 'error',
            perType: {},
            stoppedAt: 'products',
            reason: 'Commerce did not respond to V1/products: timed out',
        });
        const { context } = makeImportHarness();

        await start(context, 'reset');

        expect(pushes()).toContainEqual({
            id: DATAPACK_OPERATION_ID,
            state: 'failed',
            error: 'Commerce stopped answering while products were uninstalling.',
        });
    });
});

describe('the finished record', () => {
    const CHECK: InstallCheck = {
        verdict: 'matches',
        checked: 2,
        compared: { values: 4, prices: 2, configurables: 0 },
        missing: { count: 0, examples: [] },
        configurablesWithoutOptions: { count: 0, examples: [] },
        configurablesDiffer: { count: 0, examples: [] },
        valuesDiffer: { count: 0, examples: [] },
        pricesDiffer: { count: 0, examples: [] },
    };
    const EVERYTHING: ImportJobResult = {
        outcome: 'partial',
        perType: { categories: 'success', products: 'error' },
        reason: 'Commerce refused 2 products.',
        note: 'Kept 1 item changed in the Admin.',
        keptRoot: { store: 'Main Website Store', category: 'Bodea' },
        timings: { products: 1200 },
        skipped: [{ kind: 'product', key: 'SKU-1', reason: 'refused' }],
        check: CHECK,
        stoppedAt: 'products',
        shown: plain('Commerce refused 2 products.'),
        retryable: true,
        scLines: [plain('One step is left in the Admin.')],
        searchDelay: plain('Search shows them in a few minutes.'),
        rowNotes: { products: plain('2 skipped') },
        replacing: 'success',
    };

    it('keeps every field the runner reported, so the window and agents read the whole outcome', async () => {
        mockedWatch.mockResolvedValue(EVERYTHING);
        const { context, stores } = makeImportHarness();

        await start(context, 'import');

        const { outcome: _outcome, ...fields } = EVERYTHING;
        expect(stores.peek(JOB_KEY)).toMatchObject({ outcome: 'partial', ...fields });
    });
});
