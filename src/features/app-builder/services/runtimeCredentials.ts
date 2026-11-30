/**
 * Adobe I/O Runtime workspace utilities for `aio app deploy`.
 *
 * A workspace's Runtime namespace backs App Builder app deploys; this module owns
 * three uses of it, all reading the same `aio console workspace download` config:
 *   - {@link fetchRuntimeCredentials} — materialize `{ namespace, auth }` for a
 *     deploy's env injection (catalog app repos ship no `.env`, so credentials are
 *     fetched per-deploy from the targeted workspace);
 *   - {@link workspaceHasRuntime} — a name-only presence check (no auth handled);
 *   - {@link ensureWorkspaceRuntime} — provision the namespace when it is missing
 *     (create-if-absent + verify), so a selected/imported Runtime-less workspace is
 *     healed before any deploy rather than failing it.
 *
 * `withOrgContext` targets Console operations (AIO_CONSOLE_*), but `aio app deploy`
 * additionally needs RUNTIME credentials — without them the deploy dies with
 * "missing Adobe I/O Runtime namespace" (surfaced live on the first real shell-app
 * deploy, 2026-07-09). Env injection: execa extends process.env, so passing only
 * the two vars merges.
 *
 * SECRET HYGIENE: the downloaded JSON contains the namespace auth key. The file
 * lands in a 0700 temp dir, is deleted in `finally`, and the auth value is never
 * logged.
 */

import * as crypto from 'crypto';
import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { plain, PlainError, plainOf } from '@/core/utils/plainText';
import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';
import { parseJSON, toError } from '@/types/typeGuards';

/** Runtime credentials for one workspace namespace. */
export interface RuntimeCredentials {
    namespace: string;
    auth: string;
    /**
     * The workspace's OAuth server-to-server credential as the four
     * `IMS_OAUTH_S2S_*` values `aio app use` writes; absent when the workspace has
     * none. Carries a live client secret: per-invocation env only, never logged.
     */
    imsOAuthS2SEnv?: Record<string, string>;
}

/** One Runtime namespace entry as the workspace-download JSON reports it. */
interface RuntimeNamespace {
    name?: string;
    auth?: string;
}

/** Shown whenever the targeted workspace has no Runtime namespace (Runtime not enabled). */
const NO_RUNTIME_MESSAGE = plain(
    'The targeted workspace has no Adobe I/O Runtime namespace. Enable Runtime for the workspace in the Adobe Developer Console, then retry the deploy.',
);

/** Shown when auto-provisioning a Runtime namespace was attempted but did not take. */
const RUNTIME_PROVISION_FAILED_MESSAGE = plain(
    'Could not provision an Adobe I/O Runtime namespace for the workspace. Confirm your account has the Developer role, or enable Runtime for the workspace in the Adobe Developer Console, then retry.',
);

/** The workspace's settings did not come down from Adobe; the CLI's words are the raw message. */
export const WORKSPACE_CONFIG_NOT_DOWNLOADED = plain('Could not download the workspace configuration.');

/** How many times to re-check for the namespace after provisioning (it can lag). */
const RUNTIME_PROVISION_ATTEMPTS = 3;

/** One workspace credential as the download reports it (only what we read). */
interface WorkspaceCredential {
    integration_type?: string;
    oauth_server_to_server?: {
        client_id?: string;
        client_secrets?: string[];
        scopes?: string[];
        technical_account_id?: string;
        technical_account_email?: string;
    };
}

/**
 * A workspace's OAuth server-to-server credential, read whole. Carries a live client
 * secret: held in memory for the one call that needs it, never logged or written.
 */
export interface WorkspaceS2SCredential {
    clientId: string;
    clientSecret: string;
    orgId: string;
    scopes: string[];
    technicalAccountId?: string;
    technicalAccountEmail?: string;
}

/** Shape of the workspace-download JSON we consume (defensively partial). */
interface WorkspaceJson {
    project?: {
        org?: { ims_org_id?: string };
        workspace?: {
            name?: string;
            details?: {
                runtime?: {
                    namespaces?: Array<{ name?: string; auth?: string }>;
                };
                credentials?: WorkspaceCredential[];
            };
        };
    };
}

