/**
 * App Builder app deployment orchestration
 *
 * Sibling of mesh's deployMeshComponent. Per the locked architecture (Option A),
 * this shares ONLY the byte-identical build step (buildComponent) with mesh and
 * keeps its own honest deploy tail. It is org-agnostic: callers wrap it in
 * withOrgContext, exactly like deployMeshComponent.
 *
 * Sequence:
 *   1. buildComponent (install + npm run build, if a build script exists)
 *   2. `aio app deploy` — idempotent, issued ONCE (no create/update branch)
 *   3. `aio app get-url --json` — parsed DEFENSIVELY into { appId?, url, deployedUrls }
 *
 * NOTE (Step 7 live-verify): the exact JSON shape of `aio app get-url --json` is
 * NOT confirmed without a live workspace. It is roughly a nested map of
 * action/web name -> URL. We parse it best-effort: flatten all string-valued
 * leaves into deployedUrls and pick the first web URL (else the first URL) as the
 * primary `url`. We never throw on a parseable-but-unexpected shape.
 */

import * as crypto from 'crypto';
import { promises as fsPromises } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { declaresIncludeImsCredentials, listDeclaredActions } from './appConfigPackages';
import { parseGetUrlOutput, urlPayload, urlsForDeclaredActions } from './deployedUrls';
import { writeFailureLog } from './deployFailureLog';
import { forgetDeployRecordOnNewTarget, rememberDeployTarget } from './deployRecord';
import {
    aioOutputTail,
    extractAioErrorDetail,
    fetchRuntimeCredentials,
    readRuntimeCredentials,
    type RuntimeCredentials,
    WORKSPACE_CONFIG_NOT_DOWNLOADED,
} from './runtimeCredentials';
import { APP_NOT_DEPLOYED, type AppDeploymentResult } from './types';
import { buildComponent } from '@/core/shell/buildComponent';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import { demoBuilderNode } from '@/core/shell/demoBuilderNode';
import { agentDetailOf, failureSentence } from '@/core/utils/failureSentence';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, PlainError, plainJoin, plainOf } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
import type { Logger } from '@/types/logger';
import { toError } from '@/types/typeGuards';

export type { AppDeploymentResult };

/** The entry's Node (its own, else Demo Builder's), PR-1a. */
function resolveNodeVersion(declared?: string): string {
    return declared || demoBuilderNode();
}

type ProgressCallback = (message: string, subMessage?: string) => void;

/**
 * Import the targeted workspace's Console configuration into an EXTENSION
 * app's directory (`aio app use`) so deploy's registry sync can read it.
 *
 * Runs inside the caller's `withOrgContext`, so the download hits the right
 * workspace. The downloaded file holds the Runtime auth key — 0700 temp dir,
 * deleted in `finally`. `aio app use` also writes a `.env` with those
 * credentials INTO the app dir; it is removed immediately (this pipeline
 * injects runtime credentials per-invocation and keeps secrets off disk) —
 * only the non-secret `.aio` project config remains.
 */
async function importWorkspaceConfig(
    componentPath: string,
    commandManager: CommandExecutor,
    nodeVersion: string,
    logger: Logger,
): Promise<RuntimeCredentials> {
    const scratchDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'db-use-'));
    const filePath = path.join(scratchDir, `ws-${crypto.randomBytes(6).toString('hex')}.json`);
    try {
        const download = await commandManager.execute(
            `aio console workspace download "${filePath}"`,
            { shell: true, timeout: TIMEOUTS.LONG, useNodeVersion: nodeVersion, enhancePath: true },
        );
        if (download.code !== 0) {
            const detail = extractAioErrorDetail(download.stderr) || `exit code ${download.code}`;
            throw new PlainError(WORKSPACE_CONFIG_NOT_DOWNLOADED, `Could not download workspace configuration: ${detail}`);
        }
        // The deploy's namespace and key are in this same file — read, not re-downloaded.
        const credentials = await readRuntimeCredentials(filePath, logger);

        const use = await commandManager.execute(
            `aio app use "${filePath}" --overwrite --no-service-sync --no-input`,
            {
                cwd: componentPath,
                shell: true,
                timeout: TIMEOUTS.LONG,
                useNodeVersion: nodeVersion,
                enhancePath: true,
            },
        );
        if (use.code !== 0) {
            const detail = extractAioErrorDetail(use.stderr) || `exit code ${use.code}`;
            throw new PlainError(
                plain('Could not import the workspace configuration into the app.'),
                `Could not import workspace configuration: ${detail}`,
            );
        }
        logger.debug('[App Builder] Workspace configuration imported for extension app');
        return credentials;
    } finally {
        await fsPromises.rm(scratchDir, { recursive: true, force: true });
        // aio app use writes runtime credentials into the app's .env — remove
        // it; deploy receives them per-invocation instead.
        await fsPromises.rm(path.join(componentPath, '.env'), { force: true });
    }
}

