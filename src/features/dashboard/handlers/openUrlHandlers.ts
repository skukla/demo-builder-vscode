/**
 * Dashboard Open-URL Handlers
 *
 * Handlers whose job is opening an external URL in the browser (demo storefront,
 * EDS live site, DA.live, Commerce admin, Developer Console) plus the pure
 * `getProjectUrls` read that computes the same URLs as DATA. Extracted from
 * `dashboardHandlers.ts` for the 500-line handler cap; the parent re-exports
 * everything here so import sites are unchanged.
 */

import * as vscode from 'vscode';
import { hasAdobeWorkspaceContext, hasAdobeProjectContext } from './meshStatusHelpers';
import { openInIncognito } from '@/core/utils/browserUtils';
import { openCommerceAdmin, resolveAdminPanelUrl } from '@/core/utils/commerceAdmin';
import { plain } from '@/core/utils/plainText';
import { validateURL } from '@/core/validation/URLValidator';
import {
    validateOrgId,
    validateProjectId,
    validateWorkspaceId,
} from '@/core/validation/validators/AdobeResourceValidator';
import { deployWorkspaceId } from '@/features/app-builder/services/componentWorkspace';
import {
    getEwCanvasBranch,
    resolveProjectAuthoringExperience,
} from '@/features/eds/handlers/edsHelpers';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import { MessageHandler, HandlerContext } from '@/types/handlers';
import {
    getEdsDaLiveUrl,
    getEdsLiveUrl,
    getProjectFrontendPort,
} from '@/types/typeGuards';

const INVALID_URL = plain('Invalid URL');
const INVALID_ADOBE_ID = plain('Invalid Adobe resource ID');

/**
 * Handle 'openBrowser' message - Open demo in browser (non-EDS projects)
 */
export const handleOpenBrowser: MessageHandler = async (context) => {
    const currentProject = await context.stateManager.getCurrentProject();
    const frontendPort = getProjectFrontendPort(currentProject);

    if (frontendPort) {
        const url = `http://localhost:${frontendPort}`;
        await vscode.env.openExternal(vscode.Uri.parse(url));
        context.logger.debug(`[Dashboard] Opening browser: ${url}`);
    }

    return { success: true };
};

/**
 * Handle 'openLiveSite' message - Open EDS live site in browser
 *
 * Opens in incognito/private browsing mode to ensure a clean session
 * without cached content or logged-in states that could affect the demo.
 */
export const handleOpenLiveSite: MessageHandler = async (context, data) => {
    const payload = data as { url?: string };

    const url = payload?.url;
    if (!url) {
        context.logger.warn('[Dashboard] openLiveSite called without URL');
        return { success: false, error: plain('No URL provided'), code: ErrorCode.CONFIG_INVALID };
    }

    // Validate URL before opening (security: prevents malicious URL injection)
    try {
        validateURL(url);
    } catch (validationError) {
        context.logger.error(
            '[Dashboard] Live site URL validation failed',
            validationError as Error,
        );
        return { success: false, error: INVALID_URL, code: ErrorCode.CONFIG_INVALID };
    }

    // Incognito keeps the demo clean — no cached content, nobody signed in — and
    // falls back to the normal browser where it is not available. The dashboard's tile shows
    // its own spinner until this answers, once Chrome's window is likely up (owner, 2026-10-31).
    const openedIncognito = await openInIncognito(url);
    context.logger.debug(`[Dashboard] Opening live site: ${url} (incognito: ${openedIncognito})`);

    return { success: true };
};

/**
 * Handle 'openDaLive' message - Open DA.live for authoring (EDS projects)
 */
