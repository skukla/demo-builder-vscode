/**
 * Storefront Setup Shared Types
 *
 * Internal type definitions shared across storefront setup phase files.
 * These types are not part of the public API.
 *
 * @module features/eds/handlers/storefrontSetup/storefrontSetupTypes
 */

import type { RegistrarConfigService } from '../../services/configService/siteConfigRegistrar';
import type { DaLiveAuthService } from '../../services/daLive/daLiveAuthService';
import type { DaLiveContentOperations } from '../../services/daLive/daLiveContentOperations';
import type { GitHubAppService } from '../../services/github/githubAppService';
import type { GitHubFileOperations } from '../../services/github/githubFileOperations';
import type { GitHubRepoLifecycle } from '../../services/github/githubRepoLifecycle';
import type { GitHubRepoOperations } from '../../services/github/githubRepoOperations';
import type { HelixService } from '../../services/helix/helixService';
import type { PlainText } from '@/core/utils/plainText';
import type { TemplateSyncService } from '@/features/updates/services/templateSyncService';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { BundleImportResult } from '@/types/projectFile';
import type { SiteConfigNotWritten, StorefrontBrokenLink } from '@/types/webviewPayloads';

/**
 * Result of storefront setup phase execution
 */
export interface StorefrontSetupResult {
    success: boolean;
    /** What failed, for the SC; the raw words are in `agentDetail` and the log. */
    error?: PlainText;
    agentDetail?: string;
    repoUrl?: string;
    repoOwner?: string;
    repoName?: string;
    /** See {@link RepoInfo.pdpCaveats} — spread in from the threaded repoInfo. */
    pdpCaveats?: PlainText[];
    /** Links the content copy found to pages the source lacks; the project records them. */
    brokenLinks?: StorefrontBrokenLink[];
    /** See {@link RepoInfo.pipelineWarnings} — spread in from the threaded repoInfo. */
    pipelineWarnings?: PlainText[];
    /** See {@link RepoInfo.installedBlockLibraries} — spread in from the threaded repoInfo. */
    installedBlockLibraries?: InstalledBlockLibrary[];
    /** See {@link RepoInfo.storefrontBuildComplete} — spread in from the threaded repoInfo. */
    storefrontBuildComplete?: boolean;
    /** See {@link RepoInfo.codeNotServed} — spread in from the threaded repoInfo. */
    codeNotServed?: string[];
    /** See {@link RepoInfo.siteConfigNotWritten} — spread in from the threaded repoInfo. */
    siteConfigNotWritten?: SiteConfigNotWritten;
    /** See {@link RepoInfo.blocksNeedingExamples} — spread in from the threaded repoInfo. */
    blocksNeedingExamples?: string[];
    /** See {@link RepoInfo.bundleImport} — spread in from the threaded repoInfo. */
    bundleImport?: BundleImportResult;
    /** See {@link RepoInfo.siteWritten} — spread in from the threaded repoInfo. */
    siteWritten?: boolean;
    // Note: previewUrl/liveUrl not included - derived from githubRepo by typeGuards
}

/**
 * Services bundle for storefront setup phases
 */
/**
 * The GitHub App calls storefront setup makes: the install URL it shows the user, and
 * the installation probe `resolveAppInstallation` runs. Narrower than the class so a
 * caller can hand in two functions; the real service satisfies it.
 */
export type SetupGitHubAppService = Pick<GitHubAppService, 'getInstallUrl' | 'isAppInstalled'>;

export interface SetupServices {
    githubRepoOps: GitHubRepoOperations;
    /** Creates the repository and polls until GitHub has populated it. */
    githubRepoLifecycle: GitHubRepoLifecycle;
    /** Resets an existing repository to its template — the same reset Check for Updates runs. */
    templateSync: Pick<TemplateSyncService, 'resetRepository'>;
    githubFileOps: GitHubFileOperations;
    githubAppService: SetupGitHubAppService;
    daLiveContentOps: DaLiveContentOperations;
    helixService: HelixService;
    daLiveAuthService: DaLiveAuthService;
    daLiveTokenProvider: { getAccessToken: () => Promise<string | null> };
    /**
     * Narrowed to the two calls `registerSiteConfig` makes. The other three fields
     * above are still whole classes because they are forwarded to
     * `executeEdsPipeline`, which declares them that way — narrowing THAT is a
     * separate piece of work (24 methods across three services).
     */
    configurationService: RegistrarConfigService;
}

/**
 * Mutable repo info passed through phases
 */
export interface RepoInfo {
    repoUrl?: string;
    repoOwner: string;
    repoName: string;
    /**
     * User-facing reasons product detail pages will not work, collected as the
     * phases run and spread into {@link StorefrontSetupResult}.
     *
     * One channel rather than a flag per cause, because the pipeline otherwise
     * finishes and reports "Complete" for a storefront missing the one thing the
     * overlay exists for. Three causes feed it today: the overlay was configured
     * and failed to register (phase 3), no overlay was configured at all — BYOM
     * off or an invalid URL (phase 3), and the smart-404 handler was skipped
     * (phase 2). The last two were entirely silent before 2026-08-10.
     *
     * Empty or absent means no caveat. Anything in here changes what the
     * completion message says.
     */
    pdpCaveats?: PlainText[];
    /**
     * The content pipeline's sentences for the SC (EDS-55): pages the source has that
     * the storefront does not serve, old pages that may still be live, an empty block
     * palette. Shown last among the caveats. Absent when it had nothing to say.
     */
    pipelineWarnings?: PlainText[];
    /**
     * The block libraries phase 2 installed, one record each, spread into
     * {@link StorefrontSetupResult} and on to project creation, which saves them onto
     * the project it creates or edits. Setup must not save them itself: in the
     * wizard the project does not exist yet, and `getCurrentProject()` is whatever
     * was open before — which is where they went until 2026-10-09.
     */
    installedBlockLibraries?: InstalledBlockLibrary[];
    /**
     * Whether phase 2's build step (`bringStorefrontUpToDate`) left the storefront with all of
     * Demo Builder's fixes. Creation records it with the storefront's "built" stamp
     * (`storefrontChanges.ts`); for the same reason as the libraries, setup does not.
     */
    storefrontBuildComplete?: boolean;
    /**
     * The code files the live site still did not serve as committed after the content copy
     * (`confirmStorefrontCodeServed`), for creation to save as the project's Republish the Code
     * step (PL-101). Absent when the site serves them all.
     */
    codeNotServed?: string[];
    /**
     * The site configuration phase 3 could not write (`registerConfigurationService`), for
     * creation to save as the project's Repair the Site Configuration step (PL-101). Absent when
     * the write landed, with or without an overlay.
     */
    siteConfigNotWritten?: SiteConfigNotWritten;
    /**
     * The blocks whose DA.live example the block list left on a placeholder
     * (`EdsPipelineResult.blocksNeedingExamples`), for creation to record on the project
     * (`examplesNeededRecord.ts`, the Draft Examples tile). Absent when the list was not written.
     */
    blocksNeedingExamples?: string[];
    /**
     * Set when phase 1 made the repository from an imported bundle (EDS-72): the commit
     * pushed and the content site the bundle names, for creation to record on the project.
     */
    bundleImport?: BundleImportResult;
    /**
     * Set when the run starts writing a NEW DA.live site (its permissions, then its
     * registration and content), never for a site it was handed. The cleanup after a stop
     * removes the site only when this is set (F275).
     */
    siteWritten?: boolean;
}
