/**
 * Unit Tests: the live-CDN check for config.json, and the sentence it gives an agent.
 *
 * Moved verbatim from `configSyncService.test.ts` with the code they test (2026-12-14).
 */

// Delays in this path are real wall-clock waits on the node project's real timers.
// Mocking the shared sleep keeps the orchestration under test and drops the waiting.
// Assertions here pin the SEQUENCE of attempts, never elapsed duration.
jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn().mockResolvedValue(undefined) }));

import {
    verifyConfigOnCdn,
    describeCdnPropagation,
    CDN_VERIFY_BUDGET_SECONDS,
} from '@/features/eds/services/configCdnCheck';
import { sleep } from '@/core/utils/sleep';
import { createMockLogger } from '../../../helpers/loggerFake';

const mockFetch = jest.fn();
global.fetch = mockFetch;

/**
 * verifyConfigOnCdn — the retry loop the sync path leans on.
 *
 * Every wait here goes through the mocked `sleep`, so the loop's SHAPE is
 * observable without any elapsed time: which cadence it slept at, and how many
 * times. That is what these assert — never a duration.
 */
describe('verifyConfigOnCdn', () => {
    /** Between attempts. Mirrors CDN_VERIFY_INTERVAL, which is module-private. */
    const BETWEEN_ATTEMPTS_MS = 2000;
    /** The extra settle after an early success — CDN_VERIFY_INTERVAL * 2. */
    const EDGE_SETTLE_MS = 4000;
    /** Mirrors CDN_VERIFY_ATTEMPTS. */
    const ATTEMPTS = 10;

    const sleepMock = sleep as jest.Mock;
    let logger: ReturnType<typeof createMockLogger>;

    /** A CDN answer carrying a config with the field the check looks for. */
    function servedConfig(ok = true) {
        return {
            ok,
            status: ok ? 200 : 404,
            text: jest
                .fn()
                .mockResolvedValue(
                    JSON.stringify({ public: { default: { 'commerce-endpoint': 'https://x/gql' } } })
                ),
        };
    }

    beforeEach(() => {
        jest.clearAllMocks();
        logger = createMockLogger();
    });

    it('requests the config over a signal that can abort the fetch', async () => {
        mockFetch.mockResolvedValue(servedConfig());

        await verifyConfigOnCdn('test-owner', 'test-repo', logger);

        expect(mockFetch).toHaveBeenCalledWith(
            'https://main--test-repo--test-owner.aem.live/config.json',
            expect.objectContaining({ signal: expect.anything() })
        );
    });

    it('settles for a further interval when the first attempt already succeeds', async () => {
        // An edge that answers immediately is the one most likely to be a single
        // fast node ahead of the rest, so the check waits again before believing it.
        mockFetch.mockResolvedValue(servedConfig());

        await expect(verifyConfigOnCdn('o', 'r', logger)).resolves.toBe(true);

        expect(mockFetch).toHaveBeenCalledTimes(1);
        expect(sleepMock).toHaveBeenCalledWith(EDGE_SETTLE_MS);
    });

    it('does not settle again once the third attempt is the one that succeeds', async () => {
        mockFetch
            .mockResolvedValueOnce({ ok: false, status: 503 })
            .mockResolvedValueOnce({ ok: false, status: 503 })
            .mockResolvedValue(servedConfig());

        await expect(verifyConfigOnCdn('o', 'r', logger)).resolves.toBe(true);

        expect(mockFetch).toHaveBeenCalledTimes(3);
        expect(sleepMock).not.toHaveBeenCalledWith(EDGE_SETTLE_MS);
    });

    it('does not accept a body served under a non-OK status', async () => {
        // A 404 page can still parse as the config we want if the edge is
        // serving an error document; the status is what says it is not live.
        mockFetch.mockResolvedValue(servedConfig(false));

        await expect(verifyConfigOnCdn('o', 'r', logger)).resolves.toBe(false);

        expect(mockFetch).toHaveBeenCalledTimes(ATTEMPTS);
    });

    it('does not accept a config that lacks the commerce endpoint', async () => {
        mockFetch.mockResolvedValue({
            ok: true,
            status: 200,
            text: jest.fn().mockResolvedValue(JSON.stringify({ public: { default: {} } })),
        });

        await expect(verifyConfigOnCdn('o', 'r', logger)).resolves.toBe(false);

        expect(mockFetch).toHaveBeenCalledTimes(ATTEMPTS);
    });

    it('waits between attempts but not after the last one', async () => {
        mockFetch.mockRejectedValue(new Error('network down'));

        await expect(verifyConfigOnCdn('o', 'r', logger)).resolves.toBe(false);

        expect(mockFetch).toHaveBeenCalledTimes(ATTEMPTS);
        const waits = sleepMock.mock.calls.filter(([ms]) => ms === BETWEEN_ATTEMPTS_MS);
        expect(waits).toHaveLength(ATTEMPTS - 1);
    });

    it('still accepts a config that only arrives on the final attempt', async () => {
        for (let i = 1; i < ATTEMPTS; i++) mockFetch.mockRejectedValueOnce(new Error('not yet'));
        mockFetch.mockResolvedValue(servedConfig());

        await expect(verifyConfigOnCdn('o', 'r', logger)).resolves.toBe(true);

        expect(mockFetch).toHaveBeenCalledTimes(ATTEMPTS);
    });
});

/**
 * The publish path has always known whether the CDN was serving the new copy;
 * the answer died in the debug log. An agent that published, looked at the site,
 * saw the old page and had nothing to weigh that against concluded its commits
 * were being discarded and filed a bug for a defect that did not exist.
 */
describe('describeCdnPropagation', () => {
    it('says the site is serving this publish when the CDN confirmed it', () => {
        expect(describeCdnPropagation({ cdnVerified: true })).toMatch(/serving this publish/i);
    });

    it('calls an unconfirmed publish propagation delay, not lost work', () => {
        const message = describeCdnPropagation({ cdnVerified: false });

        expect(message).toMatch(/not\s+lost work/i);
        expect(message).toMatch(/git log/i);
    });

    it('quotes the real polling budget rather than a number typed by hand', () => {
        // Guards the one detail this message can get wrong in a way nobody
        // notices: claiming we waited a length of time we did not.
        expect(describeCdnPropagation({ cdnVerified: false })).toContain(
            `~${CDN_VERIFY_BUDGET_SECONDS}s`
        );
        expect(CDN_VERIFY_BUDGET_SECONDS).toBe(20);
    });

    it('does not call a FAILED publish propagation delay', () => {
        // Waiting fixes a slow edge. It does not fix a publish that never
        // happened, and saying so would send the caller off to wait forever.
        const message = describeCdnPropagation({ cdnVerified: false, cdnError: 'Helix 503' });

        expect(message).toContain('Helix 503');
        expect(message).toMatch(/not propagation delay/i);
    });
});
