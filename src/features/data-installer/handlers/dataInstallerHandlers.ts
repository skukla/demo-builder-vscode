/**
 * Data Installer webview/agent message handlers.
 *
 * Six read message types, each three lines: guard, client call, response. All the
 * judgement lives in {@link resolveDataInstallerAccess}, so a new handler cannot
 * accidentally skip a check. The installed and activity reads add Demo Builder's own
 * engine's rows to the service's (`engineHistoryReads`).
 *
 * These handlers serve BOTH surfaces — the webview panel and the MCP tools — which
 * is why the guard branches on `context.panel`. `ensureAdobeIOAuth` shows a VS Code
 * warning notification: correct from a webview, wrong from an agent tool, where it
 * would pop a modal on the user's window and block the tool until someone clicks.
 * The headless branch checks authentication and hands back a `needsAuth` marker
 * instead of prompting.
 *
 * @module features/data-installer/handlers/dataInstallerHandlers
 */

import { DataInstallerClient } from '../services/dataInstallerClient';
import {
    resolveDataInstallerBaseUrl,
    resolveDatapackStoreBaseUrl,
} from '../services/dataInstallerConfig';
import { isDataInstallerAuthError } from '../services/dataInstallerErrors';
import { LIBRARY_UNREACHABLE, packReadsVia } from '../services/recordedPack';
import { layerForDetail } from '../services/settingsLayer';
import { sharedInFileWarningFor } from '../services/sharedInFiles';
import type { CatalogPage, DatapackSummary, OperationMode, Page } from '../types';
import { INSTALLER_OFF, LIBRARY_LIST_FAILED, LIBRARY_LIST_TRIES, isListable, listLibrary, mergedCatalog, rememberingNames } from './catalogLibraryRows';
import { activityFromBoth, installedFromBoth } from './engineHistoryReads';
import { STORE_ADDRESS_SETTING, serviceOrgCode, signInRefused } from './serviceOrg';
import { ensureAdobeIOAuth } from '@/core/auth/adobeAuthGuard';
import { knownCause, rawWords } from '@/core/utils/failureSentence';
import { retryOf } from '@/core/utils/fixWithAi';
import { type PlainText, PlainError, plain } from '@/core/utils/plainText';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';
import { ErrorCode } from '@/types/errorCodes';
import { defineHandlers, type HandlerContext, type HandlerResponse } from '@/types/handlers';

const LOG_PREFIX = '[Data Installer]';

/**
 * A ready client, or the response to return instead.
 *
 * Carries the resolved `baseUrl` and token provider as well as the read client,
 * so the WRITE handlers can build their own client without repeating the guard.
 * One guard means a new write handler cannot skip a check by construction.
 *
 * Deliberately does NOT carry a `PollingService`. Constructing one reaches for
 * the global logger, which would drag that dependency into every read path for
 * the benefit of one write handler — it broke this file's own suite when tried.
 * The importer builds its own.
 */
export type DataInstallerAccess =
    | {
          ok: true;
          client: DataInstallerClient;
          baseUrl: string;
          getToken: () => Promise<string>;
          /** The SC's IMS org code, for the gateway's `x-gw-ims-org-id`; absent when unknown. */
          orgCode?: string;
      }
    | { ok: false; response: HandlerResponse };

/** Shape a guard refusal into a HandlerResponse with an actionable code. */
function refuse(
    error: PlainText,
    code: ErrorCode,
    extra: Record<string, unknown> = {},
): DataInstallerAccess {
    return { ok: false, response: { success: false, error, code, ...extra } };
}

/** Why the Data Installer cannot be asked: the log line and the refusal, by reason. */
const INSTALLER_REFUSALS: Record<
    'not-configured' | 'turned-off' | 'invalid-url',
    { log: string; message: PlainText; setting: string }