/**
 * The workspace's OAuth server-to-server credential: client_id, the FIRST client
 * secret, the project's IMS org id and the scopes, plus the technical account when the
 * download carries it. Undefined when any of the first three is missing.
 */
function s2sCredentialOf(config: WorkspaceJson | undefined): WorkspaceS2SCredential | undefined {
    const credential = config?.project?.workspace?.details?.credentials?.find(
        (c) => c.integration_type === 'oauth_server_to_server',
    )?.oauth_server_to_server;
    const orgId = config?.project?.org?.ims_org_id;
    if (!credential) return undefined;
    const clientId = credential.client_id;
    const clientSecret = credential.client_secrets?.[0];
    if (!clientId || !clientSecret || !orgId) return undefined;
    return {
        clientId,
        clientSecret,
        orgId,
        scopes: credential.scopes ?? [],
        ...(credential.technical_account_id ? { technicalAccountId: credential.technical_account_id } : {}),
        ...(credential.technical_account_email ? { technicalAccountEmail: credential.technical_account_email } : {}),
    };
}

/**
 * The workspace S2S credential as `IMS_OAUTH_S2S_*` env, mapped exactly as
 * `aio app use` maps it (aio-cli-plugin-app 14.8 `getOAuthS2SCredential` and
 * `importConsoleConfig`, read 2026-09-15): client_id, the FIRST client secret, the
 * project's IMS org id, and the scopes as a JSON string.
 */
function imsOAuthS2SEnvOf(config: WorkspaceJson | undefined): Record<string, string> | undefined {
    const credential = s2sCredentialOf(config);
    if (!credential) return undefined;
    return {
        IMS_OAUTH_S2S_CLIENT_ID: credential.clientId,
        IMS_OAUTH_S2S_CLIENT_SECRET: credential.clientSecret,
        IMS_OAUTH_S2S_ORG_ID: credential.orgId,
        IMS_OAUTH_S2S_SCOPES: JSON.stringify(credential.scopes),
    };
}

/**
 * Fetch the targeted workspace's Runtime namespace + auth.
 *
 * Callers run this inside `withOrgContext` (same contract as the deploy it
 * feeds) so the download hits the project's workspace, not the user's stale
 * global `aio console where` selection.
 *
 * @param commandManager - Executor for the aio CLI call.
 * @param logger - Logger (namespace is logged; auth never is).
 * @param nodeVersion - Node resolution for the aio call (same value the
 *   deploy uses).
 * @throws With an actionable message when the download fails or the workspace
 *   has no Runtime namespace (Runtime not enabled on the workspace).
 */
export async function fetchRuntimeCredentials(
    commandManager: CommandExecutor,
    logger: Logger,
    nodeVersion: string,
): Promise<RuntimeCredentials> {
    try {
        return credentialsIn(await downloadWorkspaceConfig(commandManager, nodeVersion), logger);
    } catch (error) {
        throw new PlainError(
            plainOf(error) ?? plain("Couldn't read the workspace's Runtime details from Adobe."),
            `Runtime credential fetch failed: ${toError(error).message}`,
        );
    }
}

/**
 * The Runtime credentials in a workspace config ALREADY downloaded — the one an
 * extension app's `aio app use` imports. Reading them from that file saves the
 * second download {@link fetchRuntimeCredentials} would make: 12s of a 6-minute
 * ERP add on 2026-09-21.
 *
 * @throws When the file holds no Runtime namespace
 */
export async function readRuntimeCredentials(filePath: string, logger: Logger): Promise<RuntimeCredentials> {
    const config = parseJSON<WorkspaceJson>(await fsPromises.readFile(filePath, 'utf-8')) ?? undefined;
    return credentialsIn(config, logger);
}

