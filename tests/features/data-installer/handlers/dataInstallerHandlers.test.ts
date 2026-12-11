/**
 * Tests for the Data Installer handler map and its access guard.
 *
 * The guard is the load-bearing part. `ensureAdobeIOAuth` pops a VS Code warning
 * notification, which is correct from a webview and wrong from an MCP tool — a
 * modal on the user's window that blocks the agent until someone clicks it. So the
 * guard branches on `context.panel`, and the headless branch is asserted never to
 * call it.
 *
 * The datapack library's half lives in `dataInstallerHandlers-library.test.ts`;
 * both take their mocks and harness from `dataInstallerHandlers.testUtils.ts`.
 */

import {
    dataInstallerHandlers,
    makeHeadlessContext,
    makeAccessContext,
    MockedClient,
    mockedEnsureAuth,
    resetDataInstallerHandlerMocks,
    resolveDataInstallerAccess,
    setupSettings,
} from './dataInstallerHandlers.testUtils';
import { createMockAuthenticationService } from '../../../helpers/authenticationServiceFake';
import { DataInstallerApiError } from '@/features/data-installer/services/dataInstallerErrors';
import type { AdobeOrg } from '@/features/authentication/services/types';
import type { ActivityEntry, InstalledDatapack, Page } from '@/features/data-installer/types';
import { ErrorCode } from '@/types/errorCodes';

