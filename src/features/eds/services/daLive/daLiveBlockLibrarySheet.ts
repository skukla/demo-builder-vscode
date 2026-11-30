/**
 * DaLiveBlockLibrarySheet — the `.da/library/blocks.json` sheet that lists a
 * DA.live site's library blocks, and its "Blocks" section in site config.
 *
 * Writes DA.live's native JSON spreadsheet, reads the sheet's rows, appends one
 * block (read-merge-rewrite, never destructive), removes one block's row, and
 * registers the section. The section title MUST be exactly "Blocks" — DA.live's
 * library UI only renders block lists for that exact name.
 *
 * Split from `daLiveBlockLibraryOperations.ts` (EDS-8, 2026-10-04), which builds
 * one of these and still answers for its public methods. Keep this module
 * `vscode`-free (the MCP server constructs the DA.live stack in a separate Node
 * process).
 *
 * @module features/eds/services/daLive/daLiveBlockLibrarySheet
 */

import { type DaLiveSourceResult } from '../types';
import { DaLiveApiClient } from './daLiveApiClient';
import { DaLiveConfigOperations } from './daLiveConfigOperations';
import { DA_LIVE_BASE_URL, normalizePath } from './daLiveConstants';
import { buildSheetDocument } from './daLiveSpreadsheetUtils';
import { plain, PlainError } from '@/core/utils/plainText';
import type { Logger } from '@/types/logger';

/** What appending one block did to the sheet. */
export type AppendBlockStatus = 'created' | 'appended' | 'renamed' | 'skipped-duplicate';

type SheetRows = Array<Record<string, string>>;

/** True when `row` is the block's own row: its path names the block's page. */
const isRowFor = (row: Record<string, string>, blockId: string): boolean =>
    typeof row.path === 'string' && row.path.endsWith(`/.da/library/blocks/${blockId}`);

/**
 * The sheet's rows with the block under `title`: its own row renamed in place, else a new row
 * appended. Undefined when nothing would change (its own row already has the title, or it has no
 * row and another row already has the title).
 */
function mergeBlockRow(
    rows: SheetRows,
    siteUrl: string,
    block: { blockId: string; title: string },
): { rows: SheetRows; renamed: boolean } | undefined {
    const own = rows.findIndex((row) => isRowFor(row, block.blockId));
    if (own === -1) {
        if (rows.some((row) => row.name === block.title)) return undefined;
        const path = `${siteUrl}/.da/library/blocks/${block.blockId}`;
        return { rows: [...rows, { name: block.title, path }], renamed: false };
    }
    if (rows[own].name === block.title) return undefined;
    const renamed = rows.map((row, index) => (index === own ? { ...row, name: block.title } : row));
    return { rows: renamed, renamed: true };
}

/** The block-library sheet of one DA.live site. */
export class DaLiveBlockLibrarySheet {
    constructor(
        private readonly apiClient: DaLiveApiClient,
        private readonly configOps: DaLiveConfigOperations,
        private readonly logger: Logger,
    ) {}

    /**
     * Create a JSON spreadsheet in DA.live's native format
     *
     * DA.live stores spreadsheets as .json files with a specific format.
     * This method creates the JSON directly and uploads it.
     *
     * @param org - Organization name
     * @param site - Site name
     * @param destPath - Destination path (without extension - .json will be added)
     * @param headers - Column headers (will be used as keys in data objects)
     * @param rows - Array of row data (each row is an object with keys matching headers)
     * @param options - Options {overwrite}
     * @returns Result with success status and path
     */
    async createJsonSpreadsheet(
        org: string,
        site: string,
        destPath: string,
        headers: string[],
        rows: Array<Record<string, string>>,
        options: { overwrite?: boolean } = {},
    ): Promise<DaLiveSourceResult> {
        const token = await this.apiClient.getImsToken();

        // DA.live's native sheet document: one sheet, named `data`.
        const spreadsheetJson = buildSheetDocument([{ name: 'data', rows, columns: headers }]);

        // Upload with .json extension
        const normalized = normalizePath(destPath);
        const jsonPath = normalized.endsWith('.json') ? normalized : `${normalized}.json`;
        const url = `${DA_LIVE_BASE_URL}/source/${org}/${site}/${jsonPath}`;

        const formData = new FormData();
        formData.append(
            'data',
            new Blob([JSON.stringify(spreadsheetJson)], {
                type: 'application/json',
            }),
        );
        if (options.overwrite) formData.append('overwrite', 'true');

        const response = await this.apiClient.fetchWithRetry(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formData,
        });

