/**
 * Demo Package Loader
 *
 * Utility for loading demo packages from demo-packages.json.
 * Provides functions to retrieve packages and their storefronts
 * for specific stack configurations.
 *
 * Structure: Nested Storefronts
 * - Packages contain storefronts keyed by stack ID
 * - EDS storefronts have explicit contentSource for DA.live content
 * - Addon source repos defined globally in stacks.json addonDefinitions
 *
 * This replaces the separate brandStackLoader.ts and templateLoader.ts
 * with a unified loader for the simplified demo-packages architecture.
 */

import demoPackagesConfig from '../config/demo-packages.json';
import stacksConfig from '../config/stacks.json';
import { plain } from '@/core/utils/plainText';
import type { DemoPackage, DemoPackagesConfig, Storefront } from '@/types/demoPackages';
import type { Stack, StacksConfig } from '@/types/stacks';

/** The bundled packages, typed once for every default below. */
const BUNDLED_PACKAGES = demoPackagesConfig as unknown as DemoPackagesConfig;

/**
 * Storefront with package and stack context
 *
 * Used by getAllStorefronts() to return storefronts with their
 * associated package and stack identifiers.
 */
export interface StorefrontWithContext {
    /** Package ID this storefront belongs to */
    packageId: string;
    /** Stack ID (key in storefronts object) */
    stackId: string;
    /** The storefront configuration */
    storefront: Storefront;
}

/**
 * Load all demo packages from demo-packages.json
 *
 * @param config - Injectable packages config; defaults to the bundled
 *   demo-packages.json. Tests pass a fixture here instead of mocking the JSON
 *   leaf module (see the seam-injection standard in tests/README.md).
 * @returns Promise resolving to array of demo packages
 *
 * @example
 * const packages = await loadDemoPackages();
 * console.log(`Found ${packages.length} packages`);
 */
export async function loadDemoPackages(
    config: DemoPackagesConfig = BUNDLED_PACKAGES,
): Promise<DemoPackage[]> {
    // Import is synchronous, but we return Promise for consistency
    // and to support future async loading scenarios (e.g., remote config)
    return config.packages;
}

/**
 * Load the demo packages a user may SELECT when creating a new project — i.e.
 * `loadDemoPackages()` minus any marked `hidden`. Use this for the wizard picker
 * and the AI create/discovery tools. NOT for resolving an existing project's
 * package (use loadDemoPackages / getPackageById there): a hidden package must
 * still resolve by id so existing projects keep working.
 *
 * @param config - Injectable packages config; defaults to the bundled JSON.
 * @returns Promise resolving to the selectable (non-hidden) packages.
 */
export async function getSelectablePackages(
    config?: DemoPackagesConfig,
): Promise<DemoPackage[]> {
    return (await loadDemoPackages(config)).filter(pkg => !pkg.hidden);
}

/**
 * Get a demo package by its ID
 *
 * @param packageId - The unique identifier of the package (e.g., "citisignal", "buildright")
 * @param packages - Injectable package list; defaults to the bundled config.
 * @returns Promise resolving to the package, or undefined if not found
 *
 * @example
 * const pkg = await getPackageById('citisignal');
 * if (pkg) {
 *   console.log(`Found package: ${pkg.name}`);
 * }
 */
export async function getPackageById(
    packageId: string,
    packages?: DemoPackage[],
): Promise<DemoPackage | undefined> {
    if (!packageId) {
        return undefined;
    }
    const all = packages ?? await loadDemoPackages();
    return all.find(pkg => pkg.id === packageId);
}

/**
 * Get the storefront configuration for a specific stack within a package
 *
 * Each demo package can have multiple storefronts keyed by stack ID
 * (e.g., 'headless-paas', 'eds-paas', 'eds-accs').
 * This function retrieves the storefront for a given package and stack combination.
 *
 * @param packageId - The demo package ID (e.g., "citisignal")
 * @param stackId - The stack ID (e.g., "headless-paas", "eds-paas")
 * @returns Promise resolving to the Storefront, or undefined if not found
 *
 * @example
 * const storefront = await getStorefrontForStack('citisignal', 'headless-paas');
 * if (storefront) {
 *   console.log('Git source:', storefront.source.url);
 * }
 */
export async function getStorefrontForStack(
    packageId: string,
    stackId: string,
    packages?: DemoPackage[],
): Promise<Storefront | undefined> {
    const pkg = await getPackageById(packageId, packages);
    if (!pkg) {
        return undefined;
    }

    return pkg.storefronts[stackId];
}

/**
 * Get all available stack IDs for a given package
 *
 * Returns the keys of the storefronts object for the specified package,
 * representing the stack architectures available for that package.
 *
 * @param packageId - The demo package ID (e.g., "citisignal")
 * @returns Promise resolving to array of stack IDs, or empty array if package not found
 *
 * @example
 * const stacks = await getAvailableStacksForPackage('citisignal');
 * // Returns: ['headless-paas', 'eds-paas', 'eds-accs']
 */