> = {
    'not-configured': {
        // datapack-words: not on screen
        log: 'demoBuilder.dataInstaller.apiBaseUrl is not set. It has no default, so every SC sets their own.',
        message: plain('No Data Installer address is set. Set it in Settings.'),
        setting: STORE_ADDRESS_SETTING.installer,
    },
    'turned-off': {
        // datapack-words: not on screen
        log: 'the Data Installer is turned off (demoBuilder.dataInstaller.enabled).',
        message: plain('The Data Installer is turned off. Turn it on in Settings.'),
        setting: 'demoBuilder.dataInstaller.enabled',
    },
    'invalid-url': {
        // datapack-words: not on screen
        log: 'invalid demoBuilder.dataInstaller.apiBaseUrl',
        message: plain('The Data Installer address in Settings is not usable. It must be an https:// URL.'),
        setting: STORE_ADDRESS_SETTING.installer,
    },
};

/**
 * Resolve an authorized client, or the reason we cannot have one.
 *
 * Order matters: the cheap local checks run before anything that could prompt the
 * user or hit the network.
 *
 * `store` picks which catalog the client talks to: the Data Installer (the default,
 * and every caller before the datapack library existed), or the library, which
 * answers the same routes at its own address. The sign-in applies to both. The two
 * addresses are separate, so a Data Installer that is not set up costs nothing else.
 */
export async function resolveDataInstallerAccess(
    context: HandlerContext,
    store: DatapackStoreName = 'installer',
): Promise<DataInstallerAccess> {
    // Both config refusals LOG. They used to return in silence, and a colleague's
    // 864-line debug log carried zero lines from this feature while the catalog
    // failed on every surface she could reach — the log is the support artifact,
    // so a refusal that leaves no trace costs a round trip to her settings.
    //
    // The refusal keeps its INVALID_OPERATION code, which is what
    // `renderDataInstallerFailure` already branches on to offer the settings fix.
    if (store === 'library') {
        const library = resolveDatapackStoreBaseUrl();
        if (!library.ok) {
            context.logger.warn(
                `${LOG_PREFIX} Refused: demoBuilder.datapackStore.apiBaseUrl is ${library.reason === 'not-configured' ? 'not set' : `not usable (${library.fingerprint ?? 'unreadable'})`}.`,
            );
            return refuse(
                plain('The datapack library has no usable address. Set it in Settings to an https:// URL.'),
                ErrorCode.INVALID_OPERATION,
                { setting: STORE_ADDRESS_SETTING.library },
            );
        }
        return authorize(context, library.baseUrl, 'library');
    }

    const resolved = resolveDataInstallerBaseUrl();
    if (!resolved.ok) {
        const why = INSTALLER_REFUSALS[resolved.reason];
        // Off or never set up is the SC's choice, and one opened screen asks several times, so it
        // is no warning (DI-23). An address that can't be used is.
        const level = resolved.reason === 'invalid-url' ? 'warn' : 'debug';
        // Fingerprint only: a rejected URL may carry a secret in its query string.
        context.logger[level](`${LOG_PREFIX} Refused: ${why.log}${resolved.fingerprint ? ` (${resolved.fingerprint})` : ''}`);
        return refuse(why.message, ErrorCode.INVALID_OPERATION, { setting: why.setting });
    }
    return authorize(context, resolved.baseUrl, 'installer');
}

/**
 * Access for a datapack write. The engine does not need the Data Installer, so an SC who has not
 * set its address, or has turned it off, still installs: they get the datapack store's client,
 * whose routes are the same, and a pack named in the Data Installer is read from the store instead.
 */
export async function resolveDatapackAccess(context: HandlerContext): Promise<DataInstallerAccess> {
    return resolveDataInstallerBaseUrl().ok ? resolveDataInstallerAccess(context) : resolveDataInstallerAccess(context, 'library');
}

