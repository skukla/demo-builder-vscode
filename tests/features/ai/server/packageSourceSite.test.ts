/**
 * packageSourceSite: a demo package id → its one declared DA.live content source.
 *
 * The page tools reach a site other than the open project's only through this, so
 * every refusal here is a site an agent cannot write to.
 */

import { packageSourceSite } from '@/features/ai/server/packageSourceSite';
import { makeDemoPackage, makeStorefront } from '../../../helpers/demoPackageFixtures';

const source = (org: string, site: string) =>
    makeStorefront({ contentSource: { org, site, indexPath: '/sitemap.json' } });

const PACKAGES = [
    makeDemoPackage({
        id: 'brand',
        name: 'Brand',
        storefronts: {
            'eds-paas': source('acme', 'brand-source'),
            'eds-accs': source('acme', 'brand-source'),
        },
    }),
    makeDemoPackage({
        id: 'headless',
        name: 'Headless',
        storefronts: { 'headless-paas': makeStorefront() },
    }),
    makeDemoPackage({
        id: 'split',
        name: 'Split',
        storefronts: { 'eds-paas': source('acme', 'one'), 'eds-accs': source('acme', 'two') },
    }),
    makeDemoPackage({
        id: 'hostile',
        name: 'Hostile',
        storefronts: { 'eds-paas': source('..', 'x') },
    }),
];

describe('packageSourceSite', () => {
    it('resolves a package whose storefronts share one content source', () => {
        expect(packageSourceSite('brand', PACKAGES)).toEqual({
            ok: true,
            source: { packageId: 'brand', packageName: 'Brand', org: 'acme', site: 'brand-source' },
        });
    });

    it('refuses an unknown id and lists the ids that have a source', () => {
        const r = packageSourceSite('nope', PACKAGES);

        expect(r.ok).toBe(false);
        expect(!r.ok && r.error).toMatch(/"nope"/);
        expect(!r.ok && r.error).toMatch(/brand, split, hostile/);
        expect(!r.ok && r.error).not.toMatch(/headless/);
    });

    it('refuses a package with no content source', () => {
        const r = packageSourceSite('headless', PACKAGES);

        expect(!r.ok && r.error).toMatch(/Headless demo package has no DA.live content source/);
    });

    it('refuses a package whose storefronts name different sources, naming both', () => {
        const r = packageSourceSite('split', PACKAGES);

        expect(!r.ok && r.error).toMatch(/acme\/one, acme\/two/);
    });

    it('refuses a source whose coordinates could restructure a URL', () => {
        expect(packageSourceSite('hostile', PACKAGES).ok).toBe(false);
    });

    it('resolves the shipped Bodea package to its source site', () => {
        // The bundled catalog, on purpose: this is the site the owner's 2026-12-08
        // decision is about, and a move of Bodea's source should show up here.
        expect(packageSourceSite('bodea')).toEqual({
            ok: true,
            source: {
                packageId: 'bodea',
                packageName: 'Bodea',
                org: 'skukla',
                site: 'bodea-source',
            },
        });
    });
});
