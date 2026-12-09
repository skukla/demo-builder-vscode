/**
 * The safety check every page-tool site coordinate passes before it reaches a URL.
 *
 * Shared by the open project's storefront (`storefrontPages.ts`) and a demo package's
 * content source (`packageSourceSite.ts`). vscode-free, so the consent dialog's copy can
 * reach it through `packageSourceSite`.
 *
 * @module features/ai/server/siteCoordinate
 */

/**
 * Coordinate segments are interpolated into a URL AUTHORITY
 * (`main--{repo}--{owner}.aem.live`) and into admin API paths, so they are
 * restricted to characters that cannot restructure a URL.
 *
 * Without this, `githubRepo: "a@internal.example?/b"` yields
 * `https://main--b--a@internal.example?.aem.live`, which parses as userinfo
 * `main--b--a` and host `internal.example`, turning read_published_page into an
 * SSRF probe fired from the extension host. The manifest is writable through
 * `update_project_config`, which validates content only for `.env`, and
 * `getCurrentProject()` re-reads it from disk on every call.
 *
 * Must START alphanumeric, which is what rules out `..`: `githubRepo: "../../x/y"`
 * splits to owner `..` / repo `..`, and a dots-anywhere class accepts both,
 * putting the traversal back into the DA source path. Caught by its own test.
 */
const SAFE_COORDINATE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * Whether a coordinate segment is safe to put in a URL.
 *
 * @param value - an org, site, owner or repo name
 * @returns true when it matches {@link SAFE_COORDINATE}
 */
export function isSafeCoordinate(value: string): boolean {
    return SAFE_COORDINATE.test(value);
}
