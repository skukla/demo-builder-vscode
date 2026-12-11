// Shared types for the webview application

import type { CustomBlockLibrary } from './blockLibraries';
import type { CommerceStoreStructure } from './commerceStore';
import type { ComponentConfigs } from './components';
import type { ProjectDatapack } from './datapack';
import type { ErrorCode } from './errorCodes';
import type { AddedDemo, BundleImportResult, ImportedFrom } from './projectFile';
import type { OperationPosition, PrerequisitePluginState, GitHubUser } from './webviewPayloads';
import type { PlainText } from '@/core/utils/plainText';

export type ThemeMode = 'light' | 'dark';

export type WizardStep =
    | 'welcome'
    | 'prerequisites'
    | 'adobe-auth' // Adobe authentication step
    | 'adobe-project' // Adobe project selection step
    | 'adobe-workspace' // Adobe workspace selection step
    | 'build-your-project' // Collapsed builder step: commerce + integrations + storefront areas (BuildYourProjectStep shell)
    | 'storefront-setup' // EDS: Storefront setup/publish (GitHub repo, DA.live content, Helix config)
    | 'review'
    | 'create-project';

/**
 * Build areas within the collapsed `build-your-project` wizard step.
 * Distinct concept from the retired standalone wizard-step ids — these identify
 * the area the nested builder is currently focused on.
 */
// `sample-data` was an area here; it is a Commerce sub-step now — a pack seeds
// the Commerce backend, so it belongs with the sub-steps that configure it.
export type BuildAreaId = 'commerce' | 'storefront' | 'integrations';

/**
 * The ordered Commerce sub-step ids within the `build-your-project` step's
 * Commerce area (sign-in is conditional — ACCS gate only). Defined here (rather
 * than in the UI layer) so `WizardState.activeCommerceStep` can reference it
 * without `types/` depending on `ui/`. The pure section logic in
 * `ui/steps/commerceSections.ts` re-exports this type.
 */
export type CommerceSectionId =
    | 'backend'
    | 'signin'
    | 'connection'
    | 'business-structure'
    | 'catalog'
    // Seeds the backend the sub-steps above configure, so it belongs with them
    // rather than in an area of its own. Unlike every other config sub-step it is
    // never locked: the pack list comes from the Data Installer service, not
    // through the Commerce connection, and nothing is installed during the wizard.
    | 'sample-data';

/**
 * The ordered Storefront sub-step ids within the build step's Storefront area:
 * connect accounts (GitHub + DA.live), pick/create the repository, install the AEM
 * Code Sync app, then the optional block-libraries picker. Defined here so
 * `WizardState.activeStorefrontStep` can reference it; the pure section logic
 * lives in `ui/steps/storefrontSections.ts`.
 */
export type StorefrontSectionId = 'accounts' | 'repository' | 'block-libraries';

/**
 * Wizard state as borrowed-component HOSTS supply it: the same store, every
 * field optional. State-backed components read cache keys defensively, and a
 * non-wizard host (the dashboard's AddIntegrationFlowAdapter) synthesizes
 * only the slice its session needs — it has no step, no project name. A full
 * WizardState is assignable.
 */
export type WizardSessionState = Omit<
    Partial<WizardState>,
    'adobeOrg' | 'adobeProject' | 'adobeWorkspace'
> & {
    /**
     * Hosts may know only each entity's id plus whatever display fields they
     * have. The flow reads id/name/title; nothing anywhere reads `code` off
     * state (verified 2026-08-22). Full wizard entities are assignable.
     */
    adobeOrg?: Pick<Organization, 'id'> & Partial<Organization>;
    adobeProject?: Pick<AdobeProject, 'id'> & Partial<AdobeProject>;
    adobeWorkspace?: Pick<Workspace, 'id'> & Partial<Workspace>;
};

/**
 * Session state for the Adobe auth/destination components (AdobeAuthStep,
 * useAuthStatus): everything optional EXCEPT the auth slice they dispatch on
 * non-defensively. Hosts synthesizing a session store must supply `adobeAuth`.
 */
export type AdobeAuthSessionState = WizardSessionState & Pick<WizardState, 'adobeAuth'>;

