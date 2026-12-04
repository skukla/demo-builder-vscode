/**
 * DA.live Config Service
 *
 * Client for the DA.live Config API (admin.da.live/config/) that manages
 * site permissions and configuration using the multi-sheet format.
 *
 * This is the correct API for configuring EDS site permissions, replacing
 * the broken admin.hlx.page/config/ approach. The DA.live Config API uses:
 * - Endpoint: PUT https://admin.da.live/config/{org}/{site}/
 * - Auth: Bearer ${daLiveToken} (DA.live IMS token)
 * - Format: FormData with multi-sheet JSON config
 *
 * Key differences from the old approach:
 * - Uses DA.live IMS token (not GitHub token)
 * - Uses multi-sheet config format with permissions sheet
 * - Proper permission row structure (path, groups, actions)
 *
 * @see https://github.com/adobe/storefront-tools for reference implementation
 * @module features/eds/services/daLive/daLiveConfigService
 */

import { DaLiveAuthError } from '../types';
import { DaLiveApiClient, type TokenProvider } from './daLiveApiClient';
import type {
    ContentReader,
    GrantAccessResult,
    HasAccessResult,
    MultiSheetConfig,
} from './daLiveConfigTypes';
import { DA_LIVE_BASE_URL } from './daLiveConstants';
import { DaLiveContentReaders } from './daLiveContentReaders';
import { askImsAboutDaLiveToken } from './daLiveSignInCheck';
import { DaLiveSiteAccess } from './daLiveSiteAccess';
import { plain, plainLine, PlainError, type PlainText } from '@/core/utils/plainText';
import type { Logger } from '@/types/logger';

/** A config read or write that failed with no plain sentence of its own; the raw text stays in the log. */
const CONFIG_UNREACHABLE = plain("Couldn't read or update the DA.live site settings.");
/** How a failed read or update names each settings sheet to the SC. */
const ORG_SETTINGS = plain('organization settings');
const SITE_SETTINGS = plain('site settings');

export type {
    ContentReader,
    GrantAccessResult,
    HasAccessResult,
    MultiSheetConfig,
    PermissionRow,
    SheetData,
} from './daLiveConfigTypes';

// ==========================================================
// DA.live Config Service
// ==========================================================

/**
 * DA.live Config Service: reads and writes the org and site config sheets.
 *
 * Uses the correct admin.da.live/config/ API endpoint with proper
 * DA.live IMS authentication and multi-sheet config format. Who may write or
 * read a site is decided in `DaLiveSiteAccess` and `DaLiveContentReaders`,
 * which are handed this service as their store.
 */
export class DaLiveConfigService {
    /** Shared DA.live transport (retry/timeout/429) — 2026-08-22 consolidation. */
    private readonly apiClient: DaLiveApiClient;
    private readonly siteAccess: DaLiveSiteAccess;
    private readonly contentReaders: DaLiveContentReaders;

    constructor(
        private tokenProvider: TokenProvider,
        private logger: Logger,
    ) {
        this.apiClient = new DaLiveApiClient(tokenProvider, logger);
        this.siteAccess = new DaLiveSiteAccess(this, logger);
        this.contentReaders = new DaLiveContentReaders(this, logger);
    }

    /**
     * Get IMS token from TokenProvider
     * @throws Error if not authenticated
     */
    private async getDaLiveToken(): Promise<string> {
        const token = await this.tokenProvider.getAccessToken();

        if (!token) {
            throw new PlainError(plain('DA.live authentication required. Please sign in to DA.live.'));
        }

        return token;
    }

    /**
     * Read current org config from DA.live
     *
     * Permissions are stored at the ORG level, not site level.
     * See: https://da.live/docs/administration/permissions
     *
     * @param org - DA.live organization name
     * @returns Org config or null if not found
     */
    async getOrgConfig(org: string): Promise<MultiSheetConfig | null> {
        const token = await this.getDaLiveToken();
        this.logger.debug(`[DaLiveConfig] Getting org config for ${org}`);
        return this.readConfigAt(token, {
            org,
            url: `${DA_LIVE_BASE_URL}/config/${org}/`,
            noun: 'org config',
            settings: ORG_SETTINGS,
            missing: `org ${org}`,
        });
    }

    /**
     * Update org config (merges with existing)
     *
     * Permissions are stored at the ORG level, not site level.
     *
     * @param org - DA.live organization name
     * @param config - Config to update
     */
    async updateOrgConfig(org: string, config: MultiSheetConfig): Promise<void> {
        const token = await this.getDaLiveToken();
        this.logger.debug(`[DaLiveConfig] Updating org config for ${org}`);
        await this.putConfigAt(
            token,
            { org, url: `${DA_LIVE_BASE_URL}/config/${org}/`, noun: 'org config', settings: ORG_SETTINGS },
            config,
        );
        this.logger.debug(`[DaLiveConfig] Org config updated for ${org}`);
    }

