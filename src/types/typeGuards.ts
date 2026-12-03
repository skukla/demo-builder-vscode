/**
 * Type Guards
 *
 * Provides runtime type checking functions for type-safe operations.
 * Used when receiving data from external sources (webview, JSON, CLI output).
 */

import { Project, ComponentInstance } from './base';
import { ADMIN_PANEL_URL, ACCS_GRAPHQL_ENDPOINT } from '@/core/config/envVarKeys';
import { COMPONENT_IDS } from '@/core/constants';
import {
    deriveAccsAdminUrl,
    deriveAccsUnifiedAdminUrl,
    lookupComponentConfigValue,
} from '@/features/components/services/envVarHelpers';

/**
 * isRecord - Type guard for Record<string, unknown>
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * isStringArray - Type guard for string[]
 */
export function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * hasProperty - Type guard to check if object has property
 */
export function hasProperty<K extends string>(obj: unknown, key: K): obj is Record<K, unknown> {
    return isRecord(obj) && key in obj;
}

/**
 * parseJSON - Safe JSON parsing (null on invalid JSON, never throws).
 *
 * The generic is a CAST, not a check — callers own validation of the parsed
 * value (all 33 call sites were audited 2026-08-21 and every one null-checks
 * or optional-chains; see .rptc/complete/2026-08-21-parsejson-call-sites-are-
 * unchecked-casts.md). An optional type-guard second parameter existed here
 * for years with zero production callers and was deleted per the
 * no-soft-deprecation rule — a site wanting parse-and-validate composes it
 * explicitly (the readWizardStepsFile precedent), which keeps failure modes
 * distinguishable in a way a merged parse-or-null cannot.
 */
export function parseJSON<T = unknown>(json: string): T | null {
    try {
        const parsed = JSON.parse(json); // OK: parseJSON implementation uses JSON.parse internally
        return parsed as T;
    } catch {
        return null;
    }
}

/**
 * isError - Type guard for Error
 */
export function isError(value: unknown): value is Error {
    return value instanceof Error;
}

/**
 * toError - Convert unknown error to Error
 */
export function toError(error: unknown): Error {
    if (isError(error)) {
        return error;
    }
    if (typeof error === 'string') {
        return new Error(error);
    }
    if (isRecord(error) && typeof error.message === 'string') {
        return new Error(error.message);
    }
    return new Error('Unknown error occurred');
}

// =============================================================================
// Object Utility Functions
// =============================================================================
// These extract common inline Object.keys/values/entries patterns
// per SOP code-patterns.md §4 (Inline Object Operations)

/**
 * Check if object has any entries (type guard)
 *
 * Replaces inline: `Object.keys(obj).length > 0`
 * Acts as a type guard to narrow out null/undefined.
 *
 * @param obj - Object to check (can be undefined/null)
 * @returns true if object has at least one enumerable property
 */
export function hasEntries<T extends Record<string, unknown>>(obj: T | undefined | null): obj is T {
    if (!obj) return false;
    return Object.keys(obj).length > 0;
}

/**
 * Get count of entries in object
 *
 * Replaces inline: `Object.keys(obj).length`
 *
 * @param obj - Object to count (can be undefined/null)
 * @returns Number of enumerable properties, 0 if null/undefined
 */
export function getEntryCount(obj: Record<string, unknown> | undefined | null): number {
    if (!obj) return 0;
    return Object.keys(obj).length;
}

// =============================================================================
// Project Accessor Functions
// =============================================================================
// These extract common deep optional chain patterns from project data
// per SOP code-patterns.md §4 (Deep Optional Chaining)

/**
 * Get frontend component port from project
 *
 * Finds frontend component dynamically by type (not hardcoded ID)
 * SOP §4: Extracted deep optional chain to named getter
 *
 * @param project - Project to extract port from (can be undefined/null)
 * @returns Port number if available, undefined otherwise
 */
