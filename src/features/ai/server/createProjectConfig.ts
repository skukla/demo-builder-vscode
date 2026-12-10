/**
 * The creation config an agent's project creation is handed, and the inputs both creation
 * paths share (AI-95: split out of `createProjectTool.ts`).
 *
 * Built once for both stacks through the wizard's own `buildProjectConfig`, so the agent's
 * creation and the wizard's cannot assemble a project differently.
 */

import {
    storeScopeEnv,
    storeScopeSchema,
    NO_BACKEND_FOR_SCOPE,
    type StoreScope,
} from './storeScope';
import { ACCS_GRAPHQL_ENDPOINT } from '@/core/config/envVarKeys';
import { resolveProjectsRoot } from '@/core/utils/projectsRoot';
import {
    getAutoSelectedOptionalDependencies,
    getStackById,
} from '@/features/components/services/demoPackageLoader';
import {
    buildProjectConfig,
    type ProjectConfigSource,
} from '@/features/project-creation/ui/wizard/wizardHelpers';
import type { DemoPackage } from '@/types/demoPackages';
import { ErrorCode } from '@/types/errorCodes';
import type { AddedDemo, ImportedFrom } from '@/types/projectFile';
import type { WizardState } from '@/types/webview';
import type { ProjectCreationConfig } from '@/types/webviewRequests';

export function projectsDir(): string {
    return resolveProjectsRoot();
}

/**
 * The backend's Commerce endpoint, recorded where the wizard's Connection step
 * records it: `componentConfigs[<backend id>].ACCS_GRAPHQL_ENDPOINT`.
 *
 * Until 2026-09-30 `accsEndpoint` reached only the storefront's `config.json`,
 * so an agent-created project had a Commerce store scope and no Commerce
 * endpoint — the REST tools, the mesh env and the admin link all read the
 * backend's config and found nothing (AB-53, project `tailspin`).
 */
export function backendEndpointConfig(
    stackId: string,
    accsEndpoint: string | undefined,
    storeScope?: StoreScope,
): ProjectConfigSource['componentConfigs'] {
    const backend = getStackById(stackId)?.backend;
    if (!backend || (!accsEndpoint && !storeScope)) return {};
    return {
        [backend]: {
            ...(accsEndpoint ? { [ACCS_GRAPHQL_ENDPOINT]: accsEndpoint } : {}),
            // The scope the caller chose (AI-11), where configure_project writes it
            // (under the names this backend reads), so the config.json creation
            // generates names it from the start.
            ...(storeScope ? storeScopeEnv(storeScope, backend) : {}),
        },
    };
}

/**
 * Check a `storeScope` argument the way `configure_project`'s schema does, before
 * anything is created: all three codes, as text, and a backend to hold them.
 *
 * @returns the scope (undefined when none was given), or the refusal
 */
export function parseStoreScope(
    stackId: string,
    raw: unknown,
): { storeScope?: StoreScope } | { error: string } {
    if (raw === undefined) return {};
    const parsed = storeScopeSchema.safeParse(raw);
    if (!parsed.success) {
        return { error: 'storeScope needs all three codes as text: website, store and storeView.' };
    }
    if (!getStackById(stackId)?.backend) return { error: NO_BACKEND_FOR_SCOPE };
    return { storeScope: parsed.data };
}

/**
 * What an exported project file adds to a creation: the inputs `create_project`
 * leaves at their defaults. Built by `create_project_from_file`; the creation
 * path is the same one either way.
 */
export type CreationSeed = Partial<
    Pick<
        ProjectConfigSource,
        | 'componentConfigs'
        | 'selectedAddons'
        | 'selectedBlockLibraries'
        | 'customBlockLibraries'
        | 'selectedAppBuilderComponents'
        | 'appBuilderComponentSources'
        | 'selectedConsoleApis'
        | 'datapack'
        | 'storeDiscoveryData'
    >
>;

/** What the two creation paths share: the ids, and the row when the package is an added demo (D2). */
export interface CreateArgs {
    /** The folder name. */
    projectName: string;
    /** What the SC called it, as the wizard keeps it. */
    title: string;
    pkgId: string;
    stackId: string;
    demo?: AddedDemo;
    seed?: CreationSeed;
    /** A demo bundle the project is made from (EDS-72): setup makes the repository from its files. */
    importedFrom?: ImportedFrom;
    /** The store scope the caller chose, already checked by `parseStoreScope` (AI-11). */
    storeScope?: StoreScope;
    /** EDS: the repository and DA.live site already exist; use them as they are. */
    adoptExisting?: boolean;
    /** EDS: the repository exists; reset it to the template, as the wizard's Reset to Template. */
    resetExisting?: boolean;
    /** Added to a successful answer (what a file brought, what is still needed). */
    report?: Record<string, unknown>;
}