/** An app asks for the project credentials, and the workspace has none to give. */
const NO_S2S_CREDENTIAL_MESSAGE = plain(
    "This app's actions ask Adobe for the project's credentials, but the workspace has no OAuth server-to-server credential. Add the app again so Demo Builder can create one.",
);

/** Per-deploy options for {@link deployAppComponent}. */
export interface DeployAppOptions {
    onProgress?: ProgressCallback;
    /** The entry's declared Node MAJOR (e.g. '24'); defaults to the CLI's. */
    nodeVersion?: string;
    /**
     * The app's config layout. `'extension'` apps (App Management) need the
     * workspace's Console configuration IMPORTED into the app directory before
     * deploy — their registry sync reads it locally, and without it `aio app
     * deploy` dies with "Cannot read properties of undefined (reading 'org')"
     * (measured live 2026-08-27; the imported `.aio` fixed deploy AND publish).
     * Standalone apps never needed this and skip it.
     */
    layout?: 'standalone' | 'extension';
    /**
     * Consent source for the toolchain refresh-and-retry (PL-6 bridge): asked
     * ONCE when a build fails with a staleness signature. UI paths wire a
     * notification prompt; the headless/MCP path wires the caller's
     * `refreshCli` flag (a handler must never park an agent on a dialog).
     * Absent = no consent available: the failure returns with the remedy hint.
     */
    confirmToolchainRefresh?: () => Promise<boolean>;
    /**
     * Extra env for the deploy invocation, merged beside the AIO_RUNTIME_*
     * pair. App Management apps pass their `AIO_COMMERCE_AUTH_IMS_*` credential
     * env here (s2sDeployEnv) — the generated actions take these as inputs at
     * deploy time. May carry live secrets: per-invocation only, never logged.
     */
    extraEnv?: Record<string, string>;
    /**
     * Where the WHOLE `aio app deploy` output goes when the deploy fails, tokens
     * masked. Debug Logs keep only the last lines, and on 2026-09-19 the cause of a
     * failure (an app's package half-created in a new namespace) was in the part
     * those lines cut off. An agent cannot read an output channel; it can read this.
     */
    failureLogFile?: string;
}

/**
 * Failure signatures that mean "the CLI's frozen dependency tree, not the
 * app" — each entry carries its provenance. Matching one triggers the
 * consent-gated refresh-and-retry; anything else fails straight through.
 *
 * - Self-reference codegen: webpack 5.107.2 (frozen in a Feb-installed
 *   aio-cli 11.1.2 tree) fails the kit's generated app-management actions;
 *   5.110.0 from a fresh install of the SAME CLI version builds them.
 *   Measured 2026-08-27, clean-room controlled, retraction on AB-1d.
 */
const TOOLCHAIN_STALENESS_PATTERNS: readonly RegExp[] = [
    /Self-reference dependency has unused export name/,
];

/** Does this failure text carry a known toolchain-staleness signature? */
export function isToolchainStalenessError(error: string | undefined): boolean {
    return !!error && TOOLCHAIN_STALENESS_PATTERNS.some((pattern) => pattern.test(error));
}

/** The remedy for a stale Adobe CLI, for a person at the error state. */
const TOOLCHAIN_REMEDY_HINT = plain(
    'This is usually an out-of-date Adobe CLI: parts of it stay as they were when it was installed, even when its version is current. Update it with `npm install -g @adobe/aio-cli` and try again.',
);

/** The same remedy for an agent, which can have Demo Builder do it. */
const TOOLCHAIN_AGENT_REMEDY = 'Call again with `refreshCli: true` to update the Adobe CLI and retry.';

/**
 * Refresh the Adobe CLI — the hand-verified fix from 2026-08-27 (same CLI
 * version, freshly resolved dependency tree). Under Demo Builder's Node in
 * Demo Builder's Node folder (PR-1a), so the refreshed CLI is the one every `aio`
 * call runs; it used to refresh the default Node's while deploys ran under 24.
 */