export function getProjectFrontendPort(project: Project | undefined | null): number | undefined {
    const frontendComponent = getComponentInstancesByType(project, 'frontend')[0];
    return frontendComponent?.port;
}

/**
 * Get component IDs from component instances record
 *
 * Replaces inline: `Object.keys(componentInstances || {})`
 * SOP §4: Extracted inline object operation to named helper
 *
 * @param componentInstances - Component instances record (can be undefined/null)
 * @returns Array of component IDs, empty array if null/undefined
 */
export function getComponentIds(
    componentInstances: Record<string, ComponentInstance> | undefined | null,
): string[] {
    if (!componentInstances) return [];
    return Object.keys(componentInstances);
}

/**
 * Get component instance entries from project
 *
 * Replaces inline: `Object.entries(project.componentInstances || {})`
 * SOP §4: Extracted inline object operation to named helper
 *
 * @param project - Project to extract entries from
 * @returns Array of [id, instance] tuples
 */
export function getComponentInstanceEntries(
    project: Project | undefined | null,
): Array<[string, ComponentInstance]> {
    if (!project?.componentInstances) return [];
    return Object.entries(project.componentInstances);
}

/**
 * Get component instance values from project
 *
 * Replaces inline: `Object.values(project.componentInstances || {})`
 * SOP §4: Extracted inline object operation to named helper
 *
 * @param project - Project to extract values from
 * @returns Array of ComponentInstance
 */
export function getComponentInstanceValues(
    project: Project | undefined | null,
): ComponentInstance[] {
    if (!project?.componentInstances) return [];
    return Object.values(project.componentInstances);
}

/**
 * Get component instances by type
 *
 * Replaces inline: `Object.values(componentInstances).filter(c => c.type === type)`
 * SOP §4: Extracted inline object operation with filter to named helper
 *
 * @param project - Project to search
 * @param type - Component type to filter by (returns empty if undefined)
 * @returns Array of matching ComponentInstance
 */
export function getComponentInstancesByType(
    project: Project | undefined | null,
    type: string | undefined,
): ComponentInstance[] {
    if (!project?.componentInstances || type === undefined) return [];
    return Object.values(project.componentInstances).filter((c) => c.type === type);
}

/**
 * Get the installed version of a component from a project
 *
 * Replaces inline: `project?.componentVersions?.[componentId]?.version`
 * SOP §4: Extracted deep optional chain to named getter
 *
 * @param project - The project to check (can be undefined/null)
 * @param componentId - The component ID to look up
 * @returns The version string or undefined if not found
 */
export function getComponentVersion(
    project: Project | undefined | null,
    componentId: string,
): string | undefined {
    return project?.componentVersions?.[componentId]?.version;
}

/**
 * Get the PORT configuration for a component
 *
 * Replaces inline: `componentConfigs?.[componentId]?.PORT`
 * SOP §4: Extracted deep optional chain to named getter
 *
 * @param componentConfigs - The component configs object (can be undefined)
 * @param componentId - The component ID to look up
 * @returns The port number or undefined if not found
 */
export function getComponentConfigPort(
    componentConfigs: Record<string, unknown> | undefined,
    componentId: string,
): number | undefined {
    const config = componentConfigs?.[componentId] as { PORT?: number } | undefined;
    return config?.PORT;
}

// =============================================================================
// Authentication Predicate Functions
// =============================================================================
// SOP §4/§10: Extracted boolean coercion and validation chain helpers

/**
 * Check if organization has a valid name
 *
 * SOP §4: Extracted `!!state.adobeOrg?.name` boolean coercion
 *
 * @param org - Adobe organization object (can be undefined/null)
 * @returns true if organization has a non-empty name
 */
export function hasOrganizationName(org: { name?: string } | undefined | null): boolean {
    return !!org?.name;
}