export interface WizardState {
    currentStep: WizardStep;
    /**
     * The SLUG, derived from {@link projectTitle}. Folder name, dedupe key,
     * path component. Still the field every downstream consumer reads.
     */
    projectName: string;
    /**
     * What the user typed. Free text — capitals, spaces, punctuation.
     *
     * The field used to run `normalizeProjectName` on every keystroke, so typing
     * "My Bodea Demo" rewrote itself to "my-bodea-demo" under the cursor. The
     * slug is still enforced, just derived rather than typed.
     */
    projectTitle?: string;
    selectedPackage?: string; // Selected package ID (e.g., 'citisignal', 'buildright')
    demo?: AddedDemo; // The storefront row when the selected package is an added demo (D2); cleared when a shipped brand is picked
    /** Import from File's bundle (EDS-72): the Welcome step shows it alone, and setup makes the repository from it. */
    importedFrom?: ImportedFrom;
    selectedBackend?: string; // Persisted Commerce backend id (e.g., 'adobe-commerce-paas'); source of truth for the backend choice + the "frontend pending" display. selectedStack stays the downstream key.
    selectedStack?: string; // Selected stack ID (e.g., 'headless-paas', 'eds-paas')
    selectedAddons?: string[]; // Selected addon IDs (e.g., ['adobe-commerce-aco'])
    selectedBlockLibraries?: string[]; // Selected block library IDs (e.g., ['isle5', 'demo-team-blocks'])
    selectedAppBuilderComponents?: string[]; // Selected catalog appBuilderComponent IDs — the SINGLE wizard-side authority for App Builder selections, mesh included (D3; mesh catalog ids ARE registry component ids). Serialization derives the wire's dependencies from the mesh-kind ids in here.
    appBuilderComponentSources?: Record<
        string,
        { owner: string; repo: string; branch?: string; name?: string }
    >; // Maps a selected integration id → its custom GitHub source (for custom-URL entries; catalog entries resolve from config and need no source here). `name` = user-facing display name for shell instances.
    selectedConsoleApis?: Record<string, string[]>; // Free Console API picks (sdk codes) per integration id. Locked/required codes are derived at render time, never stored. Reserved key '__existing__' carries a project's pre-existing additionalConsoleApis in edit mode (joins the serialization union, never shown per-row).
    customBlockLibraries?: CustomBlockLibrary[]; // Custom block libraries added by URL
    packageConfigDefaults?: Record<string, string>; // Package-specific config defaults (e.g., store codes)
    components?: ComponentSelection;
    componentConfigs?: ComponentConfigs; // Component-specific environment configurations
    // Cached validity verdicts from the group-step config-tile modal bodies. The
    // authoritative validity is hook-computed (ConnectStoreStepContent /
    // RepoSelectionInline); persisting the verdict keeps each tile's status badge
    // and the step's Continue gate correct when the modal is closed and across
    // back/forward navigation. See ui/steps/tileStatus.ts.
    commerceConnectValid?: boolean; // Connection sub-step's OWN fields are valid (ConnectStoreStepContent)
    commerceCatalogValid?: boolean; // Catalog sub-step's OWN fields are valid. Separate from the
    // above because one whole-form verdict gating both deadlocked PaaS: Catalog's required fields
    // kept Connection incomplete, and Catalog is locked until Connection completes.
    commerceStoreViewChosen?: boolean; // Persisted verdict: the Business Structure store-view selection was made — drives the Catalog tab's gate/status
    commerceStoreLoading?: boolean; // Transient: store discovery is fetching the structure — blocks the Business Structure Continue gate while true
    storefrontRepoValid?: boolean; // Storefront repo selection reported valid (RepoSelectionInline repository phase)
    activeBuildArea?: BuildAreaId; // Area currently focused within the build-your-project step
    /**
     * Which datapack this project should be seeded with, if any, and the store that
     * holds it.
     *
     * Recorded by the Datapacks step (or seeded from an imported or copied project),
     * then installed by creation itself, after Connection and Business Structure
     * have settled the instance and the scope (`executeSampleDataPhase`). The step
     * itself never imports. Optional throughout.
     */
    datapack?: ProjectDatapack;
    datapackDisplayName?: string; // Transient: the chosen datapack as its card names it, for the summary and Review (owner, 2026-11-16)
    activeCommerceStep?: CommerceSectionId; // Active Commerce sub-step within the build step (footer Continue/Back walks sub-steps → areas → wizard steps)
    committedCommerceSteps?: CommerceSectionId[]; // Commerce sub-steps the user has pressed Continue past — gates the summary ✓ (a valid form alone does NOT mark a row done)
    activeStorefrontStep?: StorefrontSectionId; // Active Storefront sub-step within the build step (same footer-driven walk as Commerce)
    adobeAuth: AdobeAuthState;
    adobeOrg?: Organization; // Renamed for consistency
    adobeProject?: AdobeProject; // Renamed for consistency
    adobeWorkspace?: Workspace; // New field for workspace
    commerceConfig?: WizardCommerceConfig; // Wizard-specific commerce config (simplified)
    creationProgress?: CreationProgress;
    projectSearchFilter?: string; // Filter persistence for project selection
    edsConfig?: EDSConfig; // EDS (Edge Delivery Services) configuration

