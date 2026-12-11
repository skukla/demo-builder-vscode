/**
 * Webview initial-data payloads — the ONE declaration each producer
 * (a command's `getInitialData`) and consumer (the webview entry/screen)
 * check against, so the two sides cannot drift.
 *
 * Fields are required exactly when the producer always sends them; `?` means
 * the producer genuinely omits the value (no project selected, discovery not
 * run yet). Screen prop types derive from these via `Partial<>` where the
 * component is also rendered outside the wire (tests, storybook-style usage).
 *
 * Compiled into the browser bundles: nothing here may import `vscode`.
 *
 * @module types/webviewPayloads
 */

import type {
    AppBuilderComponentCatalogEntry,
    ComponentSettings,
    SetupChecklistItem,
} from './appBuilderComponents';
import type {
    AppBuilderComponentState,
    AuthoringExperience, CommerceAdminExperience,
    Project,
    ProjectStatus,
} from './base';
import type { BlockLibrary, CustomBlockLibrary, InstalledBlockLibrary } from './blockLibraries';
import type { CommerceStoreStructure } from './commerceStore';
import type { EnvVarDefinition, TransformedComponentDefinition } from './components';
import type { ErrorCode } from './errorCodes';
import type { AddedDemo, BundleImportResult } from './projectFile';
import type { ViewMode } from './viewMode';
import type { ComponentSelection, CreationProgress, ThemeMode, UnifiedProgress } from './webview';
import type { EditProjectConfig, ProjectSeed, WizardStepDefinition } from './wizard';
import type { PlainText } from '@/core/utils/plainText';
import type { ProjectDisplayName } from '@/core/utils/projectDisplayName';

/**
 * `ShowDataInstallerCommand.getInitialData` → the dataInstaller bundle.
 *
 * One screen opened two ways (owner, 2026-11-07): the Datapack Library, from the sidebar and the
 * palette, browses and manages packs and touches no store; a project's Datapacks, from its
 * dashboard, names the project and holds Import, Save Changes and the store's other actions.
 */
export interface DataInstallerInitialData {
    theme: ThemeMode;
    /** Project display name — `''` when no project is selected. */
    projectName: ProjectDisplayName;
    /** `library`: no project, no store actions. `project`: the open project's Datapacks. */
    mode: 'library' | 'project';
}

/**
 * `ShowSiteAccessCommand.getInitialData` → the siteAccess bundle.
 *
 * Opens with no project too: then only content readers can be managed, for an
 * org and site the SC types.
 */
export interface SiteAccessInitialData {
    theme: ThemeMode;
    /** Project display name — `''` when no project is open. */
    projectName: ProjectDisplayName;
    /** Whether the open project has a storefront whose access can be managed. */
    hasStorefront: boolean;
}

/** Something the Site access screen tells the SC, and what they can do about it. */
export interface SiteAccessNotice {
    tone: 'success' | 'warning' | 'error';
    message: PlainText;
    /** Pages that fix it, opened in the browser. Only the allow-listed GitHub pages. */
    links?: SiteAccessLink[];
    /** The fix is done on GitHub and lands within minutes: offer to check for it. */
    offerWait?: boolean;
    /** Access landed, and the refused configuration write can now be repaired. */
    offerRepair?: boolean;
}

/** A page a refusal sends the SC to. `id` is resolved to its URL in the extension. */
export interface SiteAccessLink {
    id: 'github-app-settings' | 'code-sync-app' | 'github-email-settings';
    label: string;
}

/** One person on one of the two lists. */
export interface SiteAccessPerson {
    email: string;
    /** What they hold, in words: "Configuration admin", "Org admin", "Reads content", "Edits content". */
    role: string;
    /** Whether Remove is offered. Org admins and writers are shown but not removable here. */
    removable: boolean;
}

/** One of the two lists: who administers the site, or who reads its content. */
export interface SiteAccessList {
    /** What it is a list FOR: `owner/repo` for admins, `org/site` for readers. */
    site: string;
    people: SiteAccessPerson[];
    /** Whether this identity can add and remove here. */
    canManage: boolean;
    /** Why it could not be read or cannot be changed. */
    notice?: SiteAccessNotice;
}

/** Both lists. `admins` is absent with no project; `readers` with no DA.live site. */
export interface SiteAccessView {
    admins?: SiteAccessList;
    readers?: SiteAccessList;
}

/** What a change answers: what happened, and the lists as they are now. */
export interface SiteAccessChangeResult {
    notice: SiteAccessNotice;
    view: SiteAccessView;
}

/**
 * `ProjectDashboardWebviewCommand.getInitialData` → the dashboard bundle.
 */
