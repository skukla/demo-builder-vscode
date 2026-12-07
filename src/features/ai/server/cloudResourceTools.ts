/**
 * Cloud-resource tools (Phase 4) — list and delete the external resources the
 * extension provisions (GitHub repos now; DA.live sites next). Thin adapters
 * over the existing EDS service layer (`getGitHubServices(...)`: reads, lifecycle),
 * reached with a fresh headless context per call — no webview, no modals.
 *
 * Gating: reads need no confirmation; an irreversible deletion uses an
 * EXTRA-STRICT gate — `confirm:true` AND a `confirmName` that must exactly match
 * the resource's `owner/repo`, mirroring GitHub's own "type the repo name to
 * delete" safeguard. Auth is pre-flighted silently and, when missing, returned
 * as a structured `needsAuth` handoff (the agent then offers `sign_in`), exactly
 * like `create_project`.
 *
 * Token efficiency: list output is paginated (`offset`/`limit`) and projected to
 * summary fields only — never the raw GitHub API shape.
 */

import { z } from 'zod';
import { runWithAdobeTarget } from './adobeTargetStore';
import { isOrgMismatchError, orgMismatchResult } from './adobeTools';
import { agentSiteCode } from './agentProjectCleanup';
import { asText } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { ServiceLocator } from '@/core/di/serviceLocator';
import { knownCause } from '@/core/utils/failureSentence';
import {
    getDaLiveAuthService,
    getGitHubServices,
    tryCreateDaLiveTokenProvider,
} from '@/features/eds/handlers/edsHelpers';
import { createRepoFromSource } from '@/features/eds/handlers/storefrontSetup/storefrontSetupPhase1';
import { type TokenProvider } from '@/features/eds/services/daLive/daLiveApiClient';
import { DaLiveContentOperations } from '@/features/eds/services/daLive/daLiveContentOperations';
import { DaLiveOrgOperations } from '@/features/eds/services/daLive/daLiveOrgOperations';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import { companyManagedCode, companyManagedHandoff } from '@/features/eds/services/github/companyManagedAccount';
import { projectsSharingRepo } from '@/features/eds/services/storefront/sharedRepoProjects';
import { deleteStorefrontRepository } from '@/features/eds/services/storefront/storefrontCodeRemoval';
import { tearDownStorefront } from '@/features/eds/services/storefront/storefrontTeardown';
import { TemplateSyncService } from '@/features/updates/services/templateSyncService';
import type { HandlerContext } from '@/types/handlers';

/** Silent GitHub auth pre-flight → `true` when a valid token is present. */
async function githubAuthed(ctx: HandlerContext): Promise<boolean> {
    try {
        return (await getGitHubServices(ctx.context.secrets).tokenService.validateToken()).valid;
    } catch {
        return false;
    }
}

const NEEDS_GITHUB = {
    needsAuth: 'github',
    message:
        'GitHub sign-in required. Check get_auth_status, then sign_in(provider:"github", confirm:true) once the user agrees.',
};

const NEEDS_ADOBE = {
    needsAuth: 'dalive',
    message:
        'DA.live sign-in required for DA.live operations. Check get_auth_status, then sign_in(provider:"dalive", confirm:true) and paste the token once the user agrees.',
};

/**
 * Build DA.live org + content operations on the DA.live session, the one sign-in
 * DA.live and Helix accept (PL-104 fix 7: the Adobe IMS fallback is gone, see
 * `storefrontTeardown`). Returns null when it holds no token (the caller turns that
 * into a `needsAuth` handoff).
 */
async function buildDaLiveOps(
    ctx: HandlerContext,
): Promise<{
    org: DaLiveOrgOperations;
    content: DaLiveContentOperations;
    /** Handed on to the shared storefront teardown, which reads it per call. */
    tokenProvider: TokenProvider;
} | null> {
    let tokenProvider: TokenProvider;
    try {
        tokenProvider = createDaLiveServiceTokenProvider(getDaLiveAuthService(ctx.context));
        if (!(await tokenProvider.getAccessToken())) return null;
    } catch {
        return null; // No session to read: the agent is handed the sign-in, not a failure.
    }
    return {
        tokenProvider,
        org: new DaLiveOrgOperations(tokenProvider, ctx.logger),
        content: new DaLiveContentOperations(tokenProvider, ctx.logger),
    };
}

/**
 * Register the cloud-resource tools on `server`.
 *
 * @param server     McpServer (typed `any`; see registerProjectTools docstring).
 * @param ctxFactory Builds a headless HandlerContext for each invocation.
 */
