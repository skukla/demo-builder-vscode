/**
 * Base Type Definitions
 *
 * Core types used across the extension. This file contains primitive types
 * that don't depend on other type files, breaking circular dependencies.
 */

import type { CustomBlockLibrary, InstalledBlockLibrary } from './blockLibraries';
import type { CommerceStoreStructure } from './commerceStore';
import type { ServiceDefinition } from './components';
import type { DatapackInstallFailure, ProjectDatapack } from './datapack';
import type { ErpAssignmentRecord, ErpOwnerSetsRecord } from './erpAssign';
import type { AddedDemo, ProjectImportedFrom } from './projectFile';
import type { CommerceConfigChangeRecord, StorePreparationRecord } from './storePreparation';
import type { PlainText } from '@/core/utils/plainText';

/**
 * AiPrompt - A user-saved AI prompt
 *
 * All of them are in one list, for every project (`core/state/aiPromptStore.ts`). No project file
 * or exported file holds any.
 */
export interface AiPrompt {
    id: string;
    title: string;
    prompt: string;
    /** Shown first. */
    pinned?: boolean;
}

/**
 * Project - Core project definition
 */

/** What Share Demo's link save left behind, so it can be undone exactly. */
export interface SavedDemoPackage {
    /** Blob sha of the description file as we last wrote it. */
    fileSha: string;
    /** ISO date of the last save. */
    savedAt: string;
}