async function refreshGlobalAioCli(
    commandManager: CommandExecutor,
    logger: Logger,
): Promise<{ ok: boolean; error?: string }> {
    const result = await commandManager.execute('npm install -g @adobe/aio-cli --no-fund', {
        shell: DEFAULT_SHELL,
        timeout: TIMEOUTS.VERY_LONG,
        enhancePath: true,
        useNodeVersion: demoBuilderNode(),
    });
    if (result.code !== 0) {
        const detail =
            result.stderr?.trim().split('\n').slice(-3).join(' ') || `exit ${result.code}`;
        return { ok: false, error: detail };
    }
    logger.debug('[App Builder] Adobe CLI refreshed');
    return { ok: true };
}

/**
 * Deploy an App Builder app from a component directory.
 *
 * @param componentPath - Path to the app directory (contains app.config.yaml)
 * @param commandManager - Executor for running aio/npm commands
 * @param logger - Logger for info/debug/error messages
 * @param opts - progress callback, node version, config layout
 * @returns Deployment result with success status, url, deployedUrls, or error
 */
export async function deployAppComponent(
    componentPath: string,
    commandManager: CommandExecutor,
    logger: Logger,
    opts: DeployAppOptions = {},
): Promise<AppDeploymentResult> {
    const first = await deployAppComponentOnce(componentPath, commandManager, logger, opts);
    // Read the run's own words: the plain sentence may have replaced the signature (PL-124 slice 4).
    if (first.success || !isToolchainStalenessError(first.agentDetail ?? first.error)) {
        return first;
    }

    // Toolchain-staleness signature: ask once, refresh, retry ONCE — the
    // whole exchange stays inside this one deploy, so the caller's first try
    // still succeeds on machines that needed healing (PL-6 bridge).
    const consented = await opts.confirmToolchainRefresh?.();
    if (!consented) {
        return {
            ...first,
            error: plainJoin([first.error ?? APP_NOT_DEPLOYED, TOOLCHAIN_REMEDY_HINT]),
            agentDetail: `${first.agentDetail ?? first.error} ${TOOLCHAIN_AGENT_REMEDY}`,
        };
    }

    opts.onProgress?.(OPERATION_STAGES.updatingCli.label, 'npm install -g @adobe/aio-cli');
    const refreshed = await refreshGlobalAioCli(commandManager, logger);
    if (!refreshed.ok) {
        const words = `Adobe CLI update failed: ${refreshed.error}. Original failure: ${first.agentDetail ?? first.error}`;
        logger.warn(`[App Builder] ${words}`);
        return {
            success: false,
            error: plain("The app didn't deploy, and the Adobe CLI it needs could not be updated."),
            agentDetail: words,
        };
    }
    return deployAppComponentOnce(componentPath, commandManager, logger, opts);
}

