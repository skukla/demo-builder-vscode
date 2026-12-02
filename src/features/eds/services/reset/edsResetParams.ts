/**
 * EDS Reset — Parameter types and extraction
 *
 * Defines the parameter shape for EDS reset operations and the
 * extractResetParams helper that validates and builds those parameters
 * from a Project instance.
 *
 * Separated from edsResetService to keep the service file under 500 lines.
 *
 * @module features/eds/services/reset/edsResetParams
 */

import type { LeftoverPagesResult } from '../storefront/leftoverPages';
import { datapackLeftSomething, datapackStepLine, type DatapackRemoval } from './resetDatapackStep';
import { COMPONENT_IDS } from '@/core/constants';
import { plain, PlainError, plainFailure, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { resolveStorefrontForProject } from '@/features/components/services/storefrontResolver';
import type { Project } from '@/types/base';
import type {
    BrandAssetsConfig,
    CodePatchSource,
    DemoPackage,
    Storefront,
} from '@/types/demoPackages';
import type { HandlerResponse } from '@/types/handlers';

// ==========================================================
// Types
// ==========================================================

/**
 * Parameters for EDS reset operation
 */
export interface EdsResetParams {
    // Repository
    repoOwner: string;
    repoName: string;

    // DA.live
    daLiveOrg: string;
    daLiveSite: string;

    // Template
    templateOwner: string;
    templateRepo: string;
    contentSource?: {
        org: string;
        site: string;
        indexPath: string;
    };
    /** Optional second content source for the customer account chrome (hybrid
     *  packages: B2B base + brand overlay). Overlaid after the main copy. */
    accountContentSource?: {
        org: string;
        site: string;
    };
    /** Optional BYOM content overlay URL (from storefront template). */
    byomOverlayUrl?: string;

    // Project data for config generation
    project: Project;

    // Optional features
    /** Include block library configuration (default: false) */
    includeBlockLibrary?: boolean;
    /** Verify CDN resources after publish (default: false) */
    verifyCdn?: boolean;
    /** Redeploy API Mesh after reset (default: false) */
    redeployMesh?: boolean;
    /**
     * Keep the site's current content: reset the code only. Offered when an
     * added demo's content site cannot be reached (content is not forkable).
     */
    keepContent?: boolean;
    /** Content patches to apply during content copy */
    contentPatches?: string[];
    /** External source for content patches (sibling of codePatchSource). */
    contentPatchSource?: { owner: string; repo: string; path: string };
    /** Code patch IDs to apply during reset (canonical files + installed blocks) */
    codePatches?: string[];
    /**
     * External repository for code patches. When set, `codePatches` IDs are
     * fetched from this source. Distinct from `contentPatchSource` so a
     * storefront can pin code and content ledgers independently.
     */
    codePatchSource?: CodePatchSource;
    /** Additive brand files + optional head.html snippet vendored during the
     *  shared pipeline (create + reset). From demo-packages.json storefronts. */
    brandAssets?: BrandAssetsConfig;
}

/**
 * Progress callback info for EDS reset
 */
export interface EdsResetProgress {
    step: number;
    totalSteps: number;
    message: string;
}

/** A page step's sentence, and whether it reports something not done. */
export interface PageSentence {
    sentence: PlainText;
    problem: boolean;
}

/**
 * Result of EDS reset operation
 */
export interface EdsResetResult extends HandlerResponse {
    /** Number of files reset in repository */
    filesReset?: number;
    /** Number of content files copied */
    contentCopied?: number;
    /** Whether mesh was redeployed */
    meshRedeployed?: boolean;
    /** Specific error type for UI handling */
    errorType?: string;
    /**
     * Set when the reset could not publish the storefront's code, even after the
     * site was registered: a sentence for the SC, shown first among the warnings,
     * because the site serves no pages until it lands (2026-10-22).
     */
    codeNotPublished?: PlainText;
    /**
     * What happened to the category pages and the catalog menu (EDS-24), in SC words —
     * pages written, and pages someone else made left alone by name. Absent when the
     * storefront has no catalog-menu block and Demo Builder wrote nothing there.
     */
    catalogMenu?: PlainText;
    /**
     * What happened to the product pages the overlay published (EDS-26), in SC words:
     * removed, left because another project shares the repository, preview copies Helix
     * kept, or that they could not be listed. Absent when Helix listed none.
     */
    productPages?: PlainText;
    /**
     * The copied content's links to pages that do not exist, in one sentence for the SC
     * (`brokenLinksSentence`): a note, since nothing was left out of the copy. Absent when
     * there are none, or when the content was kept.
     */
    brokenLinks?: PlainText;
    /**
     * The page sentences above that say something did not happen (a page that could not
     * be published, product pages left live). The SC reads them as warnings; the rest of
     * those sentences are notes. Absent when every page step did all it set out to.
     */
    pageWarnings?: PlainText[];
    /**
     * What happened to the pages still published from before the reset that it did not
     * republish (EDS-33): removed, some left, or that Helix could not say what is
     * published, in which case they may still be live. Absent when there were none, or
     * when the content was kept.
     */
    leftoverPages?: LeftoverPagesResult;
    /**
     * What the content pipeline could not do, in SC words (EDS-55): pages the source has
     * that the storefront does not serve ("2 pages the source has are missing from this
     * storefront: /cart, /checkout"), old pages that may still be live, an empty block
     * palette. Absent when it had nothing to say.
     */
    pipelineWarnings?: PlainText[];
    /** The added demo's content site was unreachable, so its content was kept (P5-Q8): the row's line. */
    contentKept?: PlainText;
    /**
     * What the datapack step did, when a batch asked to uninstall the datapack: why it did not all
     * come out and whether part did (`DatapackRemoval`). Absent when there was no such step.
     */
    datapackRemoval?: DatapackRemoval;
    /** Additional error details */
    errorDetails?: Record<string, unknown>;
}

/**
 * A reset that finished, and what it finished around, in the words the SC reads, in this order:
 * that the code could not be published (the site serves nothing until it is), a step the reset
 * finished around (the site configuration not written, the mesh not redeployed: a success that
 * carries an `error`), a page step that left something undone, what the content pipeline could not
 * do (EDS-55), and a datapack a batch asked to uninstall that did not all come out. The agent's `caveats` and a
 * batch row's warnings both read it (step-05, 2026-11-13: the batch had dropped them).
 *
 * @returns the lines, none when the reset did all it set out to
 */
export function resetCaveats(
    result: Pick<EdsResetResult, 'codeNotPublished' | 'error' | 'pageWarnings' | 'pipelineWarnings' | 'contentKept' | 'datapackRemoval'>,
): PlainText[] {
    return [
        ...(result.codeNotPublished ? [result.codeNotPublished] : []),
        ...(result.error ? [result.error] : []),
        ...(result.pageWarnings ?? []),
        ...(result.pipelineWarnings ?? []),
        ...(result.contentKept ? [result.contentKept] : []),
        ...(datapackLeftSomething(result.datapackRemoval) ? [datapackStepLine(result.datapackRemoval)] : []),
    ];
}

/**
 * Result of parameter extraction
 */
export type ExtractParamsResult =
    | {
          success: true;
          params: EdsResetParams;
      }
    | {
          success: false;
          error: PlainText;
          code?: string;
      };

// ==========================================================
// Validation
// ==========================================================

/** Refuse a name that is not safe in a URL. `field` starts the sentence: "The repository name". */
export function assertValidGitHubSlug(value: string, field: PlainText): void {
    if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
        throw new PlainError(
            plainLine`${field} "${plainName(value)}" can only have letters, numbers, hyphens and underscores.`,
        );
    }
}

