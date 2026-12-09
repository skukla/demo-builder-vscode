/**
 * Share Demo's link save (once "Save as demo package"): what the extension
 * already knows about a project,
 * written as the description file a colleague's "Add a demo package" reads, and the
 * checks that say whether their add will work.
 *
 * The file is built from the project (never typed again): the brand or demo
 * the project was built on gives the name, description, flags and mesh
 * posture; the Commerce config gives the store codes; the project's own
 * selections give the block libraries, the datapack and the integrations; the
 * storefront's content site gives `contentSource`, with the index path the
 * site actually answers under (convention 113: whoever names a content site
 * names its index path).
 *
 * @module features/eds/services/demoPackage/demoPackageService
 */

import { resolveContentIndex } from '../contentIndex';
import type { GitHubRepoOperations } from '../github/githubRepoOperations';
import { asBoilerplate } from '../storefront/storefrontProvenance';
import {
    ACCS_GRAPHQL_ENDPOINT,
    ACCS_STORE_CODE,
    ACCS_STORE_VIEW_CODE,
    ACCS_WEBSITE_CODE,
    PAAS_STORE_CODE,
    PAAS_STORE_VIEW_CODE,
    PAAS_WEBSITE_CODE,
} from '@/core/config/envVarKeys';
import { COMPONENT_IDS } from '@/core/constants';
import { FULL_COMMIT_SHA } from '@/core/utils/commitSha';
import { plain, plainLine, plainName } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { getAppBuilderComponentEntry } from '@/features/components/services/appBuilderComponentCatalogLoader';
import { lookupComponentConfigValue } from '@/features/components/services/envVarHelpers';
import { resolveStorefrontForProject } from '@/features/components/services/storefrontResolver';
import { readBoilerplateBase } from '@/features/updates/services/boilerplateBase';
import type { Project } from '@/types/base';
import type { DatapackLocation, DatapackWhereabouts } from '@/types/datapack';
import type { DaLiveContentSource, DemoIntegrations, DemoPackage } from '@/types/demoPackages';
import type { Logger } from '@/types/logger';
import { SHARED_DEMO_FILE_VERSION, type SharedDemoBuiltWith, type SharedDemoDescription } from '@/types/projectFile';
import { getEdsDaLiveTarget, getEdsRepoParts } from '@/types/typeGuards';
import type { DemoPackageCheck } from '@/types/webviewRequests';

/** The storefront the project owns, as the file and the checks need it. */
export interface OwnStorefront {
    owner: string;
    repo: string;
    daLiveOrg: string;
    daLiveSite: string;
}

/** Read the project's own storefront from its EDS instance metadata; undefined for a non-EDS project. */
export function ownStorefrontOf(project: Project): OwnStorefront | undefined {
    // The same accessors every other EDS door uses: a real project's instance
    // metadata carries `githubRepo` and `daLiveOrg` and normally NO `daLiveSite`
    // (the site name is the repository name; the loader strips the legacy copy).
    // Found live on 2026-09-13: a first draft read `daLiveSite` directly and refused
    // the owner's own Bodea project as "not an Edge Delivery project".
    const repo = getEdsRepoParts(project);
    const site = getEdsDaLiveTarget(project);
    if (!repo || !site) return undefined;
    return { owner: repo.owner, repo: repo.repo, daLiveOrg: site.org, daLiveSite: site.site };
}

/**
 * Store codes under both key families, as the Add dialog writes them, from
 * whichever the project set; and an ACCS project's Commerce endpoint, under the
 * ACCS key only, so a receiver is told which instance the demo runs on (EDS-22).
 * The storefront's `config.json` is not read for this: behind a mesh it names
 * the mesh, not Commerce. A PaaS endpoint is not carried (an owner decision).
 */
