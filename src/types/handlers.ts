/**
 * Handler Type Definitions
 *
 * Provides type-safe interfaces for message handlers and handler context.
 * Replaces `any` types in HandlerContext with specific types.
 */

import type * as vscode from 'vscode';
import type { CustomBlockLibrary } from './blockLibraries';
import type { ComponentSelection } from './components';
import type { Logger } from './logger';
import type { StateManager } from './state';
import type { CreationPauseNotice } from './webview';
import type { WebviewCommunicationManager } from '@/core/communication/webviewCommunicationManager';
import type { ErrorLogger } from '@/core/logging/errorLogger';
import type { StepLogger } from '@/core/logging/stepLogger';
import type { ProgressUnifier } from '@/core/utils/progressUnifier/ProgressUnifier';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import type { ComponentRegistryManager } from '@/features/components/services/ComponentRegistryManager';
import type {
    PrerequisitesManager,
    PrerequisiteDefinition,
    PrerequisiteStatus,
} from '@/features/prerequisites/services/PrerequisitesManager';

/**
 * ProjectConfig - Project configuration generated from component selections
 * (Legacy type - kept for backwards compatibility)
 */
export interface ProjectConfig {
    /** The SLUG — folder name and dedupe key. */
    projectName?: string;
    /** What the user typed. Optional: absent means display falls back to the slug. */
    projectTitle?: string;
    envVars?: Record<string, string>;
    components?: {
        frontend?: string;
        backend?: string;
        dependencies?: string[];
        integrations?: string[];
        appBuilder?: string[];
    };
    componentConfigs?: Record<string, Record<string, unknown>>;
    adobe?: {
        organization?: string;
        projectId?: string;
        projectName?: string;
        projectTitle?: string;
        workspace?: string;
        workspaceName?: string;
        workspaceTitle?: string;
    };
    apiMesh?: {
        meshId?: string;
        endpoint?: string;
        meshStatus?: string;
    };
    selectedPackage?: string;
    selectedStack?: string;
    selectedAddons?: string[];
    selectedBlockLibraries?: string[];
    customBlockLibraries?: CustomBlockLibrary[];
    importedWorkspaceId?: string;
    importedMeshEndpoint?: string;
    frontendSource?: unknown;
    editProjectPath?: string;
    edsConfig?: unknown;
    // Legacy fields (kept for backwards compatibility)
    frontend?: {
        id: string;
        port: number;
        nodeVersion: string;
    };
    backend?: {
        id: string;
        configuration: Record<string, unknown>;
    };
    dependencies?: {
        id: string;
        type: string;
        configuration: Record<string, unknown>;
    }[];
}

/**
 * PrerequisiteCheckState - State for a single prerequisite check including check result
 *
 * This is what's actually stored in currentPrerequisiteStates during prerequisite checking.
 */
export interface PrerequisiteCheckState {
    prereq: PrerequisiteDefinition;
    result: PrerequisiteStatus;
    nodeVersionStatus?: {
        version: string;
        component: string;
        installed: boolean;
    }[];
}

/**
 * ApiServicesConfig - API services configuration
 */
export interface ApiServicesConfig {
    services?: {
        apiMesh?: {
            detection?: {
                namePatterns?: string[];
                codes?: string[];
                codeNames?: string[];
            };
            enabled?: boolean;
            endpoint?: string;
            [key: string]: unknown;
        };
        [serviceId: string]: {
            enabled?: boolean;
            endpoint?: string;
            detection?: Record<string, unknown>;
            [key: string]: unknown;
        } | undefined;
    };
}

/**
 * SharedState - Mutable state shared across handlers
 *
 * This object is passed by reference, so changes made by handlers
 * are automatically visible to the main class. This eliminates the
 * need for manual state synchronization after handler calls.
 */
export interface SharedState {
    // Component selection
    currentComponentSelection?: ComponentSelection;

    // Prerequisites tracking
    currentPrerequisites?: PrerequisiteDefinition[];
    currentPrerequisiteStates?: Map<number, PrerequisiteCheckState>;

    // Authentication state
    isAuthenticating: boolean;

    // Project creation control
    projectCreationAbortController?: AbortController;
    /** Hands the wizard's answer to a creation paused on a failed step (F307). */
    creationPauseAnswer?: (answer: string) => void;
    /**
     * Told when a creation with no wizard screen pauses: an agent's `create_project`,
     * which then answers "paused" while the run waits (F307).
     */
    onCreationPause?: (pause: CreationPauseNotice) => void;