export interface Project {
    /**
     * The SLUG. Folder name under `~/.demo-builder/projects/`, the key
     * `createHandler` dedupes on, and the path `renameProjectCore` moves.
     * Constrained to `[a-z][a-z0-9-]*` because a filesystem and a shell have
     * opinions. Never rendered directly — see {@link title}.
     */
    name: string;
    /**
     * What the user typed, shown wherever a human reads the project's name.
     *
     * Optional forever: projects created before this existed have only a slug
     * and must render exactly as they always have, so there is no migration.
     * Read it through `getProjectDisplayName`, never directly — that helper is
     * what makes a missed display site greppable.
     */
    title?: string;
    template?: ProjectTemplate;
    created: Date;
    lastModified: Date;
    path: string;
    status: ProjectStatus;
    organization?: string;
    adobe?: AdobeConfig;
    commerce?: CommerceConfig;
    // Component-based structure
    componentInstances?: Record<string, ComponentInstance>;
    // Component selections (which components were chosen)
    componentSelections?: {
        frontend?: string; // Component ID
        backend?: string; // Component ID
        dependencies?: string[]; // Component IDs
        integrations?: string[]; // Component IDs
        appBuilder?: string[]; // Component IDs
    };
    // Component configurations (environment variables and settings)
    componentConfigs?: Record<string, Record<string, string | boolean | number | undefined>>;
    /**
     * The discovered Commerce store hierarchy — websites, store groups and store
     * views, each with its `code` AND its human `name`.
     *
     * The pickers show the user "CitiSignal Store"; only `citisignal_store` was
     * ever kept, so every later surface made them translate. The structure is
     * the one thing that holds both, and it was fetched and thrown away on every
     * discovery. Persisting it turns a name into an offline lookup BY CODE on any
     * surface — which is also why nothing has to pair a name with a code
     * defensively: the code IS the lookup key, so a name can never land on the
     * wrong one.
     *
     * A CATALOG, not a selection: refreshed wholesale whenever discovery runs.
     * Absent until it has run once (every project predating this) — consumers
     * then show the bare code, which is a correct rendering, not a degraded one.
     */
    commerceStoreStructure?: CommerceStoreStructure;
    // Package/Stack/Addons selections (vertical + architecture)
    /** Package ID selected during project creation (e.g., 'citisignal', 'buildright') */
    selectedPackage?: string;
    /**
     * The storefront row for a project built on an added demo (D2): the
     * demo's description and its repository. Read before the catalog by
     * `resolveStorefrontForProject`; absent for a project on a shipped brand.
     */
    demo?: AddedDemo;
    /**
     * Set on a project Import from File made from a demo bundle (EDS-72): the
     * import's commit in the project's own repository, which Reset restores, and
     * where it came from. Such a project has no `demo` row (decision 3).
     */
    importedFrom?: ProjectImportedFrom;
    /**
     * The datapack this demo's store holds, and the store that holds the pack.
     *
     * Chosen on the wizard's Datapacks step and installed by creation itself
     * (`executeSampleDataPhase`, since 0f1aee9ec); also set by an import from the Data
     * Installer screen and by a save (Save and Save As, `demoPack.ts`), and cleared by a reset once it finishes
     * having taken out everything the pack put there (a reset that stops, or keeps containers
     * holding the SC's things, leaves it). `configure_project` records it without installing.
     */
    datapack?: ProjectDatapack;
    /**
     * The creation-time install of `datapack` that did not end in success, until a later install
     * of it succeeds or the project stops naming it (`installFailure.ts`). Absent on every project
     * predating it, which shows nothing. Never exported in a project file.
     */
    datapackInstallFailure?: DatapackInstallFailure;
    /**
     * The steps a run left for the SC to finish (PL-101), by step id: Repair the Site
     * Configuration (`site-config`, the site configuration was not written), Republish the Code
     * (`republish-code`, the files the live site did not serve yet, and whether the settings
     * were not republished) and where the SC is on
     * each step the Finish Setup guide lists (Skip, Mark as Done, what its last check found). A
     * finished step is kept, shown done, until the next creation or reset REPLACES the record.
     * Absent when no run left anything. Never exported in a project file.
     */
    finishSetup?: Record<string, FinishSetupRecord>;
    /** The Commerce Admin interface chosen on Configure. Absent: the setting's. */
    commerceAdminExperience?: CommerceAdminExperience;
    /** Stack ID selected during project creation (e.g., 'headless-paas') */
    selectedStack?: string;
    /** Optional addons selected during project creation (e.g., ['adobe-commerce-aco']) */
    selectedAddons?: string[];
    /**
     * Share Demo's link save wrote the description file into this project's
     * storefront repository: the blob sha GitHub answered (the proof the file is
     * ours, so a hand edit is never clobbered and Remove takes out only what we
     * wrote). Absent when the storefront is not a demo package.
     */
    demoPackage?: SavedDemoPackage;
    /** Block library IDs selected during project creation (e.g., ['isle5', 'demo-team-blocks']) */
    selectedBlockLibraries?: string[];
    /** Custom block libraries added by URL */
    customBlockLibraries?: CustomBlockLibrary[];
    /** Installed block library snapshot — source commit SHA captured at install time */
    installedBlockLibraries?: InstalledBlockLibrary[];
    // Mesh staleness summary for card grid display
    meshStatusSummary?:
        | 'deployed'
        | 'stale'
        | 'config-incomplete'
        | 'update-declined'
        | 'not-deployed'
        | 'error'
        | 'unknown';
    // The legacy singular `meshState`/`appState` fields lived here until
    // phase 2 of the manifest write-back migration (PL-1) removed them: the
    // in-memory model is keyed-only (`appBuilderComponents` below). Legacy
    // MANIFESTS still load forever — their singular fields are typed on
    // `ProjectManifest` (projectFileLoader) and folded into the keyed map by
    // the quarantined read-migration (appBuilderComponentMigration), which is
    // also the activation sweep's load path. See
    // docs/architecture/state-ownership.md.
    //
    // App Builder app status summary for card grid display
    appStatusSummary?: 'deployed' | 'stale' | 'not-deployed' | 'error' | 'unknown';
    // EDS Storefront config.json state (tracks changes that require republishing)
    edsStorefrontState?: {
        envVars: Record<string, string>; // Env vars at last publish
        lastPublished: string; // ISO date string
        userDeclinedUpdate?: boolean; // User clicked "Later" on republish prompt
        declinedAt?: string; // ISO date string when user declined
        /**
         * Set when a published config.json changed the store (website, store or store
         * view code) and the storefront's product and category pages are still the
         * previous store's (EDS-44). Names that previous store. Cleared once a
         * republish has replaced the pages (`storeScopePages.ts`).
         */
        catalogPagesPending?: {
            fromWebsiteCode: string;
            fromStoreCode: string;
            fromStoreViewCode: string;
        };
    };
    // EDS Storefront status summary for card grid display
    edsStorefrontStatusSummary?: 'published' | 'stale' | 'update-declined' | 'not-published';
    // Frontend config state (tracks changes since demo started)
    frontendEnvState?: {
        envVars: Record<string, string>;
        capturedAt: string; // ISO date string
    };
    // Component version tracking (for updates)
    componentVersions?: Record<
        string,
        {
            version: string;
            lastUpdated: string; // ISO date string
        }
    >;
    /**
     * Keyed appBuilderComponent state — THE single source of truth for mesh +
     * integration deploy state (Model B; the plan/ADR call this concept a
     * "deployable" — `appBuilderComponent` is the shipped name). Persisted in
     * the manifest (D3 Step 01) and, since D3 Step 07 retired the singular
     * write-side, the only written model; the legacy singletons above are
     * read-only migration inputs. See
     * docs/architecture/adr/011-app-builder-deployables.md.
     */
    appBuilderComponents?: Record<string, AppBuilderComponentState>;
    /**
     * Adobe API sdk codes added at runtime (the `add_console_apis` MCP tool),
     * beyond any catalog entry's `requiredApis`. Persisted so every subsequent
     * subscription reconcile includes them in the union — the Console
     * subscribe PUTs the full list, so an unpersisted ad-hoc API would be
     * silently dropped on the next component add/remove.
     */
    additionalConsoleApis?: string[];
    /**
     * Ad-hoc Console API picks, ATTRIBUTED to the integration that wanted them.
     * Supersedes the flat `additionalConsoleApis` above, which lost attribution
     * at the persist boundary. The subscribe union is derived at read time via
     * `resolveDesiredApis`; `__existing__` carries pre-attribution picks whose
     * owner is unrecoverable. See `app-builder/services/componentApiPicks.ts`.
     */
    componentApiPicks?: Record<string, string[]>;
    /**
     * Version of the AI context bundle last generated into this project (stamped
     * from the `AI_CONTEXT_VERSION` constant on generate). Since v8 a stale (or
     * absent) stamp no longer flags the project in the UI — the activation sweep
     * (`aiBundleActivationRefresh`) silently refreshes tiers 1+2 on the next
     * extension start; the freshness check only logs it as a support trail.
     */
    aiContextVersion?: number;
    /**
     * Per-file sha-256 hashes of the AI-bundle files last generated into this
     * project, keyed by posix project-relative path (`AGENTS.md`,
     * `.claude/skills/add-component.md`). The GeneratedFileWriter compares the
     * recorded hash against disk to tell "ours" (safe to overwrite/remove)
     * from "user-edited" (skip and report) — ADR-013 hash-and-skip
     * (docs/architecture/adr/013-generated-file-edit-survival.md). Absent on
     * pre-ADR projects: their bundle files are treated as unmodified once,
     * overwritten, and recorded.
     */
    aiFileHashes?: Record<string, string>;
    /**
     * When this storefront's runtime publish key was last registered with the
     * shared PDP action (ISO 8601).
     *
     * Written ONLY by the activation renewal sweep, which uses it to decide
     * whether a key is old enough to refresh. Helix keys expire in about a year;
     * absent here means "never stamped", which the sweep treats as due — so every
     * storefront created before the sweep existed renews on first activation.
     */
    publishKeyRegisteredAt?: string;
    /**
     * Pinned projects sort first on the projects dashboard (alphabetical
     * within the pinned and unpinned groups). Set per-project via the
     * Pin/Unpin kebab item.
     */
    pinned?: boolean;
    /**
     * The values the settings held before `set_commerce_config`'s last write (AB-77), so the
     * same tool can put them back (`undo: true`). Replaced by each write.
     */
    commerceConfigChange?: CommerceConfigChangeRecord;
    // Aliases for compatibility
    createdAt?: Date;
    updatedAt?: Date;
}

