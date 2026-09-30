/**
 * ManageSiteAccessCommand
 *
 * Who can administer this project's storefront configuration — view, add, and
 * remove, from a QuickPick.
 *
 * Exists because the Configuration Service admin role had no in-app surface at
 * all: it was minted invisibly by the AEM Code Sync install, and when it was
 * missing the only remedy anyone could offer was prose. A teammate who already
 * holds the role can now fix a colleague in about ten seconds
 * (2026-08-13, avery-b2b-demo).
 *
 * The command owns UX only. Reading, mutating, and — critically — VERIFYING each
 * change by re-reading live in `siteAccessManagerHeadless`, so an MCP tool can
 * offer the same capability without a webview (mirrors `refreshBlockLibrary`).
 *
 * Two deliberate refusals surface here rather than being papered over:
 * - if this identity cannot manage access, the add/remove actions are NOT shown;
 *   offering a button guaranteed to 403 is worse than saying why.
 * - a change that does not verify on re-read is reported as unverified, never as
 *   success.
 *
 * Runs in the extension host (vscode-coupled), NOT the MCP server.
 */

import * as vscode from 'vscode';
import { stageLine } from '@/core/utils/stageLine';
import { BaseCommand } from '@/core/base/baseCommand';
import { openUrl } from '@/core/utils/browserUtils';
import { maskEmail } from '@/core/utils/maskEmail';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { getDaLiveAuthService } from '@/features/eds/handlers/edsHelpers';
import { waitForConfigAccess } from '@/features/eds/services/configService/configAccessRecovery';
import type {
    ConfigSiteRef,
    ConfigWriteAccess,
} from '@/features/eds/services/configService/configServiceAccess';
import {
    GITHUB_APP_SETTINGS_URL,
    describeNoAdminRoleRemedy,
} from '@/features/eds/services/configService/noAdminRoleRemedy';
import {
    addSiteAdmin,
    listSiteAccess,
    looksLikeEmail,
    removeSiteAdmin,
    type SiteAccessListing,
    type SiteAccessMutation,
} from '@/features/eds/services/configService/siteAccessManagerHeadless';
import {
    addContentReader,
    listContentReaders,
    removeContentReader,
    type ContentAccessListing,
    type ContentAccessMutation,
    type DaSiteTarget,
} from '@/features/eds/services/daLive/contentAccessManagerHeadless';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveContentOperations';
import { GITHUB_APP_INSTALL_URL } from '@/features/eds/services/github/githubAppService';
import type { Project } from '@/types/base';
import { getEdsDaLiveTarget, getEdsRepoParts } from '@/types/typeGuards';

/** The button that opens the AEM Code Sync app on GitHub. */
const OPEN_CODE_SYNC_APP = 'Open Code Sync App';
const OPEN_GITHUB_APP_SETTINGS = 'Open GitHub App Settings';

/** The button that opens AEM's User Admin tool, and where it goes. */
const OPEN_GITHUB_EMAIL_SETTINGS = 'Open GitHub Email Settings';
const GITHUB_EMAIL_SETTINGS_URL = 'https://github.com/settings/emails';

/** QuickPick rows carry their action so the handler does not re-parse labels. */
interface AccessAction extends vscode.QuickPickItem {
    action: 'add' | 'remove' | 'add-reader' | 'remove-reader' | 'noop';
    email?: string;
}

/**
 * Two systems, one picker (EDS-22). The Configuration Service roster says who may
 * ADMINISTER the site (preview, publish, its config); DA.live's org permissions
 * sheet says who may READ the authored content — which is what a colleague needs
 * to build on this storefront with its block library and unpublished pages, not
 * only what the CDN serves. Both are managed here because they are the same job
 * on two systems, and neither had a button before.
 *
 * With no project open, the content half still works from a typed org and site:
 * the person sharing a storefront need not have built it with Demo Builder.
 */