export interface DashboardInitialData {
    theme: ThemeMode;
    /** Display name + path — `null` when no project is selected. */
    project: { name: ProjectDisplayName; path: string } | null;
    hasMesh: boolean;
    /** Resolved demo-package name (e.g., "CitiSignal") — demo-packages.json `name`. */
    packageName?: string;
    /** Resolved stack/architecture name (e.g., "Headless + PaaS") */
    stackName?: string;
    /** Whether this is an EDS project (always published, no start/stop) */
    isEds: boolean;
    /** Live URL for EDS projects */
    edsLiveUrl?: string;
    /** DA.live authoring URL for EDS projects */
    edsDaLiveUrl?: string;
    /** Initial EDS storefront status (for dynamic status display) */
    initialEdsStorefrontStatus?: Project['edsStorefrontStatusSummary'];
    /** Whether the project has an Adobe org (drives the "Checking organization" telegraph) */
    hasAdobeContext: boolean;
    /** Keyed appBuilderComponents map (drives the summary tile's count + dot). */
    appBuilderComponents?: Record<string, AppBuilderComponentState>;
    /**
     * The added demo this project was built on, when it was: enough for the
     * "Change source" door (same storefront kind only) and the notice's words.
     * `demoPackageName` is the name of the demo package on the SC's Welcome step
     * that reads from the same repository, when there is one: Change source offers
     * to update it.
     */
    demo?: Pick<AddedDemo, 'name' | 'source' | 'storefrontKind'> & { demoPackageName?: string };
    /**
     * Open the Finish Setup guide as the dashboard shows (PL-101): the creation end screen's
     * Finish Setup asked for it. Present only then.
     */
    openFinishSetup?: true;
}

/** What `demoBuilder.showProjectDashboard` may be run with. */
export interface DashboardOpenOptions {
    /** Open the project's Finish Setup guide once the dashboard shows. */
    openFinishSetup?: boolean;
}

/**
 * `ShowProjectsListCommand.getInitialData` → the projectsList bundle.
 *
 * The entry fetches everything else itself via `getProjects` (view mode rides
 * that response to avoid racing the init message).
 */
export interface ProjectsListInitialData {
    theme: ThemeMode;
}

/**
 * `CreateProjectWebviewCommand.getInitialData` → the wizard bundle.
 *
 * `null` fields are genuinely null on the wire (postMessage serializes them);
 * the entry converts null → undefined where a container prop wants absence.
 */
export interface WizardInitialData {
    theme: ThemeMode;
    /** First workspace folder path — absent when no folder is open. Currently unread. */
    workspacePath?: string;
    /**
     * defaults.json `componentSelection` — `null` when the file is missing or
     * unparseable. The JSON carries `frontend`/`backend`/`dependencies`/
     * `services`, all fields of {@link ComponentSelection}.
     */
    componentDefaults: ComponentSelection | null;
    /** wizard-steps.json `steps` — `null` when the file is missing or fails validation. */
    wizardSteps: WizardStepDefinition[] | null;
    /** All project names — duplicate-name validation. */
    existingProjectNames: string[];
    /** The project file from Import, or the seed Copy builds — `null` in plain create mode. */
    importedSettings: ProjectSeed | null;
    /** Edit-mode configuration — `null` in create mode. */
    editProject: EditProjectConfig | null;
    /** Initial view mode for the template gallery (from settings). */
    projectsViewMode: ViewMode;
    /** User's saved block library default preferences (from settings). */
    blockLibraryDefaults: string[];
    /** Custom block libraries from VS Code settings. */
    customBlockLibraryDefaults: CustomBlockLibrary[];
    /** Demos the SC has added from a link, remembered in VS Code settings. */
    addedDemos: AddedDemo[];
}

/**
 * `ShowAiCommand.getInitialData` → the aiOverview (Prompt Library) bundle.
 */
export interface AiOverviewInitialData {
    theme: ThemeMode;
    /** Absent with no project open: the prompts are the SC's, not a project's (AI-85). */
    project?: Project;
}

/**
 * Which half of the workbench a command asked for.
 *
 * `prompt` tries a prompt out; `trace` shows what the agent has already done in
 * this window. Two commands, one panel — so the mode also travels as a push for
 * a workbench that is already open.
 */
/**
 * The Configure screen's registry slice: the categorized component buckets
 * (registry entries pass through untransformed) plus the keyed env-var
 * definitions. No App Builder settings: an integration's settings live on its
 * tile on the Integrations surface (AB-21), not here.
 */
export interface ConfigureComponentsData {
    frontends: TransformedComponentDefinition[];
    backends: TransformedComponentDefinition[];
    dependencies: TransformedComponentDefinition[];
    mesh?: TransformedComponentDefinition[];
    integrations?: TransformedComponentDefinition[];
    envVars: Record<string, EnvVarDefinition>;
}

/**
 * `ConfigureProjectWebviewCommand.getInitialData` → the configure bundle.
 */
/**
 * The block libraries the Configure screen can offer one project: the same three
 * lists the creation wizard's picker takes. All empty unless the project's stack
 * is Edge Delivery.
 */
export interface ConfigureBlockLibraryChoices {
    /** Libraries every storefront gets: shown ticked and locked. */
    included: BlockLibrary[];
    /** Libraries that came with the storefront: shown ticked and locked. */
    native: BlockLibrary[];
    /** Catalog libraries the SC may tick or untick. */
    available: BlockLibrary[];
    /** Custom libraries from the `demoBuilder.blockLibraries.custom` setting. */
    customDefaults: CustomBlockLibrary[];
}