/**
 * Parse and validate an "owner/repo" full name into its parts.
 *
 * @returns `{ owner, name }` on success, or `{ error }` if the format is invalid.
 */
function validateRepoFormat(
    repoFullName: string,
): { owner: string; name: string } | { error: PlainText } {
    const [owner, name] = repoFullName.split('/');
    if (!owner || !name) {
        return { error: plain('Invalid repository format') };
    }
    return { owner, name };
}

/**
 * Validate the given GitHub/DA.live slug values (used directly in API URL
 * construction). Returns an error message for the first invalid slug, or null
 * if all are valid.
 */
function validateGitHubSlugs(slugs: Array<{ value: string; field: PlainText }>): PlainText | null {
    try {
        for (const { value, field } of slugs) {
            assertValidGitHubSlug(value, field);
        }
        return null;
    } catch (error) {
        return plainFailure(error);
    }
}

/** The storefront-derived template configuration a reset reads. */
type StorefrontConfig = Partial<
    Pick<
        Storefront,
        | 'templateOwner'
        | 'templateRepo'
        | 'contentSource'
        | 'accountContentSource'
        | 'contentPatches'
        | 'contentPatchSource'
        | 'codePatches'
        | 'codePatchSource'
        | 'brandAssets'
        | 'byomOverlayUrl'
    >
