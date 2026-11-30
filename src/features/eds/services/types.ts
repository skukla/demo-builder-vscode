import { plain, PlainError, type PlainText } from '@/core/utils/plainText';
import type { StorefrontLineage } from '@/types/projectFile';
import type { GitHubUser } from '@/types/webviewPayloads';
/**
 * GitHub Service Types
 *
 * TypeScript interfaces for GitHub OAuth, token management,
 * repository operations, and file operations.
 */

/**
 * GitHub OAuth token with metadata
 */
export interface GitHubToken {
    /** The access token string */
    token: string;
    /** Token type (usually 'bearer') */
    tokenType: string;
    /** Granted OAuth scopes */
    scopes: string[];
}

/**
 * Result of token validation
 */
export interface GitHubTokenValidation {
    /** Whether the token is valid */
    valid: boolean;
    /** Authenticated user info (if valid) */
    user?: GitHubUser;
    /**
     * Why it is not valid: there was no token to check, or GitHub rejected the
     * one there is. A reader that must not change anything (get_auth_status)
     * needs the difference to say what the SC should do. Absent when the check
     * itself failed (a 500, a dropped connection), which says nothing about the
     * credential.
     */
    reason?: 'no-token' | 'rejected';
}

// GitHubUser moved to @/types/webviewPayloads — ONE declaration shared with
// the github-auth-status/-complete pushes. Re-exported here for the services.
export type { GitHubUser } from '@/types/webviewPayloads';

/**
 * GitHub repository information
 */
export interface GitHubRepo {
    /** Repository ID */
    id: number;
    /** Repository name (without owner) */
    name: string;
    /** Full repository name (owner/repo) */
    fullName: string;
    /** GitHub web URL */
    htmlUrl: string;
    /** Git clone URL */
    cloneUrl: string;
    /** Default branch name */
    defaultBranch: string;
    /** GitHub's template flag (`is_template`). */
    isTemplate?: boolean;
    /** Repository description (optional, for listing) */
    description?: string | null;
    /** Last updated timestamp (optional, for listing) */
    updatedAt?: string;
    /** Whether repository is private (optional, for listing) */
    isPrivate?: boolean;
    /** GitHub's `template_repository`: the template this repository was generated from (EDS-13f). */
    templateRepository?: StorefrontLineage['templateRepository'];
    /** GitHub's `parent`: the repository this one is a fork of (EDS-13f). */
    forkParent?: StorefrontLineage['forkParent'];
}

/**
 * GitHub file content (from contents API)
 */
export interface GitHubFileContent {
    /** Decoded file content */
    content: string;
    /** SHA of the file (for updates) */
    sha: string;
    /** File path in repository */
    path: string;
    /** Content encoding (usually 'base64') */
    encoding: string;
}

/**
 * Result of file create/update operation
 */
export interface GitHubFileResult {
    /** SHA of the created/updated file */
    sha: string;
    /** SHA of the commit */
    commitSha: string;
}

/**
 * Entry in a GitHub repository tree (file or directory)
 */
export interface GitHubTreeEntry {
    /** File/directory path relative to repo root */
    path: string;
    /** Entry type: 'blob' for files, 'tree' for directories */
    type: 'blob' | 'tree';
    /** SHA of the blob/tree */
    sha: string;
    /** File size in bytes (only for blobs) */
    size?: number;
}

/**
 * Input entry for creating a Git tree via the API.
 *
 * Provide either `sha` (reference an existing blob) or `content`
 * (create a new blob inline). Used by createTree, installBlockCollections,
 * and installInspectorTagging.
 */
export interface GitHubTreeInput {
    /** File path relative to repo root */
    path: string;
    /** Unix file mode */
    mode: '100644' | '100755' | '040000' | '160000' | '120000';
    /** Object type */
    type: 'blob' | 'tree' | 'commit';
    /**
     * Existing blob SHA (mutually exclusive with content). `null` DELETES the
     * path from the tree: that is how GitHub's create-tree call removes a file.
     */
    sha?: string | null;
    /** Inline content for a new blob (mutually exclusive with sha) */
    content?: string;
}

/**
 * OAuth callback parameters
 */
export interface OAuthCallbackParams {
    /** Authorization code from GitHub */
    code: string;
    /** State parameter for CSRF protection */
    state: string;
}

/**
 * OAuth scopes for GitHub operations via VS Code authentication
 *
 * - repo: Full control of private repositories (create, clone, push)
 * - user: Access user profile info
 * - read:org: Read org membership
 * - delete_repo: Delete repositories (required for repurpose/overwrite flow)
 * - workflow: Update GitHub Actions workflow files (required for template reset)
 */