export interface ConfigureInitialData {
    theme: ThemeMode;
    project: Project;
    componentsData: ConfigureComponentsData;
    /** Existing env values from component .env files. */
    existingEnvValues: Record<string, Record<string, string>>;
    /** Whether this is an EDS project — gates the Storefront section. */
    isEds: boolean;
    /** Resolved authoring experience seeding the radio (EDS only). */
    authoringExperience: AuthoringExperience;
    /** A Cloud Service store with no Admin URL of its own — gates the Commerce Admin radio. */
    hasAdminChoice: boolean;
    /** Resolved Commerce Admin interface seeding the radio. */
    commerceAdminExperience: CommerceAdminExperience;
    /** The block libraries this project can choose from (EDS only; else empty lists). */
    blockLibraryChoices: ConfigureBlockLibraryChoices;
    /**
     * Component-declared secrets this project holds, booleans only.
     *
     * A migrated credential is in the OS keychain, which the webview cannot
     * read. Without the flag a required password field renders empty and a
     * save writes a blank over a working credential.
     */
    componentSecretFlags: Record<string, Record<string, boolean>>;
}

/**
 * `ShowIntegrationsCommand.getInitialData` → the integrations bundle.
 */
export interface IntegrationsInitialData {
    theme: ThemeMode;
    /** Project display name — `''` when no project is selected. */
    projectName: ProjectDisplayName;
    hasAdobeContext: boolean;
    /** Keyed component map — absent when no project is selected. */
    appBuilderComponents?: Record<string, AppBuilderComponentState>;
    /**
     * The discovered Commerce store hierarchy, so the mesh card can NAME the
     * scope codes it was deployed against. Absent until discovery has run once.
     */
    commerceStoreStructure?: CommerceStoreStructure;
    /** Stack-filtered catalog for the add-integration picker. */
    appBuilderComponentCatalog: AppBuilderComponentCatalogEntry[];
    /** The project's demo needs the API Mesh (`isMeshNeededByPackage`). */
    meshNeededByDemo?: boolean;
    /**
     * Each component's Settings, keyed by id: only components that have
     * something to set. Secrets as "is set" only, never a value.
     */
    componentSettings: Record<string, ComponentSettings>;
    /**
     * Cards or rows, as the projects list has (`projectsViewMode`): the session's
     * choice when there is one, else `demoBuilder.integrationsViewMode`.
     */
    integrationsViewMode: ViewMode;
    /** Adobe project/workspace TITLES — the shared deploy destination banner. */
    destination: DestinationTitles;
    /** Committed destination ID — the add flow reads presence as a boolean. */
    adobeProjectId?: string;
    /** Committed destination ID — the add flow reads presence as a boolean. */
    adobeWorkspaceId?: string;
    /** The IMS org — the add flow's signed-in test reads this, not the project id. */
    adobeOrgId?: string;
}

// ---------------------------------------------------------------------------
// Push channels — the dashboard status family.
//
// Each payload below is THE declaration for one extension→webview push:
// the sender annotates the object it posts and the receiver casts to the
// same name, so the two sides cannot drift (the same contract the init
// payloads above carry). Consolidated 2026-08-21 from the split
// declarations that had already diverged: the sender's StatusPayload said
// `status: string` and `mesh.status: string` where the receiver's copy
// carried precise unions, and the receiver's copy was missing the
// 'resetting'/'republishing' lifecycle states the sender can post.
// ---------------------------------------------------------------------------

/**
 * The dashboard-family mesh status vocabulary (badge, tile, card). Moved
 * here from dashboardStatusTypes so payloads and webview share ONE union.
 */
export type MeshStatus =
    | 'checking'
    | 'needs-auth'
    | 'not-deployed'
    | 'deploying'
    | 'deployed'
    | 'config-changed'
    | 'config-incomplete'
    | 'update-declined'
    | 'error';

/** Mesh slice of a status update. */
export interface MeshStatusInfo {
    status: MeshStatus;
    endpoint?: string;
    message?: PlainText;
}

/**
 * `statusUpdate` — the dashboard's main status push
 * (`buildStatusPayload` → `useDashboardStatus`). One wire, one name: this
 * WAS `StatusPayload` on the sender and `interface ProjectStatus` on the
 * receiver — the latter also colliding with `@/types/base`'s unrelated
 * ProjectStatus lifecycle union.
 */
