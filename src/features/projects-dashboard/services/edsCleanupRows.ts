/**
 * The result rows a delete's online cleanup adds for what AEM serves: the product pages,
 * the site's code and its Configuration Service record. Each is a success row only when
 * nothing is left, and otherwise carries its sentence, so "deleted" is never said over
 * something that may still be there.
 *
 * Split from `edsExternalCleanup.ts` (EDS-73), which runs the steps these report.
 */

import type { CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';
import type { ProductPageRemovalResult } from '@/features/eds/services/storefront/productPageRemoval';
import type { SiteRegistrationRemoval } from '@/features/eds/services/storefront/siteRegistrationRemoval';
import type { CodeRemovalResult } from '@/features/eds/services/storefront/storefrontCodeRemoval';

/** The product pages' outcome (EDS-26): refused, live-only or could not list is shown with its sentence. */
export function reportProductPages(
    productPages: ProductPageRemovalResult | undefined,
    site: string,
    results: CleanupResultItem[],
): void {
    if (!productPages || productPages.status === 'nothing') return;
    const clean = productPages.status === 'removed';
    results.push({
        type: 'helix',
        name: `product pages, ${site}`,
        success: clean,
        ...(clean ? {} : { error: productPages.summary }),
    });
}

/** What happened to the site's code on aem.live (EDS-67). */
export function reportSiteCode(
    code: CodeRemovalResult | undefined,
    githubRepo: string,
    results: CleanupResultItem[],
): void {
    if (!code) return;
    results.push({
        type: 'helix',
        name: `site code, ${githubRepo}`,
        success: code.summary === undefined,
        ...(code.summary ? { error: code.summary } : {}),
    });
}

/** What happened to the site's AEM Configuration Service record (EDS-73). */
export function reportSiteConfig(
    record: SiteRegistrationRemoval | undefined,
    githubRepo: string,
    results: CleanupResultItem[],
): void {
    if (!record) return;
    const name = `site configuration, ${githubRepo}`;
    if (record.removed) {
        results.push({ type: 'helix', name, success: true });
        return;
    }
    const detail = record.agentDetail ? { agentDetail: record.agentDetail } : {};
    results.push({ type: 'helix', name, success: false, error: record.summary, ...detail });
}