export const GITHUB_SCOPES = ['repo', 'user', 'read:org', 'delete_repo', 'workflow'] as const;

/** One email on the signed-in GitHub account, as `GET /user/emails` answers it. */
export interface GitHubAccountEmail {
    email: string;
    primary: boolean;
    verified: boolean;
}

/**
 * GitHub API error with status
 */
export interface GitHubApiError extends Error {
    status?: number;
    headers?: Record<string, string>;
}

// ==========================================================
// DA.live Service Types
// ==========================================================

/**
 * DA.live directory entry
 */
export interface DaLiveEntry {
    /** Entry name (filename WITHOUT extension) */
    name: string;
    /** Full path within the site (WITH extension for files) */
    path: string;
    /** File extension (only present for files, not folders) */
    ext?: string;
    /** Last modified timestamp in milliseconds (only for files) */
    lastModified?: number;
}

/**
 * Content source configuration for copying content between DA.live sites
 */
export interface DaLiveContentSource {
    /** Source organization name */
    org: string;
    /** Source site name */
    site: string;
    /** URL of the content index to copy from (`contentIndexUrl` builds it) */
    indexUrl: string;
    /** Optional URL to fetch media index (media-index.json) */
    mediaIndexUrl?: string;
}

/**
 * Result of creating/updating source content
 */
export interface DaLiveSourceResult {
    /** Whether operation succeeded */
    success: boolean;
    /** Path of the created/updated content */
    path: string;
    /** Error message if operation failed */
    error?: string;
}

/**
 * Result of content copy operation
 */
export interface DaLiveCopyResult {
    /** Whether all files copied successfully */
    success: boolean;
    /** List of successfully copied file paths */
    copiedFiles: string[];
    /** List of files that failed to copy */
    failedFiles: { path: string; error: string }[];
    /** Total number of files processed */
    totalFiles: number;
}

/**
 * What a whole-site content copy returns: the files, plus the sheets among them.
 */
export interface DaLiveSiteContentCopyResult extends DaLiveCopyResult {
    /**
     * The sheets the copy wrote, as the web paths to preview and publish
     * (`/metadata.json`, `/placeholders/cart.json`). The whole-site publish skips
     * sheets, so whoever publishes after this copy publishes these by path.
     */
    sheetPaths: string[];
    /**
     * The paths the storefront's own code loads that the source has, as a browser
     * asks for them (`/cart`, `/placeholders/cart.json`). The copy took each one,
     * so the finished storefront should serve every one; whoever publishes can
     * check. Empty when the code was not read.
     */
    codePathsOnSource: string[];
}

/**
 * Organization access check result
 */
export interface DaLiveOrgAccess {
    /** Whether user has access to the organization */
    hasAccess: boolean;
    /** Reason for access result */
    reason?: string;
    /** Organization name checked */
    orgName: string;
}

/**
 * Progress callback for long-running operations
 */
export type DaLiveProgressCallback = (progress: {
    /** Current file being processed */
    currentFile?: string;
    /** Number of files processed */
    processed: number;
    /** Total number of files */
    total: number;
    /** Progress percentage (0-100) */
    percentage: number;
    /** Optional status message for initialization phases */
    message?: string;
}) => void;

/**
 * Base error class for DA.live operations
 */
export class DaLiveError extends PlainError {
    /**
     * @param said - the sentence an SC reads (PL-124 slice 2b)
     * @param raw - the raw text behind it, for the log
     */
    constructor(
        said: PlainText,
        public readonly code: string,
        public readonly statusCode?: number,
        raw?: string,
    ) {
        super(said, raw);
        this.name = 'DaLiveError';
    }
}

/**
 * Authentication error for DA.live operations
 */
export class DaLiveAuthError extends DaLiveError {
    /**
     * Masked admin addresses whose grants were lost by the same write that then
     * failed to authenticate.
     *
     * Carried on the ERROR because a throw is the only way out of that path, and
     * dropping them made the worst outcome — site config gone AND admin list gone
     * — the silent one, with the user told only that their session expired.
     */
    lostGrants?: string[];

    constructor(said: PlainText, raw?: string) {
        super(said, 'AUTH_ERROR', 401, raw);
        this.name = 'DaLiveAuthError';
    }
}

/**
 * Network error for DA.live operations
 */
export class DaLiveNetworkError extends DaLiveError {
    constructor(
        said: PlainText,
        public readonly retryAfter?: number,
        raw?: string,
    ) {
        super(said, 'NETWORK_ERROR', undefined, raw);
        this.name = 'DaLiveNetworkError';
    }
}