/** What names a Commerce instance: the backend chosen, and the values typed for it. */
export type CommerceSource = Pick<Project, 'componentSelections' | 'componentConfigs'>;

/**
 * An App Builder component's kind: a mesh artifact, an App Builder integration,
 * or a SYSTEM — a stand-in for an external system an integration talks to (the
 * demo ERP). A system is a plain App Builder app with no Commerce install; it
 * never gets a card of its own and comes and goes with the integration it is
 * bound to (`AppBuilderComponentCatalogEntry.boundTo`; decision 13, 2026-09-14).
 */
export type AppBuilderComponentKind = 'mesh' | 'integration' | 'system';

/** One setup step's saved state: marked done or dismissed, and what its last check said. */
export interface SetupStepRecord {
    /** Absent = still to do. */
    state?: 'done' | 'dismissed';
    /** What the last automatic check found, in words (e.g. which companies share a group). */
    note?: string;
    /**
     * What that check concluded: set up, not set up, or it could not tell (the state is
     * then left as it was, so the state alone cannot say). Absent on records saved before
     * 2026-10-01; `setupChecklistOf` infers it from the state for those.
     */
    lastCheck?: SetupCheckOutcome;
    /** When that check ran (ISO). */
    checkedAt?: string;
}

/** One Finish Setup step's saved state (PL-101): a setup step's record, and what its step is about. */
export interface FinishSetupRecord extends SetupStepRecord {
    /** Republish the Code: the repository paths the live site did not serve as committed. */
    files?: string[];
    /**
     * Republish the Code: the storefront's settings (config.json) were not republished, so the
     * live site still serves the previous ones. The step is then titled Republish the Storefront.
     */
    settings?: true;
    /**
     * Repair the Site Configuration: the write was refused (403), so the SC's Adobe account
     * holds no admin role on the site's configuration and needs one in Site Access first.
     */
    refused?: true;
}

