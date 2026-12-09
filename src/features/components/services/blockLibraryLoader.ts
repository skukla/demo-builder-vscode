/**
 * Block Library Loader
 *
 * Loads and filters block libraries from block-libraries.json.
 * Provides functions to determine which libraries are available
 * for a given stack and package combination, compute defaults,
 * and resolve library sources for installation.
 *
 * @module features/components/services/blockLibraryLoader
 */

import blockLibrariesConfig from '../config/block-libraries.json';
import type { BlockLibrariesConfig, BlockLibrary } from '@/types/blockLibraries';
import type { AddonSource } from '@/types/demoPackages';
import type { Stack } from '@/types/stacks';

const config = blockLibrariesConfig as unknown as BlockLibrariesConfig;

/**
 * Get all block libraries available for the given stack and package.
 *
 * Filters by stack type (e.g., EDS-only) and excludes libraries
 * whose source is the same storefront the user already selected
 * (native blocks are always included automatically).
 *
 * @param stack - The selected stack object
 * @param packageId - The selected package ID (e.g., "citisignal")
 * @returns Array of available block libraries
 */
export function getAvailableBlockLibraries(stack: Stack, packageId: string): BlockLibrary[] {
    return config.libraries.filter((lib) => {
        if (!lib.stackTypes.includes(stack.frontend)) return false;
        if (lib.alwaysIncluded) return false;
        if (lib.nativeForPackages?.includes(packageId)) return false;
        if (lib.onlyForPackages && !lib.onlyForPackages.includes(packageId)) return false;
        return true;
    });
}

/**
 * The libraries a project may choose: the picker's list for its stack and package
 * ({@link getAvailableBlockLibraries}). A project with no recorded stack is checked
 * against its package alone, as the installer checks it.
 *
 * @param stack - the project's stack, when it records one
 * @param packageId - the project's package ('' when none)
 * @returns the libraries a selection for this project may name
 */
export function getSelectableBlockLibraries(stack: Stack | undefined, packageId: string): BlockLibrary[] {
    if (stack) return getAvailableBlockLibraries(stack, packageId);
    return config.libraries.filter(
        (lib) => !lib.alwaysIncluded && isBlockLibraryAvailableForPackage(lib.id, packageId),
    );
}

/**
 * The ONE answer to which block libraries a project's storefront has: what was
 * ticked, the libraries native to its package, and the always-included ones.
 *
 * Natives and `alwaysIncluded` libraries (Demo Builder Blocks: catalog-menu, which
 * category pages rely on) are never a choice, so a selection need not name them.
 * The wizard ticks natives itself; an agent's `create_project` records no choice,
 * and until EDS-119 its Bodea storefront got none of Bodea's blocks. Creation by
 * either door, reset, Check for Updates and removal each read the selection
 * through here, so every storefront has them, an existing one is offered them, and
 * none loses them (owner, 2026-10-15). Callers are Edge Delivery paths, so the
 * stack is not re-checked; `onlyForPackages` still is.
 *
 * @param selected - the ticked library ids, if any were recorded
 * @param packageId - the project's package
 * @returns the ticked ids, then each native and always-included library not already there
 */
export function projectBlockLibraries(selected: string[] | undefined, packageId: string): string[] {
    const locked = config.libraries
        .filter((lib) => lib.nativeForPackages?.includes(packageId) || lib.alwaysIncluded)
        .filter((lib) => isBlockLibraryAvailableForPackage(lib.id, packageId))
        .map((lib) => lib.id);
    return [...new Set([...(selected ?? []), ...locked])];
}

/**
 * The libraries every storefront gets (`alwaysIncluded`), for the picker to show locked.
 *
 * Never a choice, so no selection names them (`projectBlockLibraries` adds
 * them). Hidden from the picker until 2026-11-03, when an SC reading Configure could not
 * tell the storefront had them (owner).
 *
 * @param stack - The selected stack object
 * @param packageId - The selected package ID
 * @returns the always-included libraries this stack and package get
 */
export function getAlwaysIncludedBlockLibraries(stack: Stack, packageId: string): BlockLibrary[] {
    return config.libraries.filter(
        (lib) =>
            lib.alwaysIncluded === true &&
            lib.stackTypes.includes(stack.frontend) &&
            isBlockLibraryAvailableForPackage(lib.id, packageId),
    );
}

/**
 * Get block libraries that are native to the given package.
 *
 * Native libraries have blocks that ship with the package's storefront,
 * so they're always included. Shown as disabled checkboxes in the UI
 * to inform the user without allowing removal.
 *
 * @param stack - The selected stack object
 * @param packageId - The selected package ID
 * @returns Array of native block libraries (empty if none)
 */
export function getNativeBlockLibraries(stack: Stack, packageId: string): BlockLibrary[] {
    return config.libraries.filter((lib) => {
        if (!lib.stackTypes.includes(stack.frontend)) return false;
        return lib.nativeForPackages?.includes(packageId) ?? false;
    });
}

