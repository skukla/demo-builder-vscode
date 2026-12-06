/**
 * Tests for the last-known-good (LKG) SHA reader.
 *
 * Per ADR-006 D2 the patches repo (`eds-demo-patches`) hosts a plain-text
 * `last-known-good` file at its root holding ONLY the verified canonical
 * SHA (Chromium LKGR / Nix `git-revision` convention). The reader fetches
 * this file, trims whitespace, validates a 40-hex SHA shape, and returns
 * undefined for any failure mode (so the caller can fall back to canonical
 * HEAD per D1 proceed-and-warn).
 */

import { _clearExternalPatchCacheForTests } from '@/features/eds/services/patches/externalPatchFetcher';
import { readLatestPatchesRelease, readLkgSha, readPatchesRelease } from '@/features/eds/services/patches/lkgReader';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../../../helpers/loggerFake';

const mockLogger: Logger = createMockLogger();

const originalFetch = global.fetch;

beforeEach(() => {
    jest.clearAllMocks();
    _clearExternalPatchCacheForTests();
    global.fetch = jest.fn();
});

afterEach(() => {
    global.fetch = originalFetch;
});

const SOURCE = { owner: 'patch-owner', repo: 'patches' };
const VALID_SHA = 'a1b2c3d4e5f6789012345678901234567890abcd';

// ==========================================================================
// Happy path
// ==========================================================================

describe('readLkgSha — happy path', () => {
    it('returns the SHA for an OK response with a valid 40-hex body', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(VALID_SHA),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBe(VALID_SHA);
    });

    it('trims surrounding whitespace + trailing newline (Chromium LKGR convention)', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(`  ${VALID_SHA}\n`),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBe(VALID_SHA);
    });

    it('fetches from raw.githubusercontent.com at the patches-repo root (not in any subdir)', async () => {
        const fetchMock = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(VALID_SHA),
        });
        global.fetch = fetchMock;

        await readLkgSha(SOURCE, mockLogger);

        // The shared release-ref lookup precedes the content fetch; select the raw call.
        const calledUrl = fetchMock.mock.calls
            .map((c) => String(c[0]))
            .find((u) => u.includes('raw.githubusercontent'));
        expect(calledUrl).toBe('https://raw.githubusercontent.com/patch-owner/patches/main/last-known-good');
    });

    it('honors lkgFile when set — for multi-canonical patches repos (e.g., b2b)', async () => {
        const fetchMock = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(VALID_SHA),
        });
        global.fetch = fetchMock;

        await readLkgSha(
            { owner: 'patch-owner', repo: 'patches', lkgFile: 'b2b/last-known-good' },
            mockLogger,
        );

        const calledUrl = fetchMock.mock.calls
            .map((c) => String(c[0]))
            .find((u) => u.includes('raw.githubusercontent'));
        expect(calledUrl).toBe('https://raw.githubusercontent.com/patch-owner/patches/main/b2b/last-known-good');
    });

    it('bounds the content fetch with an abort signal — a hung raw.githubusercontent stalls setup otherwise', async () => {
        const fetchMock = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(VALID_SHA),
        });
        global.fetch = fetchMock;

        await readLkgSha(SOURCE, mockLogger);

        const rawCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('raw.githubusercontent'));
        expect(rawCall).toBeDefined();
        expect(rawCall![1]).toEqual(expect.objectContaining({ signal: expect.any(AbortSignal) }));
    });
});

// ==========================================================================
// Failure modes (per D1: proceed-and-warn, caller falls back to canonical HEAD)
// ==========================================================================

describe('readLkgSha — failure modes', () => {
    it('returns undefined on HTTP error and warns', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: false,
            status: 404,
            statusText: 'Not Found',
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
        expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('404'));
    });

    it('returns undefined on network error and warns', async () => {
        global.fetch = jest.fn().mockRejectedValue(new Error('Network unreachable'));

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
        expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('Network unreachable'));
    });

    it('returns undefined and warns when body is not a 40-hex SHA (rejects "main")', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve('main'),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
        expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('Invalid'));
    });

    it('rejects a body that STARTS with a valid SHA but carries trailing content', async () => {
        // The shape check is anchored at both ends. Without the end anchor a body like
        // `<sha>deadbeef` — a concatenation, or a file with a second value appended —
        // would be accepted and handed to the caller as a ref that does not exist.
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(`${VALID_SHA}deadbeef`),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
    });

    it('rejects a body that ENDS with a valid SHA but carries leading content', async () => {
        // Without the start anchor, `ref: <sha>` would be accepted whole — the caller
        // would then check out a ref whose name contains a prefix that is not part of it.
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(`ref: ${VALID_SHA}`),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
    });

    it('returns undefined for a short SHA (e.g., 7-char abbreviation)', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve('a1b2c3d'),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
    });

    it('returns undefined for a SHA with non-hex characters', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'),  // 40 chars, not hex
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
    });

    it('returns undefined for an empty body', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(''),
        });

        const sha = await readLkgSha(SOURCE, mockLogger);
        expect(sha).toBeUndefined();
    });

    it('does not log the entire malformed body when it is huge (caps to ~80 chars)', async () => {
        const huge = 'x'.repeat(10000);
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(huge),
        });

        await readLkgSha(SOURCE, mockLogger);

        const warnCalls = (mockLogger.warn as jest.Mock).mock.calls.map(c => c[0] as string);
        const malformedWarn = warnCalls.find(c => c.includes('Invalid'));
        expect(malformedWarn).toBeDefined();
        // The warn line itself should not be 10000 chars
        expect(malformedWarn!.length).toBeLessThan(300);
    });
});

