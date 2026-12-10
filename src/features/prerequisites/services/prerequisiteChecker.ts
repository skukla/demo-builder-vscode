/**
 * Checks ONE prerequisite: runs its check command (or the fnm-aware per-Node-version
 * check), checks its plugins, classifies a failure, logs the result and caches it.
 *
 * Split out of `PrerequisitesManager` (EDS-8, 2026-12-10), which keeps reading the
 * config and hands its collaborators in here. Plain functions rather than a class,
 * so nothing is constructed outside the composition root (ADR-015).
 */
import type { PrerequisitesCacheManager } from './prerequisitesCacheManager';
import type { PrerequisiteDefinition, PrerequisitePlugin, PrerequisiteStatus } from './types';
import { classifyTransience } from '@/core/errors';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import { formatDuration } from '@/core/utils/timeFormatting';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { getInstalledNodeVersions } from '@/features/prerequisites/services/versioning/MultiVersionDetector';
import { Logger } from '@/types/logger';
import { toError } from '@/types/typeGuards';

/** What a check needs: where to log, how to run a command, where to cache. */
interface PrerequisiteCheckDeps {
    logger: Logger;
    commandManager: CommandExecutor;
    cacheManager: PrerequisitesCacheManager;
}

export async function checkPrerequisite(
    deps: PrerequisiteCheckDeps,
    prereq: PrerequisiteDefinition,
    nodeVersion?: string,
): Promise<PrerequisiteStatus> {
    const startTime = Date.now();

    // Check cache first (Step 2: Prerequisite Caching)
    const cached = deps.cacheManager.getCachedResult(prereq.id, nodeVersion);
    if (cached) {
        return cached.data;
    }

    const status: PrerequisiteStatus = {
        id: prereq.id,
        name: prereq.name,
        description: prereq.description,
        installed: false,
        optional: prereq.optional || false,
        canInstall: true,
    };

    try {
        // Step 2 Fix: Use fnm-aware logic for perNodeVersion prerequisites
        if (prereq.perNodeVersion && prereq.id !== 'node' && prereq.id !== 'npm') {
            await checkPerNodeVersionPrerequisite(deps, prereq, status);
        } else {
            // Standard check for non-perNodeVersion prerequisites
            await checkStandardPrerequisite(deps, prereq, status);
        }
        recordCheckComplete(deps, prereq, status, startTime, nodeVersion);
    } catch (error) {
        handleCheckError(deps, prereq, status, error, startTime, nodeVersion);
    }

    return status;
}

/**
 * Log a finished check and cache its result. Both check paths end this way.
 */
function recordCheckComplete(
    deps: PrerequisiteCheckDeps,
    prereq: PrerequisiteDefinition,
    status: PrerequisiteStatus,
    startTime: number,
    nodeVersion?: string,
): void {
    const totalDuration = Date.now() - startTime;
    deps.logger.debug(
        `[Prerequisites] ${prereq.id}: ✓ Complete in ${formatDuration(totalDuration)}, installed=${status.installed}`,
    );

    deps.cacheManager.setCachedResult(prereq.id, status, undefined, nodeVersion);
}

/**
 * Check a per-node-version prerequisite using fnm-aware detection.
 * Updates the status object in place.
 */
async function checkPerNodeVersionPrerequisite(
    deps: PrerequisiteCheckDeps,
    prereq: PrerequisiteDefinition,
    status: PrerequisiteStatus,
): Promise<void> {
    deps.logger.debug(
        `[Prerequisites] ${prereq.id}: Using fnm-aware detection (perNodeVersion=true)`,
    );

    const installedNodeVersions = await getInstalledNodeVersions(deps.commandManager, deps.logger);

    if (installedNodeVersions.length === 0) {
        deps.logger.debug(`[Prerequisites] ${prereq.id}: No Node versions installed`);
        status.installed = false;
    } else {
        const { checkPerNodeVersionStatus } = await import(
            '@/features/prerequisites/handlers/shared'
        );

        const perNodeStatus = await checkPerNodeVersionStatus(
            prereq,
            installedNodeVersions,
            createMinimalContext(deps.logger),
        );

        // Cache per-version results
        for (const versionStatus of perNodeStatus.perNodeVersionStatus) {
            const versionSpecificStatus: PrerequisiteStatus = {
                id: prereq.id,
                name: prereq.name,
                description: prereq.description,
                installed: versionStatus.installed,
                optional: prereq.optional || false,
                canInstall: true,
            };
            deps.cacheManager.setCachedResult(
                prereq.id,
                versionSpecificStatus,
                undefined,
                versionStatus.major,
            );
        }

        const anyInstalled = perNodeStatus.perNodeVersionStatus.some((v) => v.installed);
        status.installed = anyInstalled;

        if (anyInstalled) {
            status.version = extractVersionFromPerNodeStatus(perNodeStatus);
        }

        deps.logger.debug(
            `[Prerequisites] ${prereq.id}: fnm-aware check complete, installed=${status.installed}`,
        );
    }

    // Check plugins if the prerequisite is installed and has plugins defined
    if (prereq.plugins && status.installed) {
        await checkPrerequisitePlugins(deps, prereq, status);
    }
}