export interface DashboardStatusUpdatePayload {
    /**
     * What the dashboard heading shows, and what its inline rename field
     * seeds from. Branded so `name: project.name` — the slug — cannot be
     * assigned here by accident. It was, and shipped.
     */
    name: ProjectDisplayName;
    path: string;
    status: ProjectStatus;
    port?: number;
    adobeOrg?: string;
    adobeProject?: string;
    frontendConfigChanged: boolean;
    mesh?: MeshStatusInfo;
    edsStorefrontStatus?: Project['edsStorefrontStatusSummary'];
    /**
     * The storefront is behind how Demo Builder builds storefronts now (`storefrontChanges.ts`):
     * the Reset tile says "Needs reset". Present only when true.
     */
    storefrontNeedsReset?: true;
    /**
     * How many blocks the last DA.live block list build left with no example that the code still
     * has (`examplesNeededRecord.ts`): the Draft Examples tile's dot. 0 when every block has one;
     * absent when no build has recorded it (a project made before the record).
     */
    blocksNeedingExamples?: number;
    /** What a run left the SC to finish (PL-101). Present only when a run left a step. */
    finishSetup?: FinishSetupStatus;
}

/**
 * A project's Finish Setup steps as the dashboard shows them (PL-101, `finishSetupStatus`): the
 * steps for the guide, how many are still to do for the "N steps remaining" line, and which tile's
 * fix is due, for its amber dot. A finished or skipped step stays listed.
 */
export interface FinishSetupStatus {
    items: SetupChecklistItem[];
    /** Steps still to do (open); 0 when every step is done or skipped. */
    remaining: number;
    /** Republish the Code is still to do: the Republish tile wears its dot. */
    republishDue?: true;
    /** Set the Root Category is still to do: Manage Commerce wears its dot. */
    adminDue?: true;
}

/** `meshStatusUpdate` — mesh-only status push (deploy flows). */
export interface MeshStatusUpdatePayload {
    status: MeshStatus;
    message?: PlainText;
    endpoint?: string;
}

/**
 * Per-integration row status vocabulary. Moved here from
 * appBuilderComponentHandlers so the push payload and the webview share one
 * declaration.
 */
export type AppBuilderComponentRowStatus =
    | 'deploying'
    | 'deployed'
    | 'stale'
    | 'error'
    | 'not-deployed';

/** `appBuilderComponentStatusUpdate` — flips ONE integration row. */
export interface AppBuilderComponentStatusUpdatePayload {
    id: string;
    status: AppBuilderComponentRowStatus;
    message?: PlainText;
    /** Optional label refresh — the rename handler rides it on this channel. */
    name?: string;
}

/**
 * Where an operation is in a known run of parts. With a `name`, the part is named
 * after the stage — "Adding Adobe services · Northwind ERP" — and the count is not
 * shown: when each part is many steps, "(1 of 2)" read as a step count nobody could
 * relate to anything (owner, 2026-09-21). Without one it is a count of like items,
 * "(3 of 5)", which is what a count is good for.
 */
export interface OperationPosition {
    index: number;
    total: number;
    /** The part in flight, as the SC knows it. */
    name?: string;
}

/** One part of a run that changed something, as a row on the success view (`WorkRow`). */
export interface OperationChange {
    /** The part, as the SC knows it: "ERP warehouse". */
    label: string;
    /** What it changed, then what it leaves by hand, one line each. */
    lines: string[];
}

/**
 * `operationProgress` — one operation's progress, for the modal
 * the SC opened by starting it (PL-59). `stage` is what is happening, `step` the detail
 * of the moment, `expectation` the stage's fixed "how long this usually takes" line.
 * A terminal `state` carries the reason on failure, and on success a `warning` when the
 * run stood but something in it did not (a fill whose prices were not published, AB-26z),
 * or a `note` when there is something to know and nothing to do (prices still being
 * published).
 */
/**
 * One part of a run, as a row of the run's window: its name, where it stands, and the line under it
 * or the problem in its place (the import's rows, walk F62; a save's, walk F91).
 */
export interface OperationRow {
    kind: string;
    label: string;
    /** As `StepStatusIcon` draws it. */
    status: 'pending' | 'checking' | 'success' | 'error' | 'warning';
    /** Where it stands: "Waiting", "Reading", "2,046 Products", "Done", "Not run". */
    line?: string;
    /** What is wrong with it: red when it failed, orange when it went in with a problem. */
    problem?: { text: PlainText; failed: boolean };
    /** Rows nested under it, small (`StepRows`): the data types under the import's Install step. */
    types?: OperationRow[];
}

