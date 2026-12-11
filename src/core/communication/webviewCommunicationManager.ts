import { randomUUID } from 'crypto';
import * as vscode from 'vscode';
import { getLogger } from '@/core/logging/debugLogger';
import { COULDNT_TELL, PlainError, plainFailure } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { sanitizeLinesForLogging } from '@/core/validation/SensitiveDataRedactor';
import { Message, PendingRequest } from '@/types/messages';

/**
 * Message Handler Function Type
 *
 * Handlers can return Promise or direct value.
 * Payload type is flexible to support all message types.
 */
type MessageHandlerFunction<P = unknown, R = unknown> = (payload: P) => Promise<R> | R;

/**
 * Communication manager configuration
 */
interface CommunicationConfig {
    handshakeTimeout?: number;
    messageTimeout?: number;
    maxRetries?: number;
    retryDelay?: number;
}

/**
 * Request timeout mappings from backend to frontend
 * Maps request types to their required timeout durations
 */
const REQUEST_TIMEOUTS: Record<string, number> = {
    // Authentication
    // Every screen's Sign In. Callers await it to know when the sign-in finished (the
    // API picker re-fetches on success; the dashboard re-reads status).
    authenticate: TIMEOUTS.AUTH.SIGN_IN + TIMEOUTS.AUTH.BROWSER, // the sign-in, then a minute to finish

    // Data loading (wizard UI)
    // 30s was NOT enough and timed out on work that would have finished: each of
    // these bounds the SDK attempt at SDK_ENTITY_FETCH (10s) and then falls back to
    // the `aio` CLI, so a slow Adobe endpoint spends the SDK budget BEFORE the
    // fallback even starts. Budget for the sum, not the fast path.
    'get-projects': TIMEOUTS.LONG, // 180s - SDK attempt + CLI fallback
    'get-workspaces': TIMEOUTS.LONG, // 180s - SDK attempt + CLI fallback
    'list-org-console-apis': TIMEOUTS.LONG, // 180s - full org services catalog (getServicesForOrg); same slow call the mesh subscribe path budgets for

    // Console APIs on a LIVE project (dashboard twins of the wizard messages
    // above). They hit the SAME getServicesForOrg / subscribe calls, so they need
    // the same budgets — without them the frontend's 30s default applied, and a
    // 35.2s catalog fetch reported "Request timeout: listConsoleApis" in the UI
    // while the extension logged a successful 96-service result (2026-07-31).
    listConsoleApis: TIMEOUTS.LONG, // 180s - same catalog fetch as list-org-console-apis

    // A demo setup check: the first one in a session reads the workspace credential (three
    // Adobe Console calls, ~12s, each with one retry — a retried read took the setup guide's
    // first check past the 30s default on 2026-10-01) before its Commerce reads.
    checkSetupSteps: TIMEOUTS.LONG, // 180s - credential read + up to three Commerce reads
    prepareSetupChecks: TIMEOUTS.LONG, // 180s - the same credential read, done ahead of a check
    // The project's Finish Setup check (PL-101): GitHub and the live site, or the store.
    checkFinishSetupSteps: TIMEOUTS.LONG, // 180s - a file read per step file, or a credential + store read
    repairSiteConfiguration: TIMEOUTS.EXTENDED, // 10min - repair command: 403 waits, republish
    // Add another ERP's store read: the same credential, then every product in the store.
    // On Tailspin it outran the 30s default and the dialog gave up while the read went on
    // (2026-10-18).
    getErpOwnershipOptions: TIMEOUTS.LONG, // 180s - credential + the whole product list

    addConsoleApis: TIMEOUTS.LONG, // 180s - catalog fetch + union subscribe PUT
    setConsoleApis: TIMEOUTS.LONG, // 180s - catalog fetch + reconcile subscribe PUT

    // A datapack removal's confirm reads the store's copy of everything the pack made, and a removal
    // told to save those changes first does that, writes a new version into the library, and only
    // then starts. Unbudgeted, the window gave up at 30s while the save went on and the removal
    // followed it, unseen.
    'get-datapack-removal-changes': TIMEOUTS.VERY_LONG, // 300s - reads every object the pack made
    'reset-datapack': TIMEOUTS.EXTENDED, // 600s - that read, then the library write, then the start

    // The prerequisites check runs a command per tool and Node version, and answers only at the end;
    // each row arrives on its own meanwhile.
    'check-prerequisites': TIMEOUTS.EXTENDED, // 10min - the whole check
    'continue-prerequisites': TIMEOUTS.EXTENDED, // 10min - the rest of the check after an install

    // Project/workspace selection (validate reachability + ack; no global aio mutation)
    'select-project': TIMEOUTS.NORMAL, // 30s - validate project reachable, then ack
    'select-workspace': TIMEOUTS.NORMAL, // 30s - validate workspace, then ack

    // API Mesh operations
    'check-api-mesh': TIMEOUTS.AUTH.BROWSER, // 60s - workspace download + mesh describe
    'update-api-mesh': TIMEOUTS.LONG, // 180s - update and deploy mesh
    'ensure-mesh-api-subscribed': TIMEOUTS.LONG, // 180s - subscribe required APIs (getCredentials + create + subscribe; multiple Adobe calls)

    // AEM Code Sync check. The fast path answers in about a second, but only
    // because the caller passed `skipTrigger`. "Check Again" does NOT, and when
    // Helix has never heard of the repo the handler TRIGGERS a real code sync
    // (`checkGitHubApp` → `triggerCodeSync`) and re-checks once. Unbudgeted, the
    // frontend hung up at 30s and showed "couldn't verify" while the sync ran on
    // for up to another 2.5 minutes and often succeeded — the 2026-07-31 failure
    // above, in a different message.
    'check-github-app': TIMEOUTS.LONG, // 180s - may trigger a code sync and re-check

    // Site access: waits for an admin role granted on GitHub — four checks over ~105s.
    waitForSiteAccess: TIMEOUTS.LONG, // 180s - polls the Configuration Service for the grant

    // An integration's Settings (AB-21): the save redeploys what uses the change,
    // up to two app deploys in a row (the ERP, then its integration).
    saveIntegrationSettings: TIMEOUTS.EXTENDED, // 600s - store, then up to two redeploys

    // The Updates modal (PL-80): the apply runs every ticked update, integration deploys
    // among them.
    applyUpdates: TIMEOUTS.UPDATES_APPLY, // 30min - the whole run, reported at its end
    // "Back to updates": Check for Updates again, every project and the extension.
    recheckUpdates: TIMEOUTS.LONG, // 180s - the whole check, then its notification

    // Adobe Console project teardown (modal think-time + registrations +
    // providers + project delete; see PROJECT_TEARDOWN's budget math)
    'delete-adobe-project': TIMEOUTS.PROJECT_TEARDOWN, // 900s

    // Shareable demos (2026-09-14). A zip import took 30.6s of host work on a
    // 3,475-file storefront AFTER its file picker, so the dialog reported a timeout
    // while the repository was created, and the retry met "name already exists".
    // The two that wait on a file dialog and move a whole storefront get the
    // extended budget; the rest wait on GitHub (a read of the published pages,
    // a description file write) or on a person (Remove's two confirmations).
    'import-storefront-zip': TIMEOUTS.EXTENDED, // 10min - picker + unpack + create + push
    exportDemoBundle: TIMEOUTS.EXTENDED, // 10min - save dialog + archive download
    'probe-shared-demo': TIMEOUTS.LONG, // 180s - repository reads + published-page index
    'forget-added-demo': TIMEOUTS.LONG, // 180s - two confirmations + optional repo delete
    getDemoPackagePreview: TIMEOUTS.LONG, // 180s - repository reads + published-page index
    saveDemoPackage: TIMEOUTS.LONG, // 180s - description file write + card
    removeDemoPackage: TIMEOUTS.LONG, // 180s - description file delete + card

    // "Clear demo data" (datapack-engine step 10): the check reads every product, customer and
    // order of the chosen websites and stores, a page of 100 at a time. Not measured live yet.
    'check-demo-data': TIMEOUTS.LONG, // 180s - store structure + products, customers, orders, returns
    'start-datapack-export': TIMEOUTS.EXTENDED, // 10min - answered inline; an ACO pack reads every product per store view
    // The pack's Admin step Check (datapack-engine step 12): the sign-in, the org check, the
    // project's Commerce credential, then the store's stores and one category. A Check pressed
    // live showed no answer while the extension went on to record one (2026-10-30, DI-5).
    'check-datapack-setup-step': TIMEOUTS.LONG, // 180s - credential read + two Commerce reads
};