/** What a setup check concluded. */
export type SetupCheckOutcome = 'passed' | 'failed' | 'unknown';

/**
 * Keyed appBuilderComponent state (Model B). One concept replaces the singular
 * `meshState` + `appState`. The mesh's endpoint + staleness fields and an
 * integration's URL(s) live here.
 */
export interface AppBuilderComponentState {
    kind: AppBuilderComponentKind;
    /**
     * The Node this component installs and deploys on, recorded only when it is NOT
     * Demo Builder's own: a custom integration whose `engines.node`
     * range excludes it (PR-1a). Redeploy, update, teardown and cleanup read it back.
     */
    nodeVersion?: string;
    /**
     * `'deploying'` is TRANSIENT: written when a deploy starts so pollers
     * (agents reading get_project, the grid) can tell an in-flight run from a
     * stale prior outcome — the previous error used to sit there looking
     * current for the whole deploy (measured 2026-08-27, seven minutes of
     * misleading polling). Always overwritten by the final outcome; a crash
     * mid-deploy leaves it behind, which reads as "still deploying" until the
     * next deploy or verify corrects it.
     */
    status: 'deployed' | 'deploying' | 'stale' | 'error' | 'not-deployed';
    /**
     * The id this component declares to Commerce (App Management apps only, and only
     * for a COPY — the first of a kind keeps the id its app ships with).
     *
     * Written the first time the copy deploys and never rewritten: Commerce names its
     * webhooks and events from it and refuses to change it on an upgrade, so a later
     * rename moves the label and leaves this alone (`commerceAppId.ts`).
     */
    commerceAppId?: string;
    /**
     * For a system its integration serves in a list (`listedAs`): its id in that list,
     * derived from its name when it was added (`northwind` for "Northwind ERP") and never
     * rewritten — it is on every product it owns, every key-map row and every event, so
     * a later rename moves the label and leaves this alone (`erpListId.ts`, AB-51).
     */
    listId?: string;
    /** Display name for the integration (durable home for the user-facing name). */
    name?: string;
    /**
     * Where the SC is with each of the catalog entry's `setupSteps` (AB-26x), by step id.
     * Absent = open. Removed with the component.
     */
    setupSteps?: Record<string, SetupStepRecord>;
    /**
     * An ERP's last "Assign products" (AB-74): the value written and each product's
     * `erp_owner` before it, so "Undo last assignment" can put them back. Replaced by the
     * next assignment, removed by the undo, and removed with the component.
     */
    erpAssignment?: ErpAssignmentRecord;
    /**
     * The ERP integration's record of the attribute sets Demo Builder added `erp_owner` to
     * (AB-74), so the addition can be undone. Removed by the undo and with the component.
     */
    erpOwnerSets?: ErpOwnerSetsRecord;
    /**
     * What the demo setup's Apply changed in Commerce for this component's setup steps (AB-77),
     * by step id, so each can be undone. A step's entry goes with its undo; the record goes
     * with the component.
     */
    storePreparation?: StorePreparationRecord;
    /**
     * The catalog entry this component was made from, when its id is not that entry's
     * id: a second copy of a kind the project already holds (`demo-erp-2`). ABSENT
     * means the id IS the catalog id — every component before this, and the first of
     * each kind. Read through `catalogEntryFor`.
     */
    catalogId?: string;
    source: { owner: string; repo: string; branch?: string };
    /**
     * Set when Demo Builder saved this app to a repository of its own (AB-1c):
     * `source` is then that repository, and `from` is where the app came from (the
     * blank starter). Its presence is the proof the undo needs to delete the
     * repository; the undo restores `from` and removes this.
     */
    promotion?: {
        from: { owner: string; repo: string; branch?: string };
        /** ISO date string of the save. */
        at: string;
    };
    endpoint?: string; // mesh GraphQL endpoint
    url?: string; // integration primary URL
    deployedUrls?: Record<string, string>;
    sourceHash?: string | null;
    lastDeployed?: string; // ISO date string
    /**
     * Why the last deploy failed — set with `status: 'error'`, cleared by the next
     * non-error outcome (see `recordDeployOutcome`).
     *
     * Without it a failed component persisted the fact of failure and none of the
     * reason, so the card read "Deploy failed" / MESH ERROR and the only way to
     * learn more was to run the deploy again and watch the logs. Redacted and
     * first-line-only via `sanitizeErrorForLogging` before it lands here: this is
     * persisted to the project manifest on disk, so raw CLI output must not be.
     */
    error?: PlainText;
    /**
     * Whether deploying again can get past that failure, read off its raw words before they
     * were made plain (PL-106, `retryOf`). The card's menu offers Retry while it can, and Fix
     * with AI once it cannot (PL-139). Absent when the words did not say, or on no failure.
     */
    retryable?: boolean;
    /** Resolved provided values another appBuilderComponent consumes (e.g. { MESH_ENDPOINT }). */
    providesEnvVars?: Record<string, string>;
    /**
     * App Management install outcome (lifecycle 'app-management' apps only).
     * Written after every deploy's automatic install/associate pass; `detail`
     * carries the no-op reason on skip or the hands-back line on failure. A
     * failed install does NOT mark the deploy failed — the app is deployed,
     * merely dormant until installed (Commerce Admin > Apps > App Management).
     */
    installation?: {
        status: 'installed' | 'upgraded' | 'skipped' | 'failed';
        detail?: string;
        /** ISO date string of the attempt. */
        at?: string;
        /** The app version installed in Commerce (its manifest's `metadata.version`), when known. */
        version?: string;
        /** The installed app cannot be upgraded in place; a reinstall would apply the new version. */
        needsReinstall?: boolean;
    };
    /**
     * Newer code is available: the newest release (or, for a repository the builder
     * does not own, the source branch) has commits the
     * clone lacks, the clone is at a commit the last good deploy did not ship
     * (`deployedCommit`), or the clone's app version differs from the one
     * installed in Commerce. Set by the integrations screen's check, removed by a
     * successful update (integrationUpdateCheck).
     */
    updateAvailable?: {
        /** The commit an update would put live: the branch head, or a fetched commit never deployed. */
        commit?: string;
        /** The version in the clone, when it differs from the installed one. */
        version?: string;
        /** The release an update would move to, for a repository that ships by release. */
        release?: string;
        /** ISO date string of the check. */
        checkedAt: string;
    };
    /**
     * The commit the last SUCCESSFUL deploy shipped: the clone's HEAD when the deploy
     * ran. Written by every app deploy (add, redeploy, update) that succeeds, never by
     * one that fails, so it names the code that is running (AB-71). Update and the
     * update check compare the clone with it: a clone an earlier update moved, whose
     * deploy then failed, is current while the running app is not.
     *
     * ABSENT means "trust the clone", which is what every component deployed before
     * this field existed has: such a record is current when its clone is. An update
     * that moves such a clone records the commit it moved from first, so a deploy that
     * then fails is still retried.
     */
    deployedCommit?: string;
    /**
     * The Adobe workspace this component is deployed into.
     *
     * **ABSENT means the project's own workspace** (`project.adobe`), which is what
     * every component created before AB-23 has and what every component still gets
     * until the add path starts creating one. That default is the whole reason this
     * is optional: existing projects keep working with no migration.
     *
     * The `id` is what deploys target. The `name` is Adobe's machine name, which an
     * App Management install sends (`buildAppData`) and which CANNOT be changed after
     * the workspace is created — Adobe answers `400 "Workspace name can not be
     * changed"` — so it is recorded here rather than looked up or derived.
     */
    workspace?: {
        id: string;
        name: string;
        title?: string;
    };
    /**
     * The systems this integration uses (their `appBuilderComponents` ids), written
     * when the pair is added. Read through `appBuilderComponentLinks`.
     */
    systems?: string[];
    /** The integration this system belongs to (its `appBuilderComponents` id). */
    usedBy?: string;
    /**
     * Why the last removal stopped, in plain words: a clean-up only the deployed code
     * can do did not finish (before the undeploy), or Runtime still held some of the
     * app after every attempt to delete it (after). The card offers Remove anyway.
     * Gone with the record when a removal finishes.
     */
    removalStopped?: string;
    /**
     * Set when a removal stopped AFTER its clean-up and undeploy ran: the retry goes
     * straight to the undeploy and the leftover check, because the ERP's own actions
     * that the clean-up calls are gone. Cleared by a deploy, which brings them back.
     */
    removalCleanedUp?: boolean;
    // Mesh-kind runtime fields (ADR-011 D3 Step 06). These previously lived
    // only on the singular `meshState` (same values, so no new data exposure);
    // the keyed entry is their durable home so Step 07 can retire `meshState`.
    /** Env vars at last deploy — the staleness baseline (mesh kind). */
    envVars?: Record<string, string>;
    /** User clicked "Later" on the redeploy prompt (mesh kind). */
    userDeclinedUpdate?: boolean;
    /** ISO date string when the user declined (mesh kind). */
    declinedAt?: string;
}

