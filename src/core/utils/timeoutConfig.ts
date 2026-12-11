/**
 * Centralized Timeout Configuration - Simplified
 *
 * PHILOSOPHY: Use semantic categories instead of operation-specific names.
 * Most operations fit into a small set of timeout buckets.
 *
 * USAGE:
 * - QUICK: Fast checks, config reads, shell commands (<5s)
 * - NORMAL: Standard API calls, data fetching (<30s)
 * - LONG: Installations, builds, complex operations (<3min)
 * - VERY_LONG: Large downloads, full npm installs (<5min)
 * - EXTENDED: Data ingestion, complete workflows (<10min)
 *
 * SUB-OBJECTS:
 * - UI: CSS-coupled timing (animations, transitions, notifications)
 * - POLL: Polling/retry algorithm inputs
 * - AUTH: Browser authentication flows
 *
 * OVERRIDE: Pass explicit timeout when operation truly differs:
 *   await execute('aio', args, { timeout: 60000 }); // 60s for specific flow
 *
 * @example
 * // Preferred: Use semantic categories
 * import { TIMEOUTS } from '@/core/utils/timeoutConfig';
 * await execute(cmd, { timeout: TIMEOUTS.NORMAL });
 *
 * // For UI timing
 * setTimeout(callback, TIMEOUTS.UI.ANIMATION);
 *
 * // For polling
 * const initialDelay = TIMEOUTS.POLL.INITIAL;
 */