export interface OperationProgressPayload {
    id: string;
    state: 'running' | 'succeeded' | 'failed';
    stage?: string;
    /** Which member of a pair this is on, when the operation deploys two. */
    position?: OperationPosition;
    step?: string;
    expectation?: string;
    error?: PlainText;
    /**
     * On a failure: whether a retry can help (`classifyTransience`, read off the run's raw words). The
     * window offers Retry while it can, and Fix with AI once it cannot (PL-106). Absent when the run
     * left no raw words to read: the window then offers Retry until retrying has not helped.
     */
    retryable?: boolean;
    /** What a run that succeeded could not do, for the SC to read before the modal closes. */
    warning?: PlainText;
    /** What a run that succeeded leaves the SC to know; shown as a plain success, not a warning. */
    note?: PlainText;
    /** A success's own title, in place of the operation's `successTitle` ("No Changes to Save"). */
    title?: PlainText;
    /**
     * What a run that succeeded left to know, one line each, listed under its result (an
     * EDS reset's page notes). A run that carries them waits to be read.
     */
    details?: PlainText[];
    /**
     * The parts of a run that succeeded that changed something, one row each under its
     * result: the step, what it changed, what it leaves by hand. A run that carries them
     * waits to be read.
     */
    changes?: OperationChange[];
    /** Set while the work is paused on a question only the SC can answer. */
    prompt?: OperationPrompt;
    /** A next step a run that succeeded offers on its success view (AB-74). */
    offer?: OperationOffer;
    /**
     * When the run began, in ms since the epoch, on every push of it. Stamped where
     * progress is pushed (`pushOperationProgress`), so a modal opened mid-run still
     * counts the whole run, not just what it watched.
     */
    startedAt?: number;
    /** How long the whole run took, in ms, on its last push (succeeded or failed). */
    tookMs?: number;
    /**
     * The run's parts, a row each, on every push and its last: the window draws them in place of
     * its one spinner, and keeps them when the run ends (a save, walk F91).
     */
    rows?: OperationRow[];
}

/**
 * A next step offered when a run succeeds: "Add another ERP" whose new ERP owns nothing yet
 * offers "Assign products" for it (AB-74); a Clear that left payment-review orders or list settings
 * offers Open Commerce Admin (step 06 C3). The screen turns it into the modal's button.
 *
 * A failed run can offer one too, in place of Retry: a Clear that stopped because the store changed
 * offers Clear Again, which opens its Clear window afresh rather than resending a list the store
 * refused (owner, 2026-11-29).
 */
export type OperationOffer = AssignErpProductsOffer | { action: 'open-commerce-admin' } | ClearAgainOffer;

/** Clear Again: open the Clear window it came from, Clear Demo Data or Clear Commerce Instance. */
export interface ClearAgainOffer {
    action: 'clear-again';
    window: 'clear' | 'instance';
}

/** "Assign products" for an ERP that owns nothing yet (AB-74). */
export interface AssignErpProductsOffer {
    action: 'assign-erp-products';
    /** The ERP integration. */
    id: string;
    /** The ERP's component id. */
    erp: string;
    /** The ERP's name. */
    name: string;
    /** One sentence under the success title. */
    message: string;
}

/**
 * A question the work cannot continue without — a sign-in that expired, a
 * prerequisite that is missing, a merge that needs a decision. The modal shows it
 * in place of the spinner and hands back the action the SC chose.
 */
export interface OperationPrompt {
    /**
     * The heading: what the SC is asked to do ("Sign in to Adobe"). Every question
     * with buttons has its own; one generic heading over all of them, "Waiting for
     * you", said nothing the sentence under it did not (owner, 2026-10-23). A
     * question with fields sits under the modal's title and needs none, unless it is a
     * task of its own (a sign-in): then its heading takes the window (owner, 2026-11-04).
     */
    title?: string;
    message: string;
    /** The things the question is about, a line each, in a list that scrolls. */
    items?: string[];
    /** How to get what the fields ask for, as numbered steps under the sentence. */
    steps?: string[];
    /** The answers, the first being the one that continues the work. */
    actions: string[];
    /** The first answer deletes or replaces something, so its button is red (owner, 2026-11-05). */
    destructive?: boolean;
    /** A routine step rather than a problem: no warning icon by the title (`Question.tone`). */
    tone?: 'info';
    /** The answer closing the window means ("Skip for Now"): the close button says it (`promptButtons.ts`). */
    dismiss?: string;
    /**
     * What the SC has to type for the work to go on — a namespace, a pasted token.
     * The modal owns these rather than handing off to a VS Code input box, so one
     * question is one surface (owner, 2026-09-20).
     */
    fields?: OperationPromptField[];
}

/** One thing the SC answers in a question the modal is asking. */
export interface OperationPromptField {
    id: string;
    label: string;
    /**
     * What is asked: something typed (the default), a box to tick — answered
     * `'true'` or `''` — or one of `options`, answered with the option's id. Every
     * answer is a string, so a question's values stay `Record<string, string>`.
     */
    kind?: 'text' | 'checkbox' | 'choice';
    /** The answers a `choice` offers. */
    options?: OperationPromptOption[];
    /** What it is already, so re-asking after an error keeps what was typed. */
    value?: string;
    placeholder?: string;
    /** A line under the field: where to get the value, or what is wrong with it. */
    description?: string;
    /** A credential: masked as it is typed. */
    secret?: boolean;
}

/** One answer a `choice` field offers. */
export interface OperationPromptOption {
    id: string;
    label: string;
}

/** `appBuilderComponentsSnapshot` — the full fresh persisted map. */
export interface AppBuilderComponentsSnapshotPayload {
    components: Record<string, AppBuilderComponentState>;
}

/** Adobe project/workspace TITLES — the shared deploy destination banner. */
export interface DestinationTitles {
    projectTitle?: string;
    workspaceTitle?: string;
}