export interface CustomIconPaths {
    light: string; // Path to icon for light theme
    dark: string; // Path to icon for dark theme
}

/**
 * AEM authoring experience for an EDS project.
 *
 * Stored per-project on the EDS component-instance metadata as
 * `authoringExperience` (beside `daLiveOrg`/`daLiveSite`). Absence falls back
 * to the global `demoBuilder.daLive.authoringExperience` setting (default
 * 'experience-workspace'). Resolved via resolveAuthoringExperience in authoringExperience.ts.
 */
export type AuthoringExperience = 'da-live-classic' | 'experience-workspace';

/**
 * Which Commerce Admin interface a Cloud Service project opens. Stored on the project when the SC
 * chooses; absent, the `demoBuilder.commerce.adminExperience` setting decides. Only which link opens
 * changes: nothing in Commerce does, and Adobe's classic links keep opening the classic interface.
 */
export type CommerceAdminExperience = 'unified-shell' | 'classic';

export interface ComponentInstance {
    id: string; // Component ID (e.g., "headless")
    name: string; // Human-readable name
    type?: 'frontend' | 'backend' | 'dependency' | 'external-system' | 'app-builder'; // Load-bearing: getComponentInstancesByType filters on it (frontend port, mesh lookup)
    subType?: 'mesh' | 'app' | 'utility' | 'service';
    icon?: string | CustomIconPaths; // VSCode ThemeIcon name OR custom icon paths
    path?: string; // Full path to cloned repo (if applicable)
    repoUrl?: string; // Git repository URL
    branch?: string; // Current branch
    version?: string; // Version/commit hash
    status: ComponentStatus;
    port?: number; // For components that run locally
    pid?: number; // Process ID if running
    lastUpdated?: Date;
    metadata?: Record<string, unknown>; // Additional component-specific data
}