    // Persistent caches to prevent re-fetching on backward navigation
    storeDiscoveryData?: CommerceStoreStructure; // Store structure from discovery (avoids re-fetch on back navigation)
    projectsCache?: AdobeProject[];
    workspacesCache?: Workspace[];
    githubReposCache?: GitHubRepoItem[]; // GitHub repos with write access
    githubRepoSearchFilter?: string; // Search filter for repo selection
    daLiveSitesCache?: DaLiveSiteItem[]; // DA.live sites in current org
    daLiveSiteSearchFilter?: string; // Search filter for site selection

    apiVerification?: {
        isChecking: boolean;
        message?: string;
        subMessage?: string;
        hasMesh?: boolean;
        error?: PlainText;
        code?: ErrorCode; // Typed error code for programmatic handling
    };
    apiMesh?: {
        isChecking: boolean;
        message?: string;
        subMessage?: string;
        apiEnabled: boolean;
        meshExists: boolean;
        meshId?: string;
        meshStatus?: 'deployed' | 'not-deployed' | 'pending' | 'error';
        endpoint?: string;
        error?: PlainText;
        code?: ErrorCode; // Typed error code for programmatic handling
    };

    // Wizard mode - determines flow behavior and UI labels
    wizardMode?: WizardMode;

    // Edit-target data (populated when wizardMode === 'edit')
    editProjectPath?: string; // Path to existing project being edited
    editOriginalName?: string; // Original project name (for duplicate validation)
    editOriginalTitle?: string; // Original project title, to tell a rename in Edit
    /**
     * The demo package or the backend was changed in this wizard session. Both
     * reset the Commerce settings and block libraries, so in Edit this is what
     * lets the SC re-choose them; otherwise those belong to Configure
     * (ui/steps/editLocks.ts). Never cleared: changing back does not restore what
     * the change reset.
     */
    foundationChanged?: boolean;
    /**
     * The SC's choices when the Edit wizard opened (`editChoicesOf`). Comparing
     * against it is how the wizard tells what an Edit changed, so Finish does only
     * that (PL-75).
     */
    editBaseline?: Record<string, string>;
}

/**
 * Wizard mode determines the flow behavior and UI labels
 * - 'create': New project from scratch
 * - 'edit': Editing existing project in place
 * - 'import': Creating from imported settings (file or project copy)
 */
export type WizardMode = 'create' | 'edit' | 'import';

export interface AdobeAuthState {
    /** Left out until the first check answers. */
    isAuthenticated?: boolean;
    isChecking: boolean;
    email?: string;
    /** A code for what went wrong, never words (`AuthStatusPayload.error`). */
    error?: 'network' | 'timeout' | 'failed';
    code?: ErrorCode; // Typed error code for programmatic handling
    /** With an error: whether checking again can help (`AuthStatusPayload.retryable`, PL-106). */
    retryable?: boolean;
    requiresOrgSelection?: boolean;
    orgLacksAccess?: boolean; // Selected organization doesn't have App Builder access
    tokenExpiresIn?: number; // Minutes until token expires
    tokenExpiringSoon?: boolean; // True if < 5 minutes remaining
}

export interface Organization {
    id: string;
    code: string;
    name: string;
}