    // EDS preflight control
    edsPreflightAbortController?: AbortController;

    // Storefront setup control
    storefrontSetupAbortController?: AbortController;

    // Mesh lifecycle tracking
    meshCreatedForWorkspace?: string;
    meshExistedBeforeSession?: string;

    // API services configuration
    apiServicesConfig?: ApiServicesConfig;
}

/**
 * HandlerContext - Encapsulates all dependencies needed by message handlers
 *
 * This context object is passed to all handler functions, providing access to:
 * - Managers (prerequisites, auth, components, error, progress)
 * - Loggers (main logger, debug logger, step logger)
 * - VS Code integration (context, panel, state, communication)
 * - Shared state (passed by reference for automatic synchronization)
 */
export interface HandlerContext {
    // Managers (optional - not all handlers need all managers)
    prereqManager?: PrerequisitesManager;
    /**
     * The component registry, built once at the composition point.
     *
     * Four files used to construct their own — `new ComponentRegistryManager(
     * extensionPath)`, five times between them, three behind a dynamic import.
     * That put an 18-suite module-mock wall around a class whose entire
     * constructor is one string. Read it with `componentRegistryFrom(context)`,
     * which fails loudly rather than silently rebuilding one.
     */
    componentRegistry?: ComponentRegistryManager;
    authManager?: AuthenticationService;
    errorLogger?: ErrorLogger;
    progressUnifier?: ProgressUnifier;
    stepLogger?: StepLogger;

    // Loggers
    logger: Logger;
    debugLogger: Logger;

    // VS Code integration
    context: vscode.ExtensionContext;
    panel: vscode.WebviewPanel | undefined;
    stateManager: StateManager;
    communicationManager: WebviewCommunicationManager | undefined;
    sendMessage: (type: string, data?: unknown) => Promise<void>;

    // Shared state (by reference - changes persist automatically)
    sharedState: SharedState;

    /**
     * The project one agent connection works on (AI-15). Set when the agent creates or
     * picks a project, and from then on every tool on that connection acts on it while
     * the person's current project stays where they left it. Absent on screens, which
     * pin their project in their panel instead.
     */
    agentWorkingProject?: AgentWorkingProject;
}

/** An agent connection's own project: unset means it follows the person's current one. */
export interface AgentWorkingProject {
    path?: string;
}

/**
 * MessageHandler - Type definition for message handler functions
 *
 * All handlers follow this signature:
 * - Take context and optional payload
 * - Return Promise with success status and optional data/error
 */
export type MessageHandler<P = unknown, R = HandlerResponse> = (
    context: HandlerContext,
    payload?: P
) => Promise<R>;

/**
 * HandlerResponse - Standard handler response
 */
export interface HandlerResponse {
    success: boolean;
    data?: unknown;
    error?: string;
    message?: string;
    /**
     * For agents only (PL-124): raw text and words meant only for an agent ("Call again with
     * changes:\"drop\""). No webview reads it off this type
     * (`tests/sop/agent-detail-off-screen.test.ts`; a webview typing an answer inline is not
     * covered), and an agent's failure warning shows `error` only (`agentOutcome.ts`).
     */
    detail?: string;
    [key: string]: unknown;
}

/**
 * AnyMessageHandler - Permissive type for handler functions
 *
 * Allows handlers with specific payload types to be used in handler maps.
 * The payload is typed as `any` to allow specific handler implementations.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyMessageHandler = (context: HandlerContext, payload?: any) => Promise<any>;

/**
 * HandlerMap - Simple object literal mapping message types to handlers
 *
 * Replaces class-based handler registries with plain objects.
 * Provides the same functionality with less ceremony.
 *
 * Uses AnyMessageHandler to allow handlers with specific payload types.
 *
 * Usage:
 * ```typescript
 * export const myHandlers: HandlerMap = {
 *   'action-a': handleActionA,
 *   'action-b': handleActionB,
 * };
 * ```
 */
export type HandlerMap = Record<string, AnyMessageHandler>;

/**
 * Helper function to create typed handler maps
 * Provides compile-time validation without runtime overhead
 *
 * Usage:
 * ```typescript
 * export const myHandlers = defineHandlers({
 *   'action-a': handleActionA,
 *   'action-b': handleActionB,
 * });
 * ```
 */
export function defineHandlers<T extends HandlerMap>(handlers: T): T {
    return handlers;
}