/**
 * Get the IDs of SELECTABLE libraries that are package-default for `packageId`
 * (`defaultForPackages`): seeded pre-checked on stack select, but the user can
 * deselect them — unlike natives, they stay in the selectable list. E.g. the
 * Demo Team blocks default-on for the CitiSignal hybrid package.
 *
 * @param stack - The selected stack object
 * @param packageId - The selected package ID
 * @returns Array of library IDs to seed as selected
 */
export function getPackageDefaultBlockLibraryIds(stack: Stack, packageId: string): string[] {
    return getAvailableBlockLibraries(stack, packageId)
        .filter((lib) => lib.defaultForPackages?.includes(packageId) ?? false)
        .map((lib) => lib.id);
}

/**
 * Get the IDs of block libraries that should be pre-selected by default.
 *
 * Pre-selection is the user's VS Code-settings preference
 * (`demoBuilder.blockLibraries.defaults`), intersected with what's actually
 * available for the chosen stack and package. The setting defaults to `[]`
 * — no libraries pre-checked across packages — and is intentionally NOT
 * tied to any specific package: package-native libraries (e.g. Isle5 for
 * the Isle5 package) get auto-installed via the native path, separately
 * from this checkbox-default logic.
 *
 * Legacy fallback: if `userDefaults` is omitted entirely, falls back to the
 * `default` field on each library entry. No bundled library uses that
 * field today; it's preserved for forward-compat with externally-supplied
 * registries.
 *
 * @param stack - The selected stack object
 * @param packageId - The selected package ID
 * @param userDefaults - Optional array of enabled library IDs from VS Code settings
 * @returns Array of library IDs that should be pre-selected
 */
export function getDefaultBlockLibraryIds(
    stack: Stack,
    packageId: string,
    userDefaults?: string[],
): string[] {
    const available = getAvailableBlockLibraries(stack, packageId);
    if (userDefaults) {
        return available.filter((lib) => userDefaults.includes(lib.id)).map((lib) => lib.id);
    }
    return available.filter((lib) => lib.default).map((lib) => lib.id);
}

/**
 * Check whether a built-in block library is available for the given package.
 *
 * Respects onlyForPackages: libraries with onlyForPackages are available only
 * for those packages (e.g. buildright-blocks only for buildright). Prevents
 * installing package-incompatible libraries from stale project config.
 *
 * @param libraryId - The block library ID (e.g., "buildright-blocks")
 * @param packageId - The project package ID (e.g., "isle5")
 * @returns True if the library may be installed for this package
 */
export function isBlockLibraryAvailableForPackage(libraryId: string, packageId: string): boolean {
    const lib = config.libraries.find((l) => l.id === libraryId);
    if (!lib) return false;
    if (lib.onlyForPackages && !lib.onlyForPackages.includes(packageId)) return false;
    return true;
}

/**
 * Whether a library comes with every storefront (`alwaysIncluded`): never offered
 * in the picker, so never counted as chosen either (the Build Your Project summary).
 *
 * @param libraryId - The block library ID
 * @returns True for an always-included library
 */
export function isAlwaysIncludedBlockLibrary(libraryId: string): boolean {
    return config.libraries.some((lib) => lib.id === libraryId && lib.alwaysIncluded === true);
}

/**
 * Resolve a block library ID to its source configuration.
 *
 * @param libraryId - The block library ID (e.g., "isle5")
 * @returns The AddonSource, or undefined if the library doesn't exist
 */
export function getBlockLibrarySource(libraryId: string): AddonSource | undefined {
    const lib = config.libraries.find((l) => l.id === libraryId);
    return lib?.source;
}

/** Whether a repository is one of the catalog's libraries, so not one an SC added by its address. */
export function isCatalogBlockLibrary({ owner, repo }: AddonSource): boolean {
    const asked = `${owner}/${repo}`.toLowerCase();
    return config.libraries.some((lib) => `${lib.source.owner}/${lib.source.repo}`.toLowerCase() === asked);
}

/**
 * Resolve a block library ID to its DA.live content source.
 *
 * The content source hosts block documentation pages at .da/library/blocks/.
 * These pages are copied to the user's site during the pipeline so that
 * DA.live's block library can render them.
 *
 * @param libraryId - The block library ID (e.g., "demo-team-blocks")
 * @returns The content source {org, site}, or undefined if not configured
 */
export function getBlockLibraryContentSource(
    libraryId: string,
): { org: string; site: string } | undefined {
    const lib = config.libraries.find((l) => l.id === libraryId);
    return lib?.contentSource;
}

/**
 * Get the display name for a block library.
 *
 * @param libraryId - The block library ID
 * @returns The library name, or the ID as fallback
 */
export function getBlockLibraryName(libraryId: string): string {
    const lib = config.libraries.find((l) => l.id === libraryId);
    return lib?.name ?? libraryId;
}