export interface AdobeProject {
    id: string;
    name: string;
    title?: string;
    description?: string;
    org_id?: string; // Organization ID from Adobe Console API
    /** Creator's IMS user id (`<GUID>@<authsrc>.e`) from the Console API; absent when unknown */
    who_created?: string;
    /** True only when the current token user created this project (extension-stamped; fail closed) */
    deletable?: boolean;
}

// Note: Import shared types from @/types directly where needed (removed circular re-export)

export interface Workspace {
    id: string;
    name: string;
    title?: string;
}

/**
 * GitHub repository item for selection UI
 * Uses string ID for useSelectionStep compatibility
 */
export interface GitHubRepoItem {
    /** String ID for selection (repo fullName) */
    id: string;
    /** Repository name (without owner) */
    name: string;
    /** Repository owner (user or org) */
    owner?: string;
    /** Full repository name (owner/repo) - same as id */
    fullName: string;
    /** Repository description */
    description?: string | null;
    /** Last updated timestamp */
    updatedAt?: string;
    /** Whether repository is private */
    isPrivate?: boolean;
    /** GitHub web URL */
    /** GitHub web URL — every producer sets it from the API's html_url. */
    htmlUrl: string;
    /**
     * The repo's default branch.
     *
     * Undefined on entries from a cache written before this field existed —
     * absence means UNKNOWN, never "wrong branch". Every EDS path targets
     * `main` (the Helix status URL, `DEFAULT_BRANCH`, the template reset's
     * `git clone --branch main`), so a repo defaulting to anything else fails
     * later with an error that names none of this.
     */
    defaultBranch?: string;
}

/**
 * DA.live site item for selection UI
 * Uses string ID for useSelectionStep compatibility
 */
export interface DaLiveSiteItem {
    /** String ID for selection (site name) */
    id: string;
    /** Site name */
    name: string;
    /** Last modified timestamp */
    lastModified?: string;
}

// Wizard-specific simplified commerce config (different from full CommerceConfig in @/types)
export interface WizardCommerceConfig {
    url: string;
    environmentId: string;
    storeCode: string;
    storeView: string;
    catalogApiKey?: string;
    searchApiKey?: string;
}

/** Status of mesh deployment during project creation Phase 3 */
export type MeshPhaseStatus = 'deploying' | 'verifying' | 'timeout' | 'error' | 'success';

/** Mesh deployment state for Phase 3 UI */
export interface MeshPhaseState {
    status: MeshPhaseStatus;
    attempt: number;
    maxAttempts: number;
    elapsedSeconds: number;
    message?: string;
    endpoint?: string;
    errorMessage?: PlainText;
}

export interface CreationProgress {
    /** Line 1: the step, a label from the stage table. */
    currentOperation: string;
    progress: number;
    /** Line 2: what the step is doing now. */
    message: string;
    logs: string[];
    error?: PlainText;
    /** The step's place in the run, "(3 of 9)", when the run's steps are known. */
    position?: OperationPosition;
    /** When the run began, in ms since the epoch: the screen's clock counts from it. */
    startedAt?: number;
    /**
     * On the finishing update only: how many Finish Setup steps the run left still to do
     * (PL-101). The success screen says "N steps remaining" and offers Finish Setup.
     */
    stepsRemaining?: number;
    /** Set while the run waits on a failed step for the SC (F307). */
    pause?: CreationPause;
}

/** A step that failed and waits for the SC: why, and what the SC can do (F307). */
export interface CreationPause {
    /** Why the step failed, in plain words: line 2 while it waits. */
    reason: PlainText;
    /** The main buttons, the first is the primary: Retry, or Fix with AI then Check Again. */
    actions: string[];
    /** Skip This Step is offered: the project is usable without this step. */
    canSkip: boolean;
}

/** A pause as an agent hears it: the step it is on, as well as why and the answers. */
export interface CreationPauseNotice extends CreationPause {
    step: string;
    /** The run's own words behind the reason, for the agent only (PL-124). */
    agentDetail?: string;
    /**
     * What the agent should do, when it is not "fix the cause yourself": the AEM Code Sync
     * app only the SC can install (AI-94). Replaces the generic hint of a paused answer.
     */
    hint?: string;
}