/** The sign-in half of the guard, shared by both stores: both take the SC's own Adobe token. */
async function authorize(
    context: HandlerContext,
    baseUrl: string,
    store: DatapackStoreName,
): Promise<DataInstallerAccess> {
    const authManager = context.authManager;
    if (!authManager) {
        return refuse(plain('Adobe sign-in is required.'), ErrorCode.AUTH_REQUIRED);
    }

    const interactive = context.panel !== undefined;
    if (interactive) {
        const authResult = await ensureAdobeIOAuth({
            authManager,
            logger: context.logger,
            logPrefix: LOG_PREFIX,
            warningMessage: plain('Adobe sign-in required to browse Data Installer datapacks.'),
        });
        if (!authResult.authenticated) {
            return refuse(plain('Adobe sign-in is required.'), ErrorCode.AUTH_REQUIRED);
        }
    } else if (!(await authManager.isAuthenticated())) {
        // Agent surface: report, never prompt.
        return refuse(plain('Adobe sign-in is required.'), ErrorCode.AUTH_REQUIRED, {
            needsAuth: 'adobe',
            agentDetail: 'Check get_auth_status, then sign_in(provider:"adobe") once the user agrees.',
        });
    }

    const inspection = await authManager.getTokenManager().inspectToken();
    if (!inspection.token) {
        context.logger.warn(
            `${LOG_PREFIX} No IMS token available (valid=${inspection.valid}, expiresIn=${inspection.expiresIn}min).`,
        );
        return refuse(plain('Could not read an Adobe IMS token. Sign in again.'), ErrorCode.AUTH_REQUIRED);
    }

    // A provider, not a value: tokens expire mid-session, and a long import
    // outlives the token that started it.
    const getToken = async (): Promise<string> =>
        (await authManager.getTokenManager().inspectToken()).token ?? '';

    const org = await serviceOrgCode(authManager, baseUrl, context.logger, store);
    if ('refusal' in org) return { ok: false, response: org.refusal };
    const { orgCode } = org;

    return {
        ok: true,
        baseUrl,
        getToken,
        ...(orgCode ? { orgCode } : {}),
        client: new DataInstallerClient({
            baseUrl,
            getToken,
            orgCode,
            onDrift: (endpoint, missingKeys) => {
                context.logger.warn(
                    `${LOG_PREFIX} shape-drift ${endpoint} missing=[${missingKeys.join(', ')}]`,
                );
            },
        }),
    };
}

/** Turn a thrown error into a response the UI can act on. */
function toFailure(error: unknown, fallback: PlainText, store: DatapackStoreName): HandlerResponse {
    // A 401 or 403: the store turned a signed-in SC away (`signInRefused` says why, per store).
    if (isDataInstallerAuthError(error)) return signInRefused(store);
    // UNKNOWN is the enum's documented fallback "when no specific code applies".
    // Whether the screen offers Retry or Fix with AI is `retryable`, read off the
    // raw words below (a `DataInstallerApiError` is an Error too, and answers the same way).
    if (!(error instanceof Error)) return { success: false, error: fallback, code: ErrorCode.UNKNOWN };
    // Our own sentence as it is, a cause the translator knows ("socket hang up"), else the caller's
    // own sentence for what failed (PL-124 decision 13); the agent keeps the words.
    const shown = knownCause(error) ?? fallback;
    const raw = shown === error.message ? {} : { agentDetail: error.message };
    const retry = retryOf(rawWords(error));
    return { success: false, error: shown, code: ErrorCode.UNKNOWN, ...raw, ...retry };
}

/** Run one client call behind the guard, mapping both failure kinds. */
async function withClient(
    context: HandlerContext,
    fallback: PlainText,
    run: (client: DataInstallerClient) => Promise<unknown>,
    store: DatapackStoreName = 'installer',
): Promise<HandlerResponse> {
    const access = await resolveDataInstallerAccess(context, store);
    if (!access.ok) {
        return access.response;
    }
    try {
        return { success: true, data: await run(access.client) };
    } catch (error) {
        // Logged for the same reason the refusals above are: without this, a
        // service that is down and a setting that was never filled in produce
        // the same empty log, and telling them apart is the only reason to read one.
        context.logger.error(
            `${LOG_PREFIX} ${fallback} ${error instanceof Error ? error.message : String(error)}`,
        );
        return toFailure(error, fallback, store);
    }
}

/**
 * Payload for the catalog listing.
 *
 * No `search`: the service has no server-side name filter, so the field was
 * declared and silently ignored — a lie the MCP tool would have advertised.
 * Filtering is the caller's, over the page it holds.
 */
