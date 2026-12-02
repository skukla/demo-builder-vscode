/**
 * Reinstall an App Management app in Commerce: uninstall, then install.
 *
 * Only for the case Commerce refuses an in-place upgrade (`REFUSED_UPGRADE`):
 * the new code is already deployed, but Commerce keeps running the old
 * version. lib-app 2.x uninstalls from the configuration it recorded at
 * install time, so the uninstall works against the deployed new code and no
 * second deploy is needed.
 *
 * @module features/app-builder/services/appManagementReinstall
 */

import type { AppManagementUninstallResult } from './appManagementUninstaller';
import type { AppManagementInstallResult } from './appManagementUpgrade';
import { plain, plainLine, type PlainText } from '@/core/utils/plainText';

export interface ReinstallDeps {
    uninstall: () => Promise<AppManagementUninstallResult>;
    install: () => Promise<AppManagementInstallResult>;
}

/** A step that failed: what that leaves, then the step's own sentence, its raw words apart. */
function stopped(what: PlainText, step: { detail?: PlainText; reason?: string }): Pick<AppManagementInstallResult, 'detail' | 'reason'> {
    return {
        detail: step.detail ? plainLine`${what} ${step.detail}` : what,
        ...(step.reason ? { reason: step.reason } : {}),
    };
}

/**
 * Uninstall, then install. Stops before installing when the uninstall failed,
 * so the old version stays in place rather than two versions meeting.
 *
 * @returns the install's outcome. A failed uninstall still needs a reinstall;
 *   a failed install after a finished uninstall needs only an install.
 */
export async function reinstallAppManagementApp(deps: ReinstallDeps): Promise<AppManagementInstallResult> {
    const removed = await deps.uninstall();
    if (removed.status === 'failed') {
        return {
            status: 'failed',
            needsReinstall: true,
            ...stopped(plain('Could not remove the installed version from Commerce, so nothing was reinstalled.'), removed),
        };
    }
    const installed = await deps.install();
    if (installed.status === 'failed') {
        return {
            status: 'failed',
            ...stopped(plain('The old version was removed from Commerce, but the new one did not install.'), installed),
        };
    }
    return installed;
}