export type ComponentStatus =
    | 'not-installed'
    | 'cloning'
    | 'installing'
    | 'ready'
    | 'starting'
    | 'running'
    | 'stopping'
    | 'stopped'
    | 'deploying'
    | 'deployed'
    | 'updating'
    | 'error';

export type ProjectTemplate = 'commerce-paas' | 'commerce-saas' | 'aem-commerce' | 'custom';

export type ProjectStatus =
    | 'created'
    | 'creating' // Transitional: a new project is being created (PL-82)
    | 'configuring'
    | 'ready'
    | 'starting' // Transitional: demo is starting up
    | 'running'
    | 'stopping' // Transitional: demo is shutting down
    | 'stopped'
    | 'resetting' // Transitional: EDS project is being reset
    | 'republishing' // Transitional: EDS project content is being republished
    | 'error';

export interface AdobeConfig {
    // Every field here is optional because that is the DATA's truth: real
    // manifests hold as little as {organization, organizationName}, and the
    // wizard's create-project payload sends whatever subset the user reached.
    // The old required fields were fiction — every live consumer already
    // optional-chains (verified 2026-08-22: making them honest surfaced zero
    // compile errors).
    projectId?: string;
    projectName?: string;
    /** Human-readable project title (preferred for display) */
    projectTitle?: string;
    organization?: string;
    /** Human-readable org name (for display; the token can't resolve it when wrong) */
    organizationName?: string;
    workspace?: string;
    /** Human-readable workspace name — written by the wizard and read back by
     *  `useWizardState`; the type simply never declared it. */
    workspaceName?: string;
    /** Human-readable workspace title (preferred for display) */
    workspaceTitle?: string;
    authenticated?: boolean;
    /**
     * The Adobe product profile this project's credentials use for Commerce
     * (ACCS-REST-API), with the Commerce tenant it was chosen for.
     *
     * Adobe's org catalog answers that service with no profiles at all now and
     * then — twenty minutes of it on 2026-09-21, and a whole failed add on
     * 2026-09-22 — while the entitlement is intact. Remembering what was chosen
     * lets a later workspace subscribe anyway. The TENANT is what makes it safe:
     * a project pointed at another Commerce instance must never be handed this.
     */
    commerceProfile?: {
        tenant: string;
        id: string;
        productId: string;
    };
}

