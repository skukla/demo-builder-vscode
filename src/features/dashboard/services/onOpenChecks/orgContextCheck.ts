/**
 * org-context on-open check (the P1 surprise-browser fix).
 *
 * Opening a dashboard used to run the org check through `getOrganizations()`,
 * whose SDK-unavailable CLI fallback (`aio console org list`) can stall ~14.5s
 * and launch a browser. This check obeys P1 — it uses ONLY non-interactive
 * probes:
 *   - `isAuthenticated()` (token + expiry; no browser), then
 *   - `getOrganizationsSdkOnly()` (SDK-only; never the CLI fallback).
 *
 * and maps to:
 *   - `ok`      — token valid, project's org reachable (self-heals legacy data),
 *   - `warning` — the reachable list doesn't include the project's org — INCLUDING
 *                 the list being empty (a valid token that reaches no Console orgs
 *                 is a real answer, and only the forced "Switch IMS Org" login with
 *                 its account/org chooser can change it; a non-forced sign-in
 *                 silently reuses the same browser SSO session — 2026-08-13),
 *   - `unknown` — not confirmed, for one of two reasons the badge words differently:
 *                 no valid token (`signedOut` → "Signed out" · Sign in), or a valid
 *                 token the SDK could not answer for ("Not verified" · Verify, which
 *                 re-runs this check — a sign-in would change nothing).
 *
 * The browser only ever opens from a USER action (Switch IMS Org / Sign in) —
 * never from this automatic open-time check. When signed out it tells the host
 * (`onSignedOut`), which ASKS the SC to sign in (owner, 2026-10-17); a yes is the
 * user action.
 *
 * @module features/dashboard/services/onOpenChecks/orgContextCheck
 */

import type { CheckResult, OnOpenCheck, OnOpenCheckContext } from './types';
import { plain } from '@/core/utils/plainText';
import type { AuthenticationService } from '@/features/authentication/services/authenticationService';
import type {
    OrgContextResult,
    OrgMismatchInfo,
} from '@/features/authentication/services/detectProjectOrgMismatch';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import { CHECK_IDS } from '@/types/messages';
import type { StateManager } from '@/types/state';

/** Banner/badge payload the webview routes from a `checkResult{org-context}`. */
export interface OrgContextCheckData {
    /** Present only on `warning` — drives the mismatch banner. */
    orgMismatch?: OrgMismatchInfo;
    /** Name of the org the token currently reaches — drives the "IMS Org" badge. */
    currentOrg?: string;
    /** On `unknown` only: true when there is no valid Adobe token at all. */
    signedOut?: boolean;
}

const SIGNED_OUT_MESSAGE = plain('Signed out of Adobe');
const NOT_VERIFIED_MESSAGE = plain('Adobe organization not verified');
const ORG_MISMATCH_MESSAGE = plain('This project is configured for a different Adobe organization');

const signedOutOutcome = (): CheckResult<OrgContextCheckData> => ({
    status: 'unknown',
    message: SIGNED_OUT_MESSAGE,
    data: { signedOut: true },
});

const notVerifiedOutcome = (): CheckResult<OrgContextCheckData> => ({
    status: 'unknown',
    message: NOT_VERIFIED_MESSAGE,
});

/**
 * Self-heal the project's org data when reachable: persist the org NAME (so a
 * later mismatch banner can name it) and migrate a legacy name-stored
 * `organization` to the canonical id (so detection matches by id next time).
 * One-time, manifest-only write; non-fatal.
 */
async function selfHealOrgData(
    project: Project,
    result: OrgContextResult,
    logger: Logger,
    stateManager: OrgContextCheckDeps['stateManager'],
): Promise<void> {
    if (!project.adobe) return;
    let healed = false;
    if (result.currentOrg && project.adobe.organizationName !== result.currentOrg) {
        project.adobe.organizationName = result.currentOrg;
        healed = true;
    }
    if (result.currentOrgId && project.adobe.organization !== result.currentOrgId) {
        project.adobe.organization = result.currentOrgId;
        healed = true;
    }
    if (!healed) return;
    try {
        await stateManager()?.saveProjectConfigOnly(project);
    } catch (error) {
        logger.debug('[OrgContextCheck] Could not self-heal org data (non-fatal)', error);
    }
}