/**
 * Check if user can proceed from authentication step
 *
 * SOP §10: Extracted 3-condition validation chain from useAuthStatus.ts
 *
 * @param isAuthenticated - Whether user is authenticated
 * @param org - Adobe organization with name
 * @param tokenExpiringSoon - Whether token is expiring soon
 * @returns true if user can proceed
 */
export function canProceedFromAuth(
    isAuthenticated: boolean | undefined,
    org: { name?: string } | undefined | null,
    tokenExpiringSoon: boolean | undefined,
): boolean {
    if (!isAuthenticated) return false;
    if (!hasOrganizationName(org)) return false;
    if (tokenExpiringSoon) return false;
    return true;
}

// =============================================================================
// EDS (Edge Delivery Services) Project Functions
// =============================================================================
// SOP §4: Centralized EDS detection for use across features
// Used by: projects-dashboard, dashboard, project-creation

/**
 * Check if a stack ID represents an EDS (Edge Delivery Services) stack
 *
 * EDS stacks use static site hosting and don't have start/stop functionality.
 * This is the low-level check used by isEdsProject and executor.
 *
 * @param stackId - The stack ID to check (e.g., 'eds-dalive', 'headless')
 * @returns true if the stack ID starts with 'eds-'
 */
export function isEdsStackId(stackId: string | undefined | null): boolean {
    return stackId?.startsWith('eds-') ?? false;
}

/**
 * Check if a project is an EDS (Edge Delivery Services) project
 *
 * EDS projects use static site hosting and don't have start/stop functionality.
 * They are always "live" once deployed.
 *
 * SOP §4: Extracted stack detection to named predicate for cross-feature use
 *
 * @param project - The project to check (can be undefined/null)
 * @returns true if the project is an EDS project
 */
export function isEdsProject(project: Project | undefined | null): boolean {
    return isEdsStackId(project?.selectedStack);
}

/**
 * The EDS storefront's component instance, or undefined when the project is not
 * an EDS project or has none.
 *
 * Every EDS accessor below starts here. Each used to repeat the same two lines —
 * an `isEdsProject` return, then an optional-chained read — and because that
 * guard does not narrow the parameter's type, the read carried a `project?.`
 * no input could reach. One function states the rule once, with nothing
 * unreachable in it.
 */
function getEdsStorefrontInstance(
    project: Project | undefined | null,
): ComponentInstance | undefined {
    if (!project || !isEdsStackId(project.selectedStack)) return undefined;
    return project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
}

/**
 * The DA.live org/site pair for an EDS project, or undefined when absent.
 *
 * This addresses CONTENT — `content.da.live/{org}/{site}` and the DA.live
 * editor. It is NOT the Configuration Service key: site configs live at
 * `/config/{owner}/sites/{repo}.json`, keyed by the GITHUB owner/repo, which is
 * {@link getEdsGithubRepo}. This docstring previously claimed the config path,
 * and a caller believed it — the diagnostics probe read the wrong site config
 * and could report a false permissions verdict. `buildSiteConfigParams` carries
 * the full rule and the silent publish failure it caused.
 *
 * Both halves are required: a partial pair addresses nothing, so callers must
 * treat it as "no target" rather than guess.
 */
export function getEdsDaLiveTarget(
    project: Project | undefined | null,
): { org: string; site: string } | undefined {
    const edsInstance = getEdsStorefrontInstance(project);
    // Legacy-first, repo fallback — the same rule the site below uses, and the
    // one republish and the agent's storefront tools already apply: the DA.live
    // org IS the GitHub namespace, so a project with no stored one is not a
    // project with no DA.live (owner sweep, 2026-09-20).
    const org =
        (edsInstance?.metadata?.daLiveOrg as string | undefined) ??
        (edsInstance?.metadata?.githubRepo as string | undefined)?.split('/')[0];
    // `daLiveSite` is legacy metadata: present only on unmigrated projects
    // (where it points at where the DA content actually lives) — everywhere
    // else the DA site name IS the repo name, and the loader strips the
    // redundant copy on load.
    const githubRepo = edsInstance?.metadata?.githubRepo as string | undefined;
    const site =
        (edsInstance?.metadata?.daLiveSite as string | undefined) ?? githubRepo?.split('/')[1];
    return org && site ? { org, site } : undefined;
}