export const TIMEOUTS = {
    // =========================================================================
    // Core Operation Categories (5 semantic buckets)
    // =========================================================================

    /** Fast operations: config reads, shell checks, quick validations (5 seconds) */
    QUICK: 5000,

    /** Standard operations: API calls, data loading, list fetching (30 seconds) */
    NORMAL: 30000,

    /** Complex operations: mesh deployment, installations, builds (3 minutes) */
    LONG: 180000,

    /** Large operations: npm installs, component downloads (5 minutes) */
    VERY_LONG: 300000,

    /** Extended operations: data ingestion, full workflows (10 minutes) */
    EXTENDED: 600000,

    // =========================================================================
    // UI Timing Sub-Object (CSS-coupled, must stay granular)
    // =========================================================================

    UI: {
        /** Scroll/fade animations (matches CSS transition duration) */
        ANIMATION: 150,

        /** State settling before DOM operations */
        UPDATE_DELAY: 100,

        /** Step transitions (matches Spectrum component animations) */
        TRANSITION: 300,

        /** User-visible notification duration */
        NOTIFICATION: 2000,

        /** Minimum loading indicator display (prevents flash-of-content) */
        MIN_LOADING: 1500,

        /**
         * How long Chrome usually takes to show a private window after `open` returns. `open`
         * answers once Chrome is launched, two or three seconds before its window shows, and
         * macOS reports no "window is up" without asking the SC to let the extension control
         * Chrome. A private-window open waits this long so whatever shows it working (a
         * button's spinner, the "Opening a private browser" notification) lasts until the
         * window is likely there (owner, 2026-10-31). An estimate, not a signal.
         */
        BROWSER_START: 3000,

        /** Fallback timeout for MutationObserver-based focus management */
        FOCUS_FALLBACK: 1000,

        /**
         * How long the GitHub app dialog shows "installed" before moving on to the
         * next step (owner, 2026-09-20: at 3s it "sits too long"). Result windows
         * no longer close themselves: every one waits for Close (owner, 2026-11-17,
         * walk F195).
         */
        RESULT_GLANCE: 1500,

        /**
         * How long the projects list waits after a project file changes before it
         * reloads. Creation writes the file several times in a burst; one reload
         * after the burst is enough.
         */
        PROJECT_LIST_SETTLE: 500,
    },

    // =========================================================================
    // Polling/Retry Sub-Object (algorithm inputs, need specific values)
    // =========================================================================

    POLL: {
        /** Initial delay before first poll */
        INITIAL: 500,

        /** Maximum backoff delay for exponential retry */
        MAX: 5000,

        /** Standard polling interval */
        INTERVAL: 1000,

        /** Tight polling for process exit detection */
        PROCESS_CHECK: 100,
    },

    // =========================================================================
    // Auth Sub-Object (browser interaction timeouts)
    // =========================================================================

    AUTH: {
        /** Browser-based authentication flow (1 minute) */
        BROWSER: 60000,

        /**
         * A person signing in to Adobe in their browser (5 minutes). One minute was
         * the limit until 2026-10-23, and it ran out while the SC was still looking
         * for a browser window that had never opened.
         */
        SIGN_IN: 300000,

        /** Full OAuth flow with callback (2 minutes) */
        OAUTH: 120000,

        /**
         * The least life a token must have left for the Adobe CLI to use it (10 minutes). Under
         * that, aio-lib-ims `getTokenIfValid` (token-helper.js) treats the token as absent and
         * any `aio` command signs in through the browser without asking. The extension calls a
         * token valid only above this margin, so its own Sign In prompt asks first (2026-11-16).
         */
        CLI_MIN_TOKEN_LIFE: 600000,
    },

    // =========================================================================
    // Operation-Specific Constants (for precise timing requirements)
    // =========================================================================

    /** Minimum timeout for any command (validation threshold) */
    MIN_COMMAND_TIMEOUT: 1000,

    /** Token validation cache TTL (5 minutes) - see CACHE_TTL */
    TOKEN_VALIDATION_TTL: 300000,

    /** Token validation command timeout — `aio config get ims.contexts.cli.access_token --json`
     *  (10 seconds). Higher than QUICK (5s) because the Adobe CLI's config-load path can be slow
     *  on degraded networks / low-power systems; the 3-attempt retry loop with exponential
     *  backoff already bounds worst-case to ~33s, which is acceptable for an auth flow that
     *  routinely has 30+ second browser round-trips. Field cases on v1.0.0-beta.113 hit the
     *  prior 5s budget repeatedly and looped through unnecessary re-logins. */
    TOKEN_VALIDATION: 10000,

    /** Per-call deadline for an Adobe Console SDK entity fetch (orgs/projects/workspaces)
     *  before falling back to the CLI (10 seconds). The SDK-first strategy is justified only
     *  by "faster than the CLI, or fail fast"; without a deadline a stalled Adobe endpoint
     *  (observed: the org-list gateway timing out ~60s) makes the "fast path" far slower than
     *  the ~3s CLI fallback. Healthy SDK fetches return in ~0.5–2.5s, so 10s is ~4x headroom
     *  with no false bailouts, while capping worst case at ~10s + CLI instead of ~60s. */
    SDK_ENTITY_FETCH: 10000,

    /** Per-call deadline for the ORG SERVICES catalog (`getServicesForOrg`).
     *  Deliberately far above SDK_ENTITY_FETCH: that budget is sized for the small
     *  entity reads ("healthy fetches return in ~0.5–2.5s"), while this pulls the
     *  org's entire entitled-services catalog (~90 rows) and was observed
     *  exceeding 10s on a real org. Bounding it at 10s turned a slow SUCCESS into
     *  a fast failure — worse for the user than the unbounded call it replaced.
     *  Generous enough that a slow-but-working endpoint still lands, while still
     *  capping a genuine hang (the picker surfaces failures with a Retry).
     *  Raised 60s → 150s on 2026-09-19: the call measured 43s, 52s, 63s, 92s and
     *  131s across 2026-08-27 to 09-19, and at 60s it failed a Bodea move whose
     *  new credential had to take the full subscribe path. */
    ORG_SERVICES_FETCH: 150000,

    /** Deadline for the READ that asks whether a credential already holds every
     *  API needed (`apiSubscriber.ts`, the shortcut past the full subscribe).
     *  Short on purpose, and for the opposite reason to ORG_SERVICES_FETCH: this
     *  call's only job is to SAVE time, so a slow answer is worth nothing. Three
     *  of four Bodea deploys on 2026-09-19 had it 504 ("upstream request
     *  timeout") after ~60s, and each paid that minute before taking the full
     *  path anyway — the one that answered finished the whole step in 11.7s.
     *  Giving up at 10s turns the bad case into 10s plus the full path, which is
     *  always correct, only slower. */
    CREDENTIAL_PROBE: 10000,

    /** Pause between the tries of one org-services request (3 tries — see
     *  `ORG_SERVICES_ATTEMPTS` in `adobeOrgServices.ts`). Adobe's own error
     *  template for this endpoint says retry (ERR_MSG_RETRY_ON_INTERNAL_ERROR);
     *  2026-08-28 measured sub-second 500s a raw retry got past, and 2026-09-21
     *  a 60s gateway 504 that the next try got past in 31s. The tries run inside
     *  the shared request, so the Manage APIs spinner waits through them rather
     *  than showing an error while a retry it cannot see carries on. */
    ORG_SERVICES_RETRY_DELAY: 2000,

    /** Between looks at a project's workspaces after a delete answered an error.
     *  Adobe's gateway gives up at 60s while the delete carries on: on 2026-09-21
     *  a look 7s after a 504 still listed the workspace, and it was gone soon after. */
    WORKSPACE_DELETE_RECHECK: 15000,

    /** Between rounds of asking a new mesh which address it answers on — the edge
     *  can take a few seconds to know a mesh Adobe already calls deployed. */
    MESH_ENDPOINT_PROBE_INTERVAL: 5000,

    /** Initial wait before first mesh verification poll (20 seconds) */
    MESH_VERIFY_INITIAL_WAIT: 20000,

    /** Interval between mesh verification polls (10 seconds) */
    MESH_VERIFY_POLL_INTERVAL: 10000,

    /** Prerequisites check timeout - reduced for faster failure (10 seconds) */
    PREREQUISITE_CHECK: 10000,

    /** Per-server MCP introspection budget — connect + paginate tools/list (15 seconds) */
    MCP_INSPECT: 15000,

    /** Extract archives timeout (30 seconds) */
    UPDATE_EXTRACT: 30000,

    /** Update message delay (2 seconds) */
    UPDATE_MESSAGE_DELAY: 2000,

    /** Demo stop wait time (2 seconds) */
    DEMO_STOP_WAIT: 2000,

    /**
     * Between a code file published again and the next look at the CDN (10 seconds):
     * how long AEM's copy of a repository takes to catch up with a push.
     */
    CODE_SERVED_RECHECK: 10000,

    /** Demo status update delay (1 second) */
    DEMO_STATUS_UPDATE_DELAY: 1000,

    /** Webview transition tracking (3 seconds) */
    WEBVIEW_TRANSITION: 3000,

    /** Webview auto-close after project creation (2 minutes) */
    WEBVIEW_AUTO_CLOSE: 120000,

    /** Dashboard open delay (500ms) */
    DASHBOARD_OPEN_DELAY: 500,

    /** Webview initialization delay (50ms) */
    WEBVIEW_INIT_DELAY: 50,

    /** First progress message update timing (1 second) */
    PROGRESS_MESSAGE_DELAY: 1000,

    /** Second progress message update timing (2 seconds) */
    PROGRESS_MESSAGE_DELAY_LONG: 2000,

    /** Status bar success message duration (5 seconds) */
    STATUS_BAR_SUCCESS: 5000,

    /** Status bar info message duration (3 seconds) */
    STATUS_BAR_INFO: 3000,

    /** Status bar polling interval (5 seconds) */
    STATUS_BAR_UPDATE_INTERVAL: 5000,

    /** Auto-update check interval (4 hours) */
    AUTO_UPDATE_CHECK_INTERVAL: 4 * 60 * 60 * 1000,

    /**
     * How long a Helix status job (the listing of a site's published paths, EDS-26) may
     * run before the listing is given up as failed: 2 minutes. Polled every
     * `POLL.INTERVAL`.
     */
    HELIX_STATUS_JOB_MAX: 2 * 60 * 1000,

    /**
     * How often a Commerce bulk write's status is read while its operations are open
     * (AB-74): every 3 seconds. 43 product saves completed in 15 s on the sandbox.
     */
    COMMERCE_BULK_POLL_INTERVAL: 3000,

    /**
     * How long a Commerce bulk write is followed before the follow stops and says how many
     * operations are still open: 10 minutes. A single product save took up to 120 s on ACCS.
     */
    COMMERCE_BULK_MAX: 10 * 60 * 1000,

    /**
     * How often a datapack job's record is read while an agent's call waits on it (owner,
     * 2026-11-05: the wait replaces blind polling), and the longest such a wait may be: 45 s.
     * The MCP client library's default limit on one call is 60 s (`DEFAULT_REQUEST_TIMEOUT_MSEC`),
     * so a 60 s wait timed out in a client on the default, measured live 2026-11-06.
     */
    /**
     * The pause between tries at Demo Builder's datapack store list (owner, 2026-11-17, walk F215):
     * a one-off 5xx answered normally a moment later, so three tries a second apart hide it.
     */
    DATAPACK_STORE_RETRY: 1000,

    /**
     * The longest the dashboard's Datapacks tile waits, the first time, for the library read that
     * remembers a pack's newest save (walk F218): its name must show at once (F69), so a slow library
     * costs the dot until the next draw, never the line.
     */
    DATAPACK_LINE_NEWEST_WAIT: 3000,

    DATAPACK_JOB_WAIT_POLL: 2000,
    DATAPACK_JOB_WAIT_MAX: 45 * 1000,

    /**
     * How long the Import window waits for its comparison of the store with a pack the project has
     * (owner, 2026-11-08): 5 minutes. Measured 58 s for Luma's 12 data types on a live store; the
     * webview's default of 30 s gave up on every one.
     */
    DATAPACK_IMPORT_COMPARE: 5 * 60 * 1000,

    /**
     * How long the Import window waits for a start or a removal that saves the SC's changes first
     * (walk F105, 2026-11-09): 10 minutes. The save runs before the request answers and took 1 min 28 s
     * for Luma on a live store (3 min 17 s before walk F90's fixes); the webview's default of 30 s gave
     * up on it and said "Couldn't Start the Import" over an import that then ran.
     */
    DATAPACK_SAVE_THEN_WRITE: 10 * 60 * 1000,

    /**
     * How long Undo Last Save waits for its job to be accepted (Phase 2, 2026-11-12): 2 minutes. The
     * handler reads the datapack's saves, the install record and the earlier save's data types, and
     * checks the import, before it answers; nothing is saved first. A first estimate, not measured.
     */
    DATAPACK_UNDO_START: 2 * 60 * 1000,

    /**
     * How long Restore waits for its check, and its job to be accepted (Phase 3/5, 2026-11-12): 5
     * minutes, as `DATAPACK_IMPORT_COMPARE`. The check is that same comparison of the store with the
     * pack installed (58 s for Luma on a live store), then the start; nothing is saved first.
     */
    DATAPACK_RESTORE_START: 5 * 60 * 1000,

    /** Startup update check delay (10 seconds) */
    STARTUP_UPDATE_CHECK_DELAY: 10000,

    /** Programmatic write cleanup timeout (5 seconds) */
    PROGRAMMATIC_WRITE_CLEANUP: 5000,

    /** Project open transition delay (1.5 seconds) */
    PROJECT_OPEN_TRANSITION: 1500,

    /** Graceful shutdown timeout (5 seconds) */
    PROCESS_GRACEFUL_SHUTDOWN: 5000,

    /** File delete retry base delay (100ms) */
    FILE_DELETE_RETRY_BASE: 100,

    /** File handle release wait (500ms) */
    FILE_HANDLE_RELEASE: 500,

    /** File watch timeout (10 seconds) */
    FILE_WATCH_TIMEOUT: 10000,

    /** File watch initial delay (100ms) */
    FILE_WATCH_INITIAL: 100,

    /** File watch max delay (1 second) */
    FILE_WATCH_MAX: 1000,

    /** Project state persist delay (500ms) */
    PROJECT_STATE_PERSIST_DELAY: 500,

    /** Retry initial delay (1 second) */
    RETRY_INITIAL_DELAY: 1000,

    /** Retry max delay (5 seconds) */
    RETRY_MAX_DELAY: 5000,

    /** File retry initial delay (200ms) */
    FILE_RETRY_INITIAL: 200,

    /** File retry max delay (1 second) */
    FILE_RETRY_MAX: 1000,

    /** Progress update interval (1 second) */
    PROGRESS_UPDATE_INTERVAL: 1000,

    /** Token retry base delay (500ms) */
    TOKEN_RETRY_BASE: 500,

    /** Webview retry delay (1 second) */
    WEBVIEW_RETRY_DELAY: 1000,

    /** EDS code sync poll interval (5 seconds) */
    EDS_CODE_SYNC_POLL: 5000,

    /** How long a setup run waits for the AEM Code Sync GitHub App once it has shown the
     * install dialog (30 minutes). The run polls at EDS_CODE_SYNC_POLL and resumes where it
     * paused (EDS-20, 2026-09-25); this is the point at which it stops waiting and says so. */
    EDS_CODE_SYNC_INSTALL_WAIT: 30 * 60 * 1000,

    /** Delay before retrying Configuration Service registration on new repos (30 seconds).
     * Used as the base delay; retryRegistrationAfterDelay multiplies it to 30/45/60s for backoff.
     * AEM Code Sync GitHub App admin role typically propagates within 30–90 seconds.
     * Ref: https://www.aem.live/docs/config-service-setup */
    CONFIG_SERVICE_RETRY_DELAY: 30000,

    /** Wait before the one retry of a failed site write (a create's or a reset's site
     * configuration, or any config.json publish) before leaving it as a Finish Setup step
     * (5 seconds). Long enough for a passing service error to clear, short enough to sit
     * unnoticed inside the run the SC already started. */
    SITE_WRITE_RETRY_DELAY: 5000,

    /** Rate limit window (1 second) */
    RATE_LIMIT_WINDOW: 1000,

    /** Elapsed time threshold for progress display (30 seconds) */
    ELAPSED_TIME_THRESHOLD: 30000,

    /** Default step duration estimate (10 seconds) */
    DEFAULT_STEP_DURATION: 10000,

    /** Slow command warning threshold (3 seconds) */
    SLOW_COMMAND_THRESHOLD: 3000,

    /**
     * Slow-command threshold for `aio` (12 seconds).
     *
     * The aio CLI has a floor no caller can avoid: `aio --version` — no network,
     * no work — costs ~1.7s of startup (measured darwin 2026-08-08; `node
     * --version` is 52ms). Real commands run 1.9-2.3s warm and ~3.9s cold. The
     * generic 3s bar therefore sits INSIDE aio's normal range, and warned about
     * healthy operations in the user-facing Logs channel.
     *
     * 12s is ~3x the observed cold worst case: comfortably quiet for aio being
     * itself, still loud for an aio command that has actually wedged.
     */
    SLOW_COMMAND_THRESHOLD_AIO: 12000,

    /** Short operation estimated duration (500ms) */
    PROGRESS_ESTIMATED_DEFAULT_SHORT: 500,

    /** Minimum duration cap for immediate operations (1 second) */
    PROGRESS_MIN_DURATION_CAP: 1000,

    /** Complete project creation workflow (30 minutes) */
    PROJECT_CREATION_OVERALL: 30 * 60 * 1000,

    /**
     * After a stop or the 30-minute limit, how long creation waits for the step that was
     * running to end before it cleans up anyway (5 minutes). Cleanup waits so it sees what
     * that step made; the bound is for a step that never ends. The longest single steps
     * (a mesh deploy, 3 minutes by `MESH_DEPLOY_TOTAL`; a datapack install, a few minutes)
     * fit inside it.
     */
    PROJECT_CREATION_STOP_GRACE: 5 * 60 * 1000,

    /** State settling before DOM operations (100ms) */
    UI_UPDATE_DELAY: 100,

    /** Step transitions in wizard (300ms) */
    STEP_TRANSITION: 300,

    /** Step content focus timing (150ms) */
    STEP_CONTENT_FOCUS: 150,

    /** Mesh deployment total timeout (3 minutes) */
    MESH_DEPLOY_TOTAL: 180000,

    /** Adobe Console project teardown request window (15 minutes).
     *  The `delete-adobe-project` webview request spans the ENTIRE flow, so the
     *  budget must cover:
     *  - user think-time on the native confirm modal (minutes; user-paced),
     *  - worst-case subscribe-on-403 recovery: 2 × LONG = 6 min (the spike saw
     *    the subscribe call hang >2 min once before succeeding on retry),
     *  - propagation retries: 2s + 5s + 10s = 17s, potentially per workspace,
     *  - per-entity registration/provider deletes + the project delete itself.
     *  VERY_LONG (5 min) was observed too tight: the webview showed a timeout
     *  error while the teardown kept running extension-side. */
    PROJECT_TEARDOWN: 900_000,
    /** Applying the ticked rows in the Updates modal (PL-80): every project's updates in
     *  one run, several integration pairs among them, each a deploy of minutes. The
     *  progress modal follows the run regardless; this is how long the screen waits for
     *  the report at the end. */
    UPDATES_APPLY: 1_800_000,
} as const;

