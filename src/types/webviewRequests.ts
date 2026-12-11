/**
 * Webview REQUEST payloads — the wire shapes for messages a webview sends TO
 * the extension (the request direction). The push direction lives in
 * `./webviewPayloads`; same rules apply here:
 *
 * - ONE declaration per channel, imported by BOTH the sender (webview) and
 *   the handler (extension), so drift fails the build instead of the feature.
 * - This module must NEVER import `vscode` — it compiles into the browser
 *   bundles.
 * - Types state the WIRE truth: `null` stays `null`, required means the
 *   sender always includes it; each side converts at its own edge.
 *
 * @module types/webviewRequests
 */

import type { ComponentSettings, ConfigSetupItem } from './appBuilderComponents';
import type { AdobeConfig } from './base';
import type { CustomBlockLibrary } from './blockLibraries';
import type { CommerceStoreStructure, StoreViewCodes, StoreViewProducts } from './commerceStore';
import type { ComponentConfigs, EnvVarDefinition, ServiceDefinition } from './components';
import type { DatapackId, ProjectDatapack } from './datapack';
import type { DaLiveContentSource } from './demoPackages';
import type { ErpProductSelection } from './erpAssign';
import type { ErpOwnsRule } from './erpOwnership';
import type { ErrorCode } from './errorCodes';
import type {
    AddedDemo,
    BundleImportResult,
    ImportedFrom,
    ProjectFile,
    RememberedDemo,
    SharedDemoDescription,
    StorefrontBoilerplate,
    StorefrontKind,
    StorefrontLineage,
} from './projectFile';
import type { ViewMode, ViewModeList } from './viewMode';
import type { GitHubRepoItem } from './webview';
import type { GitHubUser } from './webviewPayloads';
import type { TreeListNode } from '@/core/ui/components/ui/TreeList';
import type { PlainText } from '@/core/utils/plainText';
import type { LeftOut, PickableKind, Selections } from '@/features/data-installer/pickableKinds';

/**
 * `authenticate` — a screen's Adobe sign-in. Absent fields mean the plain Sign In, which
 * skips the browser when the session is already good. The two forced kinds are different
 * intents (owner, 2026-11-18):
 * - `force` is the org switch: the wizard's Switch IMS Org and "Sign In with a Different
 *   Account", which open the account chooser. It wins when both are set.
 * - `fresh` renews the same account (the wizard's Re-Authenticate Now): forced, through
 *   the one Sign In, not the org switch.
 */
export interface AuthenticateRequest {
    force?: boolean;
    fresh?: boolean;
}

/**
 * `setFinishSetupStep` — the Finish Setup guide's Mark as Done (`done`), Skip (`dismissed`) and
 * Undo Skip (`open`) on one of the project's steps (PL-101). Checked by the handler: an agent may
 * send anything.
 */
export interface SetFinishSetupStepRequest {
    stepId?: string;
    state?: string;
}

/**
 * `checkFinishSetupSteps` — run one step's check (`stepId`), as the guide asks one at a time, or
 * every step not skipped when absent (PL-101). Answers `{ items }`, the steps as the check saved them.
 */
export interface CheckFinishSetupStepsRequest {
    stepId?: string;
}

/**
 * `undo-last-save` — go back to the save before the newest of the project's own datapack (Phase 2,
 * owner 2026-11-12). Sent by the Datapacks flyout's Undo Last Save once its dialog is confirmed, and
 * by the agent tool. Nothing changes in Commerce unless `confirm` is true.
 */
export interface UndoLastSaveRequest {
    /** The project's datapack, by its library name. */
    datapackName?: string;
    /** Must be true. Nothing changes in Commerce by default. */
    confirm?: boolean;
}

/** `undo-last-save`'s `data` once the job is accepted, as `start-datapack-import` answers. */
export interface UndoLastSaveResult {
    activationId: string;
}

/**
 * `fix-datapack-import-with-ai` — open the SC's AI on a datapack problem the extension recorded.
 * Only `from` is sent: the prompt is built from the record, never from the webview. Absent, the
 * last install's job; `dry-run`, the last Dry Run's answer; `install-failed`, the project's failed
 * install (step-04 S8); `clear-check`, the types Clear Demo Data's newest check could not read
 * (step 06, C2b).
 */
export interface FixDatapackImportWithAiRequest {
    from?: 'dry-run' | 'install-failed' | 'clear-check';
}

/** Where Restore takes Commerce on the SC's own datapack (step-07 U1, J9-7). */
export type RestorePoint = 'lastSaved' | 'original';

/**
 * `restore-datapack` — put Commerce back to a previous state of the datapack the project uses,
 * losing the SC's Commerce edits made since (step-07 U1, J9; decisions "Where 'back' goes"). A Demo
 * Builder or other datapack goes back as it ships (the version installed); the SC's own goes back to
 * its last save or its original. Sent by the Datapacks flyout's Restore button, first without
 * `confirm` (the check, which starts nothing), and by the agent tool.
 */
export interface RestoreDatapackRequest {
    /** The project's datapack, by its name. */
    datapackName?: string;
    /**
     * The SC's own datapack only. Absent: Last Saved when Commerce has unsaved edits, else the
     * original (the only point there is then).
     */
    to?: RestorePoint;
    /** Start it. Without, the check answers what the question shows. */
    confirm?: boolean;
    /** Original over unsaved edits only: save them into the datapack first (`keep`), or lose them (`drop`). */
    changes?: 'keep' | 'drop';
}

/** One data type of the SC's unsaved edits, counted: what "Save Your Changes First?" lists. */
export interface RestoreChangeCount {
    kind: string;
    count: number;
}

