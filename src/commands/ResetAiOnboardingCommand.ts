import * as vscode from 'vscode';
import { resetAiOnboardingState } from './openInClaude';
import { BaseCommand } from '@/core/base/baseCommand';
import { plain, plainJoin } from '@/core/utils/plainText';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import { showSuccessInStatusBar } from '@/core/vscode/statusBarSuccess';

/**
 * Dev-only convenience command for testing the first-run AI experience
 * (clipboard-fallback tip, pending-launch replay) repeatedly without nuking
 * projects, Adobe auth, or other state.
 *
 * Scope: clears the active AI one-time flags AND the legacy flags / settings
 * left over from the retired extension surface and dock-to-right offer, so
 * users upgrading from a previous Demo Builder don't carry dead state.
 * Projects, Adobe auth, DA.live config, and globalState outside AI are
 * untouched.
 */
export class ResetAiOnboardingCommand extends BaseCommand {
    public async execute(): Promise<void> {
        try {
            const isDevelopment = this.context.extensionMode === vscode.ExtensionMode.Development;
            if (!isDevelopment) {
                showPlainWarning(
                    plain('Reset AI Onboarding is only available in development mode.'),
                );
                return;
            }

            const confirm = await showPlainWarning(
                plainJoin([
                    plain('Reset the AI onboarding state?'),
                    plain('Clears the clipboard-fallback tip flag, the offer of the tools in every window and the pending-launch record, plus legacy flags and settings from the retired extension surface.'),
                    plain('Projects, Adobe auth, and other settings are untouched.'),
                ]),
                { modal: true },
                'Yes, Reset AI Onboarding',
                'Cancel',
            );
            if (confirm !== 'Yes, Reset AI Onboarding') {
                return;
            }

            await resetAiOnboardingState(this.context);
            this.logger.info('[ResetAiOnboarding] AI onboarding state cleared (flags + settings)');

            // A success: a ✅ line that goes by itself (owner, 2026-10-15).
            showSuccessInStatusBar('AI onboarding reset. Click an AI prompt to see the first run again');
        } catch (error) {
            await this.showError(plain('Failed to reset AI onboarding'), error as Error);
        }
    }
}