/**
 * Check a standard (non-perNodeVersion) prerequisite.
 * Updates the status object in place.
 */
async function checkStandardPrerequisite(
    deps: PrerequisiteCheckDeps,
    prereq: PrerequisiteDefinition,
    status: PrerequisiteStatus,
): Promise<void> {
    const isNodeOrNpm = prereq.id === 'node' || prereq.id === 'npm';

    const checkResult = await deps.commandManager.execute(prereq.check.command, {
        ...(isNodeOrNpm ? { useNodeVersion: 'current' as const } : { shell: DEFAULT_SHELL }),
        timeout: TIMEOUTS.PREREQUISITE_CHECK,
    });

    const { stdout } = checkResult;

    if (prereq.check.parseVersion) {
        const versionRegex = new RegExp(prereq.check.parseVersion);
        const match = stdout.match(versionRegex);
        if (match) {
            status.installed = true;
            status.version = match[1];
        } else {
            deps.logger.debug(`[Prerequisites] ${prereq.id}: ✗ Version regex did not match`);
        }
    } else if (prereq.check.contains) {
        status.installed = stdout.includes(prereq.check.contains);
    } else {
        status.installed = true;
    }

    if (prereq.plugins && status.installed) {
        await checkPrerequisitePlugins(deps, prereq, status);
    }
}

/**
 * Check all plugins for a prerequisite and populate the status.plugins array.
 */
async function checkPrerequisitePlugins(
    deps: PrerequisiteCheckDeps,
    prereq: PrerequisiteDefinition,
    status: PrerequisiteStatus,
): Promise<void> {
    if (!prereq.plugins) return;
    deps.logger.debug(`[Prerequisites] ${prereq.id}: Checking ${prereq.plugins.length} plugin(s)`);
    status.plugins = [];
    for (const plugin of prereq.plugins) {
        const pluginStatus = await checkPlugin(deps, plugin);
        status.plugins.push(pluginStatus);
        deps.logger.debug(
            `[Prerequisites] ${prereq.id}: Plugin ${plugin.id} installed=${pluginStatus.installed}`,
        );
    }
}

/**
 * Handle errors from prerequisite check commands.
 * Throws on timeout, otherwise marks as not installed and caches the result.
 */
function handleCheckError(
    deps: PrerequisiteCheckDeps,
    prereq: PrerequisiteDefinition,
    status: PrerequisiteStatus,
    error: unknown,
    startTime: number,
    nodeVersion?: string,
): void {
    const totalDuration = Date.now() - startTime;
    deps.logger.debug(
        `[Prerequisites] ${prereq.id}: ✗ Failed after ${formatDuration(totalDuration)}`,
    );

    const errorMessage = toError(error).message;
    const errorObj = error as NodeJS.ErrnoException & { killed?: boolean; signal?: string };
    const isTimeoutErr =
        classifyTransience(error).kind === 'timeout' ||
        (errorObj.killed && errorObj.signal === 'SIGTERM');

    if (isTimeoutErr) {
        deps.logger.warn(
            `${prereq.name} check timed out after ${formatDuration(TIMEOUTS.PREREQUISITE_CHECK)}`,
        );
        throw new Error(
            `${prereq.name} check timed out after ${TIMEOUTS.PREREQUISITE_CHECK / 1000} seconds`,
        );
    }

    const isCommandNotFound =
        errorObj.code === 'ENOENT' ||
        errorMessage.includes('ENOENT') ||
        errorMessage.includes('command not found');

    status.installed = false;

    if (isCommandNotFound) {
        deps.logger.info(`${prereq.name} not found in PATH: ${prereq.check.command}`);
    } else {
        deps.logger.info(`${prereq.name} check failed: ${errorMessage}`);
    }

    deps.cacheManager.setCachedResult(prereq.id, status, undefined, nodeVersion);
}

async function checkPlugin(
    deps: PrerequisiteCheckDeps,
    plugin: PrerequisitePlugin,
): Promise<{ id: string; name: string; installed: boolean }> {
    try {
        const { stdout } = await deps.commandManager.execute(plugin.check.command, {
            timeout: TIMEOUTS.PREREQUISITE_CHECK,
            retryStrategy: {
                maxAttempts: 1,
                initialDelay: 0,
                maxDelay: 0,
                backoffFactor: 1,
            },
        });
        const installed = plugin.check.contains ? stdout.includes(plugin.check.contains) : true;

        return {
            id: plugin.id,
            name: plugin.name,
            installed,
        };
    } catch {
        return {
            id: plugin.id,
            name: plugin.name,
            installed: false,
        };
    }
}

function createMinimalContext(logger: Logger): { logger: Logger; debugLogger: Logger } {
    return {
        logger,
        debugLogger: {
            debug: logger.debug.bind(logger),
            info: logger.info.bind(logger),
            warn: logger.warn.bind(logger),
            error: logger.error.bind(logger),
        } as Logger,
    };
}

function extractVersionFromPerNodeStatus(perNodeStatus: {
    perNodeVersionStatus: { version: string; component: string; installed: boolean }[];
}): string | undefined {
    const firstInstalled = perNodeStatus.perNodeVersionStatus.find((v) => v.installed);
    return firstInstalled?.component || undefined;
}