/** What Restore's question shows (J9-5 to J9-7): read by the check, which starts nothing. */
export interface RestoreQuestion {
    asks: true;
    displayName: string;
    /**
     * The SC's own datapack: its points, by version. `lastSaved` (the save installed) only while
     * Commerce has unsaved edits and it is not the original. Absent: one point, "as it ships".
     */
    own?: { lastSaved?: string; original: string };
    /** The SC's unsaved edits by type, for the save question Original asks over them. */
    changes?: RestoreChangeCount[];
}

/**
 * `restore-datapack`'s `data`: up to date (nothing would change, nothing started); the question
 * (a check); or the job accepted, as `start-datapack-import` answers, with the version it restores.
 * Original confirmed over unsaved edits with no `changes` answers `success: false`, `code:
 * CHANGES_NEED_ANSWER`.
 */
export type RestoreDatapackResult =
    | { upToDate: true; displayName: string }
    | RestoreQuestion
    | { activationId: string; target: DatapackId };

/**
 * `update-datapack` — apply what a newer version of the project's datapack changed, only for the data
 * types chosen, keeping the SC's own edits (step-07 U1, J9-2). Sent by the flyout's Update button,
 * first without `confirm` (the check), and by the agent tool.
 */
export interface UpdateDatapackRequest {
    /** The project's datapack, by its name. */
    datapackName?: string;
    /** The data types to update; absent, every type that changed. */
    dataTypes?: string[];
    /**
     * Start it, or, when the check found nothing to write, move the project onto the newer version.
     * Without, the check answers and writes nothing.
     */
    confirm?: boolean;
    /** With `confirm`: the version the check answered for; refused when the library moved on since. */
    version?: string;
    /**
     * The check names every record it would write and keep, for the screen's spot check (Review
     * Records). Without it each type names its first few, as a preview does: an agent's answer stays
     * bounded by the number of data types, not records.
     */
    records?: boolean;
}

/** One data type an update writes, as the check found it. */
export interface UpdateTypeChange {
    /** The data type's code, as the pack names it. */
    type: string;
    added: number;
    updated: number;
    removed: number;
    /** The records it writes, by the datapack's name for each. */
    changed: string[];
    /** The records the SC edited since the install, which the update leaves as they are. */
    kept: string[];
}

/**
 * `update-datapack`'s `data`: up to date (nothing left to apply); what changed, by type (a check);
 * or the job accepted, with the version it installs.
 */
export type UpdateDatapackResult =
    /** `movesTo`: the newer version writes nothing here, and a confirm moves the project onto it. */
    | { upToDate: true; displayName: string; movesTo?: string }
    | { changes: UpdateTypeChange[]; displayName: string; target: DatapackId }
    | { activationId: string; target: DatapackId };

/**
 * `check-store-view-products` — does a guest see any products in the store view
 * the SC just picked? (EDS-46) Sent by the store pickers on the wizard's Business
 * Structure step and on Configure, once all three codes are chosen.
 */
export interface CheckStoreViewProductsRequest extends StoreViewCodes {
    /** The check runs on ACCS only; anything else answers `unknown`. */
    backendType: 'accs' | 'paas';
    /** The ACCS GraphQL endpoint the SC entered on the Connection step. */
    endpoint: string;
}

/** The answer. Always `success: true`: a check that could not run says `unknown`. */
export interface CheckStoreViewProductsResponse {
    success: true;
    data: { verdict: StoreViewProducts };
}

/**
 * `check-erp-integration-holder` — does another local project already run an ERP
 * integration on this Commerce instance? (AB-78) One Commerce instance runs one.
 * The wizard sends its choices; the dashboard sends nothing, meaning the open
 * project. Both grey out the ERP integration in the Add Integration modal on a yes.
 */
export interface CheckErpIntegrationHolderRequest {
    /** The backend the wizard chose, e.g. `adobe-commerce-accs`. Omitted: the open project. */
    backend?: string;
    /** The values the wizard has for it; the instance's address is among them. */
    componentConfigs?: ComponentConfigs;
    /** The project being edited, never its own holder. */
    editProjectPath?: string;
}

/** The answer. Always `success: true`; no holder (or no instance yet) is an empty `data`. */
export interface CheckErpIntegrationHolderResponse {
    success: true;
    data: {
        /** The project that runs it. */
        holder?: string;
        /** The one line saying so, and where to add the ERP instead. */
        message?: PlainText;
    };
}

/**
 * `probe-shared-demo` — read a colleague's repository before "Add a demo package"
 * offers it (shareable-demo step 03). Owner and repo, already split by the
 * sender; the handler validates the charset.
 */
export interface ProbeSharedDemoRequest {
    owner?: string;
    repo?: string;
    /** A GitHub link or an Edge Delivery site address, read to owner/repo when those are absent. */
    link?: string;
}

/**
 * "Add a storefront from a zip file" (step 10): the host picks the file when no
 * path is given, unpacks it, creates a repository in the SC's own account and
 * pushes the files; the dialog then continues as for a link.
 */
export interface ImportStorefrontZipRequest {
    /** Absent from the webview: the host opens its file picker. */
    zipPath?: string;
    /** Defaults to the zip's root folder name. */
    repoName?: string;
    /** Public by default; clearing the dialog's tick box makes it private. */
    isPrivate?: boolean;
}

export interface ImportStorefrontZipResult {
    /** The picker was dismissed; nothing was created. */
    cancelled?: boolean;
    owner?: string;
    repo?: string;
    fullName?: string;
    /** How many files were pushed, and how many entries the zip held that a repository would not. */
    fileCount?: number;
    dropped?: number;
    isPrivate?: boolean;
    /** A demo bundle's setup part, when the zip carried one; the dialog offers to start from it. */
    setup?: ProjectFile;
}

/** Start a project from a bundle's setup, on the card its storefront became. */
export interface UseBundleSetupRequest {
    setup: ProjectFile;
    demo: AddedDemo;
}