/** `projectDestinationUpdate` — destination retarget push. */
export interface ProjectDestinationUpdatePayload {
    destination: DestinationTitles;
}

/** `authoringExperienceUpdate` — live DA URL after an authoring flip. */
export interface AuthoringExperienceUpdatePayload {
    edsDaLiveUrl?: string;
}

/**
 * `creationProgress` — project-creation progress. Also reused verbatim by the
 * AI regenerate flow (aiHandlers) so both surfaces render one payload shape.
 * Completion/cancellation/failure ride THIS channel as sentinel
 * `currentOperation` values ('Project Created' / 'Cancelled' / 'Failed') —
 * the separate creationComplete/creationCancelled pushes were dead sends
 * (no listener) and were deleted 2026-08-21.
 */
export type CreationProgressPayload = CreationProgress;

/** `creationFailed` — terminal failure detail (the progress sentinel's sibling). */
export interface CreationFailedPayload {
    /** Why creation stopped, in plain words (PL-102). */
    error: PlainText;
    isTimeout?: boolean;
    elapsed?: string;
    /** The one special-cased type; `useGitHubAppPreflight` opens the install dialog on it. */
    errorType?: 'GITHUB_APP_NOT_INSTALLED';
    errorDetails?: { owner: string; repo: string; installUrl: string };
}

/**
 * `deployment-status` — Configure screen deploy-in-flight flag. Sent by
 * `withDeploymentStatus` (configure.ts) around mesh/storefront deploys;
 * keeps the Save button disabled while one runs.
 */
export interface DeploymentStatusPayload {
    isDeploying: boolean;
}

/**
 * Plugin row state carried by the prerequisites loaded/status pushes. The
 * loaded push sends config identity only (id/name/description); the status
 * pushes send runtime state (id/name/installed). The UI reads id, name, and
 * installed.
 */
export interface PrerequisitePluginState {
    id: string;
    name: string;
    description?: string;
    /** Absent on the loaded push — install state is only known after a check. */
    installed?: boolean;
}

/**
 * `prerequisites-loaded` — the resolved check list, sent once per check run
 * before the per-row status pushes. `id` is the numeric row index (the sender
 * maps over the list with `id: index`), NOT the prerequisite's string id from
 * prerequisites.json.
 */
export interface PrerequisitesLoadedPayload {
    prerequisites: Array<{
        id: number;
        name: string;
        description: string;
        optional: boolean;
        plugins?: PrerequisitePluginState[];
    }>;
    nodeVersionMapping?: Record<string, string>;
}

/**
 * `prerequisite-status` — one row's live check/install state, keyed by
 * `index`. Sent by the check, continue, install, and shared error paths.
 */
export interface PrerequisiteStatusPayload {
    index: number;
    name: string;
    /** Senders never push 'pending' — a row is born pending, not set to it. */
    status: 'checking' | 'success' | 'error' | 'warning';
    /** Absent on the bare 'checking' pushes; the row keeps its spinner text. */
    message?: PlainText;
    description?: string;
    /** Sent by every push; the webview derives optionality from the loaded list and ignores this. */
    required: boolean;
    /** Sent by result pushes; the webview keys off `status` and ignores this. */
    installed?: boolean;
    version?: string;
    canInstall?: boolean;
    plugins?: PrerequisitePluginState[];
    /** Install-step progress (installHandler only). */
    unifiedProgress?: UnifiedProgress;
    nodeVersionStatus?: Array<{ version: string; component: string; installed: boolean }>;
}

/**
 * `prerequisite-install-complete` — an install finished (or was already
 * satisfied); the webview resumes checking from the next row, or from this one
 * when there was nothing to install, because then the row has had no status.
 */
export interface PrerequisiteInstallCompletePayload {
    index: number;
    continueChecking: boolean;
    nothingToInstall?: true;
}

/** One prerequisite's outcome in the completion summary. */
export interface PrerequisiteCheckSummary {
    /**
     * Position in the resolved list. The webview's row identity — and NOT a
     * durable name for the prerequisite: the list is rebuilt per check from the
     * stack and the optional dependencies, so index 3 means different things
     * across two calls with different stacks.
     */
    id: number;
    /**
     * The prerequisite's own id from `prerequisites.json` (`node`, `aio-cli`).
     * Stable across checks, which is what makes it the thing an agent can name
     * in a later `install_prerequisite` call. Added for that surface; the
     * webview keys off `id` and ignores this.
     */
    prereqId: string;
    name: string;
    required: boolean;
    installed: boolean;
    version?: string;
    canInstall: boolean;
}

/**
 * `prerequisites-complete` — the check run finished. The webview only uses
 * the event itself (to stop the spinner); the MCP status descriptor captures
 * the payload as the check_prerequisites tool result. Only checkHandler
 * includes the per-prerequisite summary; continueHandler sends the flag alone.
 */
export interface PrerequisitesCompletePayload {
    allInstalled: boolean;
    prerequisites?: PrerequisiteCheckSummary[];
}