export interface FormValidation {
    isValid: boolean;
    message?: string;
    field: string;
}

/**
 * Unified progress reporting interface for prerequisite operations.
 *
 * Supports both overall step progress and granular command-level progress,
 * including milestone tracking for multi-step operations.
 */
export interface UnifiedProgress {
    overall: {
        percent: number;
        currentStep: number;
        totalSteps: number;
        stepName: string;
    };
    command?: {
        type: 'determinate' | 'indeterminate';
        percent?: number;
        detail?: string;
        confidence: 'exact' | 'estimated' | 'synthetic';

        /**
         * Current milestone index (0-based) for multi-step operations.
         * Used with totalMilestones to display substep progress like "Step 2 of 3".
         * Only present when an operation has multiple milestones.
         */
        currentMilestoneIndex?: number;

        /**
         * Total number of milestones in the current operation.
         * Used with currentMilestoneIndex to display substep progress.
         */
        totalMilestones?: number;
    };
}

export interface PrerequisiteCheck {
    name: string;
    description: string;
    status: 'pending' | 'checking' | 'success' | 'error' | 'warning';
    message?: PlainText;
    canInstall?: boolean;
    isOptional?: boolean;
    version?: string;
    // ONE declaration with the wire pushes: the loaded push has no install
    // state and no plugin ever carried a canInstall.
    plugins?: PrerequisitePluginState[];
    unifiedProgress?: UnifiedProgress;
    nodeVersionStatus?: Array<{
        version: string;
        component: string;
        installed: boolean;
    }>;
}

export interface ComponentSelection {
    frontend?: string;
    backend?: string;
    dependencies?: string[];
    services?: string[];
    integrations?: string[];
    appBuilder?: string[];
}

// ONE declaration with @/types/components (this file used to carry a
// structurally identical second copy of both).
export type { ComponentConfig, ComponentConfigs } from './components';

/**
 * A single step in field help instructions
 */
export interface FieldHelpStep {
    /** Step instruction text */
    text: string;
    /** Screenshot image filename (relative to media/help/) */
    screenshot?: string;
    /** Alt text for screenshot (for accessibility) */
    screenshotAlt?: string;
}

/**
 * Help content for a field - shown in modal when user clicks info icon
 */
export interface FieldHelp {
    /** Title shown in modal header */
    title?: string;
    /** Simple text explanation (for fields without step-by-step instructions) */
    text?: string;
    /** Step-by-step instructions with optional screenshots */
    steps?: FieldHelpStep[];
}

/**
 * EDS (Edge Delivery Services) configuration for wizard
 * Contains ACCS credentials, GitHub auth state, and DA.live settings
 */
export interface EDSConfig {
    /** ACCS host URL (must start with https://) */
    accsHost?: string;
    /** Store view code for ACCS */
    storeViewCode?: string;
    /** Customer group for ACCS */
    customerGroup?: string;
    /** Data source selection */
    dataSource?: 'citisignal-electronics' | 'citisignal-fashion' | 'custom';
    /** Whether ACCS credentials have been validated */
    accsValidated?: boolean;
    /** GitHub authentication state */
    /**
     * The GitHub account or organization the repository is created under, when
     * stated (the agent's create tool names one). The wizard leaves it unset and
     * the auth status's login applies.
     */
    githubOwner?: string;
    githubAuth?: {
        isAuthenticated: boolean;
        isAuthenticating?: boolean;
        isChecking?: boolean;
        // ONE declaration with the wire pushes (fields are nullable, not optional).
        user?: GitHubUser;
        error?: PlainText;
    };
    /** Repository mode: create new or use existing */
    repoMode?: 'new' | 'existing';
    /** GitHub repository name (for new repos) */
    repoName?: string;
    /** Selected existing repository (from searchable list) */
    selectedRepo?: GitHubRepoItem;
    /** Existing repository full name (owner/repo format) - deprecated, use selectedRepo */
    existingRepo?: string;
    /** Whether to reset existing repo to template (repurpose flow) */
    resetToTemplate?: boolean;
    /** DA.live organization name */
    daLiveOrg?: string;
    /** Whether DA.live org access has been verified */
    daLiveOrgVerified?: boolean;
    /** DA.live site name (for new sites or manual entry) */
    daLiveSite?: string;
    /** Selected existing DA.live site (from searchable list) */
    selectedSite?: DaLiveSiteItem;
    /** DA.live authentication state */
    daLiveAuth?: {
        isAuthenticated: boolean;
        isAuthenticating?: boolean;
        isChecking?: boolean;
        org?: string;
        error?: PlainText;
    };

