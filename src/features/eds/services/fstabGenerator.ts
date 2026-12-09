/**
 * Fstab.yaml Generator
 *
 * Single source of truth for fstab.yaml content generation.
 * Used by project creation, storefront setup, and EDS reset operations.
 *
 * fstab.yaml configures Helix 5:
 * - mountpoints: Maps URL paths to DA.live content sources
 *
 * ## Why fstab.yaml is still written (audit A1, 2026-05-18)
 *
 * Modern Helix content-source registration happens via the Configuration Service
 * (`PUT /config/{org}/sites/{site}.json` with a `content.source` block). At first
 * glance fstab.yaml looks legacy. However, the Helix Admin `DELETE /live` endpoint
 * uses fstab.yaml as a "source exists" guard. Project cleanup (helixService.ts)
 * relies on this: the DA.live Bearer token bypass is the ONLY auth that succeeds
 * when fstab declares a content source — GitHub token and API key both return 403
 * "delete not allowed while source exists" in that scenario.
 *
 * Removing fstab.yaml today would break the unpublish/cleanup flow. Removal is
 * gated on Adobe officially deprecating the fstab-based guard (no announcement
 * at time of writing).
 *
 * Note: Folder mapping (`/products/ -> /products/default` for PDP routing) is
 * deprecated by Adobe (see aem.live/developer/byom). It was never written to
 * fstab.yaml; the legacy `folders:` section is not processed by the Helix 5
 * pipeline. CitiSignal handles `/products/{sku}` via client-side routing.
 */

import { plain, PlainError, plainLine, plainName, type PlainText } from '@/core/utils/plainText';

/**
 * Configuration for fstab.yaml generation
 */
export interface FstabConfig {
    /** DA.live organization name */
    daLiveOrg: string;
    /** DA.live site name */
    daLiveSite: string;
}

/** Validate that an org or site name is safe to embed in a URL path (no newlines, spaces, or colons). */
function validatePathSegment(value: string, what: PlainText): void {
    if (/[\n\r\s:]/.test(value)) {
        throw new PlainError(plainLine`${what} "${plainName(value)}" can't have spaces or colons in it.`);
    }
}

/**
 * Generate fstab.yaml content for Helix 5
 *
 * This is the single source of truth for fstab.yaml format.
 * All code that generates fstab.yaml should use this function.
 *
 * @param config - DA.live organization and site configuration
 * @returns fstab.yaml content string
 *
 * @example
 * const content = generateFstabContent({
 *     daLiveOrg: 'my-org',
 *     daLiveSite: 'my-site',
 * });
 * // Returns:
 * // mountpoints:
 * //   /: https://content.da.live/my-org/my-site/
 */
/**
 * Read the DA.live org and site back out of an `fstab.yaml`: the inverse of
 * {@link generateFstabContent}, matching the one line it writes, and also the
 * nested form a repository configured by hand or by the AEM Code Sync bot
 * carries (`/:` over `url:` and `type: markup`), which is what a colleague's
 * repository most often has — found live 2026-09-12, when a shared storefront
 * read as having no content site at all. A repository whose fstab mounts
 * something else (a SharePoint or Google Drive source, a BYOM markup service)
 * has no DA.live content site to copy, and answers `undefined`.
 *
 * @param text - The file's contents
 * @returns The mounted DA.live org and site, or `undefined`
 */
export function parseFstabContentSource(text: string): { org: string; site: string } | undefined {
    const daLive = 'https:\\/\\/content\\.da\\.live\\/([^/\\s]+)\\/([^/\\s]+)\\/?\\s*$';
    const oneLine = new RegExp(`^\\s*\\/:\\s*${daLive}`, 'm').exec(text);
    const nested = new RegExp(`^\\s*\\/:\\s*\\n\\s+url:\\s*${daLive}`, 'm').exec(text);
    const match = oneLine ?? nested;
    return match ? { org: match[1], site: match[2] } : undefined;
}

export function generateFstabContent(config: FstabConfig): string {
    const { daLiveOrg, daLiveSite } = config;

    validatePathSegment(daLiveOrg, plain('The DA.live organization'));
    validatePathSegment(daLiveSite, plain('The DA.live site'));

    // Simple string format — the standard fstab for DA.live content sources.
    // The Helix admin recognizes content.da.live URLs natively (sourceLocation: "da:...").
    // The nested `url:` + `type: markup` format is for external BYOM markup services only;
    // using it for DA.live causes the admin to treat the source as generic BYOM, which
    // requires Config Service to resolve and returns "invalid fstab" if that registration
    // is absent during a fresh POST preview call.
    return `mountpoints:
  /: https://content.da.live/${daLiveOrg}/${daLiveSite}/
`;
}