/** Which of the storefront kinds a repository holds, or that it holds none. */
export type SharedDemoKind = StorefrontKind | 'not-a-storefront';

/** Where a value in the probe result came from, so the dialog can say what was overridden. */
export type SharedDemoValueSource = 'description-file' | 'config-json' | 'dependencies' | 'fstab';

/**
 * What `probe-shared-demo` answers. Three outcomes the dialog branches on: the
 * link is one of our own shipped templates (select that card instead, D30); the
 * repository could not be read at all; or it was read, and every field is what
 * was READ — nothing here is written anywhere. `description` is the repository's
 * own `demo.demo-builder.json` when present and readable; its values already win
 * in the other fields, and `overrides` names which ones it replaced (D10).
 */
export type SharedDemoProbeResult =
    | { outcome: 'shipped'; shippedPackageId: string; fullName: string }
    | { outcome: 'unreadable'; reason: PlainText }
    | SharedDemoRead;

/**
 * The SC's reach into a colleague's DA.live site (EDS-22): `authored` can list it;
 * `published-only` was refused (403), and `reader` is the address to grant;
 * `not-signed-in` has no DA.live sign-in, or one DA.live refused (401);
 * `unknown` got no usable answer.
 */
export type AuthoredContentAccess =
    | { level: 'authored' }
    | { level: 'published-only'; reader: string | null }
    | { level: 'not-signed-in' }
    | { level: 'unknown' };

export interface SharedDemoRead {
    outcome: 'read';
    /** The repository as GitHub names it now; differs from the request after a rename. */
    fullName: string;
    defaultBranch: string;
    /** GitHub's template flag on the repository. */
    isTemplate: boolean;
    kind: SharedDemoKind;
    /** For `not-a-storefront`: the canonical files that were missing, or the reason nothing could be read. */
    missing?: string[];
    /** The DA.live site the storefront's `fstab.yaml` mounts, for an EDS storefront. */
    contentSource?: DaLiveContentSource;
    /** Whether the content site publishes an index, and how many pages it lists. */
    contentPublished: { indexFound: boolean; pageCount?: number };
    /** Store codes read from `config.json`, or from the description file's defaults. */
    storeCodes?: { websiteCode?: string; storeCode?: string; storeViewCode?: string };
    /** B2B posture and where it was read from; `unknown` when nothing said. */
    b2b: 'on' | 'off' | 'unknown';
    b2bSource?: SharedDemoValueSource;
    /** The description file's content, when the repository carries one that validates. */
    description?: SharedDemoDescription;
    /** The `package.json` name and version the storefront's code was built on (EDS-13f). */
    boilerplate?: StorefrontBoilerplate;
    /** The template or fork parent GitHub records for the repository; absent when it records none (EDS-13f). */
    lineage?: StorefrontLineage;
    /**
     * Whether the SC can read the content site's AUTHORED tree on DA.live, or
     * only its published pages (EDS-22). Absent when there is no content site.
     */
    contentAccess?: AuthoredContentAccess;
    /** Which read values the description file replaced, in the result's field names. */
    overrides: string[];
    /** Things the SC should hear, in plain words. */
    warnings: PlainText[];
}

/**
 * `add-shared-demo` — the dialog's "Add demo" commit: remember the row as the
 * dialog built it from the probe. Nothing is created on GitHub (no copy since
 * 2026-09-14, shareable-demo step 11).
 */
export interface AddSharedDemoRequest {
    demo: RememberedDemo;
}

export interface AddSharedDemoResult {
    /** The remembered card. */
    demo: RememberedDemo;
}

/**
 * `forget-added-demo` — take a demo off your Welcome step. The host asks
 * for confirmation itself (it knows how many projects on this computer were
 * built on the demo) and, when the remembered card's repository was made from
 * a zip and is still the SC's own, offers to delete it too (off by default,
 * confirmed twice).
 */
export interface ForgetAddedDemoRequest {
    name: string;
    source: { owner: string; repo: string };
}

export interface ForgetAddedDemoResult {
    /** False when the SC cancelled at the confirmation. */
    forgotten: boolean;
    /** Set when the repository made from the zip was deleted from GitHub as well. */
    deletedRepository?: boolean;
}

/**
 * `edit-added-demo` — rename an added demo package's card and change its
 * description. Settings only, so no confirmation: editing again undoes it.
 * The card updates through the settings listener's `addedDemosUpdated` push.
 */
export interface EditAddedDemoRequest {
    source: { owner: string; repo: string };
    name: string;
    /** '' takes the description off the card. */
    description: string;
}

export interface EditAddedDemoResult {
    demo: AddedDemo;
}

/**
 * `change-demo-source` — point the current project at another copy of its
 * demo (the same storefront kind). Rewrites the project's row and the
 * instance metadata the update check reads; the demo package on the Welcome
 * step only when asked. Touches neither the SC's repository nor their site, so pointing
 * back undoes it (decided 2026-09-11).
 */
export interface ChangeDemoSourceRequest {
    demo: AddedDemo;
    updateDemoPackage: boolean;
}

/**
 * The Share dialog's link form (step 09, merged with Export 2026-10-22).
 * `getDemoPackagePreview` answers what the card would carry and what a project
 * built from it will need; `saveDemoPackage` writes the description file, puts
 * the card on the SC's own Welcome step unless asked not to, and answers the
 * link; `removeDemoPackage` undoes exactly what saveDemoPackage did.
 */
export interface DemoPackageCheck {
    id: 'repository' | 'index' | 'datapack' | 'custom-app';
    ok: boolean;
    /** A heading for the sentence, when the screen shows it as a notice of its own (Title Case). */
    title?: PlainText;
    message: PlainText;
    /** The door that fixes it, when one exists on the dashboard. */
    action?: 'republish';
    /** For a custom-app check: the repository the sentence is about. */
    repository?: string;
    /**
     * For a datapack only the SC can see: the pack Share Datapack shares, and the name the store
     * shows for it, which its confirm asks by (walk F229).
     */
    share?: { pack: DatapackId; displayName: string };
}