export class ManageSiteAccessCommand extends BaseCommand {
    public async execute(): Promise<void> {
        const project = await this.stateManager.getCurrentProject();
        if (!project) {
            await this.manageContentReadersByInput();
            return;
        }

        let listing: SiteAccessListing | undefined;
        await this.withProgress('Reading site access', async () => {
            listing = await listSiteAccess(project, this.context, this.logger);
        });
        if (!listing) return;

        if (listing.status === 'no_site') {
            await this.showWarning(
                'This project has no Edge Delivery storefront, so it has no site configuration to manage.',
            );
            return;
        }

        if (!listing.canManage) {
            await this.reportCannotManage(project, listing);
            return;
        }

        const target = getEdsDaLiveTarget(project);
        const readers = target ? await listContentReaders(target, this.context, this.logger) : undefined;
        const choice = await vscode.window.showQuickPick(
            [...this.buildItems(listing), ...this.buildReaderItems(readers)],
            {
                title: `Site access — ${listing.site}`,
                placeHolder: 'Add or remove a configuration admin, or a content reader',
            },
        );
        if (!choice || choice.action === 'noop') return;

        if (choice.action === 'add') {
            await this.handleAdd(project);
            return;
        }
        if (choice.action === 'remove' && choice.email) {
            await this.handleRemove(project, choice.email);
            return;
        }
        if (target) await this.handleReaderAction(target, choice);
    }

    /** No project open: the content readers of a site named by hand. */
    private async manageContentReadersByInput(): Promise<void> {
        const org = await vscode.window.showInputBox({
            title: 'Content readers — which DA.live organization?',
            prompt: 'Your DA.live organization — usually your GitHub username',
            placeHolder: 'my-github-name',
            validateInput: (value) => (value.trim() ? undefined : 'Enter the organization'),
        });
        if (!org) return;
        const site = await vscode.window.showInputBox({
            title: `Content readers — which site in ${org.trim()}?`,
            prompt: 'The DA.live site — usually the storefront repository name',
            placeHolder: 'my-storefront',
            validateInput: (value) => (value.trim() ? undefined : 'Enter the site'),
        });
        if (!site) return;
        const target: DaSiteTarget = { org: org.trim(), site: site.trim() };

        let readers: ContentAccessListing | undefined;
        await this.withProgress('Reading content access', async () => {
            readers = await listContentReaders(target, this.context, this.logger);
        });
        if (!readers) return;
        if (readers.status !== 'ok') {
            await this.reportReaderStatus(readers);
            return;
        }
        const choice = await vscode.window.showQuickPick(this.buildReaderItems(readers), {
            title: `Content readers — ${target.org}/${target.site}`,
            placeHolder: 'Let someone read the authored content, or stop them',
        });
        if (!choice || choice.action === 'noop') return;
        await this.handleReaderAction(target, choice);
    }

    /** The content-reader rows: one add action, one remove per reader; writers shown, not removable here. */
    private buildReaderItems(readers: ContentAccessListing | undefined): AccessAction[] {
        if (!readers) return [];
        if (readers.status !== 'ok') {
            return [
                {
                    label: 'Content readers could not be read',
                    description: readers.error ?? readers.status,
                    action: 'noop',
                },
            ];
        }
        const items: AccessAction[] = [
            { label: '$(add) Let someone read the authored content', description: 'DA.live', action: 'add-reader' },
        ];
        for (const reader of readers.readers ?? []) {
            if (reader.actions === 'read') {
                items.push({
                    label: `$(trash) Stop ${reader.email} reading the content`,
                    description: 'content reader',
                    action: 'remove-reader',
                    email: reader.email,
                });
            } else {
                items.push({ label: reader.email, description: 'writes the content (not removable here)', action: 'noop' });
            }
        }
        return items;
    }

    private async handleReaderAction(target: DaSiteTarget, choice: AccessAction): Promise<void> {
        if (choice.action === 'add-reader') {
            await this.handleAddReader(target);
            return;
        }
        if (choice.action === 'remove-reader' && choice.email) {
            await this.handleRemoveReader(target, choice.email);
        }
    }

    private async handleAddReader(target: DaSiteTarget): Promise<void> {
        const email = await vscode.window.showInputBox({
            title: 'Let someone read the authored content',
            prompt: `The Adobe account email that may read ${target.org}/${target.site} on DA.live`,
            placeHolder: 'name@adobe.com',
            validateInput: (value) =>
                looksLikeEmail(value) ? undefined : 'Enter a valid email address',
        });
        if (!email) return;

        let result: ContentAccessMutation | undefined;
        await this.withProgress(`Letting ${email} read the content`, async () => {
            result = await addContentReader(target, email, this.context, this.logger);
        });
        await this.reportReaderMutation(
            result,
            `${email} can now read ${target.site}'s content on DA.live.`,
            `${maskEmail(email)} can now read ${target.site}'s content on DA.live.`,
        );
    }