/**
 * Manages robust bidirectional communication between extension and webview
 *
 * Features:
 * - Message queuing until both sides are ready
 * - Webview-initiated handshake protocol (VS Code Issue #125546)
 * - Request-response pattern with timeouts
 * - Automatic retry for failed messages
 * - State version tracking
 * - Comprehensive logging
 * - Backend-specified timeouts (single source of truth)
 *
 * Handshake Protocol (Reversed - Webview Initiates):
 * 1. Extension sets up message listener and waits passively
 * 2. Webview loads JavaScript bundle and sends `__webview_ready__`
 * 3. Extension receives ready signal and sends `__handshake_complete__`
 * 4. Both sides flush queued messages and begin normal communication
 *
 * This approach eliminates race conditions where the extension sends messages
 * before the webview JavaScript bundle has finished loading.
 */
/**
 * What this manager needs from the thing it talks to.
 *
 * It only ever touches `.webview` — to listen and to post. A `WebviewPanel`
 * (every editor surface) and a `WebviewView` (the sidebar) both satisfy
 * that, and they are otherwise unrelated VS Code types. Naming the shape rather
 * than one of the two is what lets ADR-017 §4's "one channel per bundle" cover
 * every bundle, the sidebar included.
 */
export type WebviewHost = Pick<vscode.WebviewPanel, 'webview'>;