// Exported because the wizard's composite map registers `find-datapacks`, and
// TypeScript cannot NAME the map's inferred type while this stays local.
export interface FindDatapacksPayload {
    /** List only this store. Without it: the one list, the datapack store's then the Data Installer's. */
    store?: DatapackStoreName;
    includeCommunity?: boolean;
    /** Ask the Data Installer too (the one list only). Off is the SC's switch; absent asks it. */
    includeInstaller?: boolean;
    limit?: number;
    skip?: number;
}

/** Payload identifying one datapack. */
interface DatapackRefPayload {
    datapackName?: string;
    version?: string;
    /** Which catalog holds it. Defaults to the Data Installer. */
    store?: DatapackStoreName;
    /** Why the flyout asked for this version (`OPEN_WHY`), for Debug Logs (walk F77). */
    why?: string;
}

/** globalState: the SC dismissed the Datapacks screen's "no access" banner on this machine. */
export const NO_ACCESS_DISMISSED_KEY = 'demoBuilder.datapacks.noAccessNoticeDismissed';

/** One store's list, without the packs nothing can install yet (`isListable`). */
function onlyListable(response: HandlerResponse): HandlerResponse {
    if (!response.success) return response;
    const page = response.data as Page<DatapackSummary>;
    const items = page.items.filter(isListable);
    return { ...response, data: { ...page, items, count: items.length } };
}

/**
 * Say whether the "no access" banner was dismissed, and forget the dismissal once the Data
 * Installer answers this SC: access that comes back and is lost again shows the banner again.
 */
async function withNoAccessDismissal(context: HandlerContext, response: HandlerResponse): Promise<HandlerResponse> {
    if (!response.success) return response;
    const page = response.data as CatalogPage;
    const state = context.context.globalState;
    if (page.installerMissing === 'no-access') {
        return state.get<boolean>(NO_ACCESS_DISMISSED_KEY) ? { ...response, data: { ...page, noAccessDismissed: true } } : response;
    }
    if (!page.installerMissing && !page.installerOff) await state.update(NO_ACCESS_DISMISSED_KEY, undefined);
    return response;
}

/** Each failed try at the store's list, before the next (walk F215). */
function logRetry(context: HandlerContext): (failedTry: number, error: unknown) => void {
    return (failedTry, error) =>
        context.logger.warn(
            `${LOG_PREFIX} The datapack store's list failed (try ${failedTry} of ${LIBRARY_LIST_TRIES}); asking again: ${error instanceof Error ? error.message : String(error)}`,
        );
}