export function registerCloudResourceTools(
    server: McpToolServer,
    ctxFactory: () => HandlerContext,
): void {
    server.registerTool(
        'list_github_repos',
        {
            needsAuth: ['github'],
            annotations: { readOnlyHint: true, destructiveHint: false },
            description:
                'List the GitHub repositories you can push to, as seen by the GitHub account Demo Builder ' +
                'is signed in to (the one that creates and pushes storefront repos). Use this instead of ' +
                'the gh CLI, which can be signed in to a different account. Most recently updated first, paginated.',
            inputSchema: {
                offset: z.number().int().min(0).optional().describe('Start index for pagination (default 0)'),
                limit: z.number().int().min(1).max(100).optional().describe('Max repos to return (default 30)'),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const ctx = ctxFactory();
            if (!(await githubAuthed(ctx))) {
                return asText(NEEDS_GITHUB);
            }
            const repos = await getGitHubServices(ctx.context.secrets).repoOperations.listUserRepositories();
            const offset = Math.max(0, Math.trunc(args?.offset ?? 0));
            const limit = Math.min(100, Math.max(1, Math.trunc(args?.limit ?? 30)));
            const page = repos.slice(offset, offset + limit).map((r) => ({
                fullName: r.fullName,
                isPrivate: r.isPrivate,
                updatedAt: r.updatedAt,
            }));
            return asText({ total: repos.length, offset, limit, repos: page });
        },
    );

    server.registerTool(
        'create_github_repo',
        {
            needsAuth: ['github'],
            annotations: { readOnlyHint: false, destructiveHint: false },
            description:
                'Create a GitHub repo from a source repository (the EDS storefront path): generated when the source is a GitHub template, otherwise created empty and reset onto the source, as the wizard does. Returns the repo and whether its content has finished materialising.',
            inputSchema: {
                templateOwner: z.string().describe('Owner of the source repository (a GitHub template or not)'),
                templateRepo: z.string().describe('Name of the source repository'),
                name: z.string().describe('Name for the new repository'),
                targetOwner: z
                    .string()
                    .optional()
                    .describe(
                        'Namespace to create under — an org from get_auth_status.github.orgs. Omit for your personal account',
                    ),
                isPrivate: z.boolean().optional().describe('Create it private (default false)'),
                waitForContent: z
                    .boolean()
                    .optional()
                    .describe(
                        'Block until the template content is readable (default true). Set false to return as soon as the repo exists',
                    ),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const templateOwner = String(args?.templateOwner ?? '').trim();
            const templateRepo = String(args?.templateRepo ?? '').trim();
            const name = String(args?.name ?? '').trim();
            if (!templateOwner || !templateRepo || !name) {
                return asText({ error: 'templateOwner, templateRepo and name are required' });
            }

            const ctx = ctxFactory();
            if (!(await githubAuthed(ctx))) {
                return asText(NEEDS_GITHUB);
            }

            const github = getGitHubServices(ctx.context.secrets);
            const { repoLifecycle } = github;
            let repo;
            try {
                // The wizard's own creation (PL-104 fix 13): a GitHub template is generated;
                // any other source becomes an empty repository reset onto it. Whether the
                // source is a template is read live, since an agent cannot know.
                repo = await createRepoFromSource(
                    {
                        repoOps: github.repoOperations,
                        repoLifecycle,
                        templateSync: new TemplateSyncService(github, ctx.logger, ServiceLocator.getCommandExecutor()),
                    },
                    {
                        newRepoName: name,
                        isPrivate: args?.isPrivate === true,
                        namespace: args?.targetOwner ? String(args.targetOwner).trim() : undefined,
                        fromAddedDemo: true,
                    },
                    templateOwner,
                    templateRepo,
                    ctx.logger,
                );
            } catch (err) {
                const error = err instanceof Error ? err.message : String(err);
                const refused = companyManagedCode(err).code
                    ? companyManagedHandoff((await github.tokenService.validateToken({ clearInvalid: false })).user?.login)
                    : {};
                return asText({ ...refused, created: false, error }, knownCause(err));
            }

            // The repo EXISTS before its template content does. Reporting success
            // at creation would hand the agent a repo whose files 404 for the next
            // few seconds, and the next step is always a push or a publish against
            // exactly those files. Waiting is the default for that reason.
            //
            // Reported separately from `created` rather than folded into it: the
            // repo is real either way, and a caller that stopped waiting needs to
            // know it exists so it does not retry creation and collide on the name.
            // `GitHubRepo` carries no `owner` — only `fullName` — so the owner is
            // taken from there rather than from `targetOwner`, which is optional
            // and absent whenever the repo went to the personal account.
            const createdOwner = repo.fullName.split('/')[0];

            let contentReady: boolean | undefined;
            if (args?.waitForContent !== false) {
                try {
                    contentReady = await repoLifecycle.waitForContent(createdOwner, repo.name);
                } catch {
                    contentReady = false;
                }
            }

            return asText({
                created: true,
                repo: repo.fullName,
                url: repo.htmlUrl,
                defaultBranch: repo.defaultBranch,
                isPrivate: repo.isPrivate,
                ...(contentReady === undefined ? {} : { contentReady }),
                ...(contentReady === false
                    ? { note: 'Repo created, but its template content is not readable yet. Retry the next operation shortly.' }
                    : {}),
            });
        },
    );

    server.registerTool(
        'delete_github_repo',
        {
            needsAuth: ['github'],
            annotations: { readOnlyHint: false, destructiveHint: true },
            description:
                'Permanently delete a GitHub repository (irreversible), and for a storefront its code on aem.live and its AEM site configuration. A storefront is kept (kept:true, deleted:false) when there is no working DA.live sign-in, because its code cannot be removed once the repository is gone. A repository that is already gone answers repositoryAlreadyGone:true with siteCode (whether aem.live still serves its code, which can no longer be listed for removal), and its leftover AEM site configuration is removed if there is one (siteConfiguration, also set when it could not be checked): the way to clear an orphaned site entry. Requires confirm:true and confirmName="owner/repo".',
            inputSchema: {
                owner: z.string().describe('Repository owner (GitHub username or org)'),
                repo: z.string().describe('Repository name (not the full owner/repo)'),
                confirm: z.boolean().optional().describe('Must be true to proceed'),
                confirmName: z
                    .string()
                    .optional()
                    .describe('Must equal "owner/repo" exactly — guards this irreversible deletion'),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const owner = String(args?.owner ?? '').trim();
            const repo = String(args?.repo ?? '').trim();
            if (!owner || !repo) {
                return asText({ error: 'owner and repo are required' });
            }
            const fullName = `${owner}/${repo}`;
            if (args?.confirm !== true || args?.confirmName !== fullName) {
                return asText({
                    error: `delete_github_repo permanently deletes ${fullName}. To proceed, call again with confirm:true and confirmName:"${fullName}".`,
                    irreversible: true,
                });
            }
            const ctx = ctxFactory();
            if (!(await githubAuthed(ctx))) {
                return asText(NEEDS_GITHUB);
            }
            try {
                // The button's path: a storefront's code on aem.live goes after the repository (EDS-67).
                const { repoLifecycle, fileOperations } = getGitHubServices(ctx.context.secrets);
                const { code, siteConfig, kept, repositoryAlreadyGone } = await deleteStorefrontRepository({ owner, repo }, {
                    files: fileOperations,
                    deleteRepository: (o, r) => repoLifecycle.deleteRepository(o, r),
                    tokenProvider: tryCreateDaLiveTokenProvider(ctx.context),
                    logger: ctx.logger,
                });
                // A storefront with no working DA.live sign-in is kept, so its code can go later.
                if (kept) return asText({ deleted: false, kept: true, repo: fullName, error: kept }, kept);
                // Already gone: only its orphaned AEM site entry was looked for (EDS-117).
                if (repositoryAlreadyGone) {
                    return asText({
                        deleted: false,
                        repositoryAlreadyGone: true,
                        repo: fullName,
                        ...(code ? { siteCode: agentSiteCode(code) } : {}),
                        ...(siteConfig ? { siteConfiguration: siteConfig } : {}),
                    });
                }
                return asText({
                    deleted: true,
                    repo: fullName,
                    ...(code ? { siteCode: agentSiteCode(code) } : {}),
                    // The site's AEM configuration, keyed by the repository just deleted (EDS-73).
                    ...(siteConfig ? { siteConfiguration: siteConfig } : {}),
                });
            } catch (err) {
                const error = err instanceof Error ? err.message : String(err);
                return asText({ deleted: false, repo: fullName, error }, knownCause(err));
            }
        },
    );

    server.registerTool(
        'list_dalive_sites',
        {
            needsAuth: ['dalive'],
            annotations: { readOnlyHint: true, destructiveHint: false },
            description: 'List DA.live sites in an organization (paginated summary)',
            inputSchema: {
                org: z.string().describe('DA.live organization name'),
                offset: z.number().int().min(0).optional().describe('Start index for pagination (default 0)'),
                limit: z.number().int().min(1).max(100).optional().describe('Max sites to return (default 30)'),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const org = String(args?.org ?? '').trim();
            if (!org) {
                return asText({ error: 'org is required' });
            }
            const ops = await buildDaLiveOps(ctxFactory());
            if (!ops) {
                return asText(NEEDS_ADOBE);
            }
            try {
                // Run under the stored session org context (no global mutation).
                const sites = await runWithAdobeTarget(() => ops.org.listOrgSites(org));
                const offset = Math.max(0, Math.trunc(args?.offset ?? 0));
                const limit = Math.min(100, Math.max(1, Math.trunc(args?.limit ?? 30)));
                const page = sites.slice(offset, offset + limit).map((entry) => ({
                    name: entry.name,
                    lastModified: entry.lastModified,
                }));
                return asText({ org, total: sites.length, offset, limit, sites: page });
            } catch (err) {
                if (isOrgMismatchError(err)) return orgMismatchResult();
                throw err;
            }
        },
    );

    server.registerTool(
        'cleanup_dalive_site',
        {
            needsAuth: ['dalive'],
            annotations: { readOnlyHint: false, destructiveHint: true },
            description:
                'Delete all content for a DA.live site, and take its pages (product pages included; see productPages in the result) off the CDN when the GitHub repo is given (irreversible). The pages to unpublish are what Helix lists as published, so a site whose content is already gone still comes down. stillPublished is false only when the live host was checked afterwards and the pages were gone; publishState (down, still-live, sign-in-refused, unknown) and publishSummary say which, including when it could not be told. Pages still live or AEM refusing the sign-in stop it before the content is deleted (error says so). Requires confirm:true and confirmName="org/site".',
            inputSchema: {
                org: z.string().describe('DA.live organization name'),
                site: z.string().describe('DA.live site name'),
                githubRepo: z
                    .string()
                    .optional()
                    .describe(
                        'owner/repo for the storefront. WITHOUT it the published pages stay live on the CDN — the unpublish is addressed by repo, not by site',
                    ),
                confirm: z.boolean().optional().describe('Must be true to proceed'),
                confirmName: z
                    .string()
                    .optional()
                    .describe('Must equal "org/site" exactly — guards this irreversible deletion'),
            },
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const org = String(args?.org ?? '').trim();
            const site = String(args?.site ?? '').trim();
            if (!org || !site) {
                return asText({ error: 'org and site are required' });
            }
            const fullName = `${org}/${site}`;
            if (args?.confirm !== true || args?.confirmName !== fullName) {
                return asText({
                    error: `cleanup_dalive_site permanently deletes all content for ${fullName}. To proceed, call again with confirm:true and confirmName:"${fullName}".`,
                    irreversible: true,
                });
            }
            const ops = await buildDaLiveOps(ctxFactory());
            if (!ops) {
                return asText(NEEDS_ADOBE);
            }
            try {
                // The same teardown the delete-project button runs. Until
                // 2026-09-19 this deleted the SOURCE only, so an agent could
                // clear a site and leave the storefront serving (AI-9).
                const ctx = ctxFactory();
                const { HelixService } = await import('@/features/eds/services/helix/helixService');
                const torn = await runWithAdobeTarget(() =>
                    tearDownStorefront(
                        { daLiveOrg: org, daLiveSite: site, githubRepo: args?.githubRepo },
                        {
                            daLiveSession: ops.tokenProvider,
                            logger: ctx.logger,
                            initKeyStore: () =>
                                HelixService.initKeyStore(
                                    ctx.context.secrets,
                                    ctx.context.globalState,
                                ),
                            makeContentOps: () => ops.content.sourceOps,
                            // A site, not a project, is being acted on (EDS-26).
                            otherProjectsOnRepo: (repo) => projectsSharingRepo(ctx.stateManager, repo),
                        },
                    ),
                );
                return asText(
                    {
                        deleted: torn.contentDeleted,
                        site: fullName,
                        deletedCount: torn.deletedCount,
                        unpublishedPages: torn.unpublishedPages,
                        stillPublished: torn.stillPublished,
                        publishState: torn.publishState,
                        publishSummary: torn.publishSummary,
                        ...(torn.productPages ? { productPages: torn.productPages.summary } : {}),
                        ...(torn.stillPublished && !args?.githubRepo
                            ? {
                                  note: 'The source is gone but the published pages are still live. Call again with githubRepo:"owner/repo" to take them off the CDN.',
                              }
                            : {}),
                        error: torn.error,
                        ...(torn.agentDetail ? { agentDetail: torn.agentDetail } : {}),
                    },
                    torn.error,
                );
            } catch (err) {
                if (isOrgMismatchError(err)) return orgMismatchResult();
                throw err;
            }
        },
    );
}