/**
 * GitHub user identity, exactly as the GitHub API validation returns it
 * (nullable fields, not optional ones). Moved here from
 * features/eds/services/types so the auth pushes and the services share ONE
 * declaration; the services module re-exports it.
 */
export interface GitHubUser {
    /** GitHub username */
    login: string;
    /** User's email address */
    email: string | null;
    /** User's display name */
    name: string | null;
    /** URL to user's avatar image */
    avatarUrl: string | null;
}

/** `auth-status`: where an Adobe sign-in stands, for the sign-in step. */
export interface AuthStatusPayload {
    /** Left out while the first check runs. */
    isAuthenticated?: boolean;
    authenticated?: boolean;
    isChecking?: boolean;
    message?: string;
    /** What the sign-in step says under its heading. */
    subMessage?: PlainText;
    /** A code for what went wrong, never words: `code` picks what the step says. */
    error?: 'network' | 'timeout' | 'failed';
    code?: ErrorCode;
    /**
     * With an error: whether checking again can help (`classifyTransience`, read off the raw words).
     * The step offers Retry while it can and Fix with AI once it cannot (PL-106).
     */
    retryable?: boolean;
    email?: string;
    requiresOrgSelection?: boolean;
    orgLacksAccess?: boolean;
    tokenExpiresIn?: number;
    tokenExpiringSoon?: boolean;
    organization?: { id: string; code: string; name: string };
}

/**
 * `github-auth-status` and `github-auth-complete` — the wizard's GitHub auth
 * state. Both channels carry the same shape; `orgs` feeds the namespace
 * picker (absent on the change-account complete push).
 */
export interface GitHubAuthStatusPayload {
    isAuthenticated: boolean;
    user?: GitHubUser;
    /** GitHub orgs the user is a member of — populates the wizard's namespace picker */
    orgs?: string[];
    error?: PlainText;
}

/** `github-oauth-error` — OAuth flow failure/cancellation. */
export interface GitHubOAuthErrorPayload {
    error: PlainText;
}

/** `dalive-auth-status` — DA.live token state for the wizard. */
export interface DaLiveAuthStatusPayload {
    isAuthenticated: boolean;
    /** From the token's own claims; informational. */
    email?: string;
    /** Whether user has completed bookmarklet setup before */
    setupComplete?: boolean;
    /** Cached org name from previous successful verification */
    orgName?: string;
    /** Bookmarklet URL for token extraction (provided eagerly) */
    bookmarkletUrl?: string;
    error?: PlainText;
}

/** `dalive-login-opened` — browser login launched; the token bookmarklet URL. */
export interface DaLiveLoginOpenedPayload {
    bookmarkletUrl: string;
}

/** `dalive-token-stored` — outcome of validating + storing a pasted token. */
export interface DaLiveTokenStoredPayload {
    success: boolean;
    /** From the token's claims, on success. */
    email?: string;
    error?: PlainText;
}

/** `dalive-token-with-org-result` — combined token store + org verification. */
export interface DaLiveTokenWithOrgResultPayload {
    success: boolean;
    email?: string;
    orgName?: string;
    error?: PlainText;
}

/** `configChanged` — projects-list view-mode setting changed (or re-sent on reveal). */
export interface ConfigChangedPayload {
    projectsViewMode: ViewMode;
}

/** `projectsUpdated` — the full refreshed project list for the cards/rows grid. */
export interface ProjectsUpdatedPayload {
    projects: Project[];
}

/**
 * `demoStateChanged` — a demo started or stopped somewhere; the projects list
 * repaints its STARTED badge. `runningProjectPath` is undefined on stop.
 */
export interface DemoStateChangedPayload {
    runningProjectPath?: string;
}

/** `blockLibraryDefaultsUpdated` — the built-in block-library defaults setting changed. */
export interface BlockLibraryDefaultsUpdatedPayload {
    blockLibraryDefaults: string[];
}

/** `customBlockLibraryDefaultsUpdated` — the custom block-library setting changed. */
export interface CustomBlockLibraryDefaultsUpdatedPayload {
    customBlockLibraryDefaults: CustomBlockLibrary[];
}

/**
 * `storefront-zip-progress` — the step a zip import is on, for the Add a demo
 * package dialog's spinner: the step, and a detail such as a running file count.
 */
export interface StorefrontZipProgressPayload {
    message: string;
    detail?: string;
}

/** `addedDemosUpdated` — the remembered-demos setting changed. */
export interface AddedDemosUpdatedPayload {
    addedDemos: AddedDemo[];
}

/**
 * Phase vocabulary the storefront-setup pipeline actually pushes over
 * `storefront-setup-progress`. The webview's own state adds local-only values
 * (idle / github-app / completed / error) on top of these.
 */
export type StorefrontSetupProgressPhase =
    | 'repository'
    | 'storefront-code'
    | 'code-sync'
    | 'site-config'
    | 'content'
    | 'block-library'
    | 'publish'
    | 'cancelling'
    /** Waiting on a DA.live re-auth mid-pipeline (progress: -1). */
    | 'auth-recovery'
    /** The pipeline's own final push; the `storefront-setup-complete` channel follows. */
    | 'complete';