function commerceDefaults(project: Project): Record<string, string> | undefined {
    const configs = project.componentConfigs ?? {};
    const out: Record<string, string> = {};
    const endpoint = lookupComponentConfigValue(configs, ACCS_GRAPHQL_ENDPOINT);
    if (endpoint) out[ACCS_GRAPHQL_ENDPOINT] = endpoint;
    const pairs: Array<[string, string]> = [
        [PAAS_WEBSITE_CODE, ACCS_WEBSITE_CODE],
        [PAAS_STORE_CODE, ACCS_STORE_CODE],
        [PAAS_STORE_VIEW_CODE, ACCS_STORE_VIEW_CODE],
    ];
    for (const [paas, accs] of pairs) {
        const value = lookupComponentConfigValue(configs, paas) ?? lookupComponentConfigValue(configs, accs);
        if (value) {
            out[paas] = value;
            out[accs] = value;
        }
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

/** The integrations the project carries: catalog ids by id, custom apps by repository (the export's own split). */
function integrationsOf(project: Project): DemoIntegrations | undefined {
    const catalog: string[] = [];
    const custom: NonNullable<DemoIntegrations['custom']> = {};
    for (const [id, state] of Object.entries(project.appBuilderComponents ?? {})) {
        if (state.kind !== 'integration') continue;
        if (getAppBuilderComponentEntry(id)) {
            catalog.push(id);
        } else if (state.source) {
            custom[id] = { ...state.source, ...(state.name ? { name: state.name } : {}) };
        }
    }
    if (catalog.length === 0 && Object.keys(custom).length === 0) return undefined;
    return {
        ...(catalog.length ? { catalog } : {}),
        ...(Object.keys(custom).length ? { custom } : {}),
    };
}

/** What the SC may edit before the file is written: prefilled from the brand or demo, else the project. */
export interface PackageDraft {
    name: string;
    description: string;
}

export function packageDraftFor(project: Project, packages?: readonly DemoPackage[]): PackageDraft {
    const resolved = resolveStorefrontForProject(project, packages);
    // A Starter build has no brand to speak for it: the project's own title does.
    const isStarter = resolved?.package.id === 'starter';
    const name = !isStarter && resolved ? resolved.package.name : getProjectDisplayName(project);
    const description = !isStarter && resolved ? resolved.package.description : '';
    return { name, description };
}

export interface DescribeOptions {
    /** The catalog; defaults to the bundled one. */
    packages?: readonly DemoPackage[];
    /** The Demo Builder version writing the file; 'unknown' when not given. */
    extension?: string;
}

/**
 * The description file's content for this project.
 *
 * @param project - The project being shared
 * @param draft - The name and description as the SC left them
 * @param contentSource - The project's own content site, its index path resolved
 * @param options - The catalog and the extension version
 */
export function describeProject(
    project: Project,
    draft: PackageDraft,
    contentSource: DaLiveContentSource,
    options: DescribeOptions = {},
): SharedDemoDescription {
    const resolved = resolveStorefrontForProject(project, options.packages);
    const pkg = resolved?.package;
    const requiresMesh = resolved?.storefront?.requiresMesh ?? pkg?.requiresMesh;
    const configDefaults = commerceDefaults(project);
    const integrations = integrationsOf(project);
    const blockLibraries = project.selectedBlockLibraries?.filter((id) => id.length > 0);
    return {
        kind: 'demo',
        version: SHARED_DEMO_FILE_VERSION,
        name: draft.name.trim() || getProjectDisplayName(project),
        ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
        ...(configDefaults ? { configDefaults } : {}),
        ...(pkg?.configFlags && Object.keys(pkg.configFlags).length ? { configFlags: pkg.configFlags } : {}),
        ...(requiresMesh !== undefined ? { requiresMesh } : {}),
        // Whole: the store says where a colleague's creation reads it, and the pack it was made
        // from is what they get if they cannot read this one (step 07).
        ...(project.datapack ? { datapack: project.datapack } : {}),
        ...(integrations ? { integrations } : {}),
        ...(blockLibraries?.length ? { blockLibraries } : {}),
        contentSource,
        builtWith: builtWithOf(project, resolved?.source === 'catalog' ? resolved : undefined, options.extension),
    };
}

/**
 * What the storefront was built from (EDS-13f decision 2). A shipped brand
 * names its package, template and ledger from the catalog and its pin from the
 * storefront record; a project started from a saved package carries that
 * package's record forward; a colleague's storefront with no record gets only
 * the facts this project knows. The boilerplate is the one creation or the
 * last reset read back from the repository.
 */
function builtWithOf(
    project: Project,
    catalog: ReturnType<typeof resolveStorefrontForProject>,
    extension = 'unknown',
): SharedDemoBuiltWith {
    const metadata = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata ?? {};
    const boilerplate = asBoilerplate(metadata.boilerplate);
    const carried: Omit<SharedDemoBuiltWith, 'extension'> = project.demo?.builtWith
        ? withoutExtension(project.demo.builtWith)
        : fromCatalog(catalog, metadata);
    // A colleague's storefront whose Adobe half the updates keep (EDS-56): where its code is
    // now, which the next colleague should start from, rather than the creation record.
    const adobe = readBoilerplateBase(project);
    const base = adobe ? { template: adobe.template, lkg: adobe.commit } : {};
    // The patches release creation or the last update recorded, so a colleague's import is offered
    // every release published since (walk F255).
    const release = metadata.patchesRelease;
    const patchesRelease = typeof release === 'string' && release ? { patchesRelease: release } : {};
    return { ...carried, ...base, ...patchesRelease, ...(boilerplate ? { boilerplate } : {}), extension };
}

function withoutExtension(builtWith: SharedDemoBuiltWith): Omit<SharedDemoBuiltWith, 'extension'> {
    const { extension: _previous, ...rest } = builtWith;
    return rest;
}

/** A shipped brand's record: the catalog's template and ledger, the pin when there is one. */
function fromCatalog(
    catalog: ReturnType<typeof resolveStorefrontForProject>,
    metadata: Record<string, unknown>,
): Omit<SharedDemoBuiltWith, 'extension'> {
    if (!catalog) return {};
    const storefront = catalog.storefront;
    const { templateOwner, templateRepo, codePatchSource, codePatches } = storefront ?? {};
    // The template commit the code last matched, with or without a patches layer (walk F254), so a
    // colleague's import counts Adobe's updates from there.
    const synced = metadata.lastSyncedCommit;
    const lkg = typeof synced === 'string' && FULL_COMMIT_SHA.test(synced) ? synced : undefined;
    return {
        package: catalog.package.id,
        ...(templateOwner && templateRepo ? { template: { owner: templateOwner, repo: templateRepo } } : {}),
        ...(lkg ? { lkg } : {}),
        ...(codePatchSource ? { codePatchSource } : {}),
        ...(codePatches?.length ? { codePatches } : {}),
    };
}

/**
 * One thing a colleague's add will need, checked, in a sentence the SC reads: the shape the Share
 * dialog reads, one type for both sides of the channel.
 */
export type PackageCheck = DemoPackageCheck;

export interface PackageCheckDeps {
    repoOps: Pick<GitHubRepoOperations, 'getRepository'>;
    fetchImpl?: typeof fetch;
    /**
     * Where a colleague would find this datapack, asked of both stores by name AND version.
     * Undefined when a store could not be asked.
     */
    datapackAvailability?: (pack: DatapackLocation) => Promise<DatapackWhereabouts | undefined>;
    logger: Logger;
}

/** The content site with the index path it answers under; the fallback path when none does. */
export async function resolveOwnContentSource(
    storefront: OwnStorefront,
    deps: Pick<PackageCheckDeps, 'fetchImpl' | 'logger'>,
): Promise<{ contentSource: DaLiveContentSource; indexFound: boolean; pageCount?: number }> {
    const index = await resolveContentIndex(
        { org: storefront.daLiveOrg, site: storefront.daLiveSite },
        deps.fetchImpl ?? fetch,
        deps.logger,
    );
    return {
        contentSource: { org: storefront.daLiveOrg, site: storefront.daLiveSite, indexPath: index.indexPath },
        indexFound: index.found,
        ...(index.pageCount !== undefined ? { pageCount: index.pageCount } : {}),
    };
}

/**
 * What colleagues get of the sample data, by where the pack is; nothing when it could not be asked.
 * A pack that was found is named by the name the store shows, never its code (walk F227).
 */
function datapackCheckFor(pack: DatapackLocation, found: DatapackWhereabouts | undefined): PackageCheck | undefined {
    if (found === undefined) return undefined;
    const shown = found.displayName ?? pack.name;
    if (found.where === 'installer' || found.where === 'library-shared') {
        return { id: 'datapack', ok: true, message: plainLine`Colleagues can install the same sample data (${plainName(shown)}).` };
    }
    if (found.where === 'library-yours-only') {
        return {
            id: 'datapack',
            ok: false,
            title: plain("Colleagues Can't Use This Demo's Data Yet"),
            message: plainLine`${plainName(shown)} is only visible to you.`,
            // Its fix (walk F229): Share Datapack shares the pack the project records.
            share: { pack: { name: pack.name, version: pack.version }, displayName: shown },
        };
    }
    // Missing: no store has it, so there is no name to give, and never the code (walk F240).
    return { id: 'datapack', ok: false, message: plain("The sample data this demo uses isn't available to colleagues yet.") };
}

/**
 * The datapack's check alone: none when the project records no pack or no store could be asked.
 * The preview's checks include it; Share Demo's file step reads it on its own for a project with
 * no storefront to preview (walk F230), so both steps say the same by one rule.
 */
export async function datapackChecks(
    project: Project,
    availability: PackageCheckDeps['datapackAvailability'],
): Promise<PackageCheck[]> {
    if (!project.datapack || !availability) return [];
    const check = datapackCheckFor(project.datapack, await availability(project.datapack));
    return check ? [check] : [];
}

/**
 * Everything a colleague's "Add a demo package" will need, checked now and said plainly.
 */
export async function packageChecks(
    project: Project,
    storefront: OwnStorefront,
    index: { indexFound: boolean; pageCount?: number },
    deps: PackageCheckDeps,
): Promise<PackageCheck[]> {
    const checks: PackageCheck[] = [];
    const repository = await readRepository(deps.repoOps, storefront.owner, storefront.repo, deps.logger);
    if (!repository) {
        checks.push({
            id: 'repository',
            ok: false,
            message: plain("This storefront's code can't be read with your GitHub sign-in."),
        });
    } else {
        checks.push(
            repository.isPrivate
                ? {
                      id: 'repository',
                      ok: false,
                      message: plain("This storefront's code is private. Colleagues will need access to it, or make it public."),
                  }
                : { id: 'repository', ok: true, message: plain("Colleagues can open this storefront's code.") },
        );
    }
    checks.push(
        index.indexFound
            ? { id: 'index', ok: true, message: plain('Colleagues start with your published pages.') }
            : {
                  id: 'index',
                  ok: false,
                  message: plain('Colleagues would start with an empty site.'),
                  action: 'republish',
              },
    );
    checks.push(...(await datapackChecks(project, deps.datapackAvailability)));
    checks.push(...(await customIntegrationChecks(project, deps)));
    return checks;
}

/**
 * Whether colleagues can read each custom integration's code. The link and the file both name
 * its repository, never carry its code, so both of Share Demo's steps show this (walk F240). By
 * the name the SC gave it, never its id.
 */
export async function customIntegrationChecks(
    project: Project,
    deps: Pick<PackageCheckDeps, 'repoOps' | 'logger'>,
): Promise<PackageCheck[]> {
    const checks: PackageCheck[] = [];
    for (const [id, state] of Object.entries(project.appBuilderComponents ?? {})) {
        if (state.kind !== 'integration' || getAppBuilderComponentEntry(id) || !state.source) continue;
        const fullName = `${state.source.owner}/${state.source.repo}`;
        const name = state.name ?? id;
        const custom = await readRepository(deps.repoOps, state.source.owner, state.source.repo, deps.logger);
        checks.push(
            custom && !custom.isPrivate
                ? { id: 'custom-app', ok: true, message: plainLine`Colleagues can add the ${plainName(name)} integration.`, repository: fullName }
                : {
                      id: 'custom-app',
                      ok: false,
                      message: plainLine`The ${plainName(name)} integration's code is private. Colleagues will need access to it.`,
                      repository: fullName,
                  },
        );
    }
    return checks;
}

async function readRepository(
    repoOps: Pick<GitHubRepoOperations, 'getRepository'>,
    owner: string,
    repo: string,
    logger: Logger,
) {
    try {
        return await repoOps.getRepository(owner, repo);
    } catch (error) {
        logger.debug(`[Demo package] ${owner}/${repo}: ${(error as Error).message}`);
        return undefined;
    }
}
