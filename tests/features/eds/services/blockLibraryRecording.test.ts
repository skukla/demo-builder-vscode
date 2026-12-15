/**
 * templateBlockProof (EDS-136): the template's blocks, or nothing when they cannot be read.
 * Nothing means a run claims no block already in the storefront, and the SC's log says why.
 */

import { templateBlockProof } from '@/features/eds/services/blockLibraryRecording';
import { createMockLogger } from '../../../helpers/loggerFake';

const TEMPLATE = { owner: 'tpl-owner', repo: 'tpl-repo' };
const entry = (path: string) => ({ path, mode: '100644', type: 'blob' as const, sha: 's' });

function lister(result: Promise<ReturnType<typeof entry>[]>) {
    return { listRepoFiles: jest.fn().mockReturnValue(result) };
}

describe('templateBlockProof', () => {
    it("names the template's blocks, read at its default branch", async () => {
        const ops = lister(
            Promise.resolve([
                entry('blocks/cards/cards.js'),
                entry('blocks/hero/hero.css'),
                entry('blocks/README.md'),
                entry('head.html'),
            ])
        );
        const logger = createMockLogger();

        const proof = await templateBlockProof(ops, TEMPLATE, logger);

        expect(ops.listRepoFiles).toHaveBeenCalledWith('tpl-owner', 'tpl-repo', 'HEAD');
        expect(proof).toStrictEqual({ templateBlockIds: new Set(['cards', 'hero']) });
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('gives nothing, and warns once, when the template lists no files', async () => {
        const logger = createMockLogger();

        expect(
            await templateBlockProof(lister(Promise.resolve([])), TEMPLATE, logger)
        ).toBeUndefined();
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('gives nothing, and warns once, when reading the template fails', async () => {
        const logger = createMockLogger();
        const ops = lister(Promise.reject(new Error('rate limited')));

        expect(await templateBlockProof(ops, TEMPLATE, logger)).toBeUndefined();
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('reads nothing when the storefront names no template', async () => {
        const ops = lister(Promise.resolve([entry('blocks/cards/cards.js')]));

        expect(await templateBlockProof(ops, {}, createMockLogger())).toBeUndefined();
        expect(ops.listRepoFiles).not.toHaveBeenCalled();
    });
});