/**
 * `storefront-setup-progress` — pipeline step progress for the wizard.
 *
 * With a `stage` (every working phase, `storefrontSetupProgress.ts`), the stage is line
 * 1 and `message` is line 2, what it is doing now. Without one (the sign-in wait, the
 * cancel), `message` is line 1 and `subMessage` line 2.
 */
export interface StorefrontSetupProgressPayload {
    phase: StorefrontSetupProgressPhase;
    /** Line 1: the step, a label from the stage table. */
    stage?: string;
    /** The step's place in the run, "(4 of 7)". */
    position?: OperationPosition;
    /** Line 2. Left out, the screen keeps the line it shows (a push that only moves progress on). */
    message?: string;
    subMessage?: string;
    /** When the run began, in ms since the epoch: the screen's clock counts from it. */
    startedAt?: number;
    /** 0-100, or -1 while paused for auth recovery. */
    progress: number;
    /** Repo identity, included once known — drives the webview's cancel-cleanup bookkeeping. */
    repoUrl?: string;
    repoOwner?: string;
    repoName?: string;
}

/**
 * A link in a storefront's copied content to a page the content site it was
 * copied from does not have either: a broken link in the source, carried over.
 * Recorded on the project (`metadata.brokenLinks`); Diagnostics lists them and an agent's reset
 * answers them. No screen says so (walk F209): nothing was left out of the copy, and a link only
 * the block library's docs pages carry is not recorded.
 */
export interface StorefrontBrokenLink {
    /** The address the link points at: "/fr". */
    link: string;
    /** The copied pages that carry the link: ["/footer"]. */
    pages: string[];
}

/**
 * A storefront's site configuration that setup could not write (PL-101): creation saves it as the
 * project's Repair the Site Configuration step. `refused` when the write got a 403, so the step
 * sends the SC to Site Access first.
 */
export interface SiteConfigNotWritten {
    refused?: boolean;
}

/** `storefront-setup-complete` — the pipeline finished. */
export interface StorefrontSetupCompletePayload {
    message: string;
    /** Repo URL; preview/live URLs are derived from it webview-side. */
    githubRepo?: string;
    daLiveSite?: string;
    repoOwner?: string;
    repoName?: string;
    /** Present when setup finished with caveats (e.g. PDP routing degraded). */
    warnings?: PlainText[];
    /** Links the copied content carries to pages the source lacks; the project records them. */
    brokenLinks?: StorefrontBrokenLink[];
    /**
     * The block libraries setup installed, for project creation to record on the
     * project it creates or edits. Setup has no project of its own to write to: in
     * the wizard it runs before the project exists.
     */
    installedBlockLibraries?: InstalledBlockLibrary[];
    /** Whether the build step's fixes all landed; creation stamps the project with it. */
    storefrontBuildComplete?: boolean;
    /** The code files the live site did not serve yet; creation saves them as the Republish the Code step (PL-101). */
    codeNotServed?: string[];
    /** The site configuration setup could not write; creation saves it as a Finish Setup step (PL-101). */
    siteConfigNotWritten?: SiteConfigNotWritten;
    /** The blocks the DA.live block list left on a placeholder; creation records them (EDS-71 4c). */
    blocksNeedingExamples?: string[];
    /** What setup made from an imported bundle; creation records it on the project (EDS-72). */
    bundleImport?: BundleImportResult;
}

/** `storefront-setup-error` — the pipeline failed; the wizard offers Retry or Fix with AI. */
export interface StorefrontSetupErrorPayload {
    message: string;
    /** What failed, in our words: the failed screen's message. */
    error: PlainText;
    /** Set when the failure has a way on of its own: `GITHUB_ACCOUNT_MANAGED` offers the account switch (AI-87). */
    code?: ErrorCode;
    /**
     * Whether a retry can help (`classifyTransience`, read off the run's raw words). The screen
     * offers Retry while it can and Fix with AI once it cannot (PL-106); absent when unknown.
     */
    retryable?: boolean;
}

/**
 * `storefront-setup-github-app-required` — AEM Code Sync is not installed on
 * the repo; the wizard opens the install dialog.
 */
export interface StorefrontGitHubAppRequiredPayload {
    owner: string;
    repo: string;
    installUrl: string;
    message: string;
}

/**
 * A picker's list that did not load (`get-projects`, `get-workspaces`, `get-github-repos-error`):
 * `useSelectionStep` shows it in place of the list.
 */
export interface SelectionFailurePayload {
    /** What failed, in our words. */
    error: PlainText;
    /** Which failure has a way on of its own: an org mismatch offers the org switch. */
    code?: ErrorCode;
    /**
     * Whether a retry can help (`classifyTransience`, read off the raw words). The picker offers
     * Retry while it can and Fix with AI once it cannot (PL-106); absent when the words said nothing.
     */
    retryable?: boolean;
}