    private async handleRemoveReader(target: DaSiteTarget, email: string): Promise<void> {
        const confirmed = await vscode.window.showWarningMessage(
            `Stop ${email} reading ${target.site}'s content?`,
            { modal: true },
            'Stop',
        );
        if (confirmed !== 'Stop') return;

        let result: ContentAccessMutation | undefined;
        await this.withProgress(`Removing ${email}`, async () => {
            result = await removeContentReader(target, email, this.context, this.logger);
        });
        await this.reportReaderMutation(
            result,
            `${email} no longer reads ${target.site}'s content.`,
            `${maskEmail(email)} no longer reads ${target.site}'s content.`,
        );
    }

    /** A reader listing or mutation that did not answer ok, in words a person can act on. */
    private async reportReaderStatus(result: ContentAccessListing): Promise<void> {
        if (result.status === 'no_credential') {
            await this.showWarning('No DA.live credential is stored. Sign in to DA.live, then try again.');
            return;
        }
        if (result.status === 'not_authorized') {
            await this.showWarning(
                `DA.live refused: only the owner of the ${result.org} organization can change who reads its content.`,
            );
            return;
        }
        if (result.status === 'invalid') {
            await this.showWarning(result.error ?? 'That change is not allowed.');
            return;
        }
        await this.showError(`The change did not go through: ${result.error ?? 'unknown error'}`);
    }

    /** Report a content-reader mutation, "accepted" and "landed" kept apart (see `reportMutation`). */
    private async reportReaderMutation(
        result: ContentAccessMutation | undefined,
        successMessage: string,
        loggableMessage: string,
    ): Promise<void> {
        if (!result) return;
        if (result.status !== 'ok') {
            await this.reportReaderStatus(result);
            return;
        }
        if (!result.verified) {
            await this.showWarning(
                'DA.live accepted the change but it did not show up when re-read. ' +
                    'Wait a moment and re-open this list before relying on it.',
            );
            return;
        }
        this.logger.info(loggableMessage);
        await this.showProgressNotification(successMessage, TIMEOUTS.UI.NOTIFICATION);
        vscode.window.setStatusBarMessage(`✅ ${successMessage}`, TIMEOUTS.STATUS_BAR_SUCCESS);
    }

    /**
     * Explain a refusal AND offer what is left to a user who holds no role —
     * rather than showing an inert menu.
     *
     * Named admins come first: one of them adding you is the quickest route when
     * somebody is visible. When nobody is, the user fixes it THEMSELVES by
     * reinstalling the Code Sync app — the whole of that is in
     * `noAdminRoleRemedy.ts`, including what was measured to establish it.
     *
     * The poll stays: the grant lands on Adobe's side within a minute of the
     * reinstall, so waiting for the config read to flip 403 -> 200 turns the
     * remedy into something the command can confirm rather than merely suggest.
     *
     * This command used to open `tools.aem.live/bot/setup` with the site in the
     * query string. Without the key that page cannot read the config or add a
     * user, so it never granted anything (reproduced 2026-09-14 on a reported site).
     *
     * Note this is NOT the wizard's Code Sync step. That one proves the GitHub
     * App is installed — a different fact, and one that can be true while this
     * is false (2026-08-13, avery-b2b-demo).
     */
    private async reportCannotManage(project: Project, listing: SiteAccessListing): Promise<void> {
        if (listing.status === 'no_credential') {
            // Distinct from a refusal, and the user can fix it themselves —
            // the same branch `reportMutation` already had. Without it, "not
            // signed in" rendered as "check the Debug Logs".
            await this.showWarning(
                'No DA.live credential is stored. Sign in to DA.live, then try again.',
            );
            return;
        }
        if (listing.status !== 'not_authorized') {
            await this.showWarning(
                `Could not read the site configuration for ${listing.site}. Check the Debug Logs for the response.`,
            );
            return;
        }

        const admins = listing.orgAdmins ?? [];
        if (listing.identityMismatch) {
            await this.reportIdentityMismatch(project, listing, admins);
            return;
        }
        if (admins.length > 0) {
            // A named admin is the route known to work, so it is the only one
            // offered. The GitHub button here opened a page with no instructions
            // beside it and then polled for two minutes.
            await vscode.window.showWarningMessage(
                `You hold no admin role on ${listing.site}. Ask one of these org admins to ` +
                    `add you: ${admins.join(', ')}.`,
                'Close',
            );
            return;
        }

        const site = siteRef(project);
        const choice = await vscode.window.showWarningMessage(
            `You hold no admin role on ${listing.site}, and nobody who can grant it is visible. ` +
                describeNoAdminRoleRemedy(site.owner),
            // Uninstalling comes first and the app's own page cannot do it, so the
            // settings page leads. Both are offered because the remedy needs both.
            OPEN_GITHUB_APP_SETTINGS,
            OPEN_CODE_SYNC_APP,
            'Close',
        );
        if (choice !== OPEN_GITHUB_APP_SETTINGS && choice !== OPEN_CODE_SYNC_APP) return;

        await openUrl(choice === OPEN_GITHUB_APP_SETTINGS ? GITHUB_APP_SETTINGS_URL : GITHUB_APP_INSTALL_URL);
        await this.pollForAccess(
            site,
            'Still refused. Check that AEM Code Sync was UNINSTALLED and installed again — ' +
                'removing and re-adding a repository reports the same success and does not ' +
                'grant the role — and that your GitHub primary email is the address you sign ' +
                'in to Adobe with. If it was, ask whoever else administers ' +
                `${site.owner}, or Adobe.`,
        );
    }