/**
 * The storefront repo as `{ owner, repo }`, or `undefined` when either half is
 * missing.
 *
 * Four call sites were splitting `getEdsGithubRepo` on `/` themselves and only
 * two of them guarded the result — one built a setup URL with `org=undefined`
 * if ever reached unguarded.
 */
export function getEdsRepoParts(
    project: Project | undefined | null,
): { owner: string; repo: string } | undefined {
    const [owner, repo] = (getEdsGithubRepo(project) ?? '').split('/');
    return owner && repo ? { owner, repo } : undefined;
}

/**
 * Get the EDS storefront's GitHub repository as `owner/repo`.
 *
 * SOP §4: extracted deep optional chain to a named getter. Three callers depend
 * on it — `getEdsLiveUrl`, `getEdsPreviewUrl`, and the Diagnostics credential
 * probe — which is the Rule of Three threshold for extraction.
 *
 * Returns undefined unless the value is well formed. Callers split on '/', and
 * a bare name would otherwise yield an undefined half and produce URLs like
 * `https://main--undefined--name.aem.live`.
 *
 * @param project - The project (can be undefined/null)
 * @returns `owner/repo`, or undefined when absent, malformed, or not an EDS project
 */
export function getEdsGithubRepo(project: Project | undefined | null): string | undefined {
    const edsInstance = getEdsStorefrontInstance(project);
    const githubRepo = edsInstance?.metadata?.githubRepo as string | undefined;

    if (!githubRepo) return undefined;
    const [owner, repo] = githubRepo.split('/');
    return owner && repo ? githubRepo : undefined;
}

/**
 * Get the live URL for an EDS project
 *
 * The live URL is stored in the COMPONENT_IDS.EDS_STOREFRONT component instance metadata.
 * Falls back to generating from githubRepo if liveUrl is not stored (for existing projects).
 *
 * SOP §4: Extracted deep optional chain to named getter
 *
 * @param project - The EDS project (can be undefined/null)
 * @returns The live URL, or undefined if not available
 */
export function getEdsLiveUrl(project: Project | undefined | null): string | undefined {
    const edsInstance = getEdsStorefrontInstance(project);

    // Return stored URL if available
    const storedUrl = edsInstance?.metadata?.liveUrl as string | undefined;
    if (storedUrl) return storedUrl;

    // Fallback: Generate from githubRepo (format: "owner/repo")
    const githubRepo = getEdsGithubRepo(project);
    if (githubRepo) {
        const [owner, repo] = githubRepo.split('/');
        return `https://main--${repo}--${owner}.aem.live`;
    }

    return undefined;
}

/**
 * Get the user-supplied Commerce Admin Panel URL for a project
 *
 * The admin URL cannot be derived from any stored config, so the user provides
 * it via the optional ADOBE_COMMERCE_ADMIN_URL field (Configure screen). Values
 * live in componentConfigs under whichever component declared the field.
 *
 * SOP §4: Extracted config lookup to named getter
 *
 * Resolution order: an explicit ADOBE_COMMERCE_ADMIN_URL (user-supplied, PaaS
 * Configure field or manual override) wins; otherwise SaaS projects derive the
 * admin URL from their ACCS tenant endpoint (api → admin host swap).
 *
 * @param project - The project (can be undefined/null)
 * @returns The admin panel URL, or undefined if not set and not derivable
 */