export class WebviewCommunicationManager {
    private host: WebviewHost;
    private messageQueue: Message[] = [];
    private pendingRequests = new Map<string, PendingRequest>();
    private messageHandlers = new Map<string, MessageHandlerFunction>();
    // `handshakeComplete` is the only handshake flag anything reads. Two more —
    // `isWebviewReady` and `isExtensionReady` — were written here and at the two
    // points below and read by nothing in src or tests, under a comment saying
    // they were "read indirectly". They were not. Removed 2026-09-05.
    private handshakeComplete = false;
    private disposables: vscode.Disposable[] = [];
    private logger = getLogger();
    private config: Required<CommunicationConfig>;
    private isDisposed = false;

    constructor(host: WebviewHost, config: CommunicationConfig = {}) {
        this.host = host;
        this.config = {
            handshakeTimeout: config.handshakeTimeout || TIMEOUTS.QUICK,
            messageTimeout: config.messageTimeout || TIMEOUTS.NORMAL,
            maxRetries: config.maxRetries || 3,
            retryDelay: config.retryDelay || TIMEOUTS.WEBVIEW_RETRY_DELAY,
        };
    }

    /**
     * Initialize communication with handshake protocol
     */
    async initialize(): Promise<void> {
        // Set up message listener
        this.host.webview.onDidReceiveMessage(
            (message) => this.handleWebviewMessage(message),
            undefined,
            this.disposables,
        );

        // Wait for handshake to complete
        return new Promise((resolve, reject) => {
            const handshakeTimeout = setTimeout(() => {
                reject(new Error('Webview handshake timeout'));
            }, this.config.handshakeTimeout);

            // Set up handshake completion handler
            // Extension waits passively for webview ready signal (VS Code Issue #125546)
            this.once('__webview_ready__', () => {
                // Send handshake confirmation
                this.sendRawMessage({
                    id: randomUUID(),
                    type: '__handshake_complete__',
                    timestamp: Date.now(),
                });

                this.handshakeComplete = true;
                clearTimeout(handshakeTimeout);

                // Flush queued messages
                this.flushMessageQueue();

                resolve();
            });
        });
    }

    /**
     * Send a message to the webview (fire-and-forget)
     *
     * `payload` is `unknown` on purpose: the wire is postMessage, which takes
     * any structured-clonable value, and this manager never inspects payload
     * contents. Typing lives at each CHANNEL's declaration
     * (@/types/webviewPayloads, @/types/webviewRequests), enforced at the
     * sender and the handler — not here in the transport.
     */
    async sendMessage(type: string, payload?: unknown): Promise<void> {
        const message: Message = {
            id: randomUUID(),
            type,
            payload,
            timestamp: Date.now(),
        };

        if (!this.handshakeComplete) {
            this.logger.debug(`[WebviewComm] Queuing message: ${type}`);
            this.messageQueue.push(message);
            return;
        }

        await this.sendWithRetry(message);
    }