/**
 * `getShareDatapackCheck`: the datapack check alone, for Share Demo's file step on a project with
 * no storefront to preview (walk F230). Empty when the project has no pack or no store could be asked.
 */
export interface ShareDatapackChecks {
    checks: DemoPackageCheck[];
}

export interface DemoPackagePreview {
    /**
     * What the description file says when the file is ours; otherwise prefilled
     * from the brand or demo the project was built on. The SC edits before writing.
     */
    draft: { name: string; description: string };
    checks: DemoPackageCheck[];
    /** The link a colleague pastes into "Add a demo package". */
    link: string;
    /** Whether the description file in the repository is ours (written by a save). */
    saved: boolean;
    /** Whether the card is on the SC's own Welcome step. */
    onList: boolean;
}

export interface SaveDemoPackageRequest {
    name: string;
    description: string;
    /**
     * Where the card on the SC's own Welcome step goes. True puts it on (Save as Package);
     * false takes an existing card off; omitted leaves the Welcome list exactly as it is
     * (Share Demo's Send a Link). The file is written in every case.
     */
    addToWelcome?: boolean;
}

export interface SaveDemoPackageResult {
    link: string;
    /** What happened to the file: written, unchanged, or skipped because it is not ours. */
    file: 'written' | 'unchanged' | 'skipped';
    /** Why the file was skipped, when it was. */
    fileReason?: PlainText;
    /** Whether the card is on the SC's own Welcome step after this save. */
    onList: boolean;
    checks: DemoPackageCheck[];
}

/**
 * Export, "Send a file": one bundle with the ticked parts (owner, 2026-09-13).
 * Saved where the SC says (the host's save dialog), or at `path` inside the
 * project directory when an agent asks. Setup alone is the plain settings file
 * the projects list imports today; anything with the storefront is a bundle.
 */
export interface ExportDemoBundleRequest {
    path?: string;
    /** The setup part (default true). */
    setup?: boolean;
    /** The storefront part (default true; Edge Delivery projects only). */
    storefront?: boolean;
}

export interface ExportDemoBundleResult {
    /** The save dialog was dismissed; nothing was written. */
    cancelled?: boolean;
    path?: string;
    fileCount?: number;
    bytes?: number;
    parts?: Array<'setup' | 'storefront'>;
    /** The setup part names the SC's own private library pack, which teammates cannot read (owner, 2026-10-30). */
    packNote?: string;
}

export interface RemoveDemoPackageResult {
    file: 'removed' | 'skipped' | 'absent';
    /** The card was on the SC's list and is now off it. */
    removedFromList: boolean;
}

export interface ChangeDemoSourceResult {
    /** The project's row now. */
    demo: AddedDemo;
    /** Where the project read from before, so the change can be pointed back. */
    previous: { owner: string; repo: string };
}

/**
 * Frontend source from template (same shape as TemplateSource)
 */
export interface FrontendSource {
    type: string;
    url: string;
    branch: string;
    gitOptions?: {
        shallow?: boolean;
    };
}

/**
 * `create-project` — the full project-creation request. Built by the
 * wizard's `buildProjectConfig` (and the MCP create_project tool),
 * consumed by `executeProjectCreation`.
 */
