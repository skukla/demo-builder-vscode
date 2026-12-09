/**
 * Patch target policy
 *
 * Code patches are fetched from a public repo and written into the colleague's
 * storefront. Nothing currently restricts which files a patch may name, so a
 * ledger entry could target `package.json` (a dependency addition runs
 * arbitrary code at install time and persists) or `.github/workflows/*` (takes
 * over that repo's CI and its secrets).
 *
 * This check lives in the extension deliberately. Branch protection and CI on
 * the patches repo fail at exactly the moment they are needed — an account
 * compromise takes the workflow with it. A check at the point of consumption
 * is the only one that holds.
 *
 * The allowlist is derived from the targets the live ledgers use: scripts and
 * blocks. Anything broader than actual usage is surface we do not need.
 */

import { checkPatchTarget } from '@/features/eds/services/patches/patchTargetPolicy';

/**
 * The targets the code-patch ledgers in skukla/eds-demo-patches name at its
 * release v1.1.10 (b2b and citisignal-b2b, read 2026-12-08), plus the two
 * stylesheets the Demo Team colour patches add (EDS-82, EDS-83). A sample of
 * real use, not a list kept complete: a new ledger target needs no edit here.
 */
const REAL_TARGETS = [
    'blocks/header/header.js',
    'blocks/product-list-page/product-list-page.js',
    'blocks/product-teaser/product-teaser.js',
    'blocks/table/table.css',
    'blocks/tabs/tabs.css',
    'scripts/__dropins__/tools/lib/aem/assets.js',
    'scripts/commerce.js',
    'scripts/initializers/pdp.js',
];

describe('checkPatchTarget', () => {
    describe('allows what the ledgers actually patch', () => {
        it.each(REAL_TARGETS)('allows %s', (target) => {
            expect(checkPatchTarget(target).allowed).toBe(true);
        });

        it('allows a nested path under an approved prefix', () => {
            expect(checkPatchTarget('scripts/a/b/c/deep.js').allowed).toBe(true);
        });
    });

    describe('refuses the targets that make this matter', () => {
        it('refuses package.json', () => {
            // A dependency addition executes arbitrary code at install time and
            // survives in the colleague's repo.
            const result = checkPatchTarget('package.json');
            expect(result.allowed).toBe(false);
            expect(result.reason).toBeTruthy();
        });

        it('refuses workflow files', () => {
            // Write access to CI is write access to that repo's secrets.
            expect(checkPatchTarget('.github/workflows/deploy.yml').allowed).toBe(false);
        });

        it('refuses dotfiles carrying configuration', () => {
            expect(checkPatchTarget('.env').allowed).toBe(false);
            expect(checkPatchTarget('.npmrc').allowed).toBe(false);
        });
    });

    describe('refuses attempts to escape the allowed prefixes', () => {
        it.each([
            ['parent traversal', '../package.json'],
            ['traversal mid-path', 'blocks/../package.json'],
            ['traversal after a valid prefix', 'scripts/../../etc/passwd'],
            ['absolute path', '/etc/passwd'],
            ['leading slash on an allowed prefix', '/scripts/commerce.js'],
        ])('refuses %s', (_label, target) => {
            expect(checkPatchTarget(target).allowed).toBe(false);
        });
    });

    describe('refuses anything outside the two approved prefixes', () => {
        it.each([
            'head.html',
            '404.html',
            'fstab.yaml',
            'tools/quick-edit/quick-edit.js',
            'blocksy/header/header.js',
            'Blocks/header/header.js',
        ])('refuses %s', (target) => {
            expect(checkPatchTarget(target).allowed).toBe(false);
        });

        it('refuses other files even under an approved prefix', () => {
            // Matching actual usage keeps the rule tight; a future patch of
            // another kind fails loudly and we widen the rule deliberately.
            expect(checkPatchTarget('scripts/styles.css').allowed).toBe(false);
            expect(checkPatchTarget('blocks/header/header.json').allowed).toBe(false);
            expect(checkPatchTarget('blocks/tabs/tabs.html').allowed).toBe(false);
        });

        it("allows a block's own stylesheet", () => {
            // Widened deliberately (EDS-82, EDS-83): the demo team's tabs and
            // table use colours the B2B template never defines. A block's
            // JavaScript, already allowed, can set any style, so its stylesheet
            // lets a patch do nothing it could not do before.
            expect(checkPatchTarget('blocks/tabs/tabs.css').allowed).toBe(true);
            expect(checkPatchTarget('blocks/table/table.css').allowed).toBe(true);
        });
    });

    describe('refuses malformed input rather than guessing', () => {
        it.each([
            ['empty', ''],
            ['whitespace', '   '],
            ['just a slash', '/'],
        ])('refuses %s', (_label, target) => {
            expect(checkPatchTarget(target).allowed).toBe(false);
        });
    });

    describe('every refusal names the rule that refused it', () => {
        // The reason reaches the patch report, so a refused patch is visible
        // rather than a silent no-op — and WHICH rule refused it is what tells a
        // patch author to move the file rather than rename it.
        //
        // Checking only `allowed` made the four guards interchangeable: each one
        // could be deleted, or have its condition inverted, and a later rule
        // still returned false for the same input. Whitespace is the clearest
        // case — with the emptiness check gone, '   ' is refused for sitting
        // outside blocks/ and scripts/, which is true and useless.
        it.each<[string, RegExp]>([
            ['', /empty/i],
            ['   ', /empty/i],
            ['/etc/passwd', /absolute path/i],
            ['/scripts/commerce.js', /absolute path/i],
            ['../package.json', /path escape/i],
            ['blocks/../package.json', /path escape/i],
            ['blocks\\header\\header.js', /path escape/i],
            ['package.json', /permitted directories/i],
            ['blocksy/header/header.js', /permitted directories/i],
            ['scripts/styles.css', /stylesheet outside blocks\//i],
            ['blocks/header/header.json', /not a \.js file/i],
        ])('refuses %j and says why', (target, reason) => {
            const result = checkPatchTarget(target);

            expect(result.allowed).toBe(false);
            expect(result.reason).toMatch(reason);
        });
    });
});