/** The namespace, its key and the S2S env from a parsed workspace config. */
function credentialsIn(config: WorkspaceJson | undefined, logger: Logger): RuntimeCredentials {
    const ns = firstNamespaceOf(config);
    if (!ns?.name || !ns?.auth) {
        throw new PlainError(NO_RUNTIME_MESSAGE);
    }
    logger.debug(`[App Builder] Runtime namespace resolved: ${ns.name}`);
    const imsOAuthS2SEnv = imsOAuthS2SEnvOf(config);
    return { namespace: ns.name, auth: ns.auth, ...(imsOAuthS2SEnv ? { imsOAuthS2SEnv } : {}) };
}

/**
 * The targeted workspace's OAuth server-to-server credential, or undefined when it has
 * none. Unlike {@link fetchRuntimeCredentials}, a workspace without Runtime is not an
 * error here. Callers run this inside `withOrgContext` aimed at the workspace wanted.
 *
 * @throws When the download fails
 */
export async function fetchWorkspaceS2SCredential(
    commandManager: CommandExecutor,
    nodeVersion: string,
): Promise<WorkspaceS2SCredential | undefined> {
    return s2sCredentialOf(await downloadWorkspaceConfig(commandManager, nodeVersion));
}

/**
 * Whether the targeted workspace has an Adobe I/O Runtime namespace.
 *
 * Only the namespace NAME is inspected; the auth secret is neither returned nor
 * handled. Callers run this inside the deploy's `withOrgContext` so the download
 * hits the right workspace. A download failure propagates (a real error, distinct
 * from "no namespace").
 *
 * @returns true when the workspace has a Runtime namespace, false when it has none.
 */
export async function workspaceHasRuntime(
    commandManager: CommandExecutor,
    nodeVersion: string,
): Promise<boolean> {
    const ns = firstNamespaceOf(await downloadWorkspaceConfig(commandManager, nodeVersion));
    return Boolean(ns?.name);
}

/**
 * Ensure the targeted workspace has an Adobe I/O Runtime namespace, PROVISIONING
 * one when it does not.
 *
 * An App Builder app deploy needs Runtime; a mesh does not. Run this before any
 * deploy (inside the deploy's `withOrgContext`) so a workspace that lacks Runtime —
 * a pre-existing or imported one we did not create — is healed in place instead of
 * failing the deploy. Provisioning can lag, so the namespace is re-checked a few
 * times; only if it never appears does this throw (before any mesh is created, so
 * nothing is orphaned).
 *
 * @param provision - Creates the namespace (idempotent SDK `createRuntimeNamespace`).
 * @param pollDelayMs - Delay between post-provision re-checks (injected for tests).
 * @throws When the namespace is absent and provisioning did not make it appear.
 */
export async function ensureWorkspaceRuntime(
    commandManager: CommandExecutor,
    logger: Logger,
    nodeVersion: string,
    provision: () => Promise<void>,
    pollDelayMs: number = TIMEOUTS.POLL.INTERVAL,
): Promise<void> {
    if (await workspaceHasRuntime(commandManager, nodeVersion)) {
        return;
    }
    logger.info('[App Builder] Workspace has no Runtime namespace — provisioning one');
    await provision();
    for (let attempt = 1; attempt <= RUNTIME_PROVISION_ATTEMPTS; attempt++) {
        if (await workspaceHasRuntime(commandManager, nodeVersion)) {
            logger.info('[App Builder] Runtime namespace provisioned');
            return;
        }
        if (attempt < RUNTIME_PROVISION_ATTEMPTS) {
            await sleep(pollDelayMs);
        }
    }
    throw new PlainError(RUNTIME_PROVISION_FAILED_MESSAGE);
}

/** The workspace's first Runtime namespace, or undefined when it has none. */
function firstNamespaceOf(config: WorkspaceJson | undefined): RuntimeNamespace | undefined {
    return config?.project?.workspace?.details?.runtime?.namespaces?.[0];
}

