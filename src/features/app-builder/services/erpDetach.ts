/**
 * Undo what the ERP integration wrote onto Commerce, before it is removed.
 *
 * The integration sets company credit limits and blocks, and ERP order numbers
 * on orders. Its `erp/detach` action reverts those (Commerce cannot delete the
 * notes it also wrote). Once the integration is undeployed that action is gone,
 * so removal has to call it first; nothing did until 2026-09-17, and every
 * removal left those writes behind.
 *
 * @module features/app-builder/services/erpDetach
 */

import type { AppManagementAuth } from './appManagementClient';
import { ErpIntegrationClient, deriveErpActionUrl } from './erpIntegrationClient';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';
import type { ErpDetachReport } from '@/types/erpIntegration';

export interface CommerceDetachResult {
    /** skipped: the component deploys no detach action (it is not the ERP integration). */
    status: 'detached' | 'skipped' | 'failed';
    /** Plain-words line for the SC. */
    detail?: PlainText;
    /** The raw words behind a failed detach, for an agent and the log; never shown. */
    reason?: string;
}

export interface ErpDetachDeps {
    getAuth: () => Promise<AppManagementAuth | undefined>;
    onProgress?: (message: string) => void;
    fetchImpl?: typeof fetch;
    /** How following a cut-off undo pauses (erpActionRun); a real sleep when absent. */
    wait?: (ms: number) => Promise<void>;
}

const count = (n: number, one: PlainText, many: PlainText): PlainText => plainLine`${n} ${n === 1 ? one : many}`;

function describe(report: ErpDetachReport): CommerceDetachResult {
    const reverted = report.reverted?.reverted ?? 0;
    const cleared = report.orders?.cleared ?? 0;
    const failed = (report.reverted?.failed.length ?? 0) + (report.orders?.failed.length ?? 0);
    const companies = count(reverted, plain('company change'), plain('company changes'));
    const orders = count(cleared, plain('ERP order number'), plain('ERP order numbers'));
    const done = plainLine`Undid ${companies} and cleared ${orders} in Commerce.`;
    if (failed > 0) {
        const left = count(failed, plain('change'), plain('changes'));
        return { status: 'failed', detail: plainLine`${done} ${left} could not be undone and stay in Commerce.` };
    }
    return { status: 'detached', detail: done };
}

/**
 * Call the integration's `erp/detach`, when it has one.
 *
 * @param deployedUrls - the integration's per-action URL map
 * @returns what was undone, or why it was not
 */
export async function detachErpWrites(
    deployedUrls: Record<string, string> | undefined,
    deps: ErpDetachDeps,
): Promise<CommerceDetachResult> {
    if (!deriveErpActionUrl(deployedUrls, 'detach')) {
        return { status: 'skipped' };
    }
    deps.onProgress?.("Undoing the ERP's changes in Commerce");
    const auth = await deps.getAuth();
    if (!auth) {
        return {
            status: 'failed',
            detail: plain("Could not sign in to undo the ERP's changes in Commerce; they stay there."),
        };
    }
    try {
        const client = new ErpIntegrationClient(deployedUrls, auth, deps.fetchImpl, deps.wait);
        return describe(await client.detach({}, deps.onProgress));
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const detail = failureSentence(plain("The ERP's changes in Commerce were not undone"), error);
        return { status: 'failed', detail, reason };
    }
}