export function getAdminPanelUrl(project: Project | undefined | null, unifiedShellOrg?: string): string | undefined {
    const configs = project?.componentConfigs ?? {};
    const explicit = lookupComponentConfigValue(configs, ADMIN_PANEL_URL);
    if (explicit) return explicit;
    const endpoint = lookupComponentConfigValue(configs, ACCS_GRAPHQL_ENDPOINT);
    const unified = unifiedShellOrg ? deriveAccsUnifiedAdminUrl(endpoint, unifiedShellOrg) : undefined;
    return unified ?? deriveAccsAdminUrl(endpoint);
}

/** Whether a project can choose its Admin interface: a Cloud Service store, with no URL of its own. */
export function hasAdminExperienceChoice(project: Project | undefined | null): boolean {
    const configs = project?.componentConfigs ?? {};
    if (lookupComponentConfigValue(configs, ADMIN_PANEL_URL)) return false;
    return deriveAccsAdminUrl(lookupComponentConfigValue(configs, ACCS_GRAPHQL_ENDPOINT)) !== undefined;
}

/**
 * Get the preview URL for an EDS project
 *
 * The preview URL is stored in the COMPONENT_IDS.EDS_STOREFRONT component instance metadata.
 * Falls back to generating from githubRepo if previewUrl is not stored (for existing projects).
 *
 * SOP §4: Extracted deep optional chain to named getter
 *
 * @param project - The EDS project (can be undefined/null)
 * @returns The preview URL, or undefined if not available
 */
export function getEdsPreviewUrl(project: Project | undefined | null): string | undefined {
    const edsInstance = getEdsStorefrontInstance(project);

    // Return stored URL if available
    const storedUrl = edsInstance?.metadata?.previewUrl as string | undefined;
    if (storedUrl) return storedUrl;

    // Fallback: Generate from githubRepo (format: "owner/repo")
    const githubRepo = getEdsGithubRepo(project);
    if (githubRepo) {
        const [owner, repo] = githubRepo.split('/');
        return `https://main--${repo}--${owner}.aem.page`;
    }

    return undefined;
}

/**
 * Get the DA.live authoring URL for an EDS project
 *
 * Constructs the URL from DA.live org and site stored in COMPONENT_IDS.EDS_STOREFRONT component instance metadata.
 *
 * The resolved authoring experience selects the URL form (vscode stays OUT of
 * this file — the caller resolves and passes it in):
 *   - 'da-live-classic' (default): https://da.live/#/<org>/<site>
 *   - 'experience-workspace' (param-less production canvas, the default):
 *     https://da.live/canvas#/<org>/<site>/index
 *     The doc segment is the EXTENSIONLESS da.live doc name (`index`): da.live
 *     appends `.html` itself to resolve the source at
 *     admin.da.live/source/<org>/<site>/index.html. A `.html` suffix here
 *     double-appends to `index.html.html`, which 404s the editor doc session
 *     (resolveEditorDocSession) and leaves the canvas Outline empty ("No blocks")
 *     even though the page still renders. The bare site root (no doc) renders
 *     blank, so the `index` segment stays required. A non-empty ewCanvasBranch
 *     (sourced from the demoBuilder.daLive.ewCanvasBranch setting via
 *     authoringExperience.getEwCanvasBranch) re-adds a `?nx=<branch>` override to pin a
 *     specific pre-release da-nx build:
 *     `da.live/canvas?nx=<branch>#/<org>/<site>/index`. The default param value
 *     keeps this webview-safe and back-compat.
 *
 * @param project - The EDS project (can be undefined/null)
 * @param experience - The resolved authoring experience (default 'da-live-classic')
 * @param ewCanvasBranch - The da-nx branch for the EW `?nx=` override (default
 *   '' → param-less production canvas); a non-empty value re-adds the override
 * @returns The DA.live authoring URL, or undefined if not available
 */