>;

/**
 * The storefront template configuration a project resets to: its own row
 * first, the catalog second (`resolveStorefrontForProject`).
 *
 * @returns The matching storefront config, or an empty object if none matches.
 */
export function resolveStorefrontConfig(
    project: Project,
    // Injectable for tests; defaults to the bundled catalog inside the resolver.
    packages?: readonly DemoPackage[],
): StorefrontConfig {
    return resolveStorefrontForProject(project, packages)?.storefront ?? {};
}

// ==========================================================
// Parameter Extraction
// ==========================================================

/**
 * Extract reset parameters from a project
 *
 * Reads EDS metadata and template configuration from project and demo packages.
 *
 * @param project - Project to extract parameters from
 * @returns Extraction result with params or error
 */
export function extractResetParams(
    project: Project,
    // Injectable for tests; defaults to the bundled catalog inside the resolver.
    packages?: readonly DemoPackage[],
): ExtractParamsResult {
    // Get EDS metadata from component instance (project-specific data)
    const edsInstance = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT];
    const repoFullName = edsInstance?.metadata?.githubRepo as string | undefined;
    const daLiveOrg = edsInstance?.metadata?.daLiveOrg as string | undefined;
    // Legacy-first, repo fallback: the loader strips a daLiveSite that equals
    // the repo name (the normal state since the name unification), so the
    // field survives only on unmigrated projects. Caught live 2026-08-23:
    // without the fallback, reset AND refresh-block-library refused every
    // migrated project with "DA.live configuration missing".
    const daLiveSite =
        (edsInstance?.metadata?.daLiveSite as string | undefined) ??
        (repoFullName ? repoFullName.split('/')[1] : undefined);

    // Derive template config from brand+stack (source of truth)
    const {
        templateOwner,
        templateRepo,
        contentSource: contentSourceConfig,
        accountContentSource: accountContentSourceConfig,
        contentPatches,
        contentPatchSource,
        codePatches,
        codePatchSource,
        brandAssets,
        byomOverlayUrl,
    } = resolveStorefrontConfig(project, packages);

    // Validate required fields
    if (!repoFullName) {
        return {
            success: false,
            error: plain('EDS metadata missing - no GitHub repository configured'),
            code: 'CONFIG_INVALID',
        };
    }

    const repo = validateRepoFormat(repoFullName);
    if ('error' in repo) {
        return { success: false, error: repo.error, code: 'CONFIG_INVALID' };
    }
    const { owner: repoOwner, name: repoName } = repo;

    // Validate GitHub slug characters — values are used directly in Helix API URL construction
    const repoSlugError = validateGitHubSlugs([
        { value: repoOwner, field: plain('The GitHub owner') },
        { value: repoName, field: plain('The repository name') },
    ]);
    if (repoSlugError) {
        return { success: false, error: repoSlugError, code: 'CONFIG_INVALID' };
    }

    if (!daLiveOrg || !daLiveSite) {
        return {
            success: false,
            error: plain('DA.live configuration missing'),
            code: 'CONFIG_INVALID',
        };
    }

    // Validate DA.live org/site slugs — used directly in content source URL construction
    const daLiveSlugError = validateGitHubSlugs([
        { value: daLiveOrg, field: plain('The DA.live organization') },
        { value: daLiveSite, field: plain('The DA.live site') },
    ]);
    if (daLiveSlugError) {
        return { success: false, error: daLiveSlugError, code: 'CONFIG_INVALID' };
    }

    if (!templateOwner || !templateRepo) {
        return {
            success: false,
            error: plain('Template configuration missing. Cannot reset without knowing the template repository.'),
            code: 'CONFIG_INVALID',
        };
    }

    return {
        success: true,
        params: {
            repoOwner,
            repoName,
            daLiveOrg,
            daLiveSite,
            templateOwner,
            templateRepo,
            ...(contentSourceConfig && { contentSource: contentSourceConfig }),
            ...(accountContentSourceConfig && { accountContentSource: accountContentSourceConfig }),
            ...(byomOverlayUrl && { byomOverlayUrl }),
            project,
            contentPatches,
            ...(contentPatchSource && { contentPatchSource }),
            codePatches,
            ...(codePatchSource && { codePatchSource }),
            ...(brandAssets && { brandAssets }),
        },
    };
}