    /**
     * The refusal comes with a precondition the user has to fix FIRST: their GitHub
     * primary email is not the Adobe identity, and the reinstall that grants the
     * role grants it to whichever address is primary at the time. So this leads
     * with the email change and offers the page that makes it, then the remedy.
     *
     * Reinstalling before changing it is not a harmless extra attempt — it mints
     * the role for the wrong address, and the next reinstall has to undo that.
     */
    private async reportIdentityMismatch(
        project: Project,
        listing: SiteAccessListing,
        admins: string[],
    ): Promise<void> {
        const mismatch = listing.identityMismatch;
        if (!mismatch) return;
        const site = siteRef(project);
        const intro = `You hold no admin role on ${listing.site}. ${mismatch.explanation}`;
        if (admins.length > 0) {
            // Someone can grant it directly, which needs none of this.
            await vscode.window.showWarningMessage(
                `${intro} An org admin can also add you without any of that: ${admins.join(', ')}.`,
                'Close',
            );
            return;
        }
        const choice = await vscode.window.showWarningMessage(
            `${intro} ${describeNoAdminRoleRemedy(site.owner)}`,
            OPEN_GITHUB_EMAIL_SETTINGS,
            OPEN_GITHUB_APP_SETTINGS,
            'Close',
        );
        if (choice !== OPEN_GITHUB_EMAIL_SETTINGS && choice !== OPEN_GITHUB_APP_SETTINGS) return;

        await openUrl(choice === OPEN_GITHUB_EMAIL_SETTINGS ? GITHUB_EMAIL_SETTINGS_URL : GITHUB_APP_SETTINGS_URL);
        await this.pollForAccess(
            site,
            `Still refused. Make ${mismatch.adobeEmail} your primary email on GitHub, THEN ` +
                'uninstall AEM Code Sync completely and install it again, re-granting every ' +
                'repository. Doing it in the other order grants the role to ' +
                `${mismatch.githubPrimaryEmail} instead.`,
        );
    }

    /** Wait for the grant to land, reporting the truth either way. */
    private async pollForAccess(site: ConfigSiteRef, stillRefused: string): Promise<void> {
        // RETURNED, not assigned into an outer `let`: control-flow analysis
        // cannot see a closure assignment, so an outer variable stays narrowed to
        // its initialiser and the comparison below reads as unreachable.
        // `withProgress` is `cancellable: false` and passes its task's value
        // straight through, so relying on the return is safe here.
        const outcome: ConfigWriteAccess = await this.withProgress(
            'Waiting for site access',
            (progress) =>
                waitForConfigAccess(
                    createDaLiveServiceTokenProvider(getDaLiveAuthService(this.context)),
                    site,
                    this.logger,
                    (attempt, total) =>
                        progress.report({ message: stageLine('Checking access', { index: attempt, total }) }),
                ),
        );

        if (outcome === 'granted') {
            // Offer the repair rather than describing it. This used to read
            // "re-run Manage Site Access, then Republish the storefront" — and
            // Republish provably cannot re-register the site config
            // (`registerConfigurationService` has one caller, the setup
            // pipeline), so following that instruction changed nothing.
            const choice = await vscode.window.showInformationMessage(
                'Access confirmed. The site configuration still needs the write that was ' +
                    'refused — repair it now?',
                'Repair Site Configuration',
                'Later',
            );
            if (choice === 'Repair Site Configuration') {
                await vscode.commands.executeCommand('demoBuilder.repairSiteConfiguration');
            }
            return;
        }
        await this.showWarning(stillRefused);
    }