/** The Adobe context a creation records: the organization, project and workspace. */
export interface AdobeContext {
    org: WizardState['adobeOrg'];
    project: WizardState['adobeProject'];
    workspace: WizardState['adobeWorkspace'];
}

/** A file's settings under the call's own: a value the call states wins. */
export function mergedConfigs(
    seeded: ProjectConfigSource['componentConfigs'],
    stated: ProjectConfigSource['componentConfigs'],
): ProjectConfigSource['componentConfigs'] {
    const merged = { ...(seeded ?? {}) };
    for (const [id, config] of Object.entries(stated ?? {})) {
        merged[id] = { ...(merged[id] ?? {}), ...config };
    }
    return merged;
}

/** The creation inputs with a project file's selections laid in. No seed, no change. */
function withSeed(state: ProjectConfigSource, seed: CreationSeed | undefined): ProjectConfigSource {
    if (!seed) return state;
    return {
        ...state,
        componentConfigs: mergedConfigs(seed.componentConfigs, state.componentConfigs),
        selectedAppBuilderComponents: [
            ...new Set([
                ...(seed.selectedAppBuilderComponents ?? []),
                ...(state.selectedAppBuilderComponents ?? []),
            ]),
        ],
        appBuilderComponentSources: seed.appBuilderComponentSources,
        selectedConsoleApis: seed.selectedConsoleApis,
        selectedAddons: seed.selectedAddons ?? state.selectedAddons,
        selectedBlockLibraries: seed.selectedBlockLibraries ?? state.selectedBlockLibraries,
        customBlockLibraries: seed.customBlockLibraries ?? state.customBlockLibraries,
        datapack: seed.datapack,
        storeDiscoveryData: seed.storeDiscoveryData ?? state.storeDiscoveryData,
    };
}

/** What only an Edge Delivery creation adds: its storefront, and the endpoint its backend records. */
interface StorefrontPart {
    accsEndpoint?: string;
    edsConfig: ProjectConfigSource['edsConfig'];
    /** The backend's store list, which config.json's analytics names the store from (EDS-123). */
    storeList?: ProjectConfigSource['storeDiscoveryData'];
}

/**
 * The creation config, assembled once for both stacks through the wizard's own
 * `buildProjectConfig`. Built here, not by hand in each path: two hand copies drifted
 * once already (EDS-51 was a field one of them dropped), PL-104 fix 14.
 *
 * @param args - the creation's ids, row, seed and scope
 * @param adobe - the Adobe context it records, when it needs one
 * @param packages - the demo packages, for the config's package-derived fields
 * @param storefront - Edge Delivery only: the storefront setup made
 * @returns the config the creation run is handed
 */
export async function creationConfig(
    args: CreateArgs,
    adobe: Partial<AdobeContext> | undefined,
    packages: DemoPackage[],
    storefront?: StorefrontPart,
): Promise<ProjectCreationConfig> {
    const state: ProjectConfigSource = {
        projectName: args.projectName,
        projectTitle: args.title,
        selectedPackage: args.pkgId,
        selectedStack: args.stackId,
        // Mesh ids ride selectedAppBuilderComponents (D3) — buildProjectConfig
        // derives the wire's dependencies list from them.
        selectedAppBuilderComponents: await getAutoSelectedOptionalDependencies(
            args.pkgId,
            args.stackId,
            packages,
        ),
        demo: args.demo,
        ...importedFromOf(args.importedFrom),
        adobeOrg: adobe?.org,
        adobeProject: adobe?.project,
        adobeWorkspace: adobe?.workspace,
        componentConfigs: backendEndpointConfig(
            args.stackId,
            storefront?.accsEndpoint,
            args.storeScope,
        ),
        selectedAddons: [],
        selectedBlockLibraries: [],
        customBlockLibraries: [],
        ...(storefront
            ? { edsConfig: storefront.edsConfig, storeDiscoveryData: storefront.storeList }
            : {}),
    };
    return buildProjectConfig(withSeed(state, args.seed), null, packages);
}

/** The import, for creation to record (EDS-72); nothing for any other project. */
function importedFromOf(importedFrom: ImportedFrom | undefined): { importedFrom?: ImportedFrom } {
    return importedFrom ? { importedFrom } : {};
}

/** A creation someone stopped says so: it did not fail, and an agent must not retry it. */
export function stoppedOf(error: unknown): { stopped?: true } {
    return (error as { code?: unknown } | undefined)?.code === ErrorCode.CANCELLED
        ? { stopped: true }
        : {};
}