export const handleOpenDaLive: MessageHandler = async (context, data) => {
    const payload = data as { url?: string };

    if (!payload?.url) {
        context.logger.warn('[Dashboard] openDaLive called without URL');
        return { success: false, error: plain('No URL provided'), code: ErrorCode.CONFIG_INVALID };
    }

    // Validate URL before opening (security: prevents malicious URL injection)
    try {
        validateURL(payload.url);
    } catch (validationError) {
        context.logger.error('[Dashboard] DA.live URL validation failed', validationError as Error);
        return { success: false, error: INVALID_URL, code: ErrorCode.CONFIG_INVALID };
    }

    await vscode.env.openExternal(vscode.Uri.parse(payload.url));
    context.logger.debug(`[Dashboard] Opening DA.live: ${payload.url}`);

    return { success: true };
};

/**
 * Handle 'openAdminPanel' message - Open the Commerce admin panel in the browser
 *
 * The admin URL resolves via resolveAdminPanelUrl: an explicit
 * ADOBE_COMMERCE_ADMIN_URL (PaaS Configure field / override) wins, otherwise
 * SaaS projects derive it from the ACCS tenant endpoint. When unresolvable,
 * a notification offers a jump to Configure instead of failing.
 */
export const handleOpenAdminPanel: MessageHandler<{ notify?: boolean }> = async (context, payload) => {
    const project = await context.stateManager.getCurrentProject();
    // Validated before it opens (a user-supplied URL), in a private window; shared with a
    // datapack install's "Open Admin" (`openCommerceAdmin`). No URL in the log. Answered once
    // Chrome's window is likely up, so a button shows its spinner until then; a link with no
    // spinner of its own asks for the notification instead (`notify`, owner 2026-10-31).
    const opening = await openCommerceAdmin(project, { notify: payload?.notify === true });

    if (opening.outcome === 'no-url') {
        // Fire-and-forget — the notification must not block the handler response.
        void vscode.window
            .showInformationMessage('No Admin Panel URL is set for this project.', 'Open Configure')
            .then((selection) => {
                if (selection === 'Open Configure') {
                    // Returned (not voided) so a rejection reaches the handler below.
                    return vscode.commands.executeCommand('demoBuilder.configureProject', project?.path);
                }
                return undefined;
            })
            .then(undefined, (error) => {
                context.logger.error(
                    '[Dashboard] Failed to open Configure from admin-panel prompt',
                    error as Error,
                );
            });
        return { success: true };
    }

    if (opening.outcome === 'invalid') {
        context.logger.error('[Dashboard] Admin panel URL validation failed', opening.error as Error);
        return { success: false, error: INVALID_URL, code: ErrorCode.CONFIG_INVALID };
    }

    context.logger.debug('[Dashboard] Opened admin panel');
    return { success: true };
};

/**
 * The bound AEM author in Assets View on experience.adobe.com (EDS-21) — the same
 * place the DA.live asset picker's "Open in AEM Assets" goes, not the classic
 * `assets.html` console. `demoBuilder.daLive.aemAuthorUrl` is the AEM host the Assets
 * panel is bound to — the same value `daLiveSiteConfig.ts` writes as
 * `aem.repositoryId` — stored as a bare host, though a full origin is tolerated; it
 * becomes `?repoId=`. `demoBuilder.daLive.IMSOrgId` is the Unified Shell tenant
 * (`#/@<org>`); without it the shell uses the signed-in org.
 * Undefined when the author is unset: there is no AEM to open.
 */
