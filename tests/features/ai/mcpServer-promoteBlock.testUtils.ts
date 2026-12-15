/**
 * Fixtures shared by the promote_block_to_library suites (`mcpServer-promoteBlock*.test.ts`).
 *
 * Holds no `jest.mock`: each suite declares its own module walls, because a factory must sit in
 * the test file to be hoisted above its imports.
 */

import { fsProm, toolHandlers, STOREFRONT_PATH } from './mcpServer.testUtils';

export const BLOCK_ID = 'promo-banner';
export const BLOCK_TITLE = 'Promo Banner';
export const BLOCK_HTML = '<div class="promo-banner">Save 20% today</div>';
export const DA_LIVE_ORG = 'user-org';
export const DA_LIVE_SITE = 'user-site';
export const GITHUB_OWNER = 'user-org';
export const GITHUB_SITE = 'user-site';

export function manifestWith(opts: { includeStorefront?: boolean; includeDaLive?: boolean } = {}) {
    const { includeStorefront = true, includeDaLive = true } = opts;
    return {
        name: 'my-project',
        status: 'ready',
        componentInstances: includeStorefront
            ? {
                  'eds-storefront': {
                      path: STOREFRONT_PATH,
                      metadata: includeDaLive
                          ? {
                                daLiveOrg: DA_LIVE_ORG,
                                daLiveSite: DA_LIVE_SITE,
                                githubRepo: `${GITHUB_OWNER}/${GITHUB_SITE}`,
                            }
                          : {},
                  },
              }
            : {},
    };
}

/**
 * Set up the standard fs mocks for a successful happy-path run:
 *   - manifest read (.demo-builder.json); any other read rejects, as a storefront
 *     on Adobe's current template has no component-definition.json
 *   - stat() on blocks/<blockId>/ resolves (block source exists)
 *   - stat() on .git resolves
 *
 * Pass `blockDirExists: false` to make the block source stat() reject.
 */
export function mockHappyPathFilesystem(
    opts: { blockDirExists?: boolean; includeStorefront?: boolean; includeDaLive?: boolean } = {}
) {
    const { blockDirExists = true } = opts;
    const manifest = manifestWith(opts);

    (fsProm.readFile as jest.Mock).mockImplementation((p: string) => {
        const sp = String(p);
        if (sp.endsWith('.demo-builder.json')) {
            return Promise.resolve(JSON.stringify(manifest));
        }
        return Promise.reject(Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' }));
    });

    (fsProm.stat as jest.Mock).mockImplementation((p: string) => {
        const sp = String(p);
        if (sp.includes(`blocks/${BLOCK_ID}`)) {
            return blockDirExists
                ? Promise.resolve({ isDirectory: () => true })
                : Promise.reject(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
        }
        return Promise.resolve({ size: 0 });
    });

    (fsProm.writeFile as jest.Mock).mockResolvedValue(undefined);
    (fsProm.mkdir as jest.Mock).mockResolvedValue(undefined);
}

// Tokens are injected by the caller (the in-extension server resolves them from
// the live sign-in session); these direct-handler tests supply them via this
// wrapper. The credential-source describe exercises the wiring seam.
export const TOKENS = { daLiveToken: 'da-live-token', githubToken: 'github-token' };
export const promote = (
    projectsDir: string,
    projectName: string,
    blockId: string,
    title: string,
    unsafeHTML: string
): Promise<string> =>
    toolHandlers.promoteBlockToLibrary(
        projectsDir,
        projectName,
        blockId,
        title,
        unsafeHTML,
        TOKENS
    );