/** One deploy attempt — the pre-retry body of {@link deployAppComponent}. */
async function deployAppComponentOnce(
    componentPath: string,
    commandManager: CommandExecutor,
    logger: Logger,
    opts: DeployAppOptions = {},
): Promise<AppDeploymentResult> {
    const { onProgress } = opts;
    const node = resolveNodeVersion(opts.nodeVersion);
    try {
        let imported: RuntimeCredentials | undefined;
        if (opts.layout === 'extension') {
            onProgress?.(OPERATION_STAGES.deployingApp.label, 'Pointing the app at your workspace');
            imported = await importWorkspaceConfig(componentPath, commandManager, node, logger);
        }

        await buildComponent(
            componentPath,
            commandManager,
            { nodeVersion: node, kind: 'integration', logPrefix: '[App Builder]' },
            logger,
            onProgress,
        );

        // Catalog app repos ship no .env, and withOrgContext only targets
        // Console ops — `aio app deploy` additionally needs RUNTIME credentials
        // or it dies with "missing Adobe I/O Runtime namespace". Fetch them
        // from the targeted workspace and inject per-invocation (execa merges
        // env, so only the two vars are passed; the auth value is never logged).
        if (!imported) onProgress?.(OPERATION_STAGES.deployingApp.label, 'Finding where the app will run');
        const runtimeCreds = imported ?? (await fetchRuntimeCredentials(commandManager, logger, node));
        // An action with `include-ims-credentials` makes aio require the workspace's
        // S2S credential as IMS_OAUTH_S2S_* — what `aio app use` would have written to
        // the .env this pipeline never keeps. Only an app that asks is handed the secret.
        const asksForIms = await declaresIncludeImsCredentials(componentPath);
        if (asksForIms && !runtimeCreds.imsOAuthS2SEnv) {
            throw new PlainError(NO_S2S_CREDENTIAL_MESSAGE);
        }
        const runtimeEnv = {
            // Caller-supplied extra env FIRST so the Runtime pair, which this
            // function owns, can never be overridden by it.
            ...(opts.extraEnv ?? {}),
            ...(asksForIms ? runtimeCreds.imsOAuthS2SEnv : {}),
            AIO_RUNTIME_NAMESPACE: runtimeCreds.namespace,
            AIO_RUNTIME_AUTH: runtimeCreds.auth,
        };

        onProgress?.(OPERATION_STAGES.deployingApp.label, 'Running aio app deploy');
        // The CLI skips actions its local record calls deployed — record of ANY namespace.
        await forgetDeployRecordOnNewTarget(componentPath, runtimeCreds.namespace, logger);

        // `--verbose` because the CLI prints its warnings — such as a database
        // status check refused with a 403 — only in verbose mode, and without
        // them a failure's cause never reaches the log (Bodea, 2026-09-18).
        const deployResult = await commandManager.execute('aio app deploy --verbose', {
            cwd: componentPath,
            streaming: true,
            shell: true,
            timeout: TIMEOUTS.LONG,
            useNodeVersion: node,
            enhancePath: true,
            env: runtimeEnv,
        });

        if (deployResult.code !== 0) {
            const tail = aioOutputTail(deployResult.stdout, deployResult.stderr);
            if (tail) {
                logger.debug(`[App Builder] aio app deploy output, last lines:\n${tail}`);
            }
            await writeFailureLog(opts.failureLogFile, deployResult, logger);
            // oclif writes spinner frames to stderr — extract the real
            // `› Error:` line instead of surfacing "- Building actions...".
            const detail =
                extractAioErrorDetail(deployResult.stderr) ||
                deployResult.stderr?.trim() ||
                deployResult.stdout?.trim() ||
                `aio app deploy exited with code ${deployResult.code}`;
            throw new PlainError(APP_NOT_DEPLOYED, `App deployment failed: ${detail}`);
        }
        await rememberDeployTarget(componentPath, runtimeCreds.namespace, logger);

        // The URLs the app's own config declares, in the namespace it just deployed
        // to. No process, and the only source that works for an extension-layout app;
        // `get-url` runs only when the config names no actions.
        const fromConfig = urlsForDeclaredActions(
            runtimeCreds.namespace,
            await listDeclaredActions(componentPath),
        );
        if (Object.keys(fromConfig).length > 0) {
            logger.info(
                `[App Builder] ${Object.keys(fromConfig).length} deployed URL(s) derived from the app config`,
            );
            return { success: true, data: urlPayload(fromConfig) };
        }
        logger.debug('[App Builder] the app config declares no actions; falling back to get-url');

        onProgress?.(OPERATION_STAGES.resolvingAppUrl.label, '');

        const urlResult = await commandManager.execute('aio app get-url --json', {
            cwd: componentPath,
            shell: true,
            timeout: TIMEOUTS.LONG,
            useNodeVersion: node,
            enhancePath: true,
            env: runtimeEnv,
        });

        if (urlResult.code !== 0) {
            // Deploy already succeeded — a missing URL must not become a failure.
            logger.warn('[App Builder] get-url failed; returning deploy without URL');
            return { success: true, data: { url: '', deployedUrls: {} } };
        }

        const fromGetUrl = parseGetUrlOutput(urlResult.stdout);
        logger.info(
            `[App Builder] ${Object.keys(fromGetUrl?.deployedUrls ?? {}).length} deployed URL(s) read from get-url`,
        );
        return { success: true, data: fromGetUrl };
    } catch (error) {
        logger.error('[App Builder] Deployment failed', error as Error);
        return deployFailed(error);
    }
}

/**
 * A deploy that threw, as its result. Adobe's own refusal is read off the raw words first: the
 * deploy's sentence says only that the app did not deploy, and the refusal says why. The raw words
 * stay beside it, for an agent and the stale-CLI check.
 */
function deployFailed(error: unknown): AppDeploymentResult {
    const said = explainAdobeAccessFailure(toError(error).message) ?? plainOf(error);
    return {
        success: false,
        error: said ?? failureSentence(plain("The app didn't deploy"), error),
        ...agentDetailOf(error),
    };
}