export function resolveAemAssetsUrl(
    aemAuthorUrl: string | undefined,
    imsOrg?: string,
): string | undefined {
    const host = (aemAuthorUrl ?? '')
        .trim()
        .replace(/^https?:\/\//iu, '')
        .replace(/\/+$/u, '');
    if (!host) return undefined;
    const org = (imsOrg ?? '').trim();
    const tenant = org ? `@${encodeURIComponent(org)}/` : '';
    return `https://experience.adobe.com/?repoId=${encodeURIComponent(host)}#/${tenant}assets/browse/content/dam`;
}

/** The settings, read where the handler runs (the webview cannot read settings). */
function configuredAemAssetsUrl(): string | undefined {
    const daLive = vscode.workspace.getConfiguration('demoBuilder.daLive');
    return resolveAemAssetsUrl(daLive.get<string>('aemAuthorUrl'), daLive.get<string>('IMSOrgId'));
}

/**
 * Handle 'openAemAssets' message - Open the bound AEM author in Assets View.
 *
 * Mirrors {@link handleOpenAdminPanel}: when nothing is bound, a notification offers
 * the setting instead of failing.
 */
export const handleOpenAemAssets: MessageHandler = async (context) => {
    const url = configuredAemAssetsUrl();

    if (!url) {
        // Fire-and-forget — the notification must not block the handler response.
        void vscode.window
            .showInformationMessage(
                'No AEM author is bound to this Demo Builder — demoBuilder.daLive.aemAuthorUrl names whose Assets to open.',
                'Open Settings',
            )
            .then((selection) => {
                if (selection === 'Open Settings') {
                    return vscode.commands.executeCommand(
                        'workbench.action.openSettings',
                        'demoBuilder.daLive.aemAuthorUrl',
                    );
                }
                return undefined;
            })
            .then(undefined, (error) => {
                context.logger.error(
                    '[Dashboard] Failed to open Settings from the AEM Assets prompt',
                    error as Error,
                );
            });
        return { success: true };
    }

    // Validate URL before opening (security: prevents malicious URL injection).
    try {
        validateURL(url);
    } catch (validationError) {
        context.logger.error(
            '[Dashboard] AEM Assets URL validation failed',
            validationError as Error,
        );
        return { success: false, error: INVALID_URL, code: ErrorCode.CONFIG_INVALID };
    }

    context.logger.debug('[Dashboard] Opening AEM Assets');
    await vscode.env.openExternal(vscode.Uri.parse(url));
    return { success: true };
};

/**
 * The project as seen from one integration: its Adobe workspace is the one that
 * integration deploys into (its own since AB-23, else the project's). Unchanged
 * when no integration is named, or the project has no such integration.
 */
function scopedToComponent(
    project: Project | undefined,
    componentId: string | undefined,
): Project | undefined {
    if (!project?.adobe || !componentId || !project.appBuilderComponents?.[componentId])
        return project;
    return {
        ...project,
        adobe: { ...project.adobe, workspace: deployWorkspaceId(project, componentId) },
    };
}

/**
 * Handle 'openDevConsole' message - Open Adobe Developer Console. Given a
 * `componentId`, opens THAT integration's workspace: "Open" on an integration
 * card goes to its Adobe I/O project in the Console (owner, 2026-09-21).
 */
export const handleOpenDevConsole: MessageHandler<{ componentId?: string }> = async (
    context,
    payload,
) => {
    const project = scopedToComponent(
        await context.stateManager.getCurrentProject(),
        payload?.componentId,
    );
    let consoleUrl = 'https://developer.adobe.com/console';

    if (hasAdobeWorkspaceContext(project)) {
        // Validate Adobe IDs before URL construction (security: prevents URL injection)
        try {
            validateOrgId(project.adobe.organization);
            validateProjectId(project.adobe.projectId);
            validateWorkspaceId(project.adobe.workspace);
        } catch (validationError) {
            context.logger.error(
                '[Dev Console] Adobe ID validation failed',
                validationError as Error,
            );
            return {
                success: false,
                error: INVALID_ADOBE_ID,
                code: ErrorCode.CONFIG_INVALID,
            };
        }

        // Direct link to workspace
        consoleUrl = `https://developer.adobe.com/console/projects/${project.adobe.organization}/${project.adobe.projectId}/workspaces/${project.adobe.workspace}/details`;
        context.logger.debug('[Dev Console] Opening workspace-specific URL');
    } else if (hasAdobeProjectContext(project)) {
        // Validate Adobe IDs before URL construction (security: prevents URL injection)
        try {
            validateOrgId(project.adobe.organization);
            validateProjectId(project.adobe.projectId);
        } catch (validationError) {
            context.logger.error(
                '[Dev Console] Adobe ID validation failed',
                validationError as Error,
            );
            return {
                success: false,
                error: INVALID_ADOBE_ID,
                code: ErrorCode.CONFIG_INVALID,
            };
        }

        // Fallback: project overview
        consoleUrl = `https://developer.adobe.com/console/projects/${project.adobe.organization}/${project.adobe.projectId}/overview`;
        context.logger.debug('[Dev Console] Opening project-specific URL (no workspace)');
    } else {
        context.logger.debug('[Dev Console] Opening generic console URL (missing IDs)');
    }

    // Validate final URL before opening (defense-in-depth)
    try {
        validateURL(consoleUrl);
    } catch (validationError) {
        context.logger.error('[Dev Console] URL validation failed', validationError as Error);
        return { success: false, error: INVALID_URL, code: ErrorCode.CONFIG_INVALID };
    }

    await vscode.env.openExternal(vscode.Uri.parse(consoleUrl));
    return { success: true };
};

/**
 * Build the Developer Console deep link for a project (workspace → project →
 * generic). Mirrors {@link handleOpenDevConsole}'s branching but, being a READ,
 * falls back to the generic console URL on a malformed id instead of erroring.
 */
function resolveDevConsoleUrl(
    project: Project | undefined | null,
    context: HandlerContext,
): string {
    const generic = 'https://developer.adobe.com/console';
    try {
        if (hasAdobeWorkspaceContext(project)) {
            validateOrgId(project.adobe.organization);
            validateProjectId(project.adobe.projectId);
            validateWorkspaceId(project.adobe.workspace);
            return `https://developer.adobe.com/console/projects/${project.adobe.organization}/${project.adobe.projectId}/workspaces/${project.adobe.workspace}/details`;
        }
        if (hasAdobeProjectContext(project)) {
            validateOrgId(project.adobe.organization);
            validateProjectId(project.adobe.projectId);
            return `https://developer.adobe.com/console/projects/${project.adobe.organization}/${project.adobe.projectId}/overview`;
        }
    } catch {
        context.logger.warn(
            '[Get URLs] Dev Console id validation failed; using the generic console URL',
        );
    }
    return generic;
}

/**
 * Handle 'getProjectUrls' message - Return the project's useful URLs as DATA.
 *
 * The read behind the get_project_urls MCP tool. Computes each URL from the
 * SAME getters the open-in-browser handlers use, so an agent gets what a click
 * would open without the browser side effect. Absent URLs are omitted (the
 * getters return undefined). Deliberately pure: it never opens a browser and
 * never runs the admin-panel "Open Configure" prompt — an unresolvable admin
 * URL is simply omitted.
 */
export const handleGetProjectUrls: MessageHandler = async (context) => {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND };
    }

    const urls: Record<string, string> = {};

    // Local dev storefront — present only while the demo is running (port assigned).
    const frontendPort = getProjectFrontendPort(project);
    if (frontendPort) urls.storefront = `http://localhost:${frontendPort}`;

    // EDS live site + DA.live authoring (undefined for non-EDS projects).
    const liveSite = getEdsLiveUrl(project);
    if (liveSite) urls.liveSite = liveSite;
    const daLive = getEdsDaLiveUrl(
        project,
        resolveProjectAuthoringExperience(project),
        getEwCanvasBranch(),
    );
    if (daLive) urls.daLive = daLive;

    // Commerce admin: an explicit field, or the ACCS URL in the chosen interface; no prompt.
    const commerceAdmin = resolveAdminPanelUrl(project);
    if (commerceAdmin) urls.commerceAdmin = commerceAdmin;

    // Developer Console — always resolvable (deep link or generic fallback).
    urls.devConsole = resolveDevConsoleUrl(project, context);

    // AEM Assets — the bound AEM author's console; absent when no AEM is bound (setting unset).
    const aemAssets = configuredAemAssetsUrl();
    if (aemAssets) urls.aemAssets = aemAssets;

    return { success: true, data: { urls } };
};