    /**
     * Read current site config from DA.live
     *
     * @param org - DA.live organization name
     * @param site - DA.live site name
     * @returns Site config or null if not found
     */
    async getConfig(org: string, site: string): Promise<MultiSheetConfig | null> {
        const token = await this.getDaLiveToken();
        this.logger.debug(`[DaLiveConfig] Getting config for ${org}/${site}`);
        return this.readConfigAt(token, {
            org,
            url: `${DA_LIVE_BASE_URL}/config/${org}/${site}/`,
            noun: 'config',
            settings: SITE_SETTINGS,
            missing: `${org}/${site}`,
        });
    }

    /**
     * Update site config (merges with existing)
     *
     * Uses FormData format as expected by DA.live Config API.
     *
     * @param org - DA.live organization name
     * @param site - DA.live site name
     * @param config - Config to update
     */
    async updateConfig(org: string, site: string, config: MultiSheetConfig): Promise<void> {
        const token = await this.getDaLiveToken();
        this.logger.debug(`[DaLiveConfig] Updating config for ${org}/${site}`);
        await this.putConfigAt(
            token,
            { org, url: `${DA_LIVE_BASE_URL}/config/${org}/${site}/`, noun: 'config', settings: SITE_SETTINGS },
            config,
        );
        this.logger.debug(`[DaLiveConfig] Config updated for ${org}/${site}`);
    }