export async function getAvailableStacksForPackage(
    packageId: string,
    packages?: DemoPackage[],
): Promise<string[]> {
    const pkg = await getPackageById(packageId, packages);
    if (!pkg) {
        return [];
    }

    return Object.keys(pkg.storefronts);
}

/**
 * Get all storefronts from all packages with their package and stack context
 *
 * Useful for displaying a flat list of all available storefronts
 * across all packages, with their associated package and stack identifiers.
 *
 * @returns Promise resolving to array of storefronts with context
 *
 * @example
 * const storefronts = await getAllStorefronts();
 * storefronts.forEach(({ packageId, stackId, storefront }) => {
 *   console.log(`${packageId} - ${stackId}: ${storefront.name}`);
 * });
 */
export async function getAllStorefronts(
    packages?: DemoPackage[],
): Promise<StorefrontWithContext[]> {
    const all = packages ?? await loadDemoPackages();
    const result: StorefrontWithContext[] = [];

    for (const pkg of all) {
        for (const [stackId, storefront] of Object.entries(pkg.storefronts)) {
            result.push({
                packageId: pkg.id,
                stackId,
                storefront,
            });
        }
    }

    return result;
}

/**
 * Get a stack definition by ID (canonical lookup over stacks.json).
 * Consolidates the copies that lived in useSelectedStack, the prerequisites
 * check handler, the reset service, and the executor's component loading.
 */
export function getStackById(stackId: string): Stack | undefined {
    return (stacksConfig.stacks as Stack[]).find((s) => s.id === stackId);
}

/**
 * Get optional dependency IDs that should be auto-selected for a package/stack combination.
 *
 * Resolves mesh requirement from storefront-level first, then package-level.
 * When resolved value is `true`, mesh is auto-included. Otherwise, no auto-selection.
 *
 * @param packageId - The demo package ID
 * @param stackId - The stack ID
 * @returns Array of optional dependency IDs that should be auto-selected
 */
export async function getAutoSelectedOptionalDependencies(
    packageId: string,
    stackId: string,
    packages?: DemoPackage[],
): Promise<string[]> {
    const pkg = await getPackageById(packageId, packages);
    if (!isMeshRequired(pkg, stackId)) {
        return [];
    }

    const config = stacksConfig as unknown as StacksConfig;
    const stack = config.stacks.find(s => s.id === stackId);
    return stack?.optionalDependencies ?? [];
}

/**
 * What removing the API Mesh does to a demo that needs it. Said before the click
 * (the Integrations screen's Remove dialog) and in the removal's answer, which is
 * what an agent removing it reads.
 */
export const MESH_NEEDED_NOTE = plain("This demo needs the API Mesh. Without it, the storefront won't work.");

/**
 * Whether a project's demo needs the API Mesh: its package requires one for its
 * stack. The wizard locks such a mesh in; an existing project may still remove it
 * (it can be added again), and is told what that does.
 *
 * @param packageId - the project's demo package
 * @param stackId - the project's stack
 * @param packages - injectable package list; defaults to the bundled config
 * @returns true only when the requirement resolves to `true`
 */
export function isMeshNeededByPackage(
    packageId: string | undefined,
    stackId: string | undefined,
    packages: DemoPackage[] = BUNDLED_PACKAGES.packages,
): boolean {
    if (!packageId) return false;
    return isMeshRequired(packages.find((candidate) => candidate.id === packageId), stackId);
}

/**
 * Whether a package requires the API Mesh on a stack: its requirement resolves to
 * `true` (`'optional'` and `false` do not). The one reading of that question, for
 * the wizard's seeding, the gallery's lock, the agent's create and the
 * Integrations screen's Remove.
 *
 * @param pkg - the demo package
 * @param stackId - the stack
 * @returns true only when the mesh is required
 */
export function isMeshRequired(pkg: DemoPackage | undefined, stackId: string | undefined): boolean {
    return stackId !== undefined && getResolvedMeshRequirement(pkg, stackId) === true;
}

/**
 * Resolve the effective mesh requirement for a package + stack combination.
 * Storefront-level `requiresMesh` overrides package-level.
 *
 * @returns true | false | 'optional' | undefined
 */
export function getResolvedMeshRequirement(
    pkg: DemoPackage | undefined,
    stackId: string,
): boolean | 'optional' | undefined {
    if (!pkg) return undefined;
    const storefront = pkg.storefronts?.[stackId];
    if (storefront?.requiresMesh !== undefined) {
        return storefront.requiresMesh;
    }
    return pkg.requiresMesh;
}