export interface ProjectCreationConfig {
    /** The SLUG — folder name and dedupe key. */
    projectName: string;
    /** What the user typed. Absent for a project with no title set. */
    projectTitle?: string;
    adobe?: AdobeConfig;
    components?: {
        frontend?: string;
        backend?: string;
        dependencies?: string[];
        integrations?: string[];
        appBuilder?: string[];
    };
    componentConfigs?: ComponentConfigs;
    /** The discovered Commerce store hierarchy (names for the chosen codes). */
    commerceStoreStructure?: CommerceStoreStructure;
    apiMesh?: {
        meshId?: string;
        endpoint?: string;
        meshStatus?: string;
        workspace?: string;
    };
    // For detecting same-workspace imports to skip mesh deployment
    importedWorkspaceId?: string;
    importedMeshEndpoint?: string;
    // Package/Stack selections
    selectedPackage?: string;
    /** The storefront row when the project is built on an added demo (D2); persisted with the project. */
    demo?: AddedDemo;
    /** Import from File's bundle (EDS-72): creation records the import, with setup's commit, on the project. */
    importedFrom?: ImportedFrom;
    datapack?: ProjectDatapack;
    selectedStack?: string;
    // Selected App Builder integration ids (Model B deploy) + custom GitHub sources
    selectedAppBuilderComponents?: string[];
    appBuilderComponentSources?: Record<
        string,
        { owner: string; repo: string; branch?: string; name?: string }
    >;
    // Free Console API picks (union across integrations) — persisted on the Project
    // so Phase 3b's subscribe union covers them. LEGACY: derived from the keyed
    // record below, which is the durable, attributed form.
    additionalConsoleApis?: string[];
    // The same picks keyed by integration id — what resolveDesiredApis unions.
    componentApiPicks?: Record<string, string[]>;
    // Selected optional addons (e.g., ['adobe-commerce-aco'])
    selectedAddons?: string[];
    // Selected block library IDs (e.g., ['isle5', 'demo-team-blocks'])
    selectedBlockLibraries?: string[];
    // Custom block libraries added by URL
    customBlockLibraries?: CustomBlockLibrary[];
    // Frontend source from template (templates are source of truth for repos)
    frontendSource?: FrontendSource;
    // Edit mode: re-use existing project directory (editProjectPath presence signals edit mode)
    editProjectPath?: string;
    // Edit mode: the choices the SC changed (PL-75; `editChangesOf`). Empty: Finish
    // only saves. Absent: unknown, so Finish rebuilds.
    editChanges?: string[];
    // Edit mode: the new name the SC typed, applied after the Edit by the shared
    // rename (`renameAfterEdit`). The name fields above keep the original meanwhile.
    editRenameTo?: string;
    // EDS-specific configuration (for Edge Delivery Services stacks)
    edsConfig?: {
        repoName: string;
        repoMode: 'new' | 'existing';
        existingRepo?: string;
        resetToTemplate?: boolean;
        daLiveOrg: string;
        daLiveSite: string;
        accsEndpoint?: string;
        githubOwner?: string;
        isPrivate?: boolean;
        skipContent?: boolean;
        skipTools?: boolean;
        // Template source repo (from frontendSource) for GitHub reset operations
        templateOwner?: string;
        templateRepo?: string;
        // DA.live content source (explicit config, not derived from GitHub)
        contentSource?: {
            org: string;
            site: string;
            indexPath: string;
        };
        // Second content source for the account chrome (hybrid packages).
        accountContentSource?: {
            org: string;
            site: string;
        };
        // Preflight completion fields (set by StorefrontSetupStep)
        preflightComplete?: boolean;
        repoUrl?: string;
        /** Links the setup's content copy found to pages the source lacks, recorded on the project. */
        brokenLinks?: import('./webviewPayloads').StorefrontBrokenLink[];
        /** The block libraries setup installed: saved onto THIS project, not the open one. */
        installedBlockLibraries?: import('./blockLibraries').InstalledBlockLibrary[];
        /** Present when setup built the storefront: whether its fixes all landed (storefrontChanges.ts). */
        storefrontBuildComplete?: boolean;
        /** The code files the live site did not serve after setup: saved as the Republish the Code step (PL-101). */
        codeNotServed?: string[];
        /** The site configuration setup could not write: saved as the Repair the Site Configuration step (PL-101). */
        siteConfigNotWritten?: import('./webviewPayloads').SiteConfigNotWritten;
        /** The blocks setup's DA.live block list left on a placeholder: recorded on the project (EDS-71 4c). */
        blocksNeedingExamples?: string[];
        /** What setup made from an imported bundle: creation records it on the project (EDS-72). */
        bundleImport?: BundleImportResult;
        // Note: previewUrl/liveUrl not stored - derived from githubRepo by typeGuards
        // Patch IDs to apply during reset (from demo-packages.json)
        patches?: string[];
        // Content patch IDs to apply during DA.live content copy
        contentPatches?: string[];
        // External source for content patches (from demo-packages.json)
        contentPatchSource?: {
            owner: string;
            repo: string;
            path: string;
        };
        // Code patch IDs to apply (canonical + block) — Step 5 populates these.
        codePatches?: string[];
        // External source for code patches (e.g., skukla/eds-demo-patches/citisignal).
        // When set, the storefront is "thin-layer": `lastSyncedCommit` records the
        // verified canonical LKG SHA (per ADR-006 D2) rather than the template
        // repo's `main` HEAD, so "is there an update?" means "did the LKG pointer
        // advance?" not "is canonical main ahead of where we created?".
        codePatchSource?: {
            owner: string;
            repo: string;
            path: string;
            /** Per-ledger LKG file when the ledger tracks a non-default canonical
             *  (e.g., b2b's B2B template). Omitted for ledgers sharing the
             *  default root `last-known-good`. */
            lkgFile?: string;
        };
    };
}

/**
 * One component entry as the `get-components-data` response carries it —
 * the DTO `toComponentDataArray` builds from the registry. Moved here from
 * features/components/services/componentTransforms so the request/response
 * pair and the transformer share ONE declaration (the transformer module
 * re-exports it).
 */
export interface ComponentDataDTO {
    id: string;
    name: string;
    description?: string;
    dependencies?: {
        required?: string[];
        optional?: string[];
    };
    /** Passed through from the registry entry; the named fields are the ones consumers dispatch on. */
    configuration?: {
        requiredEnvVars?: string[];
        optionalEnvVars?: string[];
        requiredServices?: string[];
        requiresDeployment?: boolean;
        deploymentTarget?: string;
        [key: string]: unknown;
    };
}

/**
 * `setViewModeOverride` — a list's cards/rows toggle, kept for the session over
 * that list's `demoBuilder.*ViewMode` setting. One message for every list that
 * offers the toggle; `list` says which (`core/handlers/viewModeHandler`).
 */
export interface SetViewModeOverridePayload {
    list: ViewModeList;
    viewMode: ViewMode;
}

/** The `data` half of the `get-components-data` response. */
export interface ComponentsDataPayload {
    frontends: ComponentDataDTO[];
    backends: ComponentDataDTO[];
    integrations: ComponentDataDTO[];
    dependencies: ComponentDataDTO[];
    mesh: ComponentDataDTO[];
    /** Keyed defs with `key` injected (`withEnvVarKeys`) — the registry record omits it. */
    envVars: Record<string, EnvVarDefinition>;
    services: Record<string, ServiceDefinition>;
}

/**
 * `get-components-data` — the wizard's registry read, success shape.
 */
export interface GetComponentsDataResponse {
    success: true;
    type: 'components-data';
    data: ComponentsDataPayload;
}

/**
 * ...and its failure shape, the standard handler envelope.
 *
 * This used to be a COMMENT on the success interface saying failures come back
 * this way, which is exactly as much protection as no type at all: callers read
 * `response.data` and the compiler agreed it was always there. On 2026-09-02 it
 * was not — the handler threw, the envelope arrived, and the Connection view
 * crashed reading `.envVars` off the undefined. Request the union below and the
 * compiler makes you handle both.
 */
export interface GetComponentsDataFailure {
    success: false;
    error?: PlainText;
    code?: string;
    message?: string;
}