/**
 * Download the targeted workspace's config. Shared by {@link fetchRuntimeCredentials}
 * (per-deploy credential fetch) and {@link workspaceHasRuntime} (the presence check
 * backing {@link ensureWorkspaceRuntime}'s provision-if-missing path). The downloaded
 * file holds the namespace auth key and the credential's secret, so it lands in a
 * 0700 temp dir and is deleted in `finally`.
 */
async function downloadWorkspaceConfig(
    commandManager: CommandExecutor,
    nodeVersion: string,
): Promise<WorkspaceJson | undefined> {
    const scratchDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'db-ws-'));
    const filePath = path.join(scratchDir, `ws-${crypto.randomBytes(6).toString('hex')}.json`);

    try {
        const result = await commandManager.execute(
            `aio console workspace download "${filePath}"`,
            {
                shell: true,
                timeout: TIMEOUTS.LONG,
                useNodeVersion: nodeVersion,
                enhancePath: true,
            },
        );
        if (result.code !== 0) {
            const detail = extractAioErrorDetail(result.stderr) || `exit code ${result.code}`;
            throw new PlainError(WORKSPACE_CONFIG_NOT_DOWNLOADED, `Could not download workspace configuration: ${detail}`);
        }

        const raw = await fsPromises.readFile(filePath, 'utf-8');
        return parseJSON<WorkspaceJson>(raw) ?? undefined;
    } finally {
        // The file holds the namespace auth key — always remove it.
        await fsPromises.rm(scratchDir, { recursive: true, force: true }).catch(() => {
            /* best-effort cleanup */
        });
    }
}

/**
 * Extract the meaningful line(s) from aio/oclif stderr. oclif writes spinner
 * frames to stderr too, so a naive `stderr.trim()` surfaces "- Building
 * actions..." instead of the actual `› Error: ...` line — exactly what hid
 * the missing-namespace root cause in the create-flow logs.
 *
 * oclif wraps a long error over several `›` lines, and only the first says
 * "Error". Keeping just the lines that mention an error cut Bodea's message to
 * "Request f8339eb4… to", dropping the endpoint and the status code that said
 * what failed (2026-09-18). The whole `›` block an error line sits in is kept.
 */
export function extractAioErrorDetail(stderr: string | undefined): string {
    if (!stderr) return '';
    const lines = stderr.split('\n');
    const kept: string[] = [];
    let inBlock = false;
    for (const line of lines) {
        const marked = /^\s*›/.test(line);
        const text = line.replace(/^\s*›\s*/, '').trim();
        if (/error/i.test(text)) {
            inBlock = marked;
            kept.push(text);
        } else if (inBlock && marked && text) {
            kept.push(text);
        } else {
            inBlock = false;
        }
    }
    return kept.join(' ');
}

/** Spinner frames and progress glyphs oclif redraws, and blank lines; noise in a log. */
const SPINNER_LINE = /^[\s\-\\|/⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏✔✖ℹ⚠]*$/;
/** A long token-shaped run: masked, since CLI output can echo keys. */
const TOKEN_LIKE = /[A-Za-z0-9_-]{40,}/g;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

/**
 * The last lines of a CLI run's output, readable in a log: colour codes and
 * spinner frames dropped, repeated lines collapsed, token-shaped strings masked.
 * Written to the Debug Logs when a deploy fails, because the reason is usually
 * a line the error message never carries (Bodea, 2026-09-18: the database status
 * check's 403 was a warning in the output, not part of the error).
 *
 * @param stdout - the run's stdout
 * @param stderr - the run's stderr
 * @param maxLines - how many lines to keep from the end
 * @returns the lines, joined; empty when there was no output
 */
export function aioOutputTail(stdout: string | undefined, stderr: string | undefined, maxLines = 60): string {
    const lines = `${stdout ?? ''}\n${stderr ?? ''}`
        .replace(ANSI, '')
        .split(/\r?\n|\r/)
        .map((line) => line.trimEnd())
        .filter((line) => !SPINNER_LINE.test(line))
        .filter((line, index, all) => line !== all[index - 1])
        .map((line) => line.replace(TOKEN_LIKE, '<masked>'));
    return lines.slice(-maxLines).join('\n');
}
