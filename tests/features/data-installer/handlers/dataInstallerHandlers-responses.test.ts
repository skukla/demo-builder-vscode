/**
 * What the Data Installer handlers answer, field by field: the setting a refusal offers to
 * open, the sentence each failure reads as, the rows a list keeps, and the "no access"
 * banner's dismissal. The other suites in this family check that each path is taken; these
 * pin what the SC and an agent are handed when it is.
 */

import {
    BASE,
    dataInstallerHandlers,
    LIBRARY,
    makeAccessContext,
    makeHeadlessContext,
    MockedClient,
    mockedEnsureAuth,
    resetDataInstallerHandlerMocks,
    resolveDataInstallerAccess,
    setupLibrary,
    setupSettings,
} from './dataInstallerHandlers.testUtils';
import { createMockAuthenticationService } from '../../../helpers/authenticationServiceFake';
import { createMockExtensionContext, createStatefulGlobalState } from '../../../helpers/extensionContextFake';
import { DataInstallerApiError } from '@/features/data-installer/services/dataInstallerErrors';
import { PlainError, plain } from '@/core/utils/plainText';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse } from '@/types/handlers';

beforeEach(() => {
    resetDataInstallerHandlerMocks();
});

/** The refusal an access check returned, or a failure naming what came back instead. */
async function refusalOf(access: ReturnType<typeof resolveDataInstallerAccess>) {
    const resolved = await access;
    if (resolved.ok) throw new Error('expected a refusal, got access');
    return resolved.response;
}

describe('a config refusal offers the setting that fixes it', () => {
    it("names the Data Installer's address when it is not set", async () => {
        setupSettings({ apiBaseUrl: '' });

        const response = await refusalOf(resolveDataInstallerAccess(makeAccessContext()));

        expect(response.setting).toBe('demoBuilder.dataInstaller.apiBaseUrl');
    });

    it('names the on/off switch, not the address, when the Data Installer is turned off', async () => {
        setupSettings({ enabled: false });

        const response = await refusalOf(resolveDataInstallerAccess(makeAccessContext()));

        expect(response.setting).toBe('demoBuilder.dataInstaller.enabled');
    });

    it("names the library's own address when the library's is unusable", async () => {
        setupLibrary('http://insecure.example.test');

        const response = await refusalOf(resolveDataInstallerAccess(makeHeadlessContext(), 'library'));

        expect(response.setting).toBe('demoBuilder.datapackStore.apiBaseUrl');
    });

    // The library is signed in to the same way, and its refusal must still be its own.
    it('says the sign-in is not in the org that runs the LIBRARY, and offers its address', async () => {
        setupLibrary('https://111111-store.example.test/api/v1/web/datapack-store');
        const context = makeHeadlessContext({
            authManager: createMockAuthenticationService(
                {
                    isAuthenticated: jest.fn().mockResolvedValue(true),
                    getTokenManager: jest.fn().mockReturnValue({
                        inspectToken: jest.fn().mockResolvedValue({ valid: true, expiresIn: 55, token: 'tok' }),
                    }),
                },
                {
                    cache: { getCachedOrganization: jest.fn().mockReturnValue(undefined) },
                    entities: {
                        orgReads: {
                            getOrganizationsSdkOnly: jest
                                .fn()
                                .mockResolvedValue([{ id: '999', code: 'OTHER@AdobeOrg', name: 'Somewhere Else' }]),
                        },
                    },
                },
            ),
        });

        const response = await refusalOf(resolveDataInstallerAccess(context, 'library'));

        expect(response).toStrictEqual({
            success: false,
            error:
                "Your Adobe sign-in isn't in the Adobe org that runs the datapack library (org 111111). " +
                'Sign in with an account in that org, or change its address in Settings.',
            code: ErrorCode.AUTH_FORBIDDEN,
            setting: 'demoBuilder.datapackStore.apiBaseUrl',
        });
    });
});

