/**
 * `extractReferencedPaths` — the pure path extractor.
 *
 * Split out of `daLiveContentOperations-referenceDiscovery.test.ts` on 2026-09-07
 * (PL-45). The function is DECLARED in `daLiveContentCopy.ts` and only re-exported
 * by `daLiveContentOperations.ts`, so these tests were scored against a module they
 * never constrain. The class tests that shared the file stayed behind, because they
 * DO drive `daLiveContentOperations`.
 *
 * No overlap with `daLiveContentCopy-references.test.ts`, which covers the class's
 * reference-FOLLOWING discovery and never calls this function.
 */

import { extractReferencedPaths } from '@/features/eds/services/daLive/daLiveContentReferences';

describe('extractReferencedPaths', () => {
    const base = 'https://main--boilerplate-b2b--adobe-commerce.aem.live';

    it('extracts an internal relative fragment reference (the /customer/nav case)', () => {
        const html =
            '<body><main><div class="columns"><div><div><a href="/customer/nav">/customer/nav</a></div>' +
            '<div>My account</div></div></div></main></body>';
        expect(extractReferencedPaths(html, base)).toEqual(['/customer/nav']);
    });

    it('normalizes an absolute same-site reference to a site-relative path', () => {
        const html = `<a href="${base}/customer/nav">nav</a>`;
        expect(extractReferencedPaths(html, base)).toEqual(['/customer/nav']);
    });

    it('strips a .html extension and query/hash, and dedups', () => {
        const html =
            '<a href="/customer/nav.html?x=1">a</a><a href="/customer/nav#top">b</a>';
        expect(extractReferencedPaths(html, base)).toEqual(['/customer/nav']);
    });

    it('ignores external hosts, protocol-relative, anchors, mailto, and bare relatives', () => {
        const html = [
            '<a href="https://example.com/foo">ext</a>',
            '<a href="//cdn.example.com/x">proto-rel</a>',
            '<a href="#section">anchor</a>',
            '<a href="mailto:x@y.com">mail</a>',
            '<a href="./relative">rel</a>',
            '<a href="">empty</a>',
        ].join('');
        expect(extractReferencedPaths(html, base)).toStrictEqual([]);
    });

    it("ignores a language switcher's link to another locale (#nolocal)", () => {
        // The template's /store-switcher, measured 2026-12-07: following its French
        // link copied /fr/index into a demo with no French pages (EDS-75).
        const html = '<ul><li><a href="/#nolocal">EN</a></li><li><a href="/fr/#nolocal">FR</a></li></ul>' +
            '<a href="/customer/nav">keep</a>';
        expect(extractReferencedPaths(html, base)).toStrictEqual(['/customer/nav']);
    });

    it('ignores media, assets, icons, and product-overlay paths', () => {
        const html = [
            '<a href="/media_abc123.png">img</a>',
            '<a href="/icons/cart.svg">icon</a>',
            '<a href="/styles/styles.css">css</a>',
            '<a href="/products/some-shirt/SKU-1">pdp</a>',
            '<a href="/customer/nav">keep</a>',
        ].join('');
        expect(extractReferencedPaths(html, base)).toEqual(['/customer/nav']);
    });

    it('extracts a fragment-block path authored as bare text (the real /customer/nav case)', () => {
        // Verbatim from boilerplate-b2b /customer/account.plain.html: the nav is
        // referenced by an EDS fragment block whose cell text IS the path (no <a>).
        const html = '<div class="fragment"><div><div>/customer/nav</div></div></div>';
        expect(extractReferencedPaths(html, base)).toEqual(['/customer/nav']);
    });

    it('finds BOTH a fragment-text ref and an anchor link on the same page', () => {
        const html =
            '<div class="fragment"><div><div>/customer/nav</div></div></div>' +
            '<a href="/fr/">Français</a>';
        expect(extractReferencedPaths(html, base).sort()).toEqual(['/customer/nav', '/fr/']);
    });

    it('does not match a path embedded mid-text (only fragment-block paths)', () => {
        expect(extractReferencedPaths('<div>See /customer/nav for details</div>', base)).toStrictEqual([]);
    });

    it('does NOT match a bare-path leaf outside a fragment block (precision)', () => {
        // A bare path in ordinary content is not a fragment reference — don't over-discover it.
        expect(extractReferencedPaths('<div><div>/some/stray/path</div></div>', base)).toStrictEqual([]);
    });

    it('does not match closing tags or non-path cell text', () => {
        expect(extractReferencedPaths('<div>My account</div><div></div>', base)).toStrictEqual([]);
    });

    describe('a targeted-block names its fragment in a plain cell (EDS-128)', () => {
        // Read 2026-12-10 from the Bodea source home page
        // (main--bodea-source--skukla.aem.live/index.plain.html): the label is "Fragments".
        const bodeaRow = (path: string) =>
            '<div class="targeted-block">\n    <div>\n      <div>Customer Groups</div>\n' +
            '      <div>0</div>\n    </div>\n    <div>\n      <div>Type</div>\n' +
            '      <div>homepage-hero</div>\n    </div>\n    <div>\n      <div>Fragments</div>\n' +
            `      <div>${path}</div>\n    </div>\n  </div>`;

        it('follows the path in a "Fragments" row', () => {
            expect(extractReferencedPaths(bodeaRow('/fragments/hero-5'), base)).toEqual(['/fragments/hero-5']);
        });

        it('follows a "Fragment" row too, the label the B2B template example uses', () => {
            const html =
                '<div class="targeted-block"><div><div>Customer Groups</div><div>1</div></div>' +
                '<div><div>Fragment</div><div>/fragments/member-offer</div></div></div>';
            expect(extractReferencedPaths(html, base)).toEqual(['/fragments/member-offer']);
        });

        it('follows each block on the page (the Bodea home page has two)', () => {
            const html =
                bodeaRow('/fragments/enterprise-platform-hero') + bodeaRow('/fragments/hero-5');
            expect(extractReferencedPaths(html, base).sort()).toEqual([
                '/fragments/enterprise-platform-hero',
                '/fragments/hero-5',
            ]);
        });

        it('follows several paths authored one per line (constructed: .plain.html wraps each in <p>)', () => {
            const html =
                '<div class="targeted-block"><div><div>Fragments</div>' +
                '<div><p>/fragments/hero-5</p><p>/fragments/hero-6</p></div></div></div>';
            expect(extractReferencedPaths(html, base).sort()).toEqual(['/fragments/hero-5', '/fragments/hero-6']);
        });

        it('reads past a styled element in an earlier row (constructed)', () => {
            const html =
                '<div class="targeted-block"><div><div>Type</div><div><span class="icon"></span>hero</div></div>' +
                '<div><div>Fragments</div><div>/fragments/hero-5</div></div></div>';
            expect(extractReferencedPaths(html, base)).toEqual(['/fragments/hero-5']);
        });

        it('reads no other row of the block, and no "Fragments" row outside one', () => {
            const html =
                '<div class="targeted-block"><div><div>Type</div><div>/not/a/fragment</div></div></div>' +
                '<div class="promo-block"><div><div>Fragments</div><div>/fragments/elsewhere</div></div></div>';
            expect(extractReferencedPaths(html, base)).toStrictEqual([]);
        });
    });

    it('returns an empty array when there are no links', () => {
        expect(extractReferencedPaths('<body><main>no links</main></body>', base)).toStrictEqual([]);
    });

    it('does not return the site root', () => {
        expect(extractReferencedPaths(`<a href="/">home</a><a href="${base}/">home2</a>`, base)).toStrictEqual([]);
    });
});