/**
 * Cache TTL (Time To Live) configurations - Simplified
 *
 * Use semantic categories instead of per-cache names.
 *
 * @example
 * cache.set(key, value, { ttl: CACHE_TTL.MEDIUM });
 */
export const CACHE_TTL = {
    // =========================================================================
    // Semantic Categories (3 buckets)
    // =========================================================================

    /** Short-lived cache: frequently changing data (1 minute) */
    SHORT: 60000,

    /** Medium-lived cache: auth status, validation results (5 minutes) */
    MEDIUM: 300000,

    /** Long-lived cache: rarely changing data (1 hour) */
    LONG: 3600000,

    /**
     * Org entitled-services catalog (`getServicesForOrg`) — refreshed after 30 minutes.
     * Not an expiry: past this age the cached list is still returned at once, and a
     * background refresh replaces it (`AdobeOrgServices.getServicesForOrg`). Only the
     * session's first ask waits on Adobe.
     */
    ORG_SERVICES: 30 * 60 * 1000,
} as const;

/**
 * How long a command may take before it is worth telling anyone about.
 *
 * One definition, because "is this slow?" is a DECISION and three call sites
 * holding their own copy is how they drift apart. `aio` gets its own budget:
 * it carries a startup floor no caller can avoid, so the generic bar flags
 * healthy work (see SLOW_COMMAND_THRESHOLD_AIO).
 *
 * @param command - the command line that ran
 * @returns the threshold in ms
 */
export function slowCommandThreshold(command: string): number {
    return command.trimStart().startsWith('aio ')
        ? TIMEOUTS.SLOW_COMMAND_THRESHOLD_AIO
        : TIMEOUTS.SLOW_COMMAND_THRESHOLD;
}