export type GetComponentsDataResult = GetComponentsDataResponse | GetComponentsDataFailure;

/**
 * Partial state tracking for storefront setup operations
 * Tracks which resources have been created for cleanup on cancel
 */
export interface StorefrontSetupPartialState {
    repoCreated: boolean;
    repoUrl?: string;
    repoOwner?: string;
    repoName?: string;
    contentCopied: boolean;
    phase: string;
}

/**
 * Payload for storefront-setup-start message
 */
export interface StorefrontSetupStartPayload {
    projectName: string;
    /** Component configurations for config.json generation */
    componentConfigs?: Record<string, Record<string, string | boolean | number | undefined>>;
    /** Backend component ID for environment-aware config generation */
    backendComponentId?: string;
    /** Effective component dependencies (stack deps + user-selected optional deps) */
    dependencies?: string[];
    /** Selected addon IDs (e.g., ['adobe-commerce-aco']) */
    selectedAddons?: string[];
    /** Selected block library IDs (e.g., ['isle5', 'demo-team-blocks']) */
    selectedBlockLibraries?: string[];
    /** Custom block libraries added by URL */
    customBlockLibraries?: CustomBlockLibrary[];
    /** Selected package ID (e.g., 'citisignal') */
    selectedPackage?: string;
    /** Selected stack ID (e.g. 'eds-accs') — needed to resolve package-derived settings */
    selectedStack?: string;
    /** The storefront row when the project is built on an added demo: the phases read it for the repo branch and the pages. */
    demo?: AddedDemo;
    /**
     * Set by a door with nobody to ask (the agent's creation): if the run is stopped, the
     * cleanup of what it made refuses each sign-in it would ask for and names what it
     * left behind instead (F275, as `delete_project` does).
     */
    nobodyToAsk?: true;
    edsConfig: {
        repoName: string;
        repoMode?: 'new' | 'existing';
        existingRepo?: string;
        daLiveOrg: string;
        daLiveSite: string;
        githubOwner?: string;
        isPrivate?: boolean;
        resetToTemplate?: boolean;
        skipContent?: boolean;
        /**
         * Import from File's bundle (EDS-72): setup makes the project's own new
         * repository from its files instead of from a template. Not storefront-derived:
         * it comes from the import, so it is not in `STOREFRONT_DERIVED_FIELDS`.
         */
        bundleSource?: { bundlePath: string };
        // Template repository info (from stack/brand config) for GitHub reset operations
        templateOwner?: string;
        templateRepo?: string;
        // DA.live content source (explicit config, not derived from GitHub URL)
        contentSource?: {
            org: string;
            site: string;
            indexPath: string;
        };
        // Second content source for the account chrome (hybrid packages).
        accountContentSource?: {
            org: string;
            site: string;
        };
        // Optional BYOM content overlay URL (from demo-packages.json storefronts)
        byomOverlayUrl?: string;
        /**
         * Why `byomOverlayUrl` resolved to nothing, as a user-facing sentence.
         *
         * Set by this handler at resolution time and read by phase 3, so the
         * phases never touch VS Code settings. Phase 3 briefly did, inside the
         * Configuration Service try/catch, where a failed config read surfaced
         * as a bogus "Config Service incomplete" warning.
         */
        byomAbsentReason?: PlainText;
        /**
         * The added demo's row, copied here by the handler from the payload so
         * the phases read one config. Absent for a shipped brand.
         */
        demo?: AddedDemo;
        // Selected existing repository — the wizard's own repo-list item type
        // (ONE declaration; this used to be an inline four-field twin).
        selectedRepo?: GitHubRepoItem;
        // Selected existing DA.live site (from searchable list)
        // Used to determine if user is using an existing site vs creating new
        selectedSite?: {
            id: string;
            name: string;
        };
        // Whether the existing site's pages are replaced with the package's: a reset to
        // the template, or a package change in an Edit (`replacesSiteContent`).
        resetSiteContent?: boolean;
        // Created repository info (set when the repo was created by useRepoCreation)
        // If present, skip repo creation in StorefrontSetupStep
        createdRepo?: {
            owner: string;
            name: string;
            url: string;
            fullName: string;
        };
        // Patch IDs to apply during setup (from demo-packages.json storefronts)
        patches?: string[];
        // Content patch IDs to apply during DA.live content copy (from demo-packages.json storefronts)
        contentPatches?: string[];
        // External source for content patches (from demo-packages.json storefronts)
        contentPatchSource?: {
            owner: string;
            repo: string;
            path: string;
        };
        // Code patch IDs to apply during create/reset (ADR-006 Step 5; sibling
        // of contentPatches, operates on repo files).
        codePatches?: string[];
        // External code-patch source (thin-layer storefronts per ADR-006).
        codePatchSource?: {
            owner: string;
            repo: string;
            path: string;
        };
        // Additive brand files + optional marker-bounded head.html snippet
        // (from demo-packages.json storefronts), vendored by brandAssetPublisher.
        brandAssets?: {
            source: { owner: string; repo: string; branch: string };
            files: Array<{ from: string; to: string }>;
            headSnippet?: string;
        };
        // GitHub auth info from Connect Services step
        // The wizard's auth slice rides along; the phases read user.login /
        // user.email. ONE GitHubUser declaration (nullable fields — this used
        // to be the optional-strings twin the push audit already killed twice).
        githubAuth?: {
            isAuthenticated: boolean;
            user?: GitHubUser;
        };
    };
}

/**
 * Payload for storefront-setup-cancel message
 */
export interface StorefrontSetupCancelPayload {
    /** What the webview saw the run make; it decides only whether the handler asks first. */
    partialState?: StorefrontSetupPartialState;
}

/**
 * `check-prerequisites` — run the full prerequisite check for a stack.
 */