// ==========================================================
// EDS Project Service Types
// ==========================================================

/**
 * Setup phases for EDS project creation
 */
export type EdsSetupPhase =
    | 'repository'
    | 'github-clone'
    | 'storefront-code'
    | 'code-sync'
    | 'site-config'
    | 'content'
    | 'block-library'
    | 'publish'
    | 'tools-clone'
    | 'env-config'
    | 'complete';

/**
 * Sub-progress callback for individual phase operations
 * Used to report granular progress during long-running operations
 * like verification and polling.
 */
export type PhaseProgressCallback = (message: string) => void;

/** Pipeline progress callback — callers map operations to their own phase/step scheme */
export type EdsPipelineProgressCallback = (info: {
    operation: string;
    message: string;
    subMessage?: string;
    current?: number;
    total?: number;
    percentage?: number;
}) => void;

/**
 * Error class for EDS project operations
 */
export class EdsProjectError extends PlainError {
    constructor(
        said: PlainText,
        public readonly phase: EdsSetupPhase,
        public readonly cause?: Error,
    ) {
        super(said);
        this.name = 'EdsProjectError';
    }
}

/**
 * Error thrown when the AEM Code Sync GitHub app is not installed on a repository.
 *
 * This error contains the installation URL so the executor can pause and prompt
 * the user to install the app before retrying.
 */
export class GitHubAppNotInstalledError extends EdsProjectError {
    constructor(
        public readonly owner: string,
        public readonly repo: string,
        public readonly installUrl: string,
    ) {
        super(plain('GitHub App not installed. Code sync requires the AEM Code Sync app.'), 'code-sync');
        this.name = 'GitHubAppNotInstalledError';
    }
}

// ==========================================================
// Tool Manager Types
// ==========================================================

/**
 * ACO (Adobe Commerce Optimizer) configuration for tool .env file
 */
export interface ACOConfig {
    /** ACO API URL */
    apiUrl: string;
    /** ACO API Key for authentication */
    apiKey: string;
    /** ACO Tenant ID */
    tenantId: string;
    /** ACO Environment ID */
    environmentId: string;
}

/**
 * Result of tool script execution
 */
export interface ToolExecutionResult {
    /** Whether the execution succeeded (exit code 0) */
    success: boolean;
    /** Standard output from the command */
    stdout: string;
    /** Standard error output from the command */
    stderr: string;
    /** Error message if execution failed */
    error?: string;
    /** Execution duration in milliseconds */
    duration: number;
}

/**
 * Options for tool installation
 */
export interface ToolInstallOptions {
    /** Force reinstall even if tool exists (default: false) */
    forceReinstall?: boolean;
}

/**
 * Options for tool script execution
 */
export interface ToolExecutionOptions {
    /** Callback for streaming output */
    onOutput?: (data: string) => void;
    /** Execution timeout in milliseconds */
    timeout?: number;
    /** Whether to run in dry run mode (for cleanup operations) */
    dryRun?: boolean;
}

/**
 * Error class for Tool Manager operations
 */
export class ToolManagerError extends PlainError {
    constructor(
        said: PlainText,
        public readonly operation: 'clone' | 'install' | 'configure' | 'execute',
        public readonly cause?: Error,
        raw?: string,
    ) {
        super(said, raw);
        this.name = 'ToolManagerError';
    }
}

// ==========================================================
// EDS Error Formatting Types
// ==========================================================

/**
 * Structured error for EDS operations with user-friendly messaging
 *
 * Provides both technical details for debugging and user-friendly
 * messages for display in the UI.
 */
export interface EdsError {
    /** Error code for programmatic handling (e.g., 'REPO_EXISTS', 'RATE_LIMITED') */
    code: string;
    /** Technical error message for logging */
    message: string;
    /** User-friendly message suitable for display in UI (no technical jargon) */
    userMessage: string;
    /** Optional hint for how to recover from this error */
    recoveryHint?: string;
    /** Optional technical details for debugging */
    technicalDetails?: string;
}

/**
 * Error codes for GitHub operations
 */
export type GitHubErrorCode =
    | 'OAUTH_CANCELLED'
    | 'REPO_EXISTS'
    | 'AUTH_EXPIRED'
    | 'RATE_LIMITED'
    | 'NETWORK_ERROR'
    | 'UNKNOWN';

/**
 * Error codes for Helix operations
 */
export type HelixErrorCode =
    | 'SERVICE_UNAVAILABLE'
    | 'SYNC_TIMEOUT'
    | 'CONFIG_FAILED'
    | 'NETWORK_ERROR'
    | 'UNKNOWN';
