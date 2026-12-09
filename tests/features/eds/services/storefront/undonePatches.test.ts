/**
 * Which local files lost a Demo Builder code patch, and whether the loss is ALL that changed
 * (EDS-131).
 *
 * The storefront's `postinstall` copies Adobe's dropin files over the copy, so an `npm install`
 * puts back the unpatched original of a file a Demo Builder patch rewrites. Pushing it would
 * take the fix off the live site. The proof that a file is exactly that original: applying the
 * patch to it gives back GitHub's file, character for character.
 */

import type { CodePatch } from '@/features/eds/services/patches/codePatchRegistry';
import {
    describePatchesPutBack,
    sortUndonePatches,
} from '@/features/eds/services/storefront/undonePatches';

const PATCH: CodePatch = {
    id: 'sku-sanitize',
    target: 'scripts/__dropins__/tools/lib/aem/assets.js',
    description: 'test patch',
    precondition: 'const sku = raw;',
    replacement: 'const sku = sanitize(raw);',
};

const ORIGINAL = 'export function a(raw) {\n  const sku = raw;\n  return sku;\n}\n';
const PATCHED = ORIGINAL.replace(PATCH.precondition, PATCH.replacement);

describe('sortUndonePatches', () => {
    it('puts back a file that is exactly the unpatched original', () => {
        const sorted = sortUndonePatches(
            [{ path: PATCH.target, local: ORIGINAL, head: PATCHED }],
            [PATCH]
        );

        expect(sorted.putBack).toEqual([{ path: PATCH.target, patchIds: ['sku-sanitize'] }]);
        expect(sorted.needAnswer).toStrictEqual([]);
    });

    it('asks when the file lost the patch AND carries another change', () => {
        const edited = ORIGINAL.replace('return sku;', 'return sku.trim();');

        const sorted = sortUndonePatches(
            [{ path: PATCH.target, local: edited, head: PATCHED }],
            [PATCH]
        );

        expect(sorted.putBack).toStrictEqual([]);
        expect(sorted.needAnswer).toEqual([{ path: PATCH.target, patchIds: ['sku-sanitize'] }]);
    });

    it('leaves alone a patched file that still holds its fix, whatever else changed', () => {
        const edited = PATCHED.replace('return sku;', 'return sku.trim();');

        const sorted = sortUndonePatches(
            [{ path: PATCH.target, local: edited, head: PATCHED }],
            [PATCH]
        );

        expect(sorted).toEqual({ putBack: [], needAnswer: [] });
    });

    it('leaves alone a changed file no patch targets', () => {
        const sorted = sortUndonePatches(
            [{ path: 'blocks/hero/hero.js', local: ORIGINAL, head: PATCHED }],
            [PATCH]
        );

        expect(sorted).toEqual({ putBack: [], needAnswer: [] });
    });

    it("leaves alone a file whose GitHub copy never held the fix (the patch is not this storefront's)", () => {
        const sorted = sortUndonePatches(
            [{ path: PATCH.target, local: ORIGINAL, head: ORIGINAL + '// x\n' }],
            [PATCH]
        );

        expect(sorted).toEqual({ putBack: [], needAnswer: [] });
    });

    it('proves two patches on one file together', () => {
        const second: CodePatch = {
            ...PATCH,
            id: 'sku-return',
            precondition: 'return sku;',
            replacement: 'return String(sku);',
        };
        const both = PATCHED.replace(second.precondition, second.replacement);

        const sorted = sortUndonePatches(
            [{ path: PATCH.target, local: ORIGINAL, head: both }],
            [PATCH, second]
        );

        expect(sorted.putBack).toEqual([
            { path: PATCH.target, patchIds: ['sku-sanitize', 'sku-return'] },
        ]);
    });
});

describe('describePatchesPutBack', () => {
    const putBack = [{ path: PATCH.target, patchIds: ['sku-sanitize'] }];

    it('says the fix went back before pushing when the sync pushed', () => {
        expect(describePatchesPutBack(putBack, true)).toMatch(
            /^Demo Builder put its fix back in scripts\/__dropins__\/tools\/lib\/aem\/assets\.js before pushing: /,
        );
    });

    it('does not say "before pushing" when nothing was pushed', () => {
        const said = describePatchesPutBack(putBack, false);

        expect(said).toMatch(/^Demo Builder put its fix back in \S+: /);
        expect(said).not.toContain('pushing');
    });

    it('says nothing when nothing was put back', () => {
        expect(describePatchesPutBack([], true)).toBeUndefined();
    });
});
