/**
 * Jest config for the PL-22 mutation sample. Not used by `gate` or CI.
 *
 * Same reasoning as `jest.stryker.config.js` — Stryker runs the suite once per
 * mutant in a bare node process, so the scope must be the tests that actually
 * cover the mutated files, not the whole repo.
 *
 * WHY THIS FILE EXISTS RATHER THAN REUSING THE PILOT'S. The pilot config hard-codes
 * its four test paths, and its own header warns that nothing polices the pairing
 * with `mutate`. Running the PL-22 sample against it produced exactly what that
 * warning predicts: the one pilot file in the sample scored 100%, every other file
 * reported 0% with ALL 1306 mutants in the no-coverage column, and the run finished
 * in 19 seconds. The number looked like a catastrophic coverage finding and was in
 * fact a config that never ran those tests.
 *
 * The list below is DERIVED, not hand-written: every test file that references one
 * of the mutated modules. `tests/sop/mutation-config-pairing.test.ts` now checks
 * that this file and `stryker.pl22.config.json` still agree.
 */
const base = require('./jest.config.js');

const node = base.projects.find((p) => p.displayName === 'node');

module.exports = {
    ...node,
    displayName: 'stryker-pl22',
    rootDir: __dirname,
    testMatch: [
        '**/tests/features/prerequisites/handlers/installHandler-decisions-final.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-decisions-node.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-decisions-plugins.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-decisions-target.test.ts',
        '**/tests/core/state/stateManager-initializeLoad.test.ts',
        '**/tests/core/state/stateManager-saveGuards.test.ts',
        '**/tests/features/updates/services/updateManager-plumbing.test.ts',
        '**/tests/features/updates/services/componentUpdater-plumbing.test.ts',
        '**/tests/features/ai/server/siteTools-contentAccess.test.ts',
        '**/tests/features/ai/server/siteTools-contract.test.ts',
        '**/tests/features/authentication/services/authenticationService-checks.test.ts',
        '**/tests/features/authentication/services/authenticationService-context.test.ts',
        '**/tests/features/authentication/services/authenticationService-entities.test.ts',
        '**/tests/features/authentication/services/authenticationService-operations.test.ts',
        '**/tests/features/updates/services/componentUpdater-core.test.ts',
        '**/tests/features/updates/services/componentUpdater-extended.test.ts',
        '**/tests/features/updates/services/componentUpdater-rollback.test.ts',
        '**/tests/features/updates/services/updateManager-channels.test.ts',
        '**/tests/features/updates/services/updateManager-checking.test.ts',
        '**/tests/features/updates/services/updateManager-components.test.ts',
        '**/tests/features/updates/services/updateManager-earlyAccess.test.ts',
        '**/tests/core/state/stateManager-loadDefaults.test.ts',
        '**/tests/core/state/stateManager-loadProjectFromPath.test.ts',
        '**/tests/core/state/stateManager-basic.test.ts',
        '**/tests/core/state/stateManager-componentVersions.test.ts',
        '**/tests/core/state/stateManager-context.test.ts',
        '**/tests/core/state/stateManager-dirtyTracking.test.ts',
        '**/tests/core/state/stateManager-errorHandling.test.ts',
        '**/tests/core/state/stateManager-getCurrentProject-diskPointer.test.ts',
        '**/tests/core/state/stateManager-getCurrentProject-reload.test.ts',
        '**/tests/core/state/stateManager-processes.test.ts',
        '**/tests/core/state/stateManager-projects.test.ts',
        '**/tests/core/state/stateManager-recentProjects.test.ts',
        '**/tests/core/state/stateManager-utilities.test.ts',
        '**/tests/core/state/stateManager.disposal.test.ts',
        '**/tests/features/eds/handlers/daLive/daLiveAuthPrompt-inputValidation.test.ts',
        '**/tests/features/eds/handlers/daLive/daLiveAuthPrompt-prompts.test.ts',
        '**/tests/features/eds/handlers/daLive/daLiveAuthPrompt-tokenStorage.test.ts',
        '**/tests/features/eds/services/daLive/daLiveTokenValidation.test.ts',
        '**/tests/commands/claudeCodeFootprint.test.ts',
        '**/tests/commands/commandManager.test.ts',
        '**/tests/core/utils/mcpSocketPath.test.ts',
        '**/tests/features/ai/server/mcpSocketDiscovery.test.ts',
        '**/tests/features/ai/server/realSdkRegistration.test.ts',
        '**/tests/features/ai/server/siteTools.test.ts',
        '**/tests/features/components/services/commerceCredentialStore.test.ts',
        '**/tests/features/components/services/declaredSecretStore.test.ts',
        '**/tests/features/eds/handlers/daLive/daLiveAuthGuard.test.ts',
        '**/tests/features/eds/handlers/daLive/daLiveAuthPrompt-signIn.test.ts',
        '**/tests/features/eds/handlers/daLive/daLiveAuthPrompt-modalForm.test.ts',
        '**/tests/features/eds/services/patches/codePatchPipelineHelpers.test.ts',
        '**/tests/features/eds/services/patches/codePatchRegistry.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-adobeCliProgress.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-byId.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-edgeCases.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-errorHandling.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-fnmShell.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-finalStatus.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-happyPath.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-nodeVersions.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-versionSatisfaction.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler.test.ts',
        '**/tests/features/project-creation/services/aiBundle/homeAiContextWriter.test.ts',
        '**/tests/features/project-creation/services/aiBundle/mcpConfigWriter.test.ts',
        '**/tests/features/updates/services/envMerge.test.ts',
        // added 2026-08-31 with the sample's widening — UI-LAYER LOGIC, which runs
        // under the node project. Components (.tsx) are not here: see the stryker
        // config's comment for the two tooling blockers that stop them being measured.
        '**/tests/core/ui/utils/spectrumTokens.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel.test.ts',
        '**/tests/features/data-installer/ui/importProgress.test.ts',
        '**/tests/features/project-creation/ui/helpers/buttonTextHelpers.test.ts',
        '**/tests/features/prerequisites/handlers/installHandler-plugins.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-commerceScope.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-fallbacks.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-installation.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-mesh.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-vocabularyContract.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-linked.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-update.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-promotion.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-assign.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-menuEdges.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-prepare.test.ts',
        '**/tests/features/dashboard/ui/components/integrations/integrationCardModel-retryable.test.ts',
    ],
};