    /**
     * Send a request and wait for response
     *
     * `payload` is `unknown` for the same reason as {@link sendMessage}.
     */
    async request<T = unknown>(type: string, payload?: unknown): Promise<T> {
        const message: Message = {
            id: randomUUID(),
            type,
            payload,
            timestamp: Date.now(),
        };

        if (!this.handshakeComplete) {
            throw new Error('Cannot send request before handshake complete');
        }

        return new Promise((resolve, reject) => {
            // Set up timeout
            const timeout = setTimeout(() => {
                this.pendingRequests.delete(message.id);
                reject(new Error(`Request timeout: ${type}`));
            }, this.config.messageTimeout);

            // Track pending request
            this.pendingRequests.set(message.id, {
                resolve: resolve as (value: unknown | PromiseLike<unknown>) => void,
                reject,
                timeout,
                retryCount: 0,
                message,
            });

            // Send the request
            this.sendRawMessage(message);
        });
    }

    /**
     * Register a message handler
     */
    on<P = unknown, R = unknown>(type: string, handler: MessageHandlerFunction<P, R>): void {
        this.messageHandlers.set(type, handler as MessageHandlerFunction);
    }

    /**
     * Register a one-time message handler
     */
    once<P = unknown, R = unknown>(type: string, handler: MessageHandlerFunction<P, R>): void {
        const wrappedHandler: MessageHandlerFunction = (payload: unknown) => {
            this.messageHandlers.delete(type);
            return handler(payload as P);
        };
        this.messageHandlers.set(type, wrappedHandler);
    }

    /**
     * Register a streaming message handler (alias for on)
     *
     * Explicit naming to indicate handlers that return streaming responses.
     * Functionally identical to on() but semantically clearer for response handlers.
     */
    onStreaming<P = unknown, R = unknown>(
        type: string,
        handler: MessageHandlerFunction<P, R>,
    ): void {
        this.on(type, handler);
    }

    /**
     * Clean up resources
     */
    dispose(): void {
        // Mark as disposed to prevent further message sends
        this.isDisposed = true;

        // Clear all timeouts
        this.pendingRequests.forEach((request) => {
            clearTimeout(request.timeout);
        });
        this.pendingRequests.clear();

        // Dispose of event listeners
        this.disposables.forEach((d) => d.dispose());
        this.disposables = [];

        // Clear queues
        this.messageQueue = [];
        this.messageHandlers.clear();
    }

    /**
     * Handle incoming message from webview
     */
    private async handleWebviewMessage(message: Message): Promise<void> {
        // Handle special protocol messages
        if (message.type === '__webview_ready__') {
            const handler = this.messageHandlers.get('__webview_ready__');
            if (handler) {
                await handler(message.payload ?? {});
            }
            return;
        }

        if (message.type === '__acknowledge__') {
            // Message acknowledged, no action needed
            return;
        }

        // Handle response messages
        if (message.isResponse && message.responseToId) {
            const pending = this.pendingRequests.get(message.responseToId);
            if (pending) {
                clearTimeout(pending.timeout);
                this.pendingRequests.delete(message.responseToId);

                if (message.error) {
                    pending.reject(new PlainError(message.error));
                } else {
                    pending.resolve(message.payload);
                }
            }
            return;
        }

        // Handle regular messages
        const handler = this.messageHandlers.get(message.type);
        if (handler) {
            try {
                // Send timeout hint for requests that need extended timeouts
                // NOTE: Nesting depth intentional - timeout hint must not block handler execution
                if (message.id && message.expectsResponse) {
                    const requestTimeout = REQUEST_TIMEOUTS[message.type];
                    if (requestTimeout) {
                        // Fire-and-forget: Don't await to avoid blocking handler
                        this.sendRawMessage({
                            id: randomUUID(),
                            type: '__timeout_hint__',
                            payload: {
                                requestId: message.id,
                                timeout: requestTimeout,
                            },
                            timestamp: Date.now(),
                        }).catch((hintError) => {
                            // Timeout hint is non-critical, log and continue
                            this.logger.warn(
                                `[WebviewComm] Failed to send timeout hint (non-fatal): ${hintError}`,
                            );
                        });
                    }
                }

                // CRITICAL FIX (v1.5.0): Properly await async handler results
                // Previously, Promise objects were being sent to UI instead of resolved values
                // This caused "Error Loading Projects" despite successful backend operations
                const result = await handler(message.payload ?? {});

                // If the message has an ID, send a response
                if (message.id && message.expectsResponse) {
                    this.sendRawMessage({
                        id: randomUUID(),
                        type: '__response__',
                        payload: result,
                        timestamp: Date.now(),
                        isResponse: true,
                        responseToId: message.id,
                    });
                }
            } catch (error) {
                // A screen shows what a request rejects with: our own words, never the thrown ones,
                // which are logged here, every line of them (PL-124 step 6).
                const raw = error instanceof Error ? error.message : String(error);
                this.logger.error(`[WebviewComm] '${message.type}' failed: ${sanitizeLinesForLogging(raw)}`);
                if (message.id && message.expectsResponse) {
                    this.sendRawMessage({
                        id: randomUUID(),
                        type: '__response__',
                        payload: undefined,
                        timestamp: Date.now(),
                        isResponse: true,
                        responseToId: message.id,
                        error: plainFailure(error),
                    });
                }
            }
        } else {
            // NO HANDLER. Previously this fell through in silence, which is the single
            // mechanism behind an entire class of bug: the webview's request never
            // resolves and the user watches a spinner until it times out — with
            // nothing in the logs naming the cause. It shipped four times in one day
            // on the integrations panel alone (2026-07-31).
            //
            // Fail loudly instead. The request ends, and the log points at the real fault
            // (an unregistered type on THIS panel) in seconds, where a hang points nowhere.
            this.logger.error(
                `[WebviewComm] No handler registered for '${message.type}' on this panel. ` +
                    'The webview sent it but nothing answers it — register it in the ' +
                    "panel command's handler map.",
            );
            if (message.id && message.expectsResponse) {
                this.sendRawMessage({
                    id: randomUUID(),
                    type: '__response__',
                    payload: undefined,
                    timestamp: Date.now(),
                    isResponse: true,
                    responseToId: message.id,
                    error: COULDNT_TELL,
                });
            }
        }

        // Send acknowledgment for non-response messages
        if (!message.isResponse) {
            this.sendRawMessage({
                id: randomUUID(),
                type: '__acknowledge__',
                timestamp: Date.now(),
                responseToId: message.id,
            });
        }
    }