// ==========================================================================
// Ref consistency with the ledger fetch
// ==========================================================================

describe('readLkgSha — release-ref consistency', () => {
    // The ledger fetch pins to the latest published release (see
    // externalPatchFetcher). The LKG fetch hardcoded `main`, so the day the
    // first release was cut, ledgers would freeze at the tag while the LKG
    // pointer kept advancing — release-day patches applied to today's
    // canonical, with preconditions the daily gate never verified together.
    // Both fetches must resolve THROUGH THE SAME ref.
    it('fetches the LKG file at the resolved release tag when one exists', async () => {
        global.fetch = jest.fn().mockImplementation((url: string) => {
            if (String(url).includes('api.github.com')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ tag_name: 'v1.2.3' }),
                });
            }
            return Promise.resolve({ ok: true, text: () => Promise.resolve(VALID_SHA) });
        });

        const sha = await readLkgSha(SOURCE, mockLogger);

        expect(sha).toBe(VALID_SHA);
        const rawUrls = (global.fetch as jest.Mock).mock.calls
            .map((c) => String(c[0]))
            .filter((u) => u.includes('raw.githubusercontent'));
        expect(rawUrls).toEqual([
            'https://raw.githubusercontent.com/patch-owner/patches/v1.2.3/last-known-good',
        ]);
    });

    // A push to a repository the builder owns reaches nobody until it is released, so a failed
    // lookup is "cannot tell", never an unreleased pointer from main.
    it('never reads main of a repository the builder owns', async () => {
        global.fetch = jest.fn().mockImplementation((url: string) => {
            if (String(url).includes('api.github.com')) {
                return Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({}) });
            }
            if (String(url).startsWith('https://github.com/')) {
                return Promise.resolve({ status: 200, headers: { get: () => null } });
            }
            return Promise.resolve({ ok: true, text: () => Promise.resolve(VALID_SHA) });
        });

        const sha = await readLkgSha({ owner: 'skukla', repo: 'eds-demo-patches' }, mockLogger);

        expect(sha).toBeUndefined();
        const rawUrls = (global.fetch as jest.Mock).mock.calls
            .map((c) => String(c[0]))
            .filter((u) => u.includes('raw.githubusercontent'));
        expect(rawUrls).toStrictEqual([]);
    });

    it('falls back to main when no release exists (matching the ledger fetch)', async () => {
        global.fetch = jest.fn().mockImplementation((url: string) => {
            if (String(url).includes('api.github.com')) {
                return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
            }
            return Promise.resolve({ ok: true, text: () => Promise.resolve(VALID_SHA) });
        });

        const sha = await readLkgSha(SOURCE, mockLogger);

        expect(sha).toBe(VALID_SHA);
        const rawUrls = (global.fetch as jest.Mock).mock.calls
            .map((c) => String(c[0]))
            .filter((u) => u.includes('raw.githubusercontent'));
        expect(rawUrls).toEqual([
            'https://raw.githubusercontent.com/patch-owner/patches/main/last-known-good',
        ]);
    });
});

// ==========================================================================
// Which release a storefront is built from (readPatchesRelease / readLatestPatchesRelease)
// ==========================================================================

/** GitHub's newest-release API answers with `tag`, or with a 404 when there is none. */
function releasesAnswer(tag: string | undefined): jest.Mock {
    return jest.fn().mockImplementation((url: string) => {
        if (String(url).includes('api.github.com')) {
            return Promise.resolve(
                tag
                    ? { ok: true, status: 200, json: () => Promise.resolve({ tag_name: tag }) }
                    : { ok: false, status: 404, json: () => Promise.resolve({}) },
            );
        }
        return Promise.reject(new Error(`unexpected fetch ${String(url)}`));
    });
}

describe('readPatchesRelease', () => {
    it('names the release the session reads patches from', async () => {
        global.fetch = releasesAnswer('v1.2.3');

        expect(await readPatchesRelease(SOURCE, mockLogger)).toBe('v1.2.3');
    });

    // Someone else's repository with no releases is read at main: that is no release to name.
    it('names no release when the repository has none and patches come from main', async () => {
        global.fetch = releasesAnswer(undefined);

        expect(await readPatchesRelease(SOURCE, mockLogger)).toBeUndefined();
    });

    it('names no release, and does not throw, when the release of a repository the builder owns cannot be read', async () => {
        global.fetch = jest.fn().mockImplementation((url: string) => {
            if (String(url).includes('api.github.com')) {
                return Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({}) });
            }
            return Promise.resolve({ status: 200, headers: { get: () => null } });
        });

        await expect(readPatchesRelease({ owner: 'skukla', repo: 'eds-demo-patches' }, mockLogger)).resolves.toBeUndefined();
    });
});

describe('readLatestPatchesRelease', () => {
    // A window left open must hear of a release cut after it first asked.
    it("asks GitHub again rather than repeating the session's answer", async () => {
        global.fetch = releasesAnswer('v1.0.0');
        await readPatchesRelease(SOURCE, mockLogger);
        global.fetch = releasesAnswer('v1.1.0');

        const sessionAnswer = await readPatchesRelease(SOURCE, mockLogger);
        const latest = await readLatestPatchesRelease(SOURCE, mockLogger);

        expect(sessionAnswer).toBe('v1.0.0');
        expect(latest).toBe('v1.1.0');
    });
});
