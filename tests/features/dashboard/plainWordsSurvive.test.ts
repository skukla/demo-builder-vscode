/**
 * PL-124 slice 2e's proof for the dashboard handlers: the sentences of ours a dashboard screen
 * shows reach it word for word, whatever raw text sits behind them.
 *
 * Driven here: two real refusals with no I/O worth faking (Reveal in Finder on a file that is
 * gone, and Export with nothing ticked), and `failedInWords`, the one helper the ERP, attribute-set,
 * store preparation and promote handlers answer a failed step with: our stem, then a PlainError's own
 * sentence when one was thrown, and the raw words to the log. The same helper driven through a real
 * store preparation handler is in `handlers/storePreparationHandlers.test.ts`, where its mocks live.
 *
 * Which sites are marked at all is guarded site by site elsewhere: a site that goes back to a
 * plain string adds an unmarked row that `tests/sop/own-sentences.test.ts` refuses.
 */

import {
    FILE_GONE,
    NOTHING_TICKED,
    handleExportDemoBundle,
    handleRevealFile,
} from '@/features/dashboard/handlers/exportDemoBundleHandler';
import { failedInWords } from '@/features/dashboard/handlers/failedInWords';
import type { Project } from '@/types/base';
import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../helpers/projectFake';
import { PlainError, plain } from '@/core/utils/plainText';

jest.mock('@/features/eds/handlers/edsHelpers', () => ({ getGitHubServices: jest.fn() }));

/** Raw text the door would otherwise not keep: a server's own words. */
const RAW = 'Commerce answered 503 for V1/products?searchCriteria[pageSize]=200: upstream connect error';

function contextWith(project: Project | null) {
    const context = createMockHandlerContext();
    (context.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(project);
    return context;
}

function warned(context: ReturnType<typeof createMockHandlerContext>): string[] {
    return (context.logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
}

describe('a dashboard refusal of ours reaches the screen word for word (PL-124 2e)', () => {
    it('Reveal in Finder on a file that is gone answers FILE_GONE', async () => {
        const result = await handleRevealFile(contextWith(null), { path: '/no/such/file.demo-builder.zip' });

        expect(result).toEqual(expect.objectContaining({ success: false, error: FILE_GONE }));
    });

    it('Export with nothing ticked answers NOTHING_TICKED', async () => {
        const result = await handleExportDemoBundle(contextWith(createMockProject()), { setup: false, storefront: false });

        expect(result).toEqual(expect.objectContaining({ success: false, error: NOTHING_TICKED }));
    });

    it('Export with no project answers our sentence', async () => {
        const result = await handleExportDemoBundle(contextWith(null), {});

        expect(result).toEqual(expect.objectContaining({ success: false, error: 'No project found' }));
    });
});

describe('failedInWords: our stem on the screen, a sentence of ours after it, raw words to the log and an agent', () => {
    const STEM = plain('Could not read the products');

    it('raw words: answers the stem as a sentence and logs the raw words', () => {
        const context = createMockHandlerContext();

        const answer = failedInWords(context, STEM, new Error(RAW));

        expect(answer).toEqual({ success: false, error: 'Could not read the products.', agentDetail: RAW });
        expect(warned(context).some((line) => line.includes(RAW))).toBe(true);
    });

    it("a PlainError: its sentence reaches the screen after the stem, and its raw words the log", () => {
        const context = createMockHandlerContext();
        const ours = plain('Commerce has no website with the code acme.');

        const answer = failedInWords(context, STEM, new PlainError(ours, RAW));

        expect(answer).toEqual({ success: false, error: `Could not read the products: ${ours}`, agentDetail: RAW });
        expect(warned(context).some((line) => line.includes(RAW))).toBe(true);
    });
});