    /**
     * Send message with retry logic
     */
    private async sendWithRetry(message: Message, retryCount = 0): Promise<void> {
        try {
            await this.sendRawMessage(message);
        } catch (error) {
            if (retryCount < this.config.maxRetries) {
                this.logger.debug(
                    `[WebviewComm] Retrying message ${message.type} (attempt ${retryCount + 1})`,
                );

                await sleep(this.config.retryDelay);
                await this.sendWithRetry(message, retryCount + 1);
            } else {
                throw error;
            }
        }
    }

    /**
     * Send raw message to webview
     */
    private async sendRawMessage(message: Message): Promise<void> {
        // Silently ignore if disposed (prevents error spam during webview transitions)
        if (this.isDisposed) {
            return;
        }

        try {
            await this.host.webview.postMessage(message);
        } catch (error) {
            this.logger.error(`[WebviewComm] Failed to send message: ${error}`);
            throw error;
        }
    }

    /**
     * Flush queued messages after handshake
     */
    private flushMessageQueue(): void {
        if (this.messageQueue.length > 0) {
            this.logger.debug(`[WebviewComm] Flushing ${this.messageQueue.length} queued messages`);
        }

        const messages = [...this.messageQueue];
        this.messageQueue = [];

        messages.forEach((message) => {
            this.sendWithRetry(message);
        });
    }
}

/**
 * Factory function for creating communication manager
 *
 * CRITICAL: If initialization fails (e.g., handshake timeout), the manager is
 * disposed to prevent orphaned message listeners. Without this cleanup, subsequent
 * calls would create duplicate listeners, causing handlers to fire multiple times.
 */
export async function createWebviewCommunication(
    host: WebviewHost,
    config?: CommunicationConfig,
    register?: (manager: WebviewCommunicationManager) => void,
): Promise<WebviewCommunicationManager> {
    const manager = new WebviewCommunicationManager(host, config);
    // Handlers are registered BEFORE the handshake, never after awaiting it.
    // The webview's client queues its first messages until it sees
    // `__handshake_complete__` and then releases them at once, so a caller that
    // waits for this promise and registers afterwards can lose the first one —
    // for the sidebar that is `getContext`, and losing it leaves the panel on
    // its spinner with nothing in any log.
    register?.(manager);
    const logger = getLogger();
    try {
        await manager.initialize();
        return manager;
    } catch (error) {
        // Clean up to prevent orphaned listeners that would cause duplicate handler invocations
        logger.warn(
            '[WebviewComm] Initialization failed, disposing manager to prevent orphaned listeners',
        );
        manager.dispose();
        throw error;
    }
}
