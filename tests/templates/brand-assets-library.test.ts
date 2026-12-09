/**
 * Every brand's own files reach an existing storefront (EDS-113).
 *
 * Creation and a reset copy a storefront's `brandAssets`. An update brings them with the update of
 * the block library in the same repository (`brandFilesOf`), so a brand whose files are in a
 * repository no library of its own comes from would never be updated, with no error anywhere.
 */

import blockLibraries from '@/features/components/config/block-libraries.json';
import demoPackages from '@/features/components/config/demo-packages.json';
import type { BrandAssetsConfig } from '@/types/demoPackages';

const brands = demoPackages.packages.flatMap((pkg) =>
    Object.entries(pkg.storefronts as Record<string, { brandAssets?: BrandAssetsConfig }>)
        .filter(([, storefront]) => storefront.brandAssets)
        .map(([stack, { brandAssets }]) => ({ pkg: pkg.id, stack, source: brandAssets?.source }))
);

it('finds the brands that have files of their own', () => {
    expect(brands.map(({ pkg }) => pkg)).toContain('bodea');
});

it.each(brands)(
    '$pkg ($stack) has its files in the repository of a block library it always gets',
    ({ pkg, source }) => {
        const own = blockLibraries.libraries.filter((library) =>
            library.nativeForPackages?.includes(pkg)
        );
        expect(own.map((library) => `${library.source.owner}/${library.source.repo}`)).toContain(
            `${source?.owner}/${source?.repo}`
        );
    }
);