export interface CommerceConfig {
    type: 'platform-as-a-service' | 'software-as-a-service';
    instance: {
        url: string;
        environmentId: string;
        storeView: string;
        websiteCode: string;
        storeCode: string;
    };
}

export interface ProcessInfo {
    pid: number;
    port: number;
    startTime: Date;
    command: string;
    status: 'running' | 'stopped' | 'error';
}

export interface ComponentDefinition {
    id: string;
    name: string;
    type?: 'frontend' | 'backend' | 'dependency' | 'external-system' | 'app-builder'; // Load-bearing: getComponentInstancesByType filters on it (frontend port, mesh lookup)
    subType?: 'mesh' | 'app' | 'utility' | 'service';
    icon?: string | CustomIconPaths; // VSCode ThemeIcon name OR custom icon paths
    description?: string;
    source?: ComponentSource;
    dependencies?: ComponentDependencies;
    compatibleBackends?: string[];
    configuration?: ComponentConfiguration;
    features?: string[];
    requiresApiKey?: boolean;
    endpoint?: string;
    requiresDeployment?: boolean;
}

export interface ComponentSource {
    type: 'git' | 'npm' | 'local';
    url?: string;
    package?: string;
    version?: string;
    branch?: string;

    // Git-specific options
    gitOptions?: {
        shallow?: boolean; // Use --depth=1 for faster clones
        tag?: string; // Clone specific tag
        commit?: string; // Clone specific commit hash
    };

    // Timeout configuration (milliseconds)
    timeouts?: {
        clone?: number; // Override default clone timeout
        install?: number; // Override default install timeout
    };
}

export interface ComponentDependencies {
    required: string[];
    optional: string[];
}

export interface ConfigField {
    type: 'string' | 'url' | 'password' | 'number' | 'boolean';
    label: string;
    placeholder?: string;
    default?: string | number | boolean;
    validation?: string;
}

export interface ComponentConfiguration {
    envVars?: string[];
    port?: number;
    buildScript?: string; // npm script to run after install (e.g., "build")
    skipNpmInstall?: boolean; // Skip npm install after update (e.g., EDS storefronts)
    required?: Record<string, ConfigField>;
    services?: ServiceDefinition[];
    meshIntegration?: {
        sources?: Record<string, unknown>;
        handlers?: Record<string, unknown>;
    };
    providesEndpoint?: boolean;
    impact?: 'minimal' | 'moderate' | 'significant';
    removable?: boolean;
    defaultEnabled?: boolean;
}

export interface StateData {
    version: number;
    currentProject?: Project;
    processes: Map<string, ProcessInfo>;
    lastUpdated: Date;
}

export interface UpdateInfo {
    version: string;
    critical: boolean;
    downloadUrl: string;
    changelogUrl?: string;
    releaseDate: string;
    minSupportedVersion?: string;
}

export interface Prerequisites {
    fnm: {
        installed: boolean;
        version?: string;
        path?: string;
    };
    node: {
        installed: boolean;
        version?: string;
        versions: {
            v18?: string;
            v20?: string;
        };
    };
    adobeIO: {
        installed: boolean;
        version?: string;
        authenticated: boolean;
    };
    apiMesh: {
        installed: boolean;
        version?: string;
    };
}