        const resultPath = `/${jsonPath}`;
        if (response.ok) return { success: true, path: resultPath };
        if (response.status === 409) {
            return {
                success: false,
                path: resultPath,
                error: plain('Document already exists. Use overwrite option to replace.'),
            };
        }
        return {
            success: false,
            path: resultPath,
            error: `Failed to create spreadsheet: ${response.status} ${response.statusText}`,
        };
    }

    /**
     * Append a single block to the `.da/library/blocks.json` sheet (non-destructive).
     *
     * Sibling to the full rebuild (`writeStorefrontBlockLibrary`): this method preserves
     * existing rows via a read-merge-rewrite cycle and is safe to call repeatedly
     * (e.g., from the AI promotion path). It never calls `deleteSource`.
     *
     * Flow:
     *   1. GET `.da/library/blocks.json` (404 → start with empty rows).
     *   2. The block's own row (its path ends `/.da/library/blocks/<blockId>`) already
     *      named `title`, or no own row but a row named `title`: return
     *      `{ status: 'skipped-duplicate' }` without writing.
     *   3. Its own row under another name is renamed in place (`'renamed'`); otherwise
     *      `{ name: title, path: content.da.live/<org>/<site>/.da/library/blocks/<blockId> }`
     *      is appended. Rewritten via `createJsonSpreadsheet` with `overwrite: true`.
     *   4. Re-invoke `updateSiteConfig` with the `"Blocks"` section so the library
     *      registration is present. The section title MUST be exactly "Blocks" —
     *      DA.live's library UI only renders block lists for that exact name.
     *
     * @param org - Destination organization
     * @param site - Destination site name
     * @param block - Block descriptor `{ blockId, title }`
     * @returns Status of the sheet operation and whether the library section
     *          was registered in site config.
     * @throws Propagates non-404 HTTP errors from the initial GET without writing.
     */
    async appendBlockToLibrary(
        org: string,
        site: string,
        block: { blockId: string; title: string },
    ): Promise<{
        status: AppendBlockStatus;
        siteConfigRegistered: boolean;
    }> {
        const token = await this.apiClient.getImsToken();
        const sheetPath = '.da/library/blocks.json';
        const sheetUrl = `${DA_LIVE_BASE_URL}/source/${org}/${site}/${sheetPath}`;

        // Step 1: read existing rows. 404 → empty; other non-OK → throw.
        const existingRows = await this.readBlockLibraryRows(sheetUrl, token);
        const sheetExisted = existingRows !== null;
        const rows = existingRows ?? [];

        // Step 2: idempotency check.
        const merged = mergeBlockRow(rows, `https://content.da.live/${org}/${site}`, block);
        if (!merged) {
            // Still re-register the site config — caller may be repairing a config
            // drift even when the row already exists.
            const configRegistered = await this.registerBlocksLibrarySection(org, site);
            return { status: 'skipped-duplicate', siteConfigRegistered: configRegistered };
        }

        // Step 3: rewrite. `createJsonSpreadsheet` writes with `overwrite: true`,
        // so the read-merge-rewrite cycle preserves all pre-existing rows.
        const mergedRows = merged.rows;
        const writeResult = await this.createJsonSpreadsheet(
            org,
            site,
            '.da/library/blocks',
            ['name', 'path'],
            mergedRows,
            { overwrite: true },
        );
        if (!writeResult.success) {
            throw new PlainError(
                plain('Failed to write block library sheet'),
                `Failed to write block library sheet: ${writeResult.error ?? 'unknown error'}`,
            );
        }

        // Step 4: register the "Blocks" section (idempotent on DA.live's side).
        const configRegistered = await this.registerBlocksLibrarySection(org, site);

        const appended = sheetExisted ? 'appended' : 'created';
        return {
            status: merged.renamed ? 'renamed' : appended,
            siteConfigRegistered: configRegistered,
        };
    }

    /**
     * Remove the block's row from `.da/library/blocks.json` and rewrite the
     * sheet with the remaining rows. Matches the row by blockId via its `path`
     * (the caller has no title). 404 sheet or no matching row → `'absent'`.
     */
    async removeBlockLibraryRow(
        org: string,
        site: string,
        blockId: string,
    ): Promise<'removed' | 'absent'> {
        const token = await this.apiClient.getImsToken();
        const sheetPath = '.da/library/blocks.json';
        const sheetUrl = `${DA_LIVE_BASE_URL}/source/${org}/${site}/${sheetPath}`;

        const existingRows = await this.readBlockLibraryRows(sheetUrl, token);
        if (existingRows === null) {
            return 'absent'; // sheet not present (404)
        }

        const remaining = existingRows.filter((r) => !isRowFor(r, blockId));
        if (remaining.length === existingRows.length) {
            return 'absent'; // no matching row — nothing to rewrite
        }

        const writeResult = await this.createJsonSpreadsheet(
            org,
            site,
            '.da/library/blocks',
            ['name', 'path'],
            remaining,
            { overwrite: true },
        );
        if (!writeResult.success) {
            throw new PlainError(
                plain('Failed to rewrite block library sheet'),
                `Failed to rewrite block library sheet: ${writeResult.error ?? 'unknown error'}`,
            );
        }
        return 'removed';
    }

    /**
     * The rows of the site's `.da/library/blocks.json`; null when there is no
     * sheet (404). Throws for any other failure, so a caller never rewrites a
     * sheet it could not read.
     */
    async readBlocksSheetRows(
        org: string,
        site: string,
    ): Promise<Array<Record<string, string>> | null> {
        return this.readSheetRows(org, site, '.da/library/blocks.json');
    }

    /** The rows of any of the site's library sheets (`sheetPath` ends `.json`), as above. */
    async readSheetRows(
        org: string,
        site: string,
        sheetPath: string,
    ): Promise<Array<Record<string, string>> | null> {
        const token = await this.apiClient.getImsToken();
        const sheetUrl = `${DA_LIVE_BASE_URL}/source/${org}/${site}/${sheetPath}`;
        return this.readBlockLibraryRows(sheetUrl, token);
    }

    /**
     * Read the current `.da/library/blocks.json` sheet rows.
     *
     * Returns `null` when the sheet is missing (HTTP 404). Throws for any other
     * non-OK response so the caller does not silently overwrite a sheet it
     * cannot read.
     */
    private async readBlockLibraryRows(
        sheetUrl: string,
        token: string,
    ): Promise<Array<Record<string, string>> | null> {
        const response = await this.apiClient.fetchWithRetry(sheetUrl, {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 404) return null;
        if (!response.ok) {
            throw this.apiClient.createErrorFromResponse(response, plain('read block library sheet'));
        }
        const sheet = (await response.json()) as {
            data?: { data?: Array<Record<string, string>> };
        };
        return sheet?.data?.data ?? [];
    }

    /**
     * Register (or re-register) the "Blocks" library section in site config.
     *
     * Returns `true` on success, `false` on a non-fatal failure (logged but not
     * thrown — the sheet write has already succeeded and the caller may still
     * be useful with a stale config).
     *
     * Keeps the config's other `library` rows (a Templates row): the sheet is
     * replaced whole on each write, so Blocks alone would drop them.
     */
    async registerBlocksLibrarySection(org: string, site: string): Promise<boolean> {
        const result = await this.configOps.updateSiteConfig(
            org,
            site,
            [{
                title: 'Blocks',
                path: `https://content.da.live/${org}/${site}/.da/library/blocks.json`,
            }],
            { keepOtherRows: true },
        );
        if (!result.success) {
            this.logger.warn(
                `[DA.live] Failed to register Blocks library section: ${result.error}`,
            );
            return false;
        }
        return true;
    }

}
