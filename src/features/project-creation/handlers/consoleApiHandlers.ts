/**
 * Wizard console API handlers — the API-access surface behind the Add
 * Integration modal's api-access stage.
 *
 * Why: the dashboard's `listConsoleApis` requires a current project (org from
 * `project.adobe`, guard chain over project state) — the wizard has none. This
 * handler lists the org's subscribable Adobe services from the auth service's
 * CACHED org instead, flagging as `locked` every code the reconcile union will
 * subscribe regardless of user choice (the selected catalog entries'
 * `requiredApis` + the baseline).
 *
 * Custom `owner-repo` integration ids resolve to no catalog entry and
 * contribute nothing to the locked set. No guard chain runs: there is no
 * project to guard; sign-in and org presence are the only preconditions.
 */

import { ServiceLocator } from '@/core/di/serviceLocator';
import { resolveApiRowStates, type ApiOwner } from '@/core/state/apiRowState';
import { rawWords } from '@/core/utils/failureSentence';
import { retryOf } from '@/core/utils/fixWithAi';
import { plain } from '@/core/utils/plainText';
import { fetchApiAccessRows } from '@/features/app-builder/services/apiAccessRows';
import { computeRequiredApis } from '@/features/app-builder/services/apiSubscriber';
import { getAppBuilderComponentEntry } from '@/features/components/services/appBuilderComponentCatalogLoader';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import { ErrorCode } from '@/types/errorCodes';
import type { MessageHandler } from '@/types/handlers';
import { toError } from '@/types/typeGuards';

/**
 * Handle 'list-org-console-apis' — the org's subscribable Adobe services, each
 * flagged `locked: true` when the wizard's reconcile union already covers it
 * (selected catalog entries' requiredApis + baseline).
 */
export const handleListOrgConsoleApis: MessageHandler<{
    componentIds?: string[];
    /**
     * The integration these rows are FOR, when there is one. Absent on the add
     * flow — the integration being added does not exist yet, so nothing is "mine"
     * and every required code legitimately belongs to somebody else.
     */
    componentId?: string;
    /**
     * In-flight ad-hoc picks (`selectedConsoleApis`), keyed by integration id.
     *
     * The dashboard reads these off the project; the wizard's live in the webview
     * draft, so this handler has to be told them. Without it the same code reads
     * unowned here and owned there — the drift this step exists to prevent.
     */
    picks?: Record<string, string[]>;
}> = async (context, payload) => {
    const authService = ServiceLocator.getAuthenticationService();
    if (!(await authService.isAuthenticated())) {
        // TYPED, not just prose: the picker renders a "Sign In with Adobe" action for
        // this code instead of a Retry, which cannot fix being signed out.
        return {
            success: false,
            error: plain('Adobe sign-in required to list Adobe APIs.'),
            code: ErrorCode.AUTH_REQUIRED,
        };
    }
    // The in-memory org cache is only warm after a sign-in THIS session; editing a
    // loaded project (Edit → Integrations → Change APIs) reaches this handler without
    // one, leaving it cold. The token is org-bound, so fall back to the token's org —
    // the canonical "token org is truth" resolution (mirrors testDeveloperPermissions /
    // getOrganizationsSdkOnlyFirstId) — rather than dead-ending on an unrecoverable error.
    const org =
        authService.getCacheManager().getCachedOrganization() ??
        (await (await authService.getEntityServices()).orgReads.getOrganizationsSdkOnly())?.[0];
    if (!org?.id) {
        return {
            success: false,
            error: plain('No Adobe organization selected. Complete Adobe sign-in first.'),
        };
    }

    const entries = (payload?.componentIds ?? [])
        .map((id) => getAppBuilderComponentEntry(id))
        .filter((entry): entry is AppBuilderComponentCatalogEntry => entry !== undefined);
    const picks = payload?.picks ?? {};
    // A pick is a claim exactly as a catalog requirement is: dropping the code breaks
    // whoever holds it either way. So the locked set is both, not just the catalog's.
    const locked = new Set([...computeRequiredApis(entries), ...Object.values(picks).flat()]);

    // Same resolver the dashboard uses. Owners come from the catalog rather than a
    // project, because pre-deploy there is no project — but the shape it produces,
    // and therefore what a row says, is identical on both surfaces.
    // `requiredApis` stays OPTIONAL here: ApiOwner declares it so, and
    // resolveApiRowStates already reads it as `owner.requiredApis ?? []`.
    const owners: ApiOwner[] = entries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        requiredApis: entry.requiredApis,
    }));
    const states = resolveApiRowStates({
        componentId: payload?.componentId ?? '',
        owners,
        picks,
        baseline: computeRequiredApis([]),
    });

    try {
        const rows = await fetchApiAccessRows(authService, org.id, locked);
        return {
            success: true,
            data: {
                apis: rows.map((row) => {
                    const state = states.get(row.code);
                    return {
                        ...row,
                        locked: locked.has(row.code),
                        ownership: state?.ownership,
                        requiredBy: state?.requiredBy ?? [],
                    };
                }),
            },
        };
    } catch (err) {
        // Adobe's own words go to the log; the screen says what did not happen (PL-124).
        context.logger.warn(`[Console APIs] Could not list Adobe APIs: ${toError(err).message}`);
        // Whether a retry can help, read off Adobe's words before they are dropped (PL-106).
        return {
            success: false,
            error: plain('Could not list Adobe APIs.'),
            ...retryOf(rawWords(err)),
        };
    }
};