export interface CheckPrerequisitesRequestPayload {
    selectedStack?: string;
    /** Clear the cache and re-run every check from scratch. */
    isRecheck?: boolean;
    selectedOptionalDependencies?: string[];
}

/** `continue-prerequisites` — resume checking after an install, from a row index. */
export interface ContinuePrerequisitesRequestPayload {
    fromIndex?: number;
}

/**
 * `install-prerequisite` — install one prerequisite. The webview names the
 * target by numeric row index (`prereqId`); the MCP surface names it by the
 * stable string id (`prerequisiteId`).
 */
export interface InstallPrerequisiteRequestPayload {
    prereqId?: number;
    prerequisiteId?: string;
    version?: string;
}

/** A destination entity reference (id + display fields) for setProjectDestination. */
export interface DestinationRef {
    id: string;
    name?: string;
    title?: string;
}

/** `setProjectDestination` — persist the Adobe project/workspace integrations deploy to. */
export interface SetProjectDestinationRequestPayload {
    project?: DestinationRef;
    workspace?: DestinationRef;
    /** The id the screen's progress modal follows, when one started it (PL-59). */
    id?: string;
    progress?: 'modal';
}

/**
 * `saveIntegrationSettings` — change an integration's Settings from its tile, then
 * redeploy what uses them. Secrets travel here once, from the masked field to
 * SecretStorage; they never come back.
 */
export interface SaveIntegrationSettingsRequestPayload {
    id?: string;
    /** Text settings to set, by var name. */
    values?: Record<string, string>;
    /** Secret settings to store, by var name. */
    secrets?: Record<string, string>;
}

/** What `saveIntegrationSettings` answers. (A type, not an interface, so it is a HandlerResponse.) */
export type SaveIntegrationSettingsResult = {
    success: boolean;
    /** Why it did not finish, in plain words (PL-124 slice 4). */
    error?: PlainText;
    code?: ErrorCode;
    /** Words only an agent reads (a tool to use instead); never shown. */
    agentDetail?: string;
    /** The change was stored (it may still have failed to redeploy). */
    saved?: boolean;
    /** The component's settings after the save. */
    settings?: ComponentSettings;
};

/**
 * `addAppBuilderComponent` — add (and deploy) an App Builder integration on a
 * live project: a catalog entry by `id`, or a custom source by owner/repo.
 */
/** `addErp` — "Add another ERP" on the ERP integration's card (AB-16). */
export interface AddErpRequestPayload {
    /** The ERP integration's component id. */
    id?: string;
    /** The new ERP's name, unique in the project (compared without case). */
    name?: string;
    /**
     * Which products it owns (AB-64), as the dialog's picker chose; absent = the default, the
     * attribute `erp_owner=<its list id>` (the agent surface). What the other ERPs' rules
     * become is the handler's to decide from the store (AB-72), never the dialog's.
     */
    owns?: ErpOwnsRule;
    /** `true` adds; without it the handler answers the preview only (AB-75). The dialog sends it. */
    confirm?: boolean;
    /** `'modal'` when the SC started it from the integrations screen (PL-59). */
    progress?: 'modal';
}

/**
 * The ERP verbs of "Assign products" (AB-74): `getErpAssignOptions`, `assignErpProducts` and
 * `undoErpAssignment`. `id` is the ERP integration, `erp` the ERP's component id. A call
 * without `confirm: true` previews and writes nothing.
 */
export interface ErpAssignRequestPayload {
    id?: string;
    erp?: string;
    /** Which products, for `assignErpProducts`. */
    selection?: ErpProductSelection;
    confirm?: boolean;
    /** `'modal'` when the SC started it from the integrations screen (PL-59). */
    progress?: 'modal';
}

/**
 * `addErpOwnerToAttributeSets` / `removeErpOwnerFromAttributeSets` (AB-74): `id` is the ERP
 * integration. Without `confirm: true` it answers which sets it would change.
 */
export interface ErpOwnerSetsRequestPayload {
    id?: string;
    confirm?: boolean;
    progress?: 'modal';
}

/**
 * `prepareCommerceStore` (AB-77): `id` is the integration whose setup steps are applied.
 * Without `confirm: true` it previews (reads only). `stepIds` limits the run to those steps
 * (the setup guide's per-step Apply); absent, every applicable step.
 */
export interface PrepareStoreRequestPayload {
    id?: string;
    confirm?: boolean;
    stepIds?: string[];
    progress?: 'modal';
}

/**
 * `undoCommerceStorePreparation` (AB-77): put back what the demo setup's Apply recorded, every
 * step newest first, or the one `stepId` names. Without `confirm: true` it says what it would put back.
 */
export interface UndoStorePreparationRequestPayload {
    id?: string;
    confirm?: boolean;
    stepId?: string;
    progress?: 'modal';
}

/**
 * `setCommerceConfig` (AB-77): write one or more settings through `PUT /V1/system/config`.
 * Without `confirm: true` it previews. `undo: true` puts back the values the last write
 * recorded on the project (`commerceConfigChange`), ignoring `items`.
 */
export interface SetCommerceConfigRequestPayload {
    items?: ConfigSetupItem[];
    confirm?: boolean;
    undo?: boolean;
}