    // Template source configuration (from package storefront)
    /** Template repository owner (e.g., 'demo-system-stores') - for GitHub reset operations */
    templateOwner?: string;
    /** Template repository name (e.g., 'accs-citisignal') - for GitHub reset operations */
    templateRepo?: string;
    /** DA.live content source configuration (explicit, not derived from GitHub URL) */
    contentSource?: {
        org: string;
        site: string;
        indexPath: string;
    };
    /** Optional second content source for the customer account chrome (hybrid
     *  packages: B2B base + brand overlay). From demo-packages.json storefronts. */
    accountContentSource?: {
        org: string;
        site: string;
    };
    /** Optional BYOM content overlay URL (from demo-packages.json storefronts) */
    byomOverlayUrl?: string;
    /** Patch IDs to apply during reset (from demo-packages.json storefronts) */
    patches?: string[];
    /** Content patch IDs to apply during DA.live content copy */
    contentPatches?: string[];
    /** External source for content patches (from demo-packages.json storefronts) */
    contentPatchSource?: {
        owner: string;
        repo: string;
        path: string;
    };
    /** Code patch IDs to apply during create/reset (ADR-006 Step 5). Sibling of
     *  contentPatches but operates on repo files. Empty / undefined for legacy
     *  / non-thin-layer storefronts. */
    codePatches?: string[];
    /** External code-patch source. When set, the storefront is "thin-layer" per
     *  ADR-006 — lastSyncedCommit records the LKG SHA read from this repo's
     *  `last-known-good` file, and reset pins to LKG. Canonical home:
     *  skukla/eds-demo-patches. */
    codePatchSource?: {
        owner: string;
        repo: string;
        path: string;
    };
    /** Additive brand files copied into the generated repo + optional marker-bounded
     *  head.html snippet (from demo-packages.json storefronts). Applied by
     *  brandAssetPublisher as a shared-pipeline phase (create + reset). */
    brandAssets?: {
        source: { owner: string; repo: string; branch: string };
        files: Array<{ from: string; to: string }>;
        headSnippet?: string;
    };

    // Repository creation state (set by useRepoCreation, the repo picker's create flow)
    /** Created repository info - set when repo is created in selection step, before proceeding */
    createdRepo?: {
        owner: string;
        name: string;
        url: string;
        fullName: string;
    };

    // Preflight completion state (set by StorefrontSetupStep)
    /** Whether preflight operations completed - tells executor to skip EDS setup */
    preflightComplete?: boolean;
    /** GitHub repository URL from preflight */
    repoUrl?: string;
    /** Links the preflight content copy found to pages the source lacks, recorded on the project. */
    brokenLinks?: import('./webviewPayloads').StorefrontBrokenLink[];
    /** The block libraries preflight installed; creation records them on the project. */
    installedBlockLibraries?: import('./blockLibraries').InstalledBlockLibrary[];
    /** Whether preflight's build step left all of Demo Builder's fixes; creation stamps it. */
    storefrontBuildComplete?: boolean;
    /** The code files the live site did not serve after preflight; creation saves them as a Finish Setup step (PL-101). */
    codeNotServed?: string[];
    /** The site configuration preflight could not write; creation saves it as a Finish Setup step (PL-101). */
    siteConfigNotWritten?: import('./webviewPayloads').SiteConfigNotWritten;
    /** The blocks preflight's DA.live block list left on a placeholder; creation records them (EDS-71 4c). */
    blocksNeedingExamples?: string[];
    /** What preflight made from an imported bundle; creation records it on the project (EDS-72). */
    bundleImport?: BundleImportResult;
    // Note: previewUrl and liveUrl are NOT stored - they are derived from githubRepo
    // by getEdsPreviewUrl() and getEdsLiveUrl() in typeGuards.ts
    /** Whether to skip content copy (e.g., when using existing content) */
    skipContent?: boolean;
}
