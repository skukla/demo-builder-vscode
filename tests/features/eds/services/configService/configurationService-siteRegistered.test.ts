/**
 * `ConfigurationService.readSiteRegistered` — the re-read that confirms a site's
 * registration is gone after a delete (EDS-73).
 *
 * Its job is to keep "gone" apart from "could not tell": only a 404 says the record
 * is absent. A refusal, a server error or a failed request must never read as gone,
 * or a delete would report a record removed that is still there.
 */

import {
    ConfigurationService,
    MOCK_IMS_TOKEN,
    mockLogger,
    mockTokenProvider,
    spyOnFetch,
} from './configurationService.testUtils';

const CONFIG_URL = 'https://admin.hlx.page/config/test-user/sites/my-site.json';

describe('ConfigurationService.readSiteRegistered', () => {
    let service: ConfigurationService;
    let fetchSpy: jest.SpyInstance;

    const respondWith = (status: number) =>
        fetchSpy.mockResolvedValueOnce(new Response('{}', { status }));
    const read = () => service.readSiteRegistered('test-user', 'my-site');

    beforeEach(() => {
        jest.clearAllMocks();
        mockTokenProvider.getAccessToken.mockResolvedValue(MOCK_IMS_TOKEN);
        service = new ConfigurationService(mockTokenProvider, mockLogger);
        fetchSpy = spyOnFetch();
    });

    afterEach(() => {
        fetchSpy.mockRestore();
    });

    it('GETs the site config by its address, with the IMS bearer token', async () => {
        respondWith(404);

        await read();

        expect(fetchSpy).toHaveBeenCalledWith(CONFIG_URL, {
            method: 'GET',
            headers: { Authorization: `Bearer ${MOCK_IMS_TOKEN}` },
            signal: expect.any(AbortSignal),
        });
    });

    it('says the site is not registered when the service answers 404', async () => {
        respondWith(404);

        await expect(read()).resolves.toBe(false);
    });

    it('says the site is registered when the service returns it', async () => {
        respondWith(200);

        await expect(read()).resolves.toBe(true);
    });

    it.each([401, 403, 500])('cannot tell on a %i', async (status) => {
        respondWith(status);

        await expect(read()).resolves.toBeUndefined();
    });

    it('cannot tell when the request itself fails', async () => {
        fetchSpy.mockRejectedValueOnce(new Error('network down'));

        await expect(read()).resolves.toBeUndefined();
    });
});
