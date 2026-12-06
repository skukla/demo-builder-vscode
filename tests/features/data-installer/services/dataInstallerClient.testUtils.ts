/**
 * Shared harness for the `dataInstallerClient` suite family: an injected `fetchImpl`, a stub
 * token provider, and the recorded fixtures. No `vscode` and no module mocks — the client takes
 * everything it needs as a dependency.
 */

import * as path from 'path';

import { DataInstallerClient } from '@/features/data-installer/services/dataInstallerClient';

const FIXTURES = path.join(__dirname, '../../../fixtures/data-installer');

/** A recorded response body from `tests/fixtures/data-installer`. */
export const load = (name: string): unknown => require(path.join(FIXTURES, name));

export const BASE = 'https://example-namespace.adobeioruntime.net/api/v1/web/data-installer-api';
export const TOKEN = 'a-very-secret-bearer-token-value';

/** A fetch stub that returns one JSON body with the given status. */
export function jsonFetch(body: unknown, status = 200, statusText = 'OK'): jest.Mock {
    return jest.fn().mockResolvedValue({
        ok: status >= 200 && status < 300,
        status,
        statusText,
        text: async () => JSON.stringify(body),
    });
}

/** A fetch stub whose SUCCESS body is not JSON at all. */
export function okTextFetch(text: string): jest.Mock {
    return jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => text,
    });
}

export function makeClient(fetchImpl: jest.Mock, extra: Record<string, unknown> = {}): DataInstallerClient {
    return new DataInstallerClient({
        baseUrl: BASE,
        getToken: async () => TOKEN,
        fetchImpl: fetchImpl as unknown as typeof fetch,
        ...extra,
    });
}

/** The (url, init) pair the client passed to fetch on its Nth call. */
export function callArgs(fetchImpl: jest.Mock, n = 0): { url: string; init: RequestInit } {
    const [url, init] = fetchImpl.mock.calls[n];
    return { url: String(url), init: (init ?? {}) as RequestInit };
}

export function headerOf(init: RequestInit, name: string): string | undefined {
    return (init.headers as Record<string, string> | undefined)?.[name];
}