export function getEdsDaLiveUrl(
    project: Project | undefined | null,
    experience: 'da-live-classic' | 'experience-workspace' = 'da-live-classic',
    ewCanvasBranch: string = '',
): string | undefined {
    const edsInstance = getEdsStorefrontInstance(project);
    const daLiveOrg =
        (edsInstance?.metadata?.daLiveOrg as string | undefined) ??
        (edsInstance?.metadata?.githubRepo as string | undefined)?.split('/')[0];
    // Legacy-first, repo fallback — see getEdsDaLiveTarget.
    const daLiveSite =
        (edsInstance?.metadata?.daLiveSite as string | undefined) ??
        (edsInstance?.metadata?.githubRepo as string | undefined)?.split('/')[1];

    if (!daLiveOrg || !daLiveSite) return undefined;

    if (experience === 'experience-workspace') {
        const nxParam = ewCanvasBranch ? `?nx=${ewCanvasBranch}` : '';
        return `https://da.live/canvas${nxParam}#/${daLiveOrg}/${daLiveSite}/index`;
    }
    return `https://da.live/#/${daLiveOrg}/${daLiveSite}`;
}

// =============================================================================
// Mesh Component Functions
// =============================================================================
// SOP §4: Centralized mesh detection using subType (configuration-driven)
// Used by: mesh deployment, dashboard, project-creation, lifecycle
// NOTE: Uses subType === 'mesh' (semantic), NOT hardcoded component IDs

/**
 * Get component instances by subType
 *
 * Filters components by their subType property (e.g., 'mesh', 'service').
 * SOP §4: Extracted inline object operation with filter to named helper
 *
 * @param project - Project to search
 * @param subType - Component subType to filter by
 * @returns Array of matching ComponentInstance
 */
export function getComponentInstancesBySubType(
    project: Project | undefined | null,
    subType: string | undefined,
): ComponentInstance[] {
    if (!project?.componentInstances || subType === undefined) return [];
    return Object.values(project.componentInstances).filter((c) => c.subType === subType);
}

/**
 * Get the mesh component instance from a project
 *
 * Finds the mesh component using subType === 'mesh' (configuration-driven,
 * not hardcoded to any specific mesh ID like 'commerce-mesh').
 *
 * SOP §4: Extracted mesh lookup to named getter for cross-feature use
 *
 * @param project - The project to search (can be undefined/null)
 * @returns The mesh ComponentInstance, or undefined if not found
 */
export function getMeshComponentInstance(
    project: Project | undefined | null,
): ComponentInstance | undefined {
    return getComponentInstancesBySubType(project, 'mesh')[0];
}

/**
 * Get the mesh component ID from a project
 *
 * Returns the actual mesh component ID (e.g., 'eds-commerce-mesh' or
 * 'headless-commerce-mesh') based on what's installed in the project.
 * Uses subType detection, not hardcoded ID mapping.
 *
 * @param project - The project to search (can be undefined/null)
 * @returns The mesh component ID, or undefined if no mesh installed
 */
export function getMeshComponentId(project: Project | undefined | null): string | undefined {
    return getMeshComponentInstance(project)?.id;
}

/**
 * Check if a project has a mesh component installed
 *
 * @param project - The project to check (can be undefined/null)
 * @returns true if project has a mesh component
 */
export function hasMeshComponent(project: Project | undefined | null): boolean {
    return getMeshComponentInstance(project) !== undefined;
}

// =====================================================================
// App Builder app accessors (subType === 'app')
//
// DISTINCT from the mesh accessors above: a demo workspace can hold BOTH a
// mesh instance (subType 'mesh') and one custom App Builder app instance
// (subType 'app'). These getters isolate the app instance — they do not
// reuse or modify the mesh getters.
// =====================================================================

/**
 * Get the App Builder app component instance from a project
 *
 * Finds the custom app using subType === 'app'. Singular: a demo workspace
 * holds at most one custom App Builder app.
 *
 * @param project - The project to search (can be undefined/null)
 * @returns The app ComponentInstance, or undefined if not found
 */
export function getAppBuilderInstance(
    project: Project | undefined | null,
): ComponentInstance | undefined {
    return getComponentInstancesBySubType(project, 'app')[0];
}