    /**
     * GET one config sheet (org or site). A 404 means none exists yet and answers
     * null. A 401 from an expired sign-in throws `DaLiveAuthError`. Any other failure
     * throws "Failed to read <noun>: ...". A thrown failure already in plain words
     * (a sign-in, a network failure, a rate limit) passes through; anything else is
     * logged as "Config API error: ..." behind {@link CONFIG_UNREACHABLE}.
     *
     * @param target.noun - how the raw error names the sheet: 'org config' or 'config'
     * @param target.settings - how the sentence names it to the SC
     * @param target.missing - how the no-config debug line names the target
     */
    private async readConfigAt(
        token: string,
        target: { org: string; url: string; noun: string; settings: PlainText; missing: string },
    ): Promise<MultiSheetConfig | null> {
        try {
            const response = await this.apiClient.fetchWithRetry(target.url, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (response.status === 404) {
                this.logger.debug(`[DaLiveConfig] No config exists for ${target.missing}`);
                return null;
            }
            if (response.status === 401) await this.refuseExpiredSignIn(token);

            if (!response.ok) {
                const errorText = await response.text().catch(() => '');
                throw new PlainError(
                    plainLine`Couldn't read the DA.live ${target.settings}.`,
                    `Failed to read ${target.noun}: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`,
                );
            }

            return await response.json();
        } catch (error) {
            // Already in plain words (the read failure above, a sign-in, "Rate limited…"): keep them.
            if (error instanceof PlainError) throw error;
            throw new PlainError(CONFIG_UNREACHABLE, `Config API error: ${(error as Error).message}`);
        }
    }

    /**
     * PUT one config sheet (org or site) as FormData. A failure throws
     * "Failed to update <noun>: ...". Thrown failures are handled as in `readConfigAt`.
     */
    private async putConfigAt(
        token: string,
        target: { org: string; url: string; noun: string; settings: PlainText },
        config: MultiSheetConfig,
    ): Promise<void> {
        const { url, noun, settings } = target;
        try {
            // Factory: FormData bodies are one-shot, so each retry attempt gets
            // a fresh one (shared-client contract, 2026-08-22).
            const response = await this.apiClient.fetchWithRetry(url, () => {
                const formData = new FormData();
                formData.set('config', JSON.stringify(config));
                return {
                    method: 'PUT',
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                    body: formData,
                };
            });

            if (response.status === 401) await this.refuseExpiredSignIn(token);
            if (!response.ok) {
                const errorText = await response.text().catch(() => '');
                throw new PlainError(
                    plainLine`Couldn't update the DA.live ${settings}.`,
                    `Failed to update ${noun}: ${response.status} ${response.statusText}${errorText ? ` - ${errorText}` : ''}`,
                );
            }
        } catch (error) {
            if (error instanceof PlainError) throw error;
            throw new PlainError(CONFIG_UNREACHABLE, `Config API error: ${(error as Error).message}`);
        }
    }

    /**
     * A config 401 alone cannot say why: an expired sign-in, or an identity that does not
     * own the org (`contentAccessManagerHeadless` reads that one as "not authorized"). IMS
     * tells them apart (`daLiveSignInCheck`). A refused sign-in throws the error every other
     * DA.live call raises on a 401, so the run stops with the sign-in message (EDS-54);
     * anything else returns, and the caller reports the 401 as it always has.
     */
    private async refuseExpiredSignIn(token: string): Promise<void> {
        if ((await askImsAboutDaLiveToken(token)) === 'refused') {
            throw new DaLiveAuthError(plain('Authentication expired. Please log in again.'));
        }
    }

    /**
     * Delete site-level config entry (best-effort)
     *
     * During site setup, `updateSiteConfig()` writes block library config to
     * `/config/{org}/{site}`. This method attempts to remove it during deletion.
     *
     * The DA.live Config API does not officially support DELETE. This sends a
     * DELETE request and treats both success and 404 as "cleaned up". Any other
     * response (405, 500, etc.) is logged but not thrown — the config entry
     * will simply be orphaned, which has no functional impact since `/list/`
     * only shows source entries.
     *
     * @param org - DA.live organization name
     * @param site - DA.live site name
     * @returns Result indicating success or failure
     */
    async deleteSiteConfig(
        org: string,
        site: string,
    ): Promise<GrantAccessResult> {
        try {
            const token = await this.getDaLiveToken();
            const url = `${DA_LIVE_BASE_URL}/config/${org}/${site}/`;

            this.logger.debug(`[DaLiveConfig] Deleting site config for ${org}/${site}`);

            const response = await this.apiClient.fetchWithRetry(url, {
                method: 'DELETE',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (response.ok || response.status === 404) {
                this.logger.debug(
                    `[DaLiveConfig] Site config deleted for ${org}/${site} (status=${response.status})`,
                );
                return { success: true };
            }

            // DELETE not supported (405) or other error — log and continue
            this.logger.debug(
                `[DaLiveConfig] Site config deletion returned ${response.status} for ${org}/${site} (API may not support DELETE)`,
            );
            return { success: false, error: `Config DELETE returned ${response.status}` };
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.debug(
                `[DaLiveConfig] Site config deletion failed for ${org}/${site}: ${message}`,
            );
            return { success: false, error: message };
        }
    }

    // ======================================================================
    // Access — the work lives in DaLiveSiteAccess and DaLiveContentReaders;
    // these keep the methods every caller already names.
    // ======================================================================

    /** Grant a user write access to a site (`DaLiveSiteAccess.grantUserAccess`). */
    grantUserAccess(org: string, site: string, userEmail: string): Promise<GrantAccessResult> {
        return this.siteAccess.grantUserAccess(org, site, userEmail);
    }

    /** Whether a user has access to a site (`DaLiveSiteAccess.hasUserAccess`). */
    hasUserAccess(org: string, site: string, userEmail: string): Promise<HasAccessResult> {
        return this.siteAccess.hasUserAccess(org, site, userEmail);
    }

    /** A summary of a site's permissions (`DaLiveSiteAccess.getPermissionsStatus`). */
    getPermissionsStatus(
        org: string,
        site: string,
    ): Promise<{ configured: boolean; userCount: number; users: string[] }> {
        return this.siteAccess.getPermissionsStatus(org, site);
    }

    /** Drop a deleted site's permission rows (`DaLiveSiteAccess.removeSitePermissions`). */
    removeSitePermissions(org: string, site: string): Promise<GrantAccessResult> {
        return this.siteAccess.removeSitePermissions(org, site);
    }

    /** Remove a user's access to a site (`DaLiveSiteAccess.revokeUserAccess`). */
    revokeUserAccess(org: string, site: string, userEmail: string): Promise<GrantAccessResult> {
        return this.siteAccess.revokeUserAccess(org, site, userEmail);
    }

    /** Everyone with a row on a site's content (`DaLiveContentReaders.listContentReaders`). */
    listContentReaders(org: string, site: string): Promise<ContentReader[]> {
        return this.contentReaders.listContentReaders(org, site);
    }

    /** Let a user read a site's content (`DaLiveContentReaders.grantContentRead`). */
    grantContentRead(
        org: string,
        site: string,
        userEmail: string,
        ownerEmail?: string,
    ): Promise<GrantAccessResult> {
        return this.contentReaders.grantContentRead(org, site, userEmail, ownerEmail);
    }

    /** Stop a user reading a site's content (`DaLiveContentReaders.revokeContentRead`). */
    revokeContentRead(org: string, site: string, userEmail: string): Promise<GrantAccessResult> {
        return this.contentReaders.revokeContentRead(org, site, userEmail);
    }
}