describe('a sign-in refusal says what to do', () => {
    const SIGN_IN_REQUIRED = 'Adobe sign-in is required.';

    it('with no sign-in at all', async () => {
        const response = await refusalOf(resolveDataInstallerAccess(makeAccessContext({ authManager: undefined })));

        expect(response).toStrictEqual({ success: false, error: SIGN_IN_REQUIRED, code: ErrorCode.AUTH_REQUIRED });
    });

    it('when the SC turns the sign-in prompt down', async () => {
        mockedEnsureAuth.mockResolvedValue({ authenticated: false });

        const response = await refusalOf(resolveDataInstallerAccess(makeAccessContext()));

        expect(response).toStrictEqual({ success: false, error: SIGN_IN_REQUIRED, code: ErrorCode.AUTH_REQUIRED });
    });

    it('prompts with a sentence that says what the sign-in is for', async () => {
        await resolveDataInstallerAccess(makeAccessContext());

        expect(mockedEnsureAuth).toHaveBeenCalledWith(
            expect.objectContaining({ warningMessage: 'Adobe sign-in required to browse Data Installer datapacks.' }),
        );
    });

    it('tells an agent which tools to use, without prompting anyone', async () => {
        const context = makeHeadlessContext();
        (context.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(false);

        const response = await refusalOf(resolveDataInstallerAccess(context));

        expect(response).toStrictEqual({
            success: false,
            error: SIGN_IN_REQUIRED,
            code: ErrorCode.AUTH_REQUIRED,
            needsAuth: 'adobe',
            agentDetail: 'Check get_auth_status, then sign_in(provider:"adobe") once the user agrees.',
        });
    });

    it('asks for a fresh sign-in when no token can be read', async () => {
        const context = makeAccessContext();
        (context.authManager!.getTokenManager() as unknown as { inspectToken: jest.Mock }).inspectToken.mockResolvedValue({
            valid: false,
            expiresIn: 0,
            token: undefined,
        });

        const response = await refusalOf(resolveDataInstallerAccess(context));

        expect(response).toStrictEqual({
            success: false,
            error: 'Could not read an Adobe IMS token. Sign in again.',
            code: ErrorCode.AUTH_REQUIRED,
        });
    });

    // A long import outlives its token: once it is gone the provider says so with an empty token.
    it('hands the client an empty token, not undefined, once the sign-in token is gone', async () => {
        const context = makeAccessContext();
        const inspect = (context.authManager!.getTokenManager() as unknown as { inspectToken: jest.Mock }).inspectToken;
        await resolveDataInstallerAccess(context);
        inspect.mockResolvedValue({ valid: false, expiresIn: 0, token: undefined });

        await expect(MockedClient.mock.calls[0][0].getToken()).resolves.toBe('');
    });
});

describe('a failed call answers in our words', () => {
    const boom = () => jest.fn().mockRejectedValue(new Error('boom'));
    it.each<[string, (context: HandlerContext) => Promise<HandlerResponse>, string]>([
        [
            'check-datapack-service',
            (context) => {
                MockedClient.prototype.checkHealth = boom();
                return dataInstallerHandlers['check-datapack-service'](context);
            },
            'Could not reach the Data Installer API.',
        ],
        [
            'get-datapack-detail',
            (context) => {
                MockedClient.prototype.getDatapackDetail = boom();
                return dataInstallerHandlers['get-datapack-detail'](context, { datapackName: 'p', version: 'main' });
            },
            'Could not load the datapack.',
        ],
        [
            'list-datapack-data-types',
            (context) => {
                MockedClient.prototype.getProcessorOrder = boom();
                return dataInstallerHandlers['list-datapack-data-types'](context, { operationMode: 'import' });
            },
            'Could not list data types.',
        ],
    ])('%s says what failed', async (_, ask, sentence) => {
        const res = await ask(makeAccessContext());

        expect(res).toStrictEqual({ success: false, error: sentence, code: ErrorCode.UNKNOWN, agentDetail: 'boom' });
    });

    it("get-datapack-activity keeps an empty page and says the service's part failed", async () => {
        MockedClient.prototype.getActivityLog = jest.fn().mockRejectedValue(new Error('boom'));

        const res = await dataInstallerHandlers['get-datapack-activity'](makeAccessContext(), {});

        expect(res).toMatchObject({ success: true, data: { items: [], serviceError: 'Could not load activity.' } });
    });

    it('still answers when the client rejects with nothing at all', async () => {
        MockedClient.prototype.checkHealth = jest.fn().mockRejectedValue(null);

        const res = await dataInstallerHandlers['check-datapack-service'](makeAccessContext());

        expect(res).toStrictEqual({ success: false, error: 'Could not reach the Data Installer API.', code: ErrorCode.UNKNOWN });
    });

    // A sentence of ours already IS the whole story: repeating it as agentDetail adds nothing.
    it("shows a thrown sentence of ours as it is, with no agentDetail repeating it", async () => {
        const sentence = plain('The datapack store answered with no catalog.');
        MockedClient.prototype.checkHealth = jest.fn().mockRejectedValue(new PlainError(sentence));

        const res = await dataInstallerHandlers['check-datapack-service'](makeAccessContext());

        expect(res).toStrictEqual({ success: false, error: sentence, code: ErrorCode.UNKNOWN });
    });
});

describe('find-datapacks', () => {
    /** One fake client per address, so each store answers its own `findDatapacks`. */
    function storesAnswer(library: unknown[], installer: unknown[] | Error = []): void {
        MockedClient.mockImplementation((deps: { baseUrl: string }) => {
            const rows = deps.baseUrl === LIBRARY ? library : installer;
            const findDatapacks = jest.fn(async () => {
                if (rows instanceof Error) throw rows;
                return { items: rows, count: rows.length };
            });
            return { findDatapacks } as unknown as InstanceType<typeof MockedClient>;
        });
    }

    afterEach(() => {
        MockedClient.mockReset();
    });

    it('lists one store without the packs nothing can install yet, counting only what it shows', async () => {
        setupLibrary(LIBRARY);
        const installable = { id: { name: 'bodea', version: 'v1' }, dataTypes: ['products'] };
        const acoOnly = { id: { name: 'aco-pack', version: 'v1' }, dataTypes: ['aco_products'] };
        storesAnswer([installable, acoOnly]);

        const res = await dataInstallerHandlers['find-datapacks'](makeHeadlessContext(), { store: 'library' });

        expect(res).toStrictEqual({ success: true, data: { items: [{ ...installable, store: 'library' }], count: 1 } });
    });

    // A colleague's shared pack sits behind the Community switch, like the Data Installer's scratch.
    it("shows a colleague's shared store pack only with includeCommunity", async () => {
        setupLibrary(LIBRARY, '');
        const colleagues = { id: { name: 'theirs', version: 'v1' }, dataTypes: ['products'], shared: true };
        storesAnswer([colleagues]);

        const curated = await dataInstallerHandlers['find-datapacks'](makeHeadlessContext(), {});
        const community = await dataInstallerHandlers['find-datapacks'](makeHeadlessContext(), { includeCommunity: true });

        expect((curated.data as { items: unknown[] }).items).toStrictEqual([]);
        expect((community.data as { items: unknown[] }).items).toEqual([{ ...colleagues, store: 'library' }]);
    });

    describe('the dismissed "no access" banner', () => {
        // The key is stored on the SC's machine: a dismissal an earlier version stored must still count.
        const STORED_KEY = 'demoBuilder.datapacks.noAccessNoticeDismissed';

        function contextDismissed() {
            const { globalState, store } = createStatefulGlobalState({ [STORED_KEY]: true });
            return { context: makeHeadlessContext({ context: createMockExtensionContext({ globalState }) }), store };
        }

        it('honours a dismissal stored under its key', async () => {
            setupLibrary(LIBRARY);
            storesAnswer([], new DataInstallerApiError('Not in the product profile.', 403, 'datapacks'));

            const res = await dataInstallerHandlers['find-datapacks'](contextDismissed().context, {});

            expect(res).toMatchObject({ data: { installerMissing: 'no-access', noAccessDismissed: true } });
        });

        it.each([
            ['switched off by the SC', { includeInstaller: false }, []],
            ['not answering', {}, new Error('down')],
        ] as const)('stays dismissed while the Data Installer is %s', async (_, payload, installer) => {
            setupLibrary(LIBRARY);
            storesAnswer([], installer as unknown[] | Error);
            const { context, store } = contextDismissed();

            await dataInstallerHandlers['find-datapacks'](context, payload);

            expect(store.get(STORED_KEY)).toBe(true);
        });
    });
});

// Step 09: a pack's settings layer lives in the library, whichever store holds the pack.
describe('get-datapack-detail finds the settings layer in the library', () => {
    afterEach(() => {
        MockedClient.mockReset();
    });

    it('asks the library address for the layer of a Data Installer pack', async () => {
        setupLibrary(LIBRARY);
        const layerRow = { id: { name: 'bodea-settings', version: '2' }, displayName: 'Bodea settings', shared: false, dataTypes: ['store_config'], art: {}, mine: true };
        MockedClient.mockImplementation((deps: { baseUrl: string }) => {
            const isLibrary = deps.baseUrl === LIBRARY;
            return {
                getDatapackDetail: jest.fn(async () => ({ id: { name: 'bodea', version: 'main' }, dataTypes: [] })),
                findDatapacks: jest.fn(async () => ({ items: isLibrary ? [layerRow] : [], count: isLibrary ? 1 : 0 })),
                getDataItem: jest.fn(async () => ({ dataType: 'store_config', records: [{ path: 'a/b', value: '1' }] })),
            } as unknown as InstanceType<typeof MockedClient>;
        });

        const res = await dataInstallerHandlers['get-datapack-detail'](makeHeadlessContext(), { datapackName: 'bodea', version: 'main' });

        expect(MockedClient.mock.calls.map(([deps]) => deps.baseUrl)).toEqual([BASE, LIBRARY]);
        expect(res).toMatchObject({ data: { settingsLayer: { id: { name: 'bodea-settings', version: '2' }, settings: [{ path: 'a/b', value: '1' }] } } });
    });
});