    /** Current admins as rows, plus the add action. */
    private buildItems(listing: SiteAccessListing): AccessAction[] {
        const items: AccessAction[] = [
            { label: '$(add) Add a configuration admin', action: 'add' },
        ];

        const siteAdmins = listing.siteAdmins ?? [];
        for (const email of siteAdmins) {
            items.push({
                label: `$(trash) Remove ${email}`,
                description: 'site admin',
                action: 'remove',
                email,
            });
        }

        // Org admins are shown but NOT removable here: they hold the role on
        // every site in the org, so removing one from this list would not revoke
        // anything and the row would lie about what it does.
        for (const email of listing.orgAdmins ?? []) {
            if (siteAdmins.some((entry) => entry.toLowerCase() === email.toLowerCase())) continue;
            items.push({
                label: email,
                description: 'org admin (applies to every site — not removable here)',
                action: 'noop',
            });
        }

        return items;
    }

    private async handleAdd(project: Project): Promise<void> {
        const email = await vscode.window.showInputBox({
            title: 'Add a configuration admin',
            prompt: 'Adobe account email to grant the admin role',
            placeHolder: 'name@adobe.com',
            validateInput: (value) =>
                looksLikeEmail(value) ? undefined : 'Enter a valid email address',
        });
        if (!email) return;

        let result: SiteAccessMutation | undefined;
        await this.withProgress(`Granting access to ${email}`, async () => {
            result = await addSiteAdmin(project, email, this.context, this.logger);
        });
        await this.reportMutation(
            result,
            `${email} can now administer this site.`,
            `${maskEmail(email)} can now administer this site.`,
        );
    }

    private async handleRemove(project: Project, email: string): Promise<void> {
        const confirmed = await vscode.window.showWarningMessage(
            `Remove ${email} as a configuration admin?`,
            { modal: true },
            'Remove',
        );
        if (confirmed !== 'Remove') return;

        let result: SiteAccessMutation | undefined;
        await this.withProgress(`Removing ${email}`, async () => {
            result = await removeSiteAdmin(project, email, this.context, this.logger);
        });
        await this.reportMutation(
            result,
            `${email} is no longer a configuration admin.`,
            `${maskEmail(email)} is no longer a configuration admin.`,
        );
    }

    /**
     * Report a mutation, keeping "the call succeeded" and "the change landed"
     * separate — the distinction this whole feature was built around.
     */
    private async reportMutation(
        result: SiteAccessMutation | undefined,
        successMessage: string,
        /**
         * The same sentence with the address masked. `showSuccessMessage` logs at
         * `info`, which IS buffered for the debug export users paste into tickets
         * — so the unmasked form must never reach it. Full address stays in the
         * transient notification, per the masking rule this feature follows.
         */
        loggableMessage: string,
    ): Promise<void> {
        if (!result) return;

        if (result.status === 'no_credential') {
            // Distinct from a refusal: this one the user CAN fix, by signing in.
            await this.showWarning(
                'No DA.live credential is stored. Sign in to DA.live, then try again.',
            );
            return;
        }
        if (result.status === 'not_authorized') {
            await this.showWarning(
                'The Configuration Service refused the change — you hold no admin role on this site.',
            );
            return;
        }
        if (result.status === 'invalid') {
            await this.showWarning(result.error ?? 'That change is not allowed.');
            return;
        }
        if (result.status !== 'ok') {
            await this.showError(
                `The change did not go through: ${result.error ?? 'unknown error'}`,
            );
            return;
        }
        if (!result.verified) {
            await this.showWarning(
                'The service accepted the change but it did not show up when re-read. ' +
                    'Wait a moment and re-open this list before relying on it.',
            );
            return;
        }
        // Masked to the log, full to the user. `showSuccessMessage` logs at
        // `info`, which is buffered for the debug export.
        this.logger.info(loggableMessage);
        await this.showProgressNotification(successMessage, TIMEOUTS.UI.NOTIFICATION);
        // The status bar is transient and never logged, so it keeps the full
        // address. Replacing `showSuccessMessage` to mask the log dropped this.
        vscode.window.setStatusBarMessage(`✅ ${successMessage}`, TIMEOUTS.STATUS_BAR_SUCCESS);
    }
}

/** The owner/repo the Configuration Service keys this project's site by. */
function siteRef(project: Project): ConfigSiteRef {
    // Guarded: an unguarded split once built a request for `org=undefined`.
    const { owner = '', repo = '' } = getEdsRepoParts(project) ?? {};
    return { owner, repo };
}