describe('dataInstallerHandlers', () => {
    beforeEach(() => {
        resetDataInstallerHandlerMocks();
    });

    describe('the map', () => {
        const EXPECTED: Array<keyof typeof dataInstallerHandlers> = [
            'check-datapack-service',
            'find-datapacks',
            'get-datapack-detail',
            'list-datapack-data-types',
            'list-installed-datapacks',
            'get-datapack-activity',
            // The Datapacks screen's "no access" banner, closed and remembered (2026-11-03).
            'dismiss-datapack-no-access',
        ];

        it('registers exactly the six Stage 1 message types and the banner dismissal', () => {
            // Count pin. An unregistered type is SILENCE, not an error — the
            // webview request hangs to timeout — so the set is asserted exactly.
            expect(Object.keys(dataInstallerHandlers).sort()).toEqual([...EXPECTED].sort());
        });

        it('maps every type to a function', () => {
            for (const type of EXPECTED) {
                expect(typeof dataInstallerHandlers[type]).toBe('function');
            }
        });

        it('uses kebab-case with no colon, matching the house convention', () => {
            for (const type of Object.keys(dataInstallerHandlers)) {
                expect(type).not.toContain(':');
                expect(type).toMatch(/^[a-z][a-z-]*$/);
            }
        });
    });

    describe('resolveDataInstallerAccess', () => {
        it('returns a client when settings and auth are in order', async () => {
            const access = await resolveDataInstallerAccess(makeAccessContext());
            expect(access.ok).toBe(true);
        });

        it('refuses when no base URL is set, without constructing a client', async () => {
            setupSettings({ apiBaseUrl: '' });
            const access = await resolveDataInstallerAccess(makeAccessContext());
            expect(access.ok).toBe(false);
            expect(access.ok === false && access.response.code).toBe(ErrorCode.INVALID_OPERATION);
            expect(MockedClient).not.toHaveBeenCalled();
        });

        it('refuses when the base URL is unusable, without constructing a client', async () => {
            setupSettings({ apiBaseUrl: 'not a url' });
            const access = await resolveDataInstallerAccess(makeAccessContext());
            expect(access.ok).toBe(false);
            expect(MockedClient).not.toHaveBeenCalled();
        });

        /**
         * A colleague's 864-line debug log carried ZERO `[Data Installer]` lines
         * while the catalog failed on every surface, because the two config
         * refusals returned in silence. The log is the support artifact; a
         * feature that fails without a trace costs a round trip to the user's
         * settings every single time.
         */
        describe('every config refusal leaves a trace and says how to fix it', () => {
            /**
             * Off and never set up are the SC's choice, and one opened screen asks
             * several times: a warning there buried the real ones (DI-23).
             */
            it.each<[string, Parameters<typeof setupSettings>[0], string]>([
                ['never set up', { apiBaseUrl: '' }, 'apiBaseUrl'],
                ['turned off', { enabled: false }, 'demoBuilder.dataInstaller.enabled'],
            ])('logs a Data Installer %s at debug, not as a warning', async (_, settings, words) => {
                setupSettings(settings);
                const context = makeAccessContext();

                const access = await resolveDataInstallerAccess(context);

                expect(access.ok).toBe(false);
                expect(context.logger.warn).not.toHaveBeenCalled();
                const logged = JSON.stringify((context.logger.debug as jest.Mock).mock.calls);
                expect(logged).toContain(words);
            });

            it('logs the unusable base URL by name', async () => {
                setupSettings({ apiBaseUrl: 'not a url' });
                const context = makeAccessContext();

                await resolveDataInstallerAccess(context);

                const logged = JSON.stringify((context.logger.warn as jest.Mock).mock.calls);
                expect(logged).toContain('apiBaseUrl');
            });

            /**
             * The code is the discriminator `renderDataInstallerFailure` reads to
             * offer "Open Settings" instead of a Retry that cannot help, so both
             * config refusals must carry it.
             */
            it('codes both config refusals so the UI can offer the settings fix', async () => {
                setupSettings({ apiBaseUrl: '' });
                const unset = await resolveDataInstallerAccess(makeAccessContext());
                setupSettings({ apiBaseUrl: 'not a url' });
                const unusable = await resolveDataInstallerAccess(makeAccessContext());

                expect(unset.ok === false && unset.response.code).toBe(ErrorCode.INVALID_OPERATION);
                expect(unusable.ok === false && unusable.response.code).toBe(ErrorCode.INVALID_OPERATION);
            });
        });

        it('logs a URL fingerprint and never the rejected value', async () => {
            const secret = 'http://host.example.invalid/p?token=super-secret';
            setupSettings({ apiBaseUrl: secret });
            const context = makeAccessContext();
            await resolveDataInstallerAccess(context);
            const logged = JSON.stringify((context.logger.warn as jest.Mock).mock.calls);
            expect(logged).not.toContain('super-secret');
            expect(logged).toContain('host.example.invalid');
        });

        /**
         * The two config refusals are the same CODE and a different remedy, so
         * the sentence is the only thing that tells them apart. "Set it" and
         * "the one you set is wrong" send the user to different places.
         */
        it('tells an UNSET base URL apart from an unusable one, in what the user reads', async () => {
            setupSettings({ apiBaseUrl: '' });
            const unset = await resolveDataInstallerAccess(makeAccessContext());
            setupSettings({ apiBaseUrl: 'not a url' });
            const unusable = await resolveDataInstallerAccess(makeAccessContext());

            expect(unset.ok === false && unset.response.error).toContain('No Data Installer address is set');
            expect(unusable.ok === false && unusable.response.error).toContain('not usable');
        });

        it('refuses without an auth manager, before prompting anybody', async () => {
            const access = await resolveDataInstallerAccess(
                makeAccessContext({ authManager: undefined }),
            );

            expect(access.ok).toBe(false);
            expect(access.ok === false && access.response.code).toBe(ErrorCode.AUTH_REQUIRED);
            expect(mockedEnsureAuth).not.toHaveBeenCalled();
        });

        it('hands the sign-in guard THIS context’s auth manager and logger', async () => {
            // Not a global one: the guard prompts for, and logs against, whatever
            // it is handed, so passing the wrong object prompts the wrong session.
            const context = makeAccessContext();

            await resolveDataInstallerAccess(context);

            expect(mockedEnsureAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    authManager: context.authManager,
                    logger: context.logger,
                }),
            );
        });

        it('reports AUTH_REQUIRED when sign-in fails', async () => {
            mockedEnsureAuth.mockResolvedValue({ authenticated: false });
            const access = await resolveDataInstallerAccess(makeAccessContext());
            expect(access.ok === false && access.response.code).toBe(ErrorCode.AUTH_REQUIRED);
        });

        /**
         * The service's org is the number its address starts with (App Builder names every
         * address `<org number>-<project>`), and its gateway refuses a request that does not
         * name that org. beta.150 sent the CACHED org, which is empty after a reload and after
         * a fresh sign-in, so the request named none (2026-10-27). Checked live the same day:
         * `285361` from the Stage address, matched in the sign-in's own org list, gave the code
         * Stage accepted, and 42 datapacks. Shipped in beta.151.
         */
        describe('the org the requests name', () => {
            const STAGE = 'https://285361-dsc-stage.adobeioruntime.net/api/v1/web/data-installer-api';
            const DEMO_SYSTEM = { id: '285361', code: 'DEMO@AdobeOrg', name: 'Adobe Demo System' };
            const OTHER = { id: '999', code: 'OTHER@AdobeOrg', name: 'Somewhere Else' };

            function signedInto(orgs: AdobeOrg[] | Error | Array<AdobeOrg[] | undefined>, cached?: AdobeOrg) {
                setupSettings({ apiBaseUrl: STAGE });
                const context = makeAccessContext({
                    authManager: createMockAuthenticationService(
                        {
                            isAuthenticated: jest.fn().mockResolvedValue(true),
                            getTokenManager: jest.fn().mockReturnValue({
                                inspectToken: jest.fn().mockResolvedValue({ valid: true, expiresIn: 55, token: 'tok' }),
                            }),
                        },
                        {
                            cache: { getCachedOrganization: jest.fn().mockReturnValue(cached) },
                            entities: {
                                orgReads: {
                                    getOrganizationsSdkOnly: listing(orgs),
                                },
                            },
                        },
                    ),
                });
                return context;
            }

            /** One answer for every call, or (a list of answers) one per call, in order. */
            function listing(orgs: AdobeOrg[] | Error | Array<AdobeOrg[] | undefined>): jest.Mock {
                if (orgs instanceof Error) return jest.fn().mockRejectedValue(orgs);
                const perCall = orgs.length > 0 && orgs.every((entry) => entry === undefined || Array.isArray(entry));
                if (!perCall) return jest.fn().mockResolvedValue(orgs);
                const mock = jest.fn();
                for (const answer of orgs) mock.mockResolvedValueOnce(answer);
                return mock;
            }

            it("names the org the service's address belongs to, found in the sign-in's orgs", async () => {
                const access = await resolveDataInstallerAccess(signedInto([OTHER, DEMO_SYSTEM], OTHER));

                expect(access.ok && access.orgCode).toBe('DEMO@AdobeOrg');
                expect(MockedClient).toHaveBeenLastCalledWith(expect.objectContaining({ orgCode: 'DEMO@AdobeOrg' }));
            });

            it("says so when the sign-in is not in the service's org", async () => {
                const access = await resolveDataInstallerAccess(signedInto([OTHER]));

                expect(access.ok).toBe(false);
                expect(!access.ok && access.response.code).toBe(ErrorCode.AUTH_FORBIDDEN);
                expect(!access.ok && access.response.error).toBe(
                    "Your Adobe sign-in isn't in the Adobe org that runs the Data Installer (org 285361). " +
                        'Sign in with an account in that org, or change its address in Settings.',
                );
                expect(!access.ok && access.response.setting).toBe('demoBuilder.dataInstaller.apiBaseUrl');
            });

            /**
             * Release test 1.4 (2026-11-16): after the Adobe CLI signed in again on its own, the
             * Console client still held the old sign-in, Adobe refused the org list, and the request
             * went without an org: the store answered "missing x-gw-ims-org-id header".
             */
            it('starts the Console client again and asks once more when Adobe does not list the orgs', async () => {
                const context = signedInto([undefined, [DEMO_SYSTEM]]);

                const access = await resolveDataInstallerAccess(context);

                expect(context.authManager!.getSdkClient().clear).toHaveBeenCalledTimes(1);
                expect(access.ok && access.orgCode).toBe('DEMO@AdobeOrg');
            });

            it('never sends a request without the org when Adobe still cannot list the orgs', async () => {
                MockedClient.mockClear();

                const access = await resolveDataInstallerAccess(signedInto(new Error('401')));

                expect(access.ok).toBe(false);
                expect(!access.ok && access.response.code).toBe(ErrorCode.AUTH_FORBIDDEN);
                expect(!access.ok && access.response.error).toBe(
                    "Adobe didn't confirm your sign-in, so the request wasn't sent. Sign in to Adobe again, then retry.",
                );
                expect(MockedClient).not.toHaveBeenCalled();
            });
        });

        it('reports AUTH_REQUIRED when the token is missing after sign-in', async () => {
            const context = makeAccessContext();
            (
                context.authManager!.getTokenManager() as unknown as { inspectToken: jest.Mock }
            ).inspectToken.mockResolvedValue({ valid: false, expiresIn: 0, token: undefined });
            const access = await resolveDataInstallerAccess(context);
            expect(access.ok === false && access.response.code).toBe(ErrorCode.AUTH_REQUIRED);
        });

        describe('the headless branch', () => {
            it('NEVER calls ensureAdobeIOAuth when there is no panel', async () => {
                // It would pop a modal on the user's window from an agent tool.
                const access = await resolveDataInstallerAccess(makeHeadlessContext());
                expect(mockedEnsureAuth).not.toHaveBeenCalled();
                // An already-signed-in agent still gets a client: the headless
                // branch REPORTS, and reporting a refusal to someone who is
                // signed in would be a refusal nobody can act on.
                expect(access.ok).toBe(true);
            });

            it('still calls it when a panel IS present', async () => {
                await resolveDataInstallerAccess(makeAccessContext());
                expect(mockedEnsureAuth).toHaveBeenCalledTimes(1);
            });

            it('reports AUTH_REQUIRED with a needsAuth handoff when not signed in', async () => {
                const context = makeHeadlessContext();
                (context.authManager!.isAuthenticated as jest.Mock).mockResolvedValue(false);
                const access = await resolveDataInstallerAccess(context);
                expect(access.ok).toBe(false);
                expect(access.ok === false && access.response.code).toBe(ErrorCode.AUTH_REQUIRED);
                expect(access.ok === false && access.response.needsAuth).toBe('adobe');
                expect(mockedEnsureAuth).not.toHaveBeenCalled();
            });
        });
    });

    describe('handler behaviour', () => {
        it('check-datapack-service returns health', async () => {
            const context = makeAccessContext();
            MockedClient.prototype.checkHealth = jest.fn().mockResolvedValue({ reachable: true });
            const res = await dataInstallerHandlers['check-datapack-service'](context);
            expect(res.success).toBe(true);
            expect(res.data).toMatchObject({ reachable: true });
        });

        it('find-datapacks defaults to the curated (shared) catalog', async () => {
            // 23 of 40 live entries are shared; the rest is developer scratch.
            const findDatapacks = jest.fn().mockResolvedValue({ items: [], count: 0, total: 0 });
            MockedClient.prototype.findDatapacks = findDatapacks;
            await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {});
            expect(findDatapacks).toHaveBeenCalledWith(expect.objectContaining({ shared: true }));
        });

        it('find-datapacks drops the shared filter when community packs are requested', async () => {
            const findDatapacks = jest.fn().mockResolvedValue({ items: [], count: 0, total: 0 });
            MockedClient.prototype.findDatapacks = findDatapacks;
            await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {
                includeCommunity: true,
            });
            expect(findDatapacks.mock.calls[0][0].shared).toBeUndefined();
        });

        it('get-datapack-detail asks for the inventory with EXPLICIT data types', async () => {
            // Omitting data_types trips a live 400, so the detail path derives
            // them from the metadata rather than relying on an "all" default.
            MockedClient.prototype.getDatapackDetail = jest.fn().mockResolvedValue({
                id: { name: 'citisignal_new', version: 'main' },
                displayName: 'CitiSignal',
                shared: true,
                dataTypes: ['categories', 'products'],
                art: {},
            });
            const batch = jest
                .fn()
                .mockResolvedValue({
                    present: [],
                    missing: [],
                    presentCount: 0,
                    missingCount: 0,
                    requestedCount: 0,
                });
            MockedClient.prototype.batchGetDataItems = batch;

            await dataInstallerHandlers['get-datapack-detail'](makeAccessContext(), {
                datapackName: 'citisignal_new',
                version: 'main',
            });

            expect(batch).toHaveBeenCalledWith({ name: 'citisignal_new', version: 'main' }, [
                'categories',
                'products',
            ]);
        });

        it('get-datapack-detail skips the inventory call when the datapack has no data types', async () => {
            MockedClient.prototype.getDatapackDetail = jest.fn().mockResolvedValue({
                id: { name: 'empty', version: 'main' },
                displayName: 'Empty',
                shared: false,
                dataTypes: [],
                art: {},
            });
            const batch = jest.fn();
            MockedClient.prototype.batchGetDataItems = batch;

            const res = await dataInstallerHandlers['get-datapack-detail'](makeAccessContext(), {
                datapackName: 'empty',
                version: 'main',
            });

            expect(batch).not.toHaveBeenCalled();
            // The whole payload, strictly: an inventory that is MISSING and one
            // that is empty look the same to a caller reading `presentCount`,
            // and only one of them is true.
            expect(res.data).toStrictEqual({
                detail: {
                    id: { name: 'empty', version: 'main' },
                    displayName: 'Empty',
                    shared: false,
                    dataTypes: [],
                    art: {},
                },
                inventory: {
                    present: [],
                    missing: [],
                    presentCount: 0,
                    missingCount: 0,
                    requestedCount: 0,
                },
            });
        });

        it('list-datapack-data-types requires an operation mode', async () => {
            const res = await dataInstallerHandlers['list-datapack-data-types'](
                makeAccessContext(),
                {}
            );
            expect(res.success).toBe(false);
        });

        it('list-datapack-data-types asks per mode, since the sets differ', async () => {
            const order = jest.fn().mockResolvedValue(['giftcards']);
            MockedClient.prototype.getProcessorOrder = order;
            await dataInstallerHandlers['list-datapack-data-types'](makeAccessContext(), {
                operationMode: 'import',
            });
            expect(order).toHaveBeenCalledWith('import');
        });

        /**
         * The guard has already signed the SC in, so the service turning the sign-in away is not
         * "sign in again": signing in again hands it the same sign-in. Measured 2026-10-27: the
         * Data Installer's Stage deployment answers 401 to a valid sign-in that Production takes,
         * and the screen asked a signed-in owner to sign in.
         */
        it.each([401, 403])('says the service refused a valid sign-in when it answers %s', async (status) => {
            MockedClient.prototype.findDatapacks = jest
                .fn()
                .mockRejectedValue(new DataInstallerApiError('find-datapacks: cannot authorize request', status, 'find-datapacks'));
            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), { store: 'installer' });
            expect(res).toStrictEqual({
                success: false,
                error:
                    "The Data Installer didn't accept your Adobe sign-in. Its address in Settings may point at a " +
                    "deployment that doesn't take your sign-in.",
                code: ErrorCode.AUTH_FORBIDDEN,
                setting: 'demoBuilder.dataInstaller.apiBaseUrl',
            });
        });

        // Release test 1.4: a library pack's refusal named the Data Installer and its address.
        it('says the datapack library refused the sign-in in its own name, with no Data Installer advice', async () => {
            MockedClient.prototype.findDatapacks = jest
                .fn()
                .mockRejectedValue(new DataInstallerApiError('find-datapacks: cannot authorize request', 401, 'find-datapacks'));
            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), { store: 'library' });
            expect(res).toStrictEqual({
                success: false,
                error: "The datapack library didn't accept your Adobe sign-in. Sign in to Adobe again, then retry.",
                code: ErrorCode.AUTH_FORBIDDEN,
            });
        });

        // PL-124 slice 5: the service's own words go to agents; the SC reads what failed.
        it('surfaces other API failures without an auth code, the service words for agents', async () => {
            MockedClient.prototype.findDatapacks = jest
                .fn()
                .mockRejectedValue(new DataInstallerApiError('boom', 500, 'find-datapacks'));
            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {});
            expect(res.success).toBe(false);
            expect(res.code).not.toBe(ErrorCode.AUTH_REQUIRED);
            expect(res.error).toBe('Could not list the datapack store.');
            expect(res.agentDetail).toContain('boom');
        });

        it('never lets a thrown error escape as an unhandled rejection', async () => {
            MockedClient.prototype.findDatapacks = jest
                .fn()
                .mockRejectedValue(new Error('unexpected'));
            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {});
            expect(res.success).toBe(false);
            expect(res.error).toBeDefined();
        });

        /**
         * The other half of the silence: a refusal now logs, but a FAILED CALL
         * did not, so a reachability problem and a missing setting produced the
         * same empty log. Distinguishing them is the whole reason to read one.
         */
        it('logs a failed call, so the log distinguishes it from a refusal', async () => {
            MockedClient.prototype.findDatapacks = jest
                .fn()
                .mockRejectedValue(new DataInstallerApiError('boom', 500, 'find-datapacks'));
            const context = makeAccessContext();

            await dataInstallerHandlers['find-datapacks'](context, {});

            const logged = JSON.stringify((context.logger.error as jest.Mock).mock.calls);
            expect(logged).toContain('boom');
        });

        it('sends the curated filter and NOTHING else when called with no payload', async () => {
            // The MCP surface calls these with no arguments at all; an optional
            // chain read as a plain access throws before the client is reached.
            const findDatapacks = jest.fn().mockResolvedValue({ items: [], count: 0, total: 0 });
            MockedClient.prototype.findDatapacks = findDatapacks;

            await dataInstallerHandlers['find-datapacks'](makeAccessContext());

            // The datapack store, then the Data Installer: one client mock answers for both here.
            expect(findDatapacks.mock.calls[0][0]).toStrictEqual({});
            expect(findDatapacks.mock.calls[1][0]).toStrictEqual({ shared: true });
        });

        it('forwards limit and skip, and omits the KEYS when they are absent', async () => {
            // Strictly: `{ limit: undefined }` and `{}` are different requests to
            // a service that reads its own defaults from the absent key.
            const findDatapacks = jest.fn().mockResolvedValue({ items: [], count: 0, total: 0 });
            MockedClient.prototype.findDatapacks = findDatapacks;

            await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {
                limit: 5,
                skip: 10,
            });
            await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {
                includeCommunity: true,
            });

            // Each call asks the datapack store, then the Data Installer.
            expect(findDatapacks.mock.calls[0][0]).toStrictEqual({ limit: 5, skip: 10 });
            expect(findDatapacks.mock.calls[1][0]).toStrictEqual({
                shared: true,
                limit: 5,
                skip: 10,
            });
            expect(findDatapacks.mock.calls[2][0]).toStrictEqual({});
            expect(findDatapacks.mock.calls[3][0]).toStrictEqual({});
        });

        it('get-datapack-detail refuses when EITHER half of the identity is missing', async () => {
            // A half-identity addresses nothing, and asking the service with one
            // returns a 404 that reads like "this datapack was deleted".
            const detail = jest.fn();
            MockedClient.prototype.getDatapackDetail = detail;

            const results = [
                await dataInstallerHandlers['get-datapack-detail'](makeAccessContext(), {
                    datapackName: 'citisignal_new',
                }),
                await dataInstallerHandlers['get-datapack-detail'](makeAccessContext(), {
                    version: 'main',
                }),
                await dataInstallerHandlers['get-datapack-detail'](makeAccessContext()),
            ];

            for (const res of results) {
                expect(res.success).toBe(false);
                expect(res.error).toContain('name and version');
            }
            expect(detail).not.toHaveBeenCalled();
        });

        it('list-datapack-data-types refuses with no payload at all', async () => {
            const res = await dataInstallerHandlers['list-datapack-data-types'](
                makeAccessContext(),
            );

            expect(res.success).toBe(false);
            expect(res.error).toContain('operation mode');
        });

        it('asks for the export catalog ONLY in export mode', async () => {
            // The catalog call is export-only; making it for an import would ask
            // the service a question it answers with a different type set.
            MockedClient.prototype.getProcessorOrder = jest.fn().mockResolvedValue(['giftcards']);
            const exportTypes = jest.fn().mockResolvedValue(['products']);
            MockedClient.prototype.getExportDataTypes = exportTypes;

            const imported = await dataInstallerHandlers['list-datapack-data-types'](
                makeAccessContext(),
                { operationMode: 'import' },
            );
            expect(exportTypes).not.toHaveBeenCalled();
            expect(imported.data).toStrictEqual({
                mode: 'import',
                dataTypes: ['giftcards'],
                catalog: undefined,
            });

            const exported = await dataInstallerHandlers['list-datapack-data-types'](
                makeAccessContext(),
                { operationMode: 'export' },
            );
            expect(exportTypes).toHaveBeenCalledTimes(1);
            expect(exported.data).toStrictEqual({
                mode: 'export',
                dataTypes: ['giftcards'],
                catalog: ['products'],
            });
        });

        // With no project open there are no rows of Demo Builder's own, so the service's page
        // comes back as it was, each row tagged with where it came from (step 14);
        // `dataInstallerHandlers-engineHistory.test.ts` covers the two sources together.
        it('list-installed-datapacks forwards its filters and returns the listing', async () => {
            const row: InstalledDatapack = { commerceInstance: 'instance-1', id: { name: 'cs', version: 'main' }, dataTypes: [], art: {} };
            const installed = jest.fn().mockResolvedValue({ items: [row], count: 1 } satisfies Page<InstalledDatapack>);
            MockedClient.prototype.getInstalledDatapacks = installed;

            const res = await dataInstallerHandlers['list-installed-datapacks'](
                makeAccessContext(),
                { commerceInstance: 'instance-1', limit: 5 },
            );

            expect(installed).toHaveBeenCalledWith({ commerceInstance: 'instance-1', limit: 5 });
            expect(res).toStrictEqual({ success: true, data: { items: [{ ...row, source: 'service' }], count: 1, limit: 5 } });
        });

        it('get-datapack-activity forwards its filters and returns the log', async () => {
            const row: ActivityEntry = { id: { name: 'citisignal_new', version: 'main' }, dataTypes: [], mode: 'import' };
            const activity = jest.fn().mockResolvedValue({ items: [row], count: 1 } satisfies Page<ActivityEntry>);
            MockedClient.prototype.getActivityLog = activity;

            const res = await dataInstallerHandlers['get-datapack-activity'](makeAccessContext(), {
                datapackName: 'citisignal_new',
                operationMode: 'import',
            });

            expect(activity).toHaveBeenCalledWith({
                datapackName: 'citisignal_new',
                operationMode: 'import',
            });
            expect(res).toStrictEqual({
                success: true,
                data: { items: [{ ...row, source: 'service' }], count: 1 },
            });
        });

        it('falls back to a named reason when what was thrown is not an Error', async () => {
            // A rejected non-Error has no `.message`; reading one anyway hands the
            // UI `undefined` where the fallback sentence belongs.
            MockedClient.prototype.findDatapacks = jest.fn().mockRejectedValue('a bare string');

            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), { store: 'installer' });

            expect(res.error).toBe('Could not list datapacks.');
            expect(res.code).toBe(ErrorCode.UNKNOWN);
        });

        // PL-106: a screen offers Retry only while a retry can help, read off the raw words.
        it.each([
            ['a refused connection', 'connect ECONNREFUSED 127.0.0.1:443', true],
            ['anything else', 'Data Installer API 500: boom', false],
        ])('says whether a retry can help %s', async (_what, raw, retryable) => {
            MockedClient.prototype.findDatapacks = jest.fn().mockRejectedValue(new Error(raw));

            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), { store: 'installer' });

            expect(res).toMatchObject({ success: false, retryable });
        });

        it('returns the guard failure unchanged rather than calling the client', async () => {
            // Neither address is set: `setupSettings` answers for both sections.
            setupSettings({ apiBaseUrl: '' });
            const findDatapacks = jest.fn();
            MockedClient.prototype.findDatapacks = findDatapacks;
            const res = await dataInstallerHandlers['find-datapacks'](makeAccessContext(), {});
            expect(res.success).toBe(false);
            expect(findDatapacks).not.toHaveBeenCalled();
            // The guard's OWN code, not the UNKNOWN a failed call produces:
            // returning the client's failure shape for a refusal would offer a
            // Retry where only a settings change can help.
            expect(res.code).toBe(ErrorCode.INVALID_OPERATION);
        });
    });

    describe('the drift canary reaches the logger', () => {
        it('wires onDrift so a moved shape warns with key names only', async () => {
            await resolveDataInstallerAccess(makeAccessContext());
            const deps = MockedClient.mock.calls[0][0];
            expect(typeof deps.onDrift).toBe('function');

            const context = makeAccessContext();
            const access = await resolveDataInstallerAccess(context);
            expect(access.ok).toBe(true);
            const latest = MockedClient.mock.calls[MockedClient.mock.calls.length - 1][0];
            latest.onDrift!('find-datapacks', ['datapacks']);
            const logged = JSON.stringify((context.logger.warn as jest.Mock).mock.calls);
            expect(logged).toContain('find-datapacks');
            expect(logged).toContain('datapacks');
        });
    });

    describe('token handling', () => {
        it('passes a token provider rather than a token, so it refreshes per call', async () => {
            await resolveDataInstallerAccess(makeAccessContext());
            const deps = MockedClient.mock.calls[0][0];
            expect(typeof deps.getToken).toBe('function');
            await expect(deps.getToken()).resolves.toBe('tok');
        });

        it('never logs the token value', async () => {
            const context = makeAccessContext();
            await resolveDataInstallerAccess(context);
            const allLogs = JSON.stringify([
                (context.logger.info as jest.Mock).mock.calls,
                (context.logger.warn as jest.Mock).mock.calls,
                (context.logger.debug as jest.Mock).mock.calls,
            ]);
            expect(allLogs).not.toContain('tok');
        });
    });
});
