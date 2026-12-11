/**
 * A code publish gets one more try before the run that made it leaves a Finish Setup
 * step (PL-101 slice 4b). Used by the reset's config.json publish.
 *
 * `previewCode` itself already retries a 400 (Helix's code mirror catching up), so this
 * covers what it throws at once: a 5xx, a timeout, a dropped connection. A refusal is
 * thrown straight through: a 403 (the credential was refused) and the admin API's 401
 * (no DA.live session the site accepts) both need the SC, and a second try changes nothing.
 */

jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn().mockResolvedValue(undefined) }));

import { sleep } from '@/core/utils/sleep';
import { plain } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { adminApi401 } from '@/features/eds/services/helix/helixAdminErrors';
import type { HelixCodePreview } from '@/features/eds/services/helix/helixCapabilities';
import { previewCodeRetryingOnce } from '@/features/eds/services/helix/previewCodeRetryingOnce';
import { DaLiveAuthError } from '@/features/eds/services/types';
import { createMockLogger } from '../../../../helpers/loggerFake';

const TARGET = { owner: 'skukla', repo: 'acme-bodea', path: '/config.json' };

function helixAnswering(...answers: Array<Error | undefined>): HelixCodePreview & {
    previewCode: jest.Mock;
} {
    const previewCode = jest.fn();
    for (const answer of answers) {
        if (answer) previewCode.mockRejectedValueOnce(answer);
        else previewCode.mockResolvedValueOnce(undefined);
    }
    return { previewCode };
}

beforeEach(() => jest.clearAllMocks());

describe('previewCodeRetryingOnce', () => {
    it('publishes once, with the arguments it was given, when Helix accepts', async () => {
        const helix = helixAnswering(undefined);

        await previewCodeRetryingOnce(helix, TARGET, createMockLogger());

        expect(helix.previewCode).toHaveBeenCalledTimes(1);
        expect(helix.previewCode).toHaveBeenCalledWith('skukla', 'acme-bodea', '/config.json');
        expect(sleep).not.toHaveBeenCalled();
    });

    it('waits the retry delay and publishes again after a failure', async () => {
        const helix = helixAnswering(new Error('Failed to preview code: 503'), undefined);

        await previewCodeRetryingOnce(helix, TARGET, createMockLogger());

        expect(helix.previewCode).toHaveBeenCalledTimes(2);
        expect(helix.previewCode).toHaveBeenNthCalledWith(
            2,
            'skukla',
            'acme-bodea',
            '/config.json'
        );
        expect(sleep).toHaveBeenCalledWith(TIMEOUTS.SITE_WRITE_RETRY_DELAY);
    });

    it('tries only once more, and throws the second failure', async () => {
        const helix = helixAnswering(new Error('first'), new Error('second'));

        await expect(previewCodeRetryingOnce(helix, TARGET, createMockLogger())).rejects.toThrow(
            'second'
        );
        expect(helix.previewCode).toHaveBeenCalledTimes(2);
    });

    it('throws a refused credential (403) at once', async () => {
        const refused = new DaLiveAuthError(
            plain('Access denied while trying to preview this code.')
        );
        const helix = helixAnswering(refused);

        await expect(previewCodeRetryingOnce(helix, TARGET, createMockLogger())).rejects.toBe(
            refused
        );
        expect(helix.previewCode).toHaveBeenCalledTimes(1);
        expect(sleep).not.toHaveBeenCalled();
    });

    it("throws the admin API's 401 at once", async () => {
        const helix = helixAnswering(adminApi401());

        await expect(previewCodeRetryingOnce(helix, TARGET, createMockLogger())).rejects.toThrow();
        expect(helix.previewCode).toHaveBeenCalledTimes(1);
    });
});