/** Build the mismatch banner payload for the warning outcome. */
function toMismatch(project: Project, result: OrgContextResult): OrgMismatchInfo {
    return {
        expectedOrg: result.expectedOrg,
        // Prefer the persisted name; else fall back to the stored org field when
        // it's already a human name (legacy projects stored the name, which has
        // whitespace; an id/code never does).
        expectedOrgName: project.adobe?.organizationName
            ?? (/\s/.test(result.expectedOrg) ? result.expectedOrg : undefined),
        currentOrg: result.currentOrg,
    };
}

/** What this check needs from the host; supplied by the handler that builds it. */
export interface OrgContextCheckDeps {
    authManager: AuthenticationService;
    /**
     * Resolved lazily: the self-heal write happens well after the check is
     * built, and the state manager may not exist at build time. Returning
     * nothing skips the (non-fatal) write, exactly as the locator read did.
     */
    stateManager: () => Pick<StateManager, 'saveProjectConfigOnly'> | null | undefined;
    /**
     * Told when there is no valid sign-in, so the host can ASK the SC to sign in
     * (owner, 2026-10-17). Not awaited: the badge must not wait on the answer, and
     * this check itself still opens no browser.
     */
    onSignedOut?: () => Promise<void>;
    /** Told when the sign-in is valid, so the next expiry asks again. */
    onSignedIn?: () => void;
}

/**
 * Now a `createXCheck(deps)` factory, matching its mesh/mcp/ai siblings.
 *
 * It used to be a bare singleton reaching the service registry directly, on a
 * YAGNI argument: no per-request collaborator varies, so a factory looked like
 * abstraction for symmetry's sake. ADR-015 settled that differently — a check
 * is service-layer code, and service-layer code receives what it needs. The
 * factory costs nothing here because three siblings already had one, and the
 * tests now hand in plain fakes instead of stubbing the registry.
 */
export function createOrgContextCheck(deps: OrgContextCheckDeps): OnOpenCheck {
    return {
        id: CHECK_IDS.ORG_CONTEXT,
        mode: 'background',
        // Live check: a forced Switch IMS Org / re-auth re-invokes requestStatus to
        // re-check, so it must run every time (not once per session).
        reRunnable: true,
        async run(ctx: OnOpenCheckContext): Promise<CheckResult<OrgContextCheckData>> {
            const { project, logger, post } = ctx;

            const expectedOrg = project.adobe?.organization;
            if (!expectedOrg) {
                // No Adobe org on this project — nothing to check (badge stays hidden).
                return { status: 'ok' };
            }

            // Telegraph "Checking…" (preserves the min-display UX); resolves fast (no CLI).
            post({ status: 'pending' });

    
            // P1: token-only check — no browser. No valid token → unknown.
            if (!(await deps.authManager.isAuthenticated())) {
                void deps.onSignedOut?.();
                return signedOutOutcome();
            }
            deps.onSignedIn?.();

            // P1: SDK-only org read — never the CLI fallback. `undefined` means the
            // SDK could not answer → not verified (the token is valid). An EMPTY list is a
            // real answer — the token reaches no Console orgs — and flows into the
            // detector below, which resolves it as unreachable → the mismatch warning
            // whose forced "Switch IMS Org" login (account/org chooser) is the only
            // recovery that can change the landed org (2026-08-13: the non-forced
            // sign-in offered by `unknown` reuses the browser SSO session and loops).
            const { orgReads } = await deps.authManager.getEntityServices();
            const orgs = await orgReads.getOrganizationsSdkOnly();
            if (orgs === undefined) {
                return notVerifiedOutcome();
            }

            // Reuse the canonical detector with an SDK-only org source (no CLI path).
            const { detectProjectOrgMismatch } = await import(
                '@/features/authentication/services/detectProjectOrgMismatch'
            );
            const result = await detectProjectOrgMismatch(
                { getOrganizations: async () => orgs },
                project,
                logger,
            );
            if (!result) {
                // The detector saw the org list — possibly EMPTY, which is the point of this
                // change — and still could not resolve a mismatch.
                return notVerifiedOutcome();
            }

            if (result.reachable) {
                await selfHealOrgData(project, result, logger, deps.stateManager);
                return { status: 'ok', data: { currentOrg: result.currentOrg } };
            }

            return {
                status: 'warning',
                message: ORG_MISMATCH_MESSAGE,
                data: { orgMismatch: toMismatch(project, result), currentOrg: result.currentOrg },
            };
        },
    };
}

