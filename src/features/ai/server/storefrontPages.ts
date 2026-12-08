/**
 * The current project's storefront: where its pages live and the clients that reach them.
 *
 * `storefrontTarget`, `daLiveOps` and `helixFor` moved here from `contentAuthoringTools.ts`
 * unchanged. The catalog menu's page port over the same calls is
 * `features/eds/services/catalogMenu/storefrontPageAdapter.ts` (EDS-24).
 *
 * @module features/ai/server/storefrontPages
 */

import type { PackageSource } from './packageSourceSite';
import { isSafeCoordinate } from './siteCoordinate';
import { getDaLiveAuthService, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { createCatalogMenuSite } from '@/features/eds/services/catalogMenu/catalogMenuSiteDeps';
import type { CatalogMenuSite } from '@/features/eds/services/catalogMenu/catalogMenuStep';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import { HelixService } from '@/features/eds/services/helix/helixService';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';
import { getEdsDaLiveTarget, getEdsRepoParts } from '@/types/typeGuards';

/** Where a page lives, in all the spellings the three surfaces need. */
export interface StorefrontTarget {
    daLiveOrg: string;
    daLiveSite: string;
    repoOwner: string;
    repoName: string;
}

/**
 * Pull the DA.live + GitHub coordinates off the project's storefront metadata,
 * reusing the shared getters rather than re-splitting `githubRepo` — that split
 * already had four hand-rolled copies before `getEdsRepoParts` existed.
 *
 * Returns null when anything is missing OR fails `isSafeCoordinate`
 * (`siteCoordinate.ts` says why that check exists).
 */
export function storefrontTarget(project: Project): StorefrontTarget | null {
    const repo = getEdsRepoParts(project);
    if (!repo) return null;
    const da = getEdsDaLiveTarget(project);
    const target = {
        repoOwner: repo.owner,
        repoName: repo.repo,
        daLiveOrg: da?.org || repo.owner,
        daLiveSite: da?.site || repo.repo,
    };
    return Object.values(target).every(isSafeCoordinate) ? target : null;
}

/**
 * A demo package's content source as a page target. A DA.live site's Helix site has
 * the same org/site (`main--{site}--{org}.aem.live`).
 *
 * @param source - the source, from `packageSourceSite`
 * @returns the target the page tools address
 */
export function sourceSiteTarget(source: PackageSource): StorefrontTarget {
    return { daLiveOrg: source.org, daLiveSite: source.site, repoOwner: source.org, repoName: source.site };
}

/** DA.live content operations bound to the DA.live (not Adobe) token. */
export function daLiveOps(ctx: HandlerContext): DaLiveContentOperations {
    return new DaLiveContentOperations(
        createDaLiveServiceTokenProvider(getDaLiveAuthService(ctx.context)),
        ctx.logger,
    );
}

/** Helix service carrying both credentials preview/publish sends on one request. */
export function helixFor(ctx: HandlerContext): HelixService {
    return new HelixService(
        ctx.logger,
        getGitHubServices(ctx.context.secrets).tokenService,
        createDaLiveServiceTokenProvider(getDaLiveAuthService(ctx.context)),
    );
}

/**
 * The project's storefront as the catalog menu step sees it, on this context's sign-ins
 * — for project creation.
 *
 * @param ctx - the handler context
 * @param project - the project
 * @returns the site, or null when the project has no usable storefront coordinates
 */
export function catalogMenuSiteFor(ctx: HandlerContext, project: Project): CatalogMenuSite | null {
    const target = storefrontTarget(project);
    if (!target) return null;
    return createCatalogMenuSite({
        project,
        target,
        daLive: daLiveOps(ctx).sourceOps,
        helix: helixFor(ctx),
        github: getGitHubServices(ctx.context.secrets).fileOperations,
        stateManager: ctx.stateManager,
        logger: ctx.logger,
    });
}