export interface AddAppBuilderComponentRequestPayload {
    id?: string;
    source?: { owner: string; repo: string };
    /**
     * Headless consent for the toolchain refresh-and-retry: when a build
     * fails with a CLI-staleness signature, the agent surface never prompts —
     * the failure hint tells the agent to confirm with its human and re-call
     * with this flag. Ignored on interactive paths (the notification prompt
     * decides there).
     */
    refreshCli?: boolean;
    /** Display name for a named blank instance (the flow's naming step). */
    name?: string;
    /** Collision-checked instance id for a named blank instance. */
    instanceId?: string;
    /** `'modal'` when the SC started it from the integrations screen (PL-59). */
    progress?: 'modal';
    /**
     * The free Adobe APIs the user picked in the flow's API stage.
     *
     * These MUST land on the project before the runner runs: the subscribe union
     * is `resolveDesiredApis(project)`, so a pick that is not persisted is never
     * subscribed. The dashboard flow used to write them into WIZARD state, which
     * the dashboard never persists — the picks were silently dropped, the API was
     * not subscribed, and Manage APIs opened with nothing checked (2026-08-04).
     */
    apis?: string[];
    /**
     * The Adobe project and workspace the SC chose in the add's own destination steps,
     * sent only when the project had none. Saved before anything is made: an add that
     * left it on screen ran with no project, and its workspace was made in the project
     * cached from earlier (Tailspin's, 2026-10-15).
     */
    destination?: { project: DestinationRef; workspace: DestinationRef };
    /**
     * For an entry whose add prepares the store (the ERP integration): `true` runs the add;
     * without it the answer is what the preparation will change, and nothing is added.
     */
    confirm?: boolean;
}

/** `rename-adobe-project` — change an Adobe I/O project's title (never its name or id). */
export interface RenameAdobeProjectRequestPayload {
    orgId: string;
    projectId: string;
    title: string;
}

/**
 * `save-store-changes-to-pack` (datapack-engine step 05): the pack's flyout asks for the store's
 * copy of a pack Demo Builder installed in the open project to be saved as a new version of it
 * in the datapack library. `preview-datapack-changes` takes the same name and version.
 */
export interface SaveStoreChangesRequest {
    /**
     * The pack installed whose store copy is saved. Omitted: the project's own pack when Demo
     * Builder installed it, else none, and the new version holds only what is picked (step 14).
     */
    datapackName?: string;
    version?: string;
    /** Things the SC made by hand to save too, as `{<kind>: {<field>: [ids]}}` (`pickableKinds.ts`). */
    selections?: Selections;
    /**
     * Kinds ticked whole: the extension lists each inside the save, under Export from Commerce, so
     * Create reads nothing on Next (step-07 E2). With no datapack only, as `selections`.
     */
    wholeKinds?: PickableKind[];
    /**
     * Save As: a new datapack of the SC's under this name, which the demo then uses. Absent: Save,
     * a new version of the demo's datapack, when it is the SC's (else the answer asks for a name).
     */
    saveAs?: { displayName: string };
    /** Must be true: nothing is saved by default. */
    confirm: true;
    /** Which store holds the pack, so the save reads the installed version's own rows there. */
    source?: 'installer' | 'library';
    /** Started from the flyout's button, so its progress goes to the screen's progress window. */
    progress?: 'modal';
}

/**
 * What a save answers on success: the new version (of the demo's pack, or of a new one, `demoPack.ts`),
 * the pack it was saved from, and one sentence.
 */
export interface SaveStoreChangesResult {
    /** The pack saved into, in the library; the demo now uses it. */
    datapackName: string;
    version: string;
    /** What the SC sees it called. */
    displayName: string;
    /** The pack installed before the save, which the save left as it was; none for a save of picks alone. */
    previous?: { name: string; version: string };
    /** How many of each data kind the new version holds. */
    counts: Record<string, number>;
    /** The one sentence the SC reads: "Saved to the Acme Demo pack. Bodea is unchanged." */
    message: PlainText;
    /** Each id kept because the store could not name it, as "category 57" (step 14). */
    unnamed: string[];
    /** What the store has, of the kinds an SC adds by hand, that the new version does not hold (step 14). */
    leftOut: LeftOut[];
    /** The settings layer written beside the new version (step 09), when the pack's settings are a layer's. */
    settingsLayer?: { datapackName: string; version: string; settings: number };
}

/**
 * `get-datapack-records` (datapack simplification step 03, S4): the records an install of the pack
 * puts in Commerce, for the install window's Review Records. Webview-only.
 */
export interface DatapackRecordsRequest {
    datapackName: string;
    version: string;
    /** Which store holds the pack; the Data Installer when absent. */
    source?: 'installer' | 'library';
    /** An uninstall's Review Records: what it would take and keep, from the install record (walk F151). */
    removal?: boolean;
}

/** What `get-datapack-records` answers on success. */
export interface DatapackRecordsResult {
    /**
     * Each data type's records by the name the pack gives them (`keyOf`), in the pack's order. For an
     * uninstall, what it would take out.
     */
    records: Record<string, string[]>;
    /** An uninstall's: what it would keep (a root a store uses, a category holding the SC's products). */
    kept?: Record<string, string[]>;
    /** Products' names by SKU, for the Name column beside the SKU (walk F147). */
    productNames?: Record<string, string>;
    /** A type's records as a tree, for a type that nests: the pack's categories. */
    trees?: Record<string, TreeListNode[]>;
}

/**
 * `backgroundOperation`: the SC closed a running operation's window, so a VS Code progress
 * notification carries it on (PL-59). It ends in the result's own words (prototype-conventions rule
 * 21): a clean success as a notification that closes itself, a warning or a failure as one that stays.
 */
export interface BackgroundOperationRequest {
    id: string;
    /** The window's running title: the notification's while the operation goes. */
    title: string;
    /** The window's success title: "Bodea Installed". */
    doneTitle: PlainText;
    /** The window's failure title: "Couldn't Install Bodea". */
    failedTitle: PlainText;
    /** The title the window ends on with a warning, when it is neither of those ("Some Updates Didn't Apply"). */
    warnedTitle?: PlainText;
}

/** Fix with AI on a progress window's failure (PL-106): open the SC's AI on it. */
export interface FixOperationWithAiRequest {
    /** The window's failure title: "Couldn't Install Bodea". */
    failureTitle: PlainText;
    /** The reason the window shows, when it has one; a long one is cut to fit the prompt. */
    reason?: PlainText;
}