export const dataInstallerHandlers = defineHandlers({
    'check-datapack-service': async (context: HandlerContext): Promise<HandlerResponse> =>
        withClient(context, plain('Could not reach the Data Installer API.'), (client) =>
            client.checkHealth(),
        ),

    'find-datapacks': async (
        context: HandlerContext,
        payload?: FindDatapacksPayload,
    ): Promise<HandlerResponse> => {
        const paging = {
            ...(payload?.limit !== undefined ? { limit: payload.limit } : {}),
            ...(payload?.skip !== undefined ? { skip: payload.skip } : {}),
        };
        const askLibrary = (): Promise<HandlerResponse> =>
            withClient(context, LIBRARY_LIST_FAILED, (client) => listLibrary(client, paging, logRetry(context)), 'library');
        const askInstaller = (): Promise<HandlerResponse> =>
            withClient(context, plain('Could not list datapacks.'), (client) =>
                client.findDatapacks({
                    // Curated by default: 23 of 40 live entries are shared, and the
                    // rest is developer scratch nobody wants to browse.
                    ...(payload?.includeCommunity ? {} : { shared: true }),
                    ...paging,
                }),
            );
        const memory = context.context?.globalState;
        if (payload?.store === 'library') return rememberingNames(memory, onlyListable(await askLibrary()));
        if (payload?.store === 'installer') return rememberingNames(memory, onlyListable(await askInstaller()));
        // One after the other: either may prompt for the one Adobe sign-in they share.
        const library = await askLibrary();
        const installer = payload?.includeInstaller === false ? INSTALLER_OFF : await askInstaller();
        return rememberingNames(memory, await withNoAccessDismissal(context, mergedCatalog(library, installer, payload?.includeCommunity === true)));
    },

    /** The SC closed the "no access" banner: remember it on this machine (2026-11-03). */
    'dismiss-datapack-no-access': async (context: HandlerContext): Promise<HandlerResponse> => {
        await context.context.globalState.update(NO_ACCESS_DISMISSED_KEY, true);
        return { success: true };
    },

    'get-datapack-detail': async (
        context: HandlerContext,
        payload?: DatapackRefPayload,
    ): Promise<HandlerResponse> => {
        const id = toDatapackId(payload);
        if (!id) {
            return { success: false, error: plain('A datapack name and version are required.') };
        }
        const store = payload?.store ?? 'installer';
        const why = typeof payload?.why === 'string' ? `: ${payload.why}` : '';
        context.debugLogger.debug(`[Data Installer] Opening ${id.name}@${id.version} (${store})${why}`);
        return withClient(context, plain('Could not load the datapack.'), async (client) => {
            const fetched = await client.getDatapackDetail(id);
            const detail = store === 'library' ? { ...fetched, store } : fetched;
            // Explicit types only — omitting them returns a 400 from the service.
            const inventory =
                detail.dataTypes.length > 0
                    ? await client.batchGetDataItems(id, detail.dataTypes)
                    : {
                          present: [],
                          missing: [],
                          presentCount: 0,
                          missingCount: 0,
                          requestedCount: 0,
                      };
            // A library pack this SC shared in a project file: Remove says what deleting it does
            // to anyone who has not created that project yet (step 07).
            const shared =
                store === 'library'
                    ? await sharedInFileWarningFor(context.context.globalState, id, packReadsVia((s) => resolveDataInstallerAccess(context, s)))
                    : undefined;
            const settingsLayer = await layerForDetail(detail, async () => {
                const library = await resolveDataInstallerAccess(context, 'library');
                if (!library.ok) throw new PlainError(LIBRARY_UNREACHABLE);
                return library.client;
            });
            return { detail, inventory, ...(shared ? { sharedInFile: shared } : {}), ...(settingsLayer ? { settingsLayer } : {}) };
        }, store);
    },

    'list-datapack-data-types': async (
        context: HandlerContext,
        payload?: { operationMode?: OperationMode },
    ): Promise<HandlerResponse> => {
        const mode = payload?.operationMode;
        if (!mode) {
            return {
                success: false,
                // No default: the import and export sets genuinely differ, so
                // guessing one would offer the wrong types.
                // datapack-words: not on screen
                error: plain('An operation mode is required (import, export, delete or validate).'),
            };
        }
        return withClient(context, plain('Could not list data types.'), async (client) => ({
            mode,
            dataTypes: await client.getProcessorOrder(mode),
            catalog: mode === 'export' ? await client.getExportDataTypes() : undefined,
        }));
    },

    // Both answer Demo Builder's engine's rows first, then the service's (step 14,
    // `engineHistoryReads`); the service is asked only for the page past ours.
    'list-installed-datapacks': async (
        context: HandlerContext,
        payload?: {
            commerceInstance?: string;
            datapackName?: string;
            limit?: number;
            skip?: number;
        },
    ): Promise<HandlerResponse> =>
        installedFromBoth(context, payload ?? {}, (paging) =>
            withClient(context, plain('Could not list installed datapacks.'), (client) =>
                client.getInstalledDatapacks({ ...(payload ?? {}), ...paging }),
            ),
        ),

    'get-datapack-activity': async (
        context: HandlerContext,
        payload?: {
            datapackName?: string;
            commerceInstance?: string;
            operationMode?: OperationMode;
            limit?: number;
            skip?: number;
        },
    ): Promise<HandlerResponse> =>
        activityFromBoth(context, payload ?? {}, (paging) =>
            withClient(context, plain('Could not load activity.'), (client) =>
                client.getActivityLog({ ...(payload ?? {}), ...paging }),
            ),
        ),
});

/** Build an identity from a payload, or undefined when either half is missing. */
function toDatapackId(payload?: DatapackRefPayload): DatapackId | undefined {
    const name = payload?.datapackName;
    const version = payload?.version;
    return name && version ? { name, version } : undefined;
}
