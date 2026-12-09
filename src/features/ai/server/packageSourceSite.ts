/**
 * A demo package's shared DA.live content source, as a page-tool target.
 *
 * `read_page`, `write_page` and `publish_page` act on the open project's storefront.
 * Given `demoPackage`, they act on that package's declared `contentSource` instead:
 * the site every new project of that package copies its pages from (owner,
 * 2026-12-08). A defect on the source reaches every project made after it, so this
 * is where such a defect is fixed.
 *
 * The package id is the only way in. The tools still take no free-form org/site:
 * a site that no bundled package declares as its `contentSource` cannot be named.
 *
 * vscode-free on purpose: the consent dialog's copy (`agentAlertCopy.ts`) resolves
 * the same id to name the site in the dialog.
 *
 * @module features/ai/server/packageSourceSite
 */

import { isSafeCoordinate } from './siteCoordinate';
import { plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { bundledDemoPackages } from '@/features/components/services/storefrontResolver';
import type { DemoPackage } from '@/types/demoPackages';

/** A package's content source, resolved. */
export interface PackageSource {
    packageId: string;
    packageName: string;
    org: string;
    site: string;
}

/**
 * The site as the refusals and the consent dialog name it: "skukla/bodea-source, the Bodea
 * demo package's shared content source that new Bodea projects copy their pages from".
 *
 * @param source - the resolved source
 * @returns the words
 */
export function sourceSiteWords(source: PackageSource): PlainText {
    const name = plainName(source.packageName);
    return plainLine`${plainName(`${source.org}/${source.site}`)}, the ${name} demo package's shared content source that new ${name} projects copy their pages from`;
}

/** The source, or the sentence saying why there is none. */
export type PackageSourceResult =
    | { ok: true; source: PackageSource }
    | { ok: false; error: PlainText };

/** Distinct `org/site` content sources across a package's storefronts. */
function contentSourcesOf(pkg: DemoPackage): Array<{ org: string; site: string }> {
    const seen = new Map<string, { org: string; site: string }>();
    for (const storefront of Object.values(pkg.storefronts ?? {})) {
        const source = storefront.contentSource;
        if (source?.org && source.site)
            seen.set(`${source.org}/${source.site}`, { org: source.org, site: source.site });
    }
    return [...seen.values()];
}

/** Ids of the packages that declare a content source, for a refusal. */
function idsWithSources(packages: readonly DemoPackage[]): PlainText {
    return plainName(
        packages
            .filter((p) => contentSourcesOf(p).length > 0)
            .map((p) => p.id)
            .join(', '),
    );
}

/**
 * Resolve a demo package id to its one declared DA.live content source.
 *
 * Refuses an unknown id, a package with no content source, a package whose
 * storefronts name different sources (the id alone would not say which), and a
 * source whose coordinates fail `isSafeCoordinate`.
 *
 * @param packageId - a bundled demo package id, e.g. "bodea"
 * @param packages - the catalog; defaults to the bundled demo-packages.json
 * @returns the source, or the refusal
 */
export function packageSourceSite(
    packageId: string,
    packages: readonly DemoPackage[] = bundledDemoPackages,
): PackageSourceResult {
    const pkg = packages.find((p) => p.id === packageId);
    if (!pkg) {
        return {
            ok: false,
            error: plainLine`No demo package has the id "${plainName(packageId)}". Packages with a content source: ${idsWithSources(packages)}.`,
        };
    }
    const sources = contentSourcesOf(pkg);
    const name = plainName(pkg.name);
    if (sources.length === 0) {
        return {
            ok: false,
            error: plainLine`The ${name} demo package has no DA.live content source.`,
        };
    }
    if (sources.length > 1) {
        const names = plainName(sources.map((s) => `${s.org}/${s.site}`).join(', '));
        return {
            ok: false,
            error: plainLine`The ${name} demo package's storefronts name different content sources (${names}), so the package id alone does not say which site to use.`,
        };
    }
    const [{ org, site }] = sources;
    if (!isSafeCoordinate(org) || !isSafeCoordinate(site)) {
        return {
            ok: false,
            error: plainLine`The ${name} demo package's content source is not a valid site name.`,
        };
    }
    return { ok: true, source: { packageId: pkg.id, packageName: pkg.name, org, site } };
}
