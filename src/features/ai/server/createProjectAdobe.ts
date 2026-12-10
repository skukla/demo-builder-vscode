/**
 * The Adobe context an agent's project creation records, and the sign-in checks before it
 * (AI-95: split out of `createProjectTool.ts`).
 *
 * Reads the MCP session's selection (`select_org` and the rest), never the machine's last
 * one, so what creation records is what it runs under.
 */

import { getAdobeTarget } from './adobeTargetStore';
import type { AdobeContext, CreateArgs } from './createProjectConfig';
import { getStackById, isMeshRequired } from '@/features/components/services/demoPackageLoader';
import { commerceBackendOf } from '@/features/data-installer/services/commerceBackend';
import type { DemoPackage } from '@/types/demoPackages';
import type { HandlerContext } from '@/types/handlers';
import type { WizardState } from '@/types/webview';

/** Project a possibly-undefined org down to the lean `{ id, name }` surfaced on a mismatch. */
export function leanOrg(
    org: WizardState['adobeOrg'] | undefined,
): { id: string; name?: string } | undefined {
    return org?.id ? { id: org.id, name: org.name } : undefined;
}

const NEEDS_ADOBE = {
    needsAuth: 'adobe',
    message:
        'Adobe sign-in required (this project deploys an API Mesh). Use get_auth_status, then sign_in(provider:"adobe", confirm:true).',
};

const NEEDS_ADOBE_ORG = {
    needsAuth: 'adobe',
    message:
        'Adobe sign-in required (an ACCS project records its Adobe organization). Use get_auth_status, then sign_in(provider:"adobe", confirm:true).',
};

const NO_SESSION_ORG = {
    error: 'An Adobe organization is required for an ACCS project. Select one first: select_org.',
};

/**
 * The Adobe organization an ACCS project records, as the wizard records it at its Sign-in step.
 * Only the MCP session's (`select_org`): the machine's last selection is whatever another window
 * chose, and recording it is the fiction a mesh-free creation is kept from.
 */
async function requireAdobeOrg(
    ctx: HandlerContext,
): Promise<{ org: WizardState['adobeOrg'] } | { error: object }> {
    const mgr = ctx.authManager;
    if (!mgr || !(await mgr.isAuthenticated())) return { error: NEEDS_ADOBE_ORG };
    const stored = getAdobeTarget();
    if (!stored?.orgId) return { error: NO_SESSION_ORG };
    return {
        org: {
            id: stored.orgId,
            code: stored.orgCode ?? '',
            name: stored.orgName ?? '',
        } as WizardState['adobeOrg'],
    };
}

/** Resolve current Adobe context, or a structured handoff/precondition error. */
async function requireAdobeWorkspace(
    ctx: HandlerContext,
): Promise<AdobeContext | { error: object }> {
    const mgr = ctx.authManager;
    if (!mgr || !(await mgr.isAuthenticated())) return { error: NEEDS_ADOBE };

    // Prefer the MCP SESSION target.
    //
    // The refusal below tells the agent to run select_org → select_project →
    // select_workspace. Those write `adobeTargetStore` and deliberately do NOT
    // run `aio console select` (see adobeTools.ts's header). `getCurrentWorkspace()`
    // resolves through `aio console where` — the machine-global selection — so
    // following that instruction changed nothing here, and creation recorded
    // whatever another window or an earlier session last selected.
    //
    // `runWithAdobeTarget` already wraps EXECUTION with the session target, so
    // reading it here is what makes the recorded context and the executed context
    // the same thing.
    const stored = getAdobeTarget();
    if (stored?.orgId && stored.projectId && stored.workspaceId) {
        return {
            org: {
                id: stored.orgId,
                code: stored.orgCode ?? '',
                name: stored.orgName ?? '',
            } as WizardState['adobeOrg'],
            project: {
                id: stored.projectId,
                name: stored.projectName ?? '',
            } as WizardState['adobeProject'],
            workspace: {
                id: stored.workspaceId,
                name: stored.workspaceName ?? '',
            } as WizardState['adobeWorkspace'],
        };
    }

    // No session selection — fall back to the resolved context. Correct when the
    // agent never selected anything, and the only answer available then.
    const { resolver } = await mgr.getEntityServices();
    const workspace = (await resolver.getCurrentWorkspace()) as WizardState['adobeWorkspace'];
    if (!workspace) {
        return {
            error: {
                error: 'An Adobe workspace is required for API Mesh. Select one first: select_org → select_project → select_workspace.',
            },
        };
    }
    return {
        org: (await resolver.getCurrentOrganization()) as WizardState['adobeOrg'],
        project: (await resolver.getCurrentProject()) as WizardState['adobeProject'],
        workspace,
    };
}

/**
 * The Adobe context a creation records. One that deploys (a mesh the package + stack requires, or
 * the integrations a project file names) needs the workspace it deploys into. One on ACCS that
 * deploys nothing still records its organization, as the wizard's Sign-in step does for every
 * ACCS project (owner, 2026-11-04: `patch-canary-b2b` was made with none, and a Commerce write on
 * it later had no credential). Anything else needs no Adobe sign-in and gets none.
 */
export async function adobeIfDeploying(
    ctx: HandlerContext,
    args: CreateArgs,
    pkg: DemoPackage,
): Promise<{ adobe?: Partial<AdobeContext> } | { error: object }> {
    const deploys =
        isMeshRequired(pkg, args.stackId) ||
        (args.seed?.selectedAppBuilderComponents?.length ?? 0) > 0;
    if (deploys) {
        const resolved = await requireAdobeWorkspace(ctx);
        return 'error' in resolved ? resolved : { adobe: resolved };
    }
    const backend = getStackById(args.stackId)?.backend;
    if (commerceBackendOf({ componentSelections: { backend } }) !== 'accs') return {};
    const org = await requireAdobeOrg(ctx);
    return 'error' in org ? org : { adobe: { org: org.org } };
}

/**
 * Signed in with no organization chosen this session: the one case the creation refuses for the
 * organization itself (`requireAdobeOrg`). Signed out, it asks for the sign-in first, which
 * select_org would ask for too.
 */
export async function orgToChoose(ctx: HandlerContext): Promise<boolean> {
    if (getAdobeTarget()?.orgId) return false;
    return (await ctx.authManager?.isAuthenticated()) === true;
}
