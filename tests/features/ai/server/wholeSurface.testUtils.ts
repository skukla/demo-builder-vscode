/**
 * Every tool `extension.ts` registers, on one server: for the suites that ask something of the WHOLE
 * agent surface. `realSdkRegistration.test.ts` fails when a `register*` call of `extension.ts` is
 * missing here.
 */

import { ACTION_DESCRIPTORS } from '@/features/ai/server/actionDescriptors';
import { registerAddedDemoTools } from '@/features/ai/server/addedDemoTools';
import { registerAdobeResourceTools } from '@/features/ai/server/adobeResourceTools';
import { registerAdobeTools } from '@/features/ai/server/adobeTools';
import { registerAgentTraceTool } from '@/features/ai/server/agentTraceTool';
import { registerApplyUpdatesTool } from '@/features/ai/server/applyUpdatesTool';
import { registerAuthTools } from '@/features/ai/server/authTools';
import { registerCancelProjectCreationTool } from '@/features/ai/server/cancelProjectCreationTool';
import { registerCloudResourceTools } from '@/features/ai/server/cloudResourceTools';
import { registerCommerceEndpointsTool } from '@/features/ai/server/commerceEndpointsTool';
import { registerCommerceQueryTool } from '@/features/ai/server/commerceQueryTool';
import { registerCommerceRestTool } from '@/features/ai/server/commerceRestTool';
import { registerCommerceRestWriteTool } from '@/features/ai/server/commerceRestWriteTool';
import { registerComponentRequirementsTool } from '@/features/ai/server/componentRequirementsTool';
import { registerConfigureProjectTool } from '@/features/ai/server/configureProjectTool';
import { registerContentAuthoringTools } from '@/features/ai/server/contentAuthoringTools';
import { registerContinueProjectCreationTool } from '@/features/ai/server/continueProjectCreationTool';
import { registerCopyProjectTool } from '@/features/ai/server/copyProjectTool';
import { registerCreateProjectFromFileTool } from '@/features/ai/server/createProjectFromFileTool';
import { registerCreateProjectTool } from '@/features/ai/server/createProjectTool';
import { registerCurrentProjectTool } from '@/features/ai/server/currentProjectTool';
// Registered by extension.ts beside the three tables above; missing here until 2026-10-29
// (datapack-engine step 05), so its fifteen rows never met the real SDK in a test.
import { DATA_INSTALLER_DESCRIPTORS } from '@/features/ai/server/dataInstallerDescriptors';
import { registerDeleteProjectTool } from '@/features/ai/server/deleteProjectTool';
import { registerDemoPackageTools } from '@/features/ai/server/demoPackageTools';
import { registerDiagnosticsTools } from '@/features/ai/server/diagnosticsTools';
import { registerDiscoveryTools } from '@/features/ai/server/discoveryTools';
import { registerEventProviderTools } from '@/features/ai/server/eventProviderTools';
import { registerFinishStorefrontUpdateTool } from '@/features/ai/server/finishStorefrontUpdateTool';
import { registerLifecycleTools } from '@/features/ai/server/lifecycleTools';
import type { McpToolServer } from '@/features/ai/server/mcpToolServer';
import { registerProjectStatusTool } from '@/features/ai/server/projectStatusTool';
import { READ_DESCRIPTORS } from '@/features/ai/server/readDescriptors';
import { registerReportIssueTool } from '@/features/ai/server/reportIssueTool';
import { registerResetProjectTool } from '@/features/ai/server/resetProjectTool';
import { registerSettingsTools } from '@/features/ai/server/settingsTools';
import { registerSiteTools } from '@/features/ai/server/siteTools';
import { STATUS_DESCRIPTORS } from '@/features/ai/server/statusDescriptors';
import { registerStorefrontTools } from '@/features/ai/server/storefrontTools';
import { registerDescriptorTools } from '@/features/ai/server/toolDescriptors';
import { ToolTraceRecorder } from '@/features/ai/server/toolTraceRecorder';
import { registerValidateSelectionTool } from '@/features/ai/server/validateSelectionTool';
import { registerViewTools } from '@/features/ai/server/viewTools';
import type { HandlerContext } from '@/types/handlers';
import type { StateManager } from '@/types/state';

/**
 * Register the whole surface, as `extension.ts` does.
 *
 * @param s - the server to register on
 * @param ctxFactory - a context per call
 * @param stateManager - for the tools that take one instead of a context
 */
export function registerWholeSurface(
    s: McpToolServer,
    ctxFactory: () => HandlerContext,
    stateManager: StateManager,
): void {
    registerDescriptorTools(
        s,
        [...READ_DESCRIPTORS, ...STATUS_DESCRIPTORS, ...ACTION_DESCRIPTORS, ...DATA_INSTALLER_DESCRIPTORS],
        ctxFactory,
    );
    registerDiscoveryTools(s);
    registerDiagnosticsTools(s, '/tmp/nonexistent-log-dir');
    registerAuthTools(s, ctxFactory);
    registerAdobeTools(s, ctxFactory);
    registerCreateProjectTool(s, ctxFactory);
    registerCancelProjectCreationTool(s, ctxFactory);
    registerContinueProjectCreationTool(s);
    registerCreateProjectFromFileTool(s, ctxFactory);
    registerCopyProjectTool(s, ctxFactory);
    registerCurrentProjectTool(s, ctxFactory);
    registerAgentTraceTool(s, new ToolTraceRecorder(), '/nonexistent-trace-dir');
    registerProjectStatusTool(s, stateManager);
    registerCommerceEndpointsTool(s, stateManager);
    registerCommerceQueryTool(s, stateManager);
    registerCommerceRestTool(s, ctxFactory);
    registerCommerceRestWriteTool(s, ctxFactory);
    registerValidateSelectionTool(s, ctxFactory);
    registerComponentRequirementsTool(s);
    registerAdobeResourceTools(s, ctxFactory);
    registerEventProviderTools(s, ctxFactory);
    registerConfigureProjectTool(s, ctxFactory);
    registerCloudResourceTools(s, ctxFactory);
    registerStorefrontTools(s, ctxFactory);
    registerSiteTools(s, ctxFactory);
    registerSettingsTools(s, () => undefined);
    registerContentAuthoringTools(s, ctxFactory);
    registerResetProjectTool(s, ctxFactory);
    registerAddedDemoTools(s, ctxFactory);
    registerDemoPackageTools(s, ctxFactory);
    registerDeleteProjectTool(s, ctxFactory);
    registerApplyUpdatesTool(s, ctxFactory);
    registerFinishStorefrontUpdateTool(s, ctxFactory);
    registerViewTools(s, async () => undefined);
    registerLifecycleTools(s, ctxFactory, async () => undefined);
    registerReportIssueTool(s, { openUrl: async () => undefined, copyText: async () => undefined, loadProjects: async () => [], version: '0.0.0' });
}
