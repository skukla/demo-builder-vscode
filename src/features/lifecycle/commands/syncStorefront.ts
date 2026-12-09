/**
 * SyncStorefrontCommand
 *
 * Dashboard tile + command-palette entry that runs the same storefront sync
 * the Demo Builder MCP `sync_storefront` tool runs — both call into the
 * vscode-free `storefrontSyncService`.
 *
 * What this wrapper adds on top of the service:
 *   1. Token discovery via `GitHubTokenService` (the MCP path reads env vars
 *      instead, see `src/mcp-server.ts`).
 *   2. `withProgress` notification + the commit message prompt (the dashboard's
 *      progress modal when the tile started it, else `showInputBox`).
 *   3. Non-technical-user conflict resolution flow when `git push` is
 *      rejected AS NON-FAST-FORWARD: auto `git pull --rebase`; if rebase
 *      produces conflict markers, opens VS Code's Source Control view and
 *      polls via `PollingService.pollUntilCondition` until markers clear;
 *      cancel runs `git rebase --abort` programmatically. The user never sees
 *      a terminal — all merge-editor work happens in VS Code's built-in UI.
 *      A `ruleset` rejection is routed AROUND this flow and reported as
 *      itself; see the catch in `execute`.
 */

import * as childProcess from 'child_process';
import * as fsPromises from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import * as vscode from 'vscode';
import { isManagedStorefrontFile } from './managedStorefrontFiles';
import { NO_PROJECT_LOADED } from '@/commands/commandRefusals';
import { BaseCommand } from '@/core/base/baseCommand';
import { COMPONENT_IDS } from '@/core/constants';
import { PollingService } from '@/core/shell/pollingService';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { reportStep } from '@/core/utils/operationStepChannel';
import { plain, plainJoin, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import {
    askDuringOperation,
    askForDetailsDuringOperation,
    modalIsAsking,
} from '@/core/vscode/operationPrompt';
import { getDaLiveAuthService } from '@/features/eds/handlers/edsHelpers';
import { getGitHubServices } from '@/features/eds/handlers/edsServiceCache';
import { HelixApiError } from '@/features/eds/services/helix/helixApiClient';
import { CONFLICT_MARKER_RE } from '@/features/eds/services/storefront/keptClashMark';
import {
    PushRejectedError,
    syncAndPublish,
    type SyncAndPublishResult,
} from '@/features/eds/services/storefront/storefrontSyncService';
import { describePatchesPutBack } from '@/features/eds/services/storefront/undonePatches';
import type { Project } from '@/types/base';

const execFile = promisify(childProcess.execFile);

/**
 * What the sync answers, so a caller can END its progress honestly (PL-59). The
 * palette ignores it — the command still shows its own toasts and dialogs — but
 * the dashboard's progress modal must know whether to close or to show why.
 */
export interface SyncStorefrontOutcome {
    success: boolean;
    error?: PlainText;
    /** No commit message, or a refusal the command already reported. */
    cancelled?: boolean;
}

const DEFAULT_COMMIT_MESSAGE = 'Demo Builder: sync local changes';

/** The progress a sync step is reported on when no progress modal is showing it. */
type SyncProgress = vscode.Progress<{ message?: string }>;

/**
 * Report a step of the sync: line 1 of the progress modal when the dashboard started
 * it, else the notification's message (progress vocabulary slice 2, owner
 * 2026-10-16). Sent as a plain line inside the modal, the first one froze as the step
 * for the whole run.
 */
function stepOn(progress: SyncProgress): (stage: string) => void {
    return (stage) => {
        if (!reportStep(stage)) progress.report({ message: stage });
    };
}

export class SyncStorefrontCommand extends BaseCommand {
    /**
     * The commit message: in the dashboard's progress modal when the tile started
     * the sync (picker-to-modal), else an input box at the top of the window. A
     * blank message in the modal is the default, since Sync was pressed.
     */
    private async askCommitMessage(): Promise<string | undefined> {
        if (!modalIsAsking()) {
            return this.showInputBox({
                prompt: 'Commit message',
                value: DEFAULT_COMMIT_MESSAGE,
                placeHolder: 'Describe what changed',
            });
        }
        const asked = await askForDetailsDuringOperation({
            message: 'Sync your local storefront changes to GitHub and republish them.',
            fields: [
                {
                    id: 'message',
                    label: 'Commit message',
                    value: DEFAULT_COMMIT_MESSAGE,
                    placeholder: 'Describe what changed',
                },
            ],
            actions: ['Sync'],
        });
        if (asked.action !== 'Sync') return undefined;
        return asked.values.message?.trim() || DEFAULT_COMMIT_MESSAGE;
    }

    async execute(): Promise<SyncStorefrontOutcome> {
        const project = await this.stateManager.getCurrentProject();
        if (!project) {
            await this.showWarning(NO_PROJECT_LOADED);
            return { success: false, error: NO_PROJECT_LOADED, cancelled: true };
        }

        const storefrontPath = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.path;
        if (!storefrontPath) {
            const error =
                plain('This project does not have an EDS storefront — Sync Storefront only applies to EDS projects.');
            await this.showError(error);
            return { success: false, error };
        }

        try {
            await fsPromises.stat(path.join(storefrontPath, '.git'));
        } catch {
            const error =
                plain('Storefront repository not initialized. Re-create the project or run the EDS setup step.');
            await this.showError(error);
            return { success: false, error };
        }

        const commitMessage = await this.askCommitMessage();
        if (!commitMessage) return { success: false, cancelled: true }; // user cancelled

        const { tokenService } = getGitHubServices(this.context.secrets);
        const tokenEntry = await tokenService.getToken();
        const githubToken = tokenEntry?.token;
        const daLiveToken = await this.readDaLiveToken();
        const githubRepo = this.resolveGithubRepo(project);

        // Set when the push was refused by a repository rule. Reported after the
        // progress notification closes, for the same reason `reportSyncResult` is.
        let rulesetRejection: PushRejectedError | undefined;

        const result = await this.withProgress('Syncing storefront', async (progress) => {
            try {
                stepOn(progress)(OPERATION_STAGES.savingChanges.label);
                return await syncAndPublish({
                    storefrontPath,
                    commitMessage,
                    githubRepo,
                    githubToken,
                    daLiveToken,
                    onStep: stepOn(progress),
                    // This surface resolves a clash with GitHub in the merge editor, on the
                    // push rejection below; an agent's push stops and asks instead (EDS-131).
                    refreshClash: 'push-and-resolve',
                });
            } catch (err) {
                if (err instanceof PushRejectedError && err.reason === 'ruleset') {
                    // NOT the rebase flow. A rule violation — push protection
                    // finding a secret, most often — survives any rebase, and
                    // that flow's whole vocabulary is wrong for it: it opens by
                    // announcing "remote has new commits" when the remote never
                    // moved, then reports "push failed after resolving
                    // conflicts" for conflicts that never existed. The accurate
                    // diagnosis is already on the error, and it used to reach
                    // only the debug log, because `showError` displays its first
                    // argument and logs the second.
                    rulesetRejection = err;
                    return null;
                }
                if (err instanceof PushRejectedError) {
                    await this.handlePushRejected({
                        storefrontPath,
                        progress,
                        githubToken,
                        daLiveToken,
                        githubRepo,
                        putBack: describePatchesPutBack(err.patchesPutBack, true),
                    });
                    return null; // the rebase path reports its own outcome
                }
                throw err;
            }
        });

        if (rulesetRejection) {
            await this.showError(rulesetRejection.plain, rulesetRejection);
            return { success: false, error: rulesetRejection.plain };
        }

        // Report the plain-sync outcome AFTER the progress notification closes.
        // `reportSyncResult` awaits a confirmation dialog ("…nothing to commit" /
        // "…synced", each with an OK/Open button); showing it inside `withProgress`
        // held the "Saving your storefront changes…" spinner open until the user dismissed it.
        if (result) {
            await this.reportSyncResult(result, project);
            return { success: true };
        }
        // The rebase path reported its own outcome; nothing left to say here.
        return { success: false, cancelled: true };
    }

    /**
     * Auto-resolve a non-fast-forward push by running `git pull --rebase` in
     * the storefront. Three paths from here:
     *   - rebase is clean → retry push (and re-run Helix if applicable)
     *   - rebase has conflicts → guide the user through VS Code's Source
     *     Control + merge editor; poll until conflict markers clear; resume
     *   - user cancels (rejects the warning) → `git rebase --abort`
     */
    private async handlePushRejected(args: {
        storefrontPath: string;
        progress: SyncProgress;
        githubToken?: string;
        daLiveToken?: string;
        githubRepo?: { owner: string; site: string; branch?: string };
        /** The sentence saying a fix was put back before the refused push (EDS-131). */
        putBack?: string;
    }): Promise<void> {
        const { storefrontPath, progress, githubToken, daLiveToken, githubRepo, putBack } = args;

        // Plain words: a producer syncing a storefront has never heard of a
        // rebase, and this fires during an operation they cannot cancel.
        const step = stepOn(progress);
        step(OPERATION_STAGES.mergingChanges.label);

        const rebaseOutcome = await this.attemptRebase(storefrontPath);
        if (rebaseOutcome === 'clean') {
            await this.completePushAfterRebase({
                storefrontPath,
                progress,
                githubToken,
                daLiveToken,
                githubRepo,
                putBack,
            });
            return;
        }

        // Classify the conflict set before prompting. When EVERY conflicted
        // file is one the EDS pipeline authoritatively owns (config.json,
        // fstab.yaml), silently take the remote copy — the user can't
        // meaningfully judge a machine-generated config merge, so don't ask.
        const conflictedRel = await this.listConflictedFilesRel(storefrontPath).catch(() => []);
        if (conflictedRel.length > 0 && conflictedRel.every(isManagedStorefrontFile)) {
            const ok = await this.autoResolveManagedConflicts(storefrontPath, conflictedRel);
            if (ok) {
                await this.completePushAfterRebase({
                    storefrontPath,
                    progress,
                    githubToken,
                    daLiveToken,
                    githubRepo,
                    putBack,
                    autoResolvedManaged: true,
                });
                return;
            }
            await this.showError(
                plain('Could not automatically resolve the configuration update. Your local changes are intact.'),
            );
            return;
        }

        // Conflict path — open Source Control, poll until clear, decide based on user action.
        const action = await askDuringOperation(
            {
                title: plain('Resolve the Conflicts'),
                message: plainJoin([
                    plain('Demo Builder pulled the latest changes and found conflicts that need your input.'),
                    plain('Resolve each conflict in the Source Control panel (Accept Current / Incoming / Both buttons),'),
                    plain('then click Continue. Cancel undoes the pull and leaves your storefront exactly as it was.'),
                ]),
            },
            'Continue',
            'Cancel and Reset',
        );

        if (action !== 'Continue') {
            await this.safeAbortRebase(storefrontPath);
            await this.showInfo('Sync canceled. Your local changes are intact.');
            return;
        }

        step(OPERATION_STAGES.waitingForMerge.label);
        await this.revealStorefrontConflicts(storefrontPath);

        try {
            const polling = new PollingService();
            await polling.pollUntilCondition(() => this.areAllConflictsResolved(storefrontPath), {
                timeout: TIMEOUTS.VERY_LONG,
                name: 'storefront-conflict-resolution',
                initialDelay: TIMEOUTS.POLL.INITIAL,
                maxDelay: TIMEOUTS.POLL.MAX,
            });
        } catch (err) {
            await this.safeAbortRebase(storefrontPath);
            await this.showError(
                plain('Timed out waiting for conflict resolution. Your local changes are intact. Try Sync Storefront again when ready.'),
                err instanceof Error ? err : undefined,
            );
            return;
        }

        step(OPERATION_STAGES.finishingMerge.label);
        try {
            await execFile('git', ['-C', storefrontPath, 'rebase', '--continue']);
        } catch (err) {
            await this.safeAbortRebase(storefrontPath);
            await this.showError(
                plain('Could not continue the rebase. Your local changes are intact.'),
                err instanceof Error ? err : undefined,
            );
            return;
        }

        await this.completePushAfterRebase({
            storefrontPath,
            progress,
            githubToken,
            daLiveToken,
            githubRepo,
            putBack,
        });
    }

    /**
     * Silently resolve a rebase whose ONLY conflicts are managed files by taking
     * the authoritative REMOTE copy of each and continuing the rebase.
     *
     * ⚠️ `git pull --rebase` replays your LOCAL commits ONTO upstream, so during
     * the rebase `--ours` is the upstream/REMOTE copy and `--theirs` is your
     * local change. "Take the remote copy" is therefore `checkout --ours` — NOT
     * `--theirs`. This is the single highest-risk line in the feature.
     *
     * Returns true on success. On any failure the rebase is aborted (leaving the
     * user's local branch exactly as it was) and false is returned.
     */
    private async autoResolveManagedConflicts(
        storefrontPath: string,
        relFiles: string[],
    ): Promise<boolean> {
        try {
            for (const rel of relFiles) {
                await execFile('git', ['-C', storefrontPath, 'checkout', '--ours', '--', rel]);
                await execFile('git', ['-C', storefrontPath, 'add', '--', rel]);
            }

            // Advance the rebase. Taking --ours can empty the replayed commit
            // (local change === remote), which makes `rebase --continue` refuse
            // with a "no changes / did you forget to use git add?" message; in
            // that case the correct move is to skip the now-empty commit. Pass
            // `core.editor=true` so git never opens an interactive editor.
            try {
                await execFile('git', [
                    '-C',
                    storefrontPath,
                    '-c',
                    'core.editor=true',
                    'rebase',
                    '--continue',
                ]);
            } catch (err) {
                const stderr = (err as NodeJS.ErrnoException & { stderr?: string }).stderr ?? '';
                const stdout = (err as NodeJS.ErrnoException & { stdout?: string }).stdout ?? '';
                if (/no changes|nothing to commit|did you forget/i.test(stderr + stdout)) {
                    await execFile('git', [
                        '-C',
                        storefrontPath,
                        '-c',
                        'core.editor=true',
                        'rebase',
                        '--skip',
                    ]);
                } else {
                    throw err;
                }
            }

            this.logger.debug(
                '[SyncStorefront] Auto-resolved managed conflicts (took remote copy): ' +
                    relFiles.join(', '),
            );
            return true;
        } catch (err) {
            await this.safeAbortRebase(storefrontPath);
            this.logger.warn(
                '[SyncStorefront] Managed-conflict auto-resolve failed; aborted rebase',
                err instanceof Error ? err : undefined,
            );
            return false;
        }
    }

    private async completePushAfterRebase(args: {
        storefrontPath: string;
        progress: SyncProgress;
        githubToken?: string;
        daLiveToken?: string;
        githubRepo?: { owner: string; site: string; branch?: string };
        putBack?: string;
        autoResolvedManaged?: boolean;
    }): Promise<void> {
        const {
            storefrontPath,
            progress,
            githubToken,
            daLiveToken,
            githubRepo,
            putBack,
            autoResolvedManaged,
        } = args;

        // Re-enter syncAndPublish with skipCommit:true so the rebase-resolved
        // commits push through the same code path as a fresh sync — token
        // injection, push semantics, and Helix preview+publish all stay in
        // one place. The rebase has already produced the commits we want to
        // push, so we skip the stage + commit phase. The service names the push
        // and the code publish as they start.
        let result: SyncAndPublishResult;
        try {
            result = await syncAndPublish({
                storefrontPath,
                commitMessage: '', // unused when skipCommit:true
                githubToken,
                daLiveToken,
                githubRepo,
                skipCommit: true,
                onStep: stepOn(progress),
            });
        } catch (err) {
            if (err instanceof HelixApiError) {
                // Push succeeded; Helix preview/publish failed. The repo is in
                // a consistent state — surface the partial success as a warning.
                await this.showWarning(
                    plain('Pushed to GitHub but the Helix preview/publish step failed. Run Sync Storefront again or republish from the dashboard.'),
                );
                this.logger.warn('[SyncStorefront] Helix step failed after successful push', err);
                return;
            }
            // PushRejectedError or GitOperationError — push itself failed.
            await this.showError(
                plain('Push failed after resolving conflicts. Your local changes are intact.'),
                err instanceof Error ? err : undefined,
            );
            return;
        }

        // Helix skipped means tokens or repo coordinates were absent, on purpose.
        const synced = result.helixPublished
            ? 'Storefront synced. Preview + live updated.'
            : 'Storefront synced.';
        await this.showOutcome(
            autoResolvedManaged
                ? `${synced} Resolved a configuration update automatically.`
                : synced,
            putBack,
        );
    }

    /**
     * A sync's outcome. With a fix put back it is a message that stays, since a status-bar line
     * vanishes before anyone reads the note (EDS-131).
     */
    private async showOutcome(message: string, putBack: string | undefined): Promise<void> {
        if (putBack) await this.showInfo(`${message} ${putBack}`);
        else await this.showSuccessMessage(message);
    }

    private async attemptRebase(storefrontPath: string): Promise<'clean' | 'conflicts'> {
        try {
            await execFile('git', ['-C', storefrontPath, 'pull', '--rebase']);
            return 'clean';
        } catch (err) {
            const stderr = (err as NodeJS.ErrnoException & { stderr?: string }).stderr ?? '';
            const stdout = (err as NodeJS.ErrnoException & { stdout?: string }).stdout ?? '';
            if (/conflict/i.test(stderr) || /conflict/i.test(stdout)) {
                return 'conflicts';
            }
            // Some other rebase failure — surface as conflicts to give the user
            // the Cancel-and-Reset escape hatch.
            this.logger.warn(
                '[SyncStorefront] git pull --rebase failed with non-conflict error; treating as conflict for user control',
                err instanceof Error ? err : undefined,
            );
            return 'conflicts';
        }
    }

    /**
     * Surface the storefront's merge conflicts in VS Code's UI.
     *
     * The storefront is an independent git repo nested several levels inside the
     * workspace folder (`<project>/components/eds-storefront`). VS Code's Source
     * Control panel does not auto-discover it, so the conflict prompt used to
     * send users to a panel that showed nothing. Register the repo with the
     * built-in Git extension, reveal the SCM view, and open each conflicted file
     * so the inline merge controls are right in front of the user.
     */
    private async revealStorefrontConflicts(storefrontPath: string): Promise<void> {
        try {
            await vscode.commands.executeCommand('git.openRepository', storefrontPath);
        } catch (err) {
            this.logger.warn(
                '[SyncStorefront] Could not register the storefront repo with Source Control; conflicts may not be visible there',
                err instanceof Error ? err : undefined,
            );
        }

        await vscode.commands.executeCommand('workbench.view.scm');

        // Assigned on both routes, so no initial value — one here was dead code.
        let conflicted: string[];
        try {
            conflicted = await this.listConflictedFiles(storefrontPath);
        } catch {
            conflicted = [];
        }
        for (const file of conflicted) {
            try {
                const doc = await vscode.workspace.openTextDocument(file);
                await vscode.window.showTextDocument(doc, { preview: false });
            } catch {
                // Best-effort: the SCM view still lists the file even if it won't open here.
            }
        }
    }

    /**
     * Absolute paths of files with unresolved merge conflicts in the storefront.
     * `git diff --name-only --diff-filter=U` lists exactly those files. Throws
     * on git failure so callers can decide how to interpret the error.
     */
    private async listConflictedFiles(storefrontPath: string): Promise<string[]> {
        const rel = await this.listConflictedFilesRel(storefrontPath);
        return rel.map((r) => path.resolve(storefrontPath, r));
    }

    /**
     * Raw REL paths of files with unresolved merge conflicts (as git reports
     * them, relative to the storefront root). Kept separate from
     * `listConflictedFiles` so managed-file classification can match on the
     * repo-relative path before it is resolved to an absolute path.
     */
    private async listConflictedFilesRel(storefrontPath: string): Promise<string[]> {
        const { stdout } = await execFile('git', [
            '-C',
            storefrontPath,
            'diff',
            '--name-only',
            '--diff-filter=U',
        ]);
        return stdout
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
    }

    private async areAllConflictsResolved(storefrontPath: string): Promise<boolean> {
        // When no files carry unresolved conflicts, the rebase can continue —
        // an empty list falls straight through the loop to `true`.
        // Belt-and-braces: also scan the listed files for marker text in case
        // `git status` lags behind on-disk edits.
        let files: string[];
        try {
            files = await this.listConflictedFiles(storefrontPath);
        } catch {
            return false;
        }

        for (const abs of files) {
            try {
                const content = await fsPromises.readFile(abs, 'utf-8');
                if (CONFLICT_MARKER_RE.test(content)) return false;
            } catch {
                // File deleted or unreadable; treat as unresolved.
                return false;
            }
        }
        return true;
    }

    private async safeAbortRebase(storefrontPath: string): Promise<void> {
        try {
            await execFile('git', ['-C', storefrontPath, 'rebase', '--abort']);
        } catch {
            // Either no rebase in progress or `git rebase --abort` failed; in
            // either case there's nothing more we can safely do here.
        }
    }

    /**
     * The storefront instance's metadata. `execute` has already returned when the
     * instance or its path is missing, so the chains here never meet undefined in
     * practice; the type of `Project` still requires them.
     */
    private storefrontMetadata(project: Project): Record<string, unknown> | undefined {
        return project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata;
    }

    private resolveGithubRepo(
        project: Project,
    ): { owner: string; site: string; branch?: string } | undefined {
        const meta = this.storefrontMetadata(project);
        const githubRepo = typeof meta?.githubRepo === 'string' ? meta.githubRepo : undefined;
        if (!githubRepo || !githubRepo.includes('/')) return undefined;
        const [owner, site] = githubRepo.split('/');
        const branch = typeof meta?.edsBranch === 'string' ? meta.edsBranch : undefined;
        return { owner, site, branch };
    }

    private async readDaLiveToken(): Promise<string | undefined> {
        // Source of truth is `DaLiveAuthService` — globalState-backed, with the
        // `~/.aem/da-token.json` helper cache as a fallback. It is NOT in
        // SecretStorage: this used to read a `demoBuilder.daLive.imsToken`
        // secret that nothing in the codebase ever wrote, so the Helix publish
        // leg silently skipped on every sync while the command still reported
        // "Storefront synced." Absent token = skip Helix, which the result
        // message reflects.
        try {
            return (await getDaLiveAuthService(this.context).getAccessToken()) ?? undefined;
        } catch {
            return undefined;
        }
    }

    private async reportSyncResult(result: SyncAndPublishResult, project: Project): Promise<void> {
        const putBack = describePatchesPutBack(result.patchesPutBack, result.pushed);
        const note = putBack ? ` ${putBack}` : '';
        if (!result.committed && !result.pushed) {
            await this.showInfo(`Storefront is already up to date — nothing to commit.${note}`);
            return;
        }
        const liveUrl = this.deriveLiveUrl(project);
        if (result.helixPublished && liveUrl) {
            const action = await vscode.window.showInformationMessage(
                `Storefront synced and published. View at ${liveUrl}${note}`,
                'Open',
            );
            if (action === 'Open') {
                await vscode.env.openExternal(vscode.Uri.parse(liveUrl));
            }
            return;
        }
        await this.showOutcome(
            result.helixPublished ? 'Storefront synced and published.' : 'Storefront synced.',
            putBack,
        );
    }

    private deriveLiveUrl(project: Project): string | undefined {
        const meta = this.storefrontMetadata(project);
        return typeof meta?.liveUrl === 'string' ? meta.liveUrl : undefined;
    }
}
