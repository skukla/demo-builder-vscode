/**
 * Demo Packages Tests - Bodea package details (thin-layer B2B shape)
 *
 * Structural pins for the bodea package in demo-packages.json:
 * - Hidden rollout state, mesh/addon posture, B2B configFlags pair
 * - Thin-layer shape: boilerplate-b2b-template + b2b codePatchSource/codePatches
 * - Content sources (skukla/bodea-source + account-chrome overlay)
 * - brandAssets vendor point (theme CSS + customer-group module + head snippet)
 *
 * Split out of demo-packages-data.test.ts (max-lines); the generic
 * cross-package validations live there.
 */

import * as fs from 'fs';
import * as path from 'path';

interface DemoPackage {
    id: string;
    hidden?: boolean;
    requiresMesh?: boolean;
    addons?: Record<string, 'required' | 'optional' | 'excluded'>;
    configFlags?: Record<string, boolean>;
    /** Optional per-key, so an absent entry means "inherit the env var's own default". */
    configDefaults?: Record<string, string>;
    storefronts: Record<string, Record<string, unknown>>;
}

interface DemoPackagesConfig {
    packages: DemoPackage[];
}

describe('demo-packages.json — bodea package details (thin-layer B2B shape)', () => {
    let packagesConfig: DemoPackagesConfig;
    let schema: Record<string, unknown>;

    beforeAll(() => {
        const packagesPath = path.join(
            __dirname,
            '../../src/features/components/config/demo-packages.json'
        );
        const schemaPath = path.join(
            __dirname,
            '../../src/features/components/config/demo-packages.schema.json'
        );
        packagesConfig = JSON.parse(fs.readFileSync(packagesPath, 'utf-8'));
        schema = JSON.parse(fs.readFileSync(schemaPath, 'utf-8'));
    });

    function getBodea(): DemoPackage {
        const pkg = packagesConfig.packages.find((p) => p.id === 'bodea');
        expect(pkg).toBeDefined();
        return pkg!;
    }

    /**
     * SHIPPED 2026-08-17. The package landed `hidden: true` by design — the plan's
     * rollout step made unhiding the release itself — and stayed hidden until all
     * four pre-unhide items were closed: the store scope read live from the
     * instance, group-hash portability answered, the configurator keeper settled
     * by the port, and VIP nav gating deleted rather than deferred.
     *
     * Asserted rather than deleted, because `hidden` is what decides whether
     * anyone can pick this package: flipping it back would otherwise be a silent
     * one-character regression in a config file.
     */
    it('should exist and be selectable', () => {
        const pkg = getBodea();
        expect(pkg.hidden).toBe(false);
    });

    it('should not require mesh', () => {
        const pkg = getBodea();
        expect(pkg.requiresMesh).toBe(false);
    });

    it('should pin the store scope verified against the seeded backend', () => {
        // Load-bearing: a wrong scope yields an empty catalog with no error, and
        // nothing else in the suite pins these values.
        //
        // Was `base` / `main_website_store` / `default` — measured 2026-08-15, and
        // correct at the time in that those codes existed. But they are the GENERIC
        // Main Website, shared with `custom` and `isle5`, so two branded demos on one
        // instance landed on top of each other.
        //
        // A Bodea website/store/store view was created 2026-08-17 and these codes read
        // live from the instance's store structure rather than assumed from the name:
        // websites now carry `bodea` (Bodea Website, id 3), groups `bodea_store`, views
        // `bodea_us`. That matches the CitiSignal pattern, the only other branded
        // package with a scope of its own.
        const pkg = getBodea();
        const cfg = pkg.configDefaults ?? {};
        expect(cfg.ADOBE_COMMERCE_WEBSITE_CODE).toBe('bodea');
        expect(cfg.ADOBE_COMMERCE_STORE_CODE).toBe('bodea_store');
        expect(cfg.ADOBE_COMMERCE_STORE_VIEW_CODE).toBe('bodea_us');
        expect(cfg.ACCS_WEBSITE_CODE).toBe('bodea');
        expect(cfg.ACCS_STORE_CODE).toBe('bodea_store');
        expect(cfg.ACCS_STORE_VIEW_CODE).toBe('bodea_us');
    });

    it('should not override AEM_ASSETS_ENABLED — AEM Assets is where Bodea images live', () => {
        // Product images are AEM's job for this brand by design, and the env var's own
        // default is already "true", so bodea inherits it exactly as every other
        // package does. This was briefly overridden to "false" to work around a data
        // gap (3 of 26 products carried assets); that turned a temporary catalog state
        // into a permanent package decision and hid the integration the demo exists to
        // show. Fix the data, not the flag.
        const pkg = getBodea();
        const cfg = pkg.configDefaults ?? {};
        expect(cfg.AEM_ASSETS_ENABLED).toBeUndefined();
    });

    it('should exclude the adobe-commerce-aco addon', () => {
        const pkg = getBodea();
        expect(pkg.addons).toBeDefined();
        expect(pkg.addons!['adobe-commerce-aco']).toBe('excluded');
    });

    it('should have exactly the B2B configFlags pair (booleans only)', () => {
        const pkg = getBodea();
        expect(pkg.configFlags).toEqual({
            'commerce-b2b-enabled': true,
            'commerce-companies-enabled': true,
        });
    });

    it('should have eds-paas and eds-accs storefronts', () => {
        const pkg = getBodea();
        expect(Object.keys(pkg.storefronts).sort()).toEqual(['eds-accs', 'eds-paas']);
    });

    it('should use the boilerplate-b2b-template as template repo for both storefronts', () => {
        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            expect(sf.templateOwner).toBe('adobe-commerce');
            expect(sf.templateRepo).toBe('boilerplate-b2b-template');
        });
    });

    it('should have codePatchSource pinning the b2b patch family for both storefronts', () => {
        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            expect(sf.codePatchSource).toEqual({
                owner: 'skukla',
                repo: 'eds-demo-patches',
                path: 'b2b',
                lkgFile: 'b2b/last-known-good',
            });
        });
    });

    it('should carry the same b2b codePatches as the starter package', () => {
        // Parity is against the real starter package, read from the same
        // config — not a hardcoded copy that silently drifts.
        const starter = packagesConfig.packages.find((p) => p.id === 'starter');
        expect(starter).toBeDefined();
        const customPatches = starter!.storefronts['eds-paas'].codePatches as string[];
        expect(customPatches.length).toBeGreaterThan(0);

        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            expect(sf.codePatches).toEqual(customPatches);
        });
    });

    it('should source content from skukla/bodea-source for both storefronts', () => {
        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            expect(sf.contentSource).toEqual({
                org: 'skukla',
                site: 'bodea-source',
                // bodea-source publishes /sitemap.json, not the default
                // /full-index.json — the index fallback 404s without this.
                indexPath: '/sitemap.json',
            });
        });
    });

    it('should overlay the account chrome from adobe-commerce/boilerplate-b2b', () => {
        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            expect(sf.accountContentSource).toEqual({
                org: 'adobe-commerce',
                site: 'boilerplate-b2b',
            });
        });
    });

    it('should carry brandAssets sourcing theme, customer-group and rack-finder schema from skukla/bodea-source@main', () => {
        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            const brandAssets = sf.brandAssets as
                | {
                      source: Record<string, unknown>;
                      files: unknown;
                  }
                | undefined;
            expect(brandAssets).toBeDefined();
            expect(brandAssets!.source).toEqual({
                owner: 'skukla',
                repo: 'bodea-source',
                branch: 'main',
            });
            // The rack-finder schema rides here rather than in DA content because
            // the content bus rejects non-sheet JSON ("error from content-bus") —
            // guided-selling-luxe fetches it from the code bus at site root.
            expect(brandAssets!.files).toEqual([
                { from: 'styles/bodea-theme.css', to: 'styles/bodea-theme.css' },
                { from: 'scripts/bodea-customer-group.js', to: 'scripts/bodea-customer-group.js' },
                // The library's form block imports it, and a library install copies only
                // block folders (EDS-78).
                { from: 'scripts/submit-json.js', to: 'scripts/submit-json.js' },
                {
                    from: 'data/guided-selling/bodea-rack-finder.json',
                    to: 'data/guided-selling/bodea-rack-finder.json',
                },
            ]);
        });
    });

    it('should vendor a head snippet linking the theme and the customer-group module', () => {
        const pkg = getBodea();
        Object.values(pkg.storefronts).forEach((sf) => {
            const headSnippet = (sf.brandAssets as { headSnippet?: string } | undefined)
                ?.headSnippet;
            expect(headSnippet).toContain('<link rel="stylesheet" href="/styles/bodea-theme.css">');
            // The storefront's security policy runs only scripts with its nonce (EDS-122).
            expect(headSnippet).toContain(
                '<script nonce="aem" type="module" src="/scripts/bodea-customer-group.js"></script>'
            );
        });
    });

    it('schema declares brandAssets on storefronts (data-driven vendor point)', () => {
        const defs = schema.definitions as Record<string, { properties?: Record<string, unknown> }>;
        expect(defs.storefront.properties).toHaveProperty('brandAssets');
        expect(defs).toHaveProperty('brandAssets');
    });
});
