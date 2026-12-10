import * as path from 'path';
import { checkPrerequisite } from './prerequisiteChecker';
import { PrerequisitesCacheManager } from './prerequisitesCacheManager';
import type {
    PrerequisiteCheck,
    PrerequisiteInstall,
    PrerequisitePlugin,
    PrerequisiteDefinition,
    ComponentRequirement,
    PrerequisitesConfig,
    PrerequisiteStatus,
} from './types';
import { ConfigurationLoader } from '@/core/config/ConfigurationLoader';
import type { CommandExecutor } from '@/core/shell/commandExecutor';
import type { PlainText } from '@/core/utils/plainText';
import { getInstallSteps } from '@/features/prerequisites/services/installation/InstallStepBuilder';
import { resolveDependencies } from '@/features/prerequisites/services/versioning/DependencyResolver';
import { checkMultipleNodeVersions } from '@/features/prerequisites/services/versioning/MultiVersionDetector';
import { checkVersionSatisfaction } from '@/features/prerequisites/services/versioning/VersionSatisfactionChecker';
import { Logger } from '@/types/logger';
import type { InstallStep, ProgressMilestone } from '@/types/prerequisites';

// Extracted modules

export type {
    PrerequisiteCheck,
    ProgressMilestone,
    InstallStep,
    PrerequisiteInstall,
    PrerequisitePlugin,
    PrerequisiteDefinition,
    ComponentRequirement,
    PrerequisitesConfig,
    PrerequisiteStatus,
};

/**
 * Prerequisites Manager - Component-Driven Version Management
 *
 * This manager checks and installs prerequisites based on component requirements.
 * Node.js versions are determined by the components selected by the user:
 * - Each component can specify its required Node version
 * - Multiple Node versions can be installed side-by-side via fnm
 * - Adobe CLI and other tools adapt to the Node version they run under
 *
 * There is NO infrastructure-dictated Node version. Components drive all version requirements.
 */
export class PrerequisitesManager {
    private configLoader: ConfigurationLoader<PrerequisitesConfig>;
    private logger: Logger;
    /**
     * The result cache, handed in rather than built here.
     *
     * It is STATEFUL — a bounded Map plus hit/miss stats — and this class is a
     * session singleton, so the instance it gets is the one the whole session
     * shares. Building it in a field initialiser put a stateful construction in a
     * service, which is the thing ADR-015 keeps out of the middle of the graph.
     */
    private readonly cacheManager: PrerequisitesCacheManager;

    /**
     * ADR-015: the shell executor arrives here rather than being fetched at
     * each of the six call sites that used to reach for it.
     */
    constructor(
        extensionPath: string,
        logger: Logger,
        private commandManager: CommandExecutor,
        cacheManager: PrerequisitesCacheManager,
    ) {
        this.cacheManager = cacheManager;
        const configPath = path.join(
            extensionPath,
            'src',
            'features',
            'prerequisites',
            'config',
            'prerequisites.json',
        );
        this.configLoader = new ConfigurationLoader<PrerequisitesConfig>(configPath);
        this.logger = logger;
    }

    /**
     * Get the cache manager instance
     * Used by handlers for cache invalidation
     */
    getCacheManager(): PrerequisitesCacheManager {
        return this.cacheManager;
    }

    async loadConfig(): Promise<PrerequisitesConfig> {
        return this.configLoader.load({
            validationErrorMessage: 'Failed to parse prerequisites configuration',
        });
    }

    async getPrerequisiteById(id: string): Promise<PrerequisiteDefinition | undefined> {
        const config = await this.loadConfig();
        return config.prerequisites.find((p) => p.id === id);
    }

    async getRequiredPrerequisites(selectedComponents?: {
        frontend?: string;
        backend?: string;
        dependencies?: string[];
        appBuilder?: string[];
    }): Promise<PrerequisiteDefinition[]> {
        const config = await this.loadConfig();
        const required = new Set<string>();

        // Add component-specific requirements
        if (selectedComponents && config.componentRequirements) {
            const checkComponent = (componentId: string) => {
                const req = config.componentRequirements?.[componentId];
                if (req) {
                    req.prerequisites?.forEach((id) => required.add(id));
                }
            };

            if (selectedComponents.frontend) {
                checkComponent(selectedComponents.frontend);
            }
            if (selectedComponents.backend) {
                checkComponent(selectedComponents.backend);
            }
            selectedComponents.dependencies?.forEach(checkComponent);
            selectedComponents.appBuilder?.forEach(checkComponent);
        }

        // Return all non-optional prerequisites plus any required by components
        return config.prerequisites.filter((p) => {
            const isRequired = required.has(p.id) || !p.optional;
            return isRequired;
        });
    }

    /**
     * Kept as a forwarder: handlers and many test fakes call it on the manager.
     * The check itself lives in `prerequisiteChecker.ts`.
     */
    async checkPrerequisite(
        prereq: PrerequisiteDefinition,
        nodeVersion?: string,
    ): Promise<PrerequisiteStatus> {
        const deps = {
            logger: this.logger,
            commandManager: this.commandManager,
            cacheManager: this.cacheManager,
        };
        return checkPrerequisite(deps, prereq, nodeVersion);
    }

    // Delegate to extracted module
    getInstallSteps(
        prereq: PrerequisiteDefinition,
        options?: {
            nodeVersions?: string[];
            preferredMethod?: string;
        },
    ): { steps: InstallStep[]; manual?: boolean; url?: string } | null {
        return getInstallSteps(prereq, options);
    }

    async getPluginInstallCommands(
        prereqId: string,
        pluginId: string,
    ): Promise<{ commands: string[]; message?: PlainText } | undefined> {
        const config = await this.loadConfig();

        const prereq = config.prerequisites.find((p) => p.id === prereqId);
        const plugin = prereq?.plugins?.find((p) => p.id === pluginId);

        if (!plugin) return undefined;

        // Plugin install uses steps array format (same as prerequisites)
        // Extract commands from first step, or use direct commands if available
        const firstStep = plugin.install.steps?.[0];
        const commands =
            firstStep?.commands || (plugin.install as { commands?: string[] }).commands;

        if (!commands || commands.length === 0) {
            this.logger.warn(`[Prerequisites] Plugin ${pluginId} has no install commands defined`);
            return undefined;
        }

        return {
            commands,
            message: firstStep?.message || (plugin.install as { message?: PlainText }).message,
        };
    }

    // Delegate to extracted module
    async checkMultipleNodeVersions(
        versionToComponentMapping: Record<string, string>,
    ): Promise<{ version: string; component: string; installed: boolean }[]> {
        return checkMultipleNodeVersions(
            versionToComponentMapping,
            this.commandManager,
            this.logger,
        );
    }

    // Delegate to extracted module
    async checkVersionSatisfaction(requiredFamily: string): Promise<boolean> {
        const result = await checkVersionSatisfaction(
            requiredFamily,
            this.commandManager,
            this.logger,
        );
        return result.satisfied;
    }

    // Delegate to extracted module
    resolveDependencies(prerequisites: PrerequisiteDefinition[]): PrerequisiteDefinition[] {
        return resolveDependencies(prerequisites);
    }
}
