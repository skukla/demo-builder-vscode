/**
 * StorefrontSetupStep - Wizard step for storefront setup operations
 *
 * Combines GitHub repo creation, DA.live content population, and Helix configuration
 * into a single setup step that runs BEFORE project creation. This solves the
 * config.json timing problem by ensuring all EDS setup is complete before the
 * project files are pushed.
 *
 * Renamed from EdsPreflightStep to better reflect the step's purpose.
 *
 * The run itself (start, pushes, retry, cancel on close) is `useStorefrontSetup`;
 * the phases and how each push moves them are `storefrontSetupState.ts`. This
 * file picks which screen the current phase shows. The failed and published
 * screens are the shared `StatusDisplay` (owner, 2026-10-09: EDS-8).
 *
 * @module features/eds/ui/steps/StorefrontSetupStep
 */

import React from 'react';
import { LoadingDisplay } from '@/core/ui/components/feedback/LoadingDisplay';
import { retryOrFix, useFailureRetries } from '@/core/ui/components/feedback/retryOrFix';
import { StatusDisplay, type StatusAction, type StatusVariant } from '@/core/ui/components/feedback/StatusDisplay';
import { CenteredFeedbackContainer } from '@/core/ui/components/layout/CenteredFeedbackContainer';
import { SingleColumnLayout } from '@/core/ui/components/layout/SingleColumnLayout';
import { useRunClock } from '@/core/ui/hooks/useRunClock';
import { plain, type PlainText } from '@/core/utils/plainText';
import { expectationLine } from '@/core/utils/stageLine';
import { GitHubAppInstallDialog } from '@/features/eds/ui/components/GitHubAppInstallDialog';
import { isActivePhase, setupLines, type StorefrontSetupState } from '@/features/eds/ui/helpers/storefrontSetupState';
import { useStorefrontSetup } from '@/features/eds/ui/hooks/useStorefrontSetup';
import { ErrorCode } from '@/types/errorCodes';
import type { WizardState } from '@/types/webview';

/** The width the two end screens have always had (StatusDisplay's own default is 600px). */
const END_SCREEN_MAX_WIDTH = '520px';

/**
 * `StatusDisplay` sizes to its content, and the `fill` container around it is
 * what makes it centre in the whole pane. The component's default is a fixed
 * 350px box, which would pin these screens to the top of a tall pane.
 */
const END_SCREEN_HEIGHT = 'auto';

const CONTINUE_HINT = plain('Click Continue to proceed with project creation.');

/** The failed screen's title, which Fix with AI carries to the SC's AI. */
const SETUP_FAILED = plain('Storefront Setup Failed');
/** One count per wizard: the step shows one run at a time. */
const SETUP_FAILURE_KEY = 'storefront-setup';

/**
 * What the published screen says.
 *
 * A storefront that cannot serve product pages is not the same outcome as one
 * that can, and must not wear the same green checkmark: any warning turns the
 * screen orange and lists each reason above the Continue hint.
 */
function publishedScreen(warnings: PlainText[] | undefined): {
    variant: StatusVariant;
    title: string;
    details: PlainText[];
} {
    if (warnings?.length) {
        return {
            variant: 'warning',
            title: 'Storefront Published, with Warnings',
            details: [...warnings, CONTINUE_HINT],
        };
    }
    return { variant: 'success', title: 'Storefront Published', details: [CONTINUE_HINT] };
}

/**
 * The failed screen's buttons. Cancel goes back, beside the way on: Retry or Fix with AI as the
 * failure allows (PL-106), or Switch GitHub Account for a company-managed account, which fails the
 * same way on every Retry (AI-87). When an earlier step is unfinished no run can start, so going
 * back IS the way on and Back is the only button (owner, 2026-12-11).
 */
function errorActions(
    setupState: StorefrontSetupState,
    onBack: () => void,
    wayOn: StatusAction,
    onSwitchAccount: () => void,
): StatusAction[] {
    if (setupState.needsEarlierStep) return [{ label: 'Back', variant: 'accent', onPress: onBack }];
    const accountManaged = setupState.errorCode === ErrorCode.GITHUB_ACCOUNT_MANAGED;
    // Cancel takes StatusDisplay's default, 'secondary'.
    return [
        { label: 'Cancel', onPress: onBack },
        accountManaged ? { label: 'Switch GitHub Account', variant: 'accent', onPress: onSwitchAccount } : wayOn,
    ];
}

/**
 * Props for the StorefrontSetupStep component
 */
interface StorefrontSetupStepProps {
    state: WizardState;
    updateState: (updates: Partial<WizardState>) => void;
    onBack: () => void;
    /** onNext is passed by WizardContainer but not used - footer handles Continue */
    onNext?: () => void;
    setCanProceed: (canProceed: boolean) => void;
}

/**
 * StorefrontSetupStep Component
 *
 * Orchestrates the setup operations for EDS project:
 * 1. GitHub repository creation/setup
 * 2. Helix 5 configuration
 * 3. Code bus synchronization verification
 * 4. DA.live content population
 */
export function StorefrontSetupStep({
    state,
    updateState,
    onBack,
    setCanProceed,
}: StorefrontSetupStepProps): React.ReactElement {
    const { setupState, handleRetry, handleSwitchAccount, handleInstallDetected } = useStorefrontSetup(
        state,
        updateState,
        setCanProceed,
    );

    // The install dialog is the run's own screen while it waits for the App: the
    // run is active (closing the wizard must still cancel it), but the progress
    // line would only sit behind the dialog saying the same thing.
    const showsProgress = isActivePhase(setupState.phase) && setupState.phase !== 'github-app';
    // The same three lines as every progress surface: the step with its place in the
    // run, what it is doing now, its expectation with the whole run's clock.
    const lines = setupLines(setupState);
    const clock = useRunClock(showsProgress ? setupState.startedAt : undefined);
    const helperText = lines.expectation || clock ? expectationLine(lines.expectation, clock) : undefined;
    // Retry while a retry can help, Fix with AI once it cannot (PL-106); counted until a run publishes.
    const { retries, retry } = useFailureRetries(SETUP_FAILURE_KEY, setupState.phase === 'completed', handleRetry);
    const wayOn = retryOrFix(
        { failureTitle: SETUP_FAILED, reason: setupState.error, retryable: setupState.errorRetryable, retries },
        retry,
    );

    return (
        <div className="flex-column h-full w-full">
            <div className="flex-1 flex w-full">
                {/* A column as tall as the pane, so each state below centres in the
                    PANE (`fill`) rather than in a 350px box pinned to the top: the
                    install steps are taller than 350px (owner, 2026-10-07). */}
                <SingleColumnLayout className="flex-column">
                    {/* Active state - loading indicator with progress */}
                    {showsProgress && (
                        <CenteredFeedbackContainer fill>
                            <LoadingDisplay
                                size="L"
                                steady
                                message={lines.message}
                                subMessage={lines.subMessage}
                                helperText={helperText}
                                progress={setupState.progress}
                            />
                        </CenteredFeedbackContainer>
                    )}

                    {/* GitHub App installation required state */}
                    {setupState.phase === 'github-app' && setupState.githubAppData && (
                        <CenteredFeedbackContainer fill>
                            <GitHubAppInstallDialog
                                owner={setupState.githubAppData.owner}
                                repo={setupState.githubAppData.repo}
                                installUrl={setupState.githubAppData.installUrl}
                                message={setupState.githubAppData.message}
                                onInstallDetected={handleInstallDetected}
                            />
                        </CenteredFeedbackContainer>
                    )}

                    {setupState.phase === 'error' && (
                        <CenteredFeedbackContainer fill>
                            <StatusDisplay
                                variant="error"
                                title={SETUP_FAILED}
                                // Every way into 'error' sets it (applyError, applyIncompleteConfig).
                                message={setupState.error}
                                actions={errorActions(setupState, onBack, { ...wayOn, variant: 'accent' }, handleSwitchAccount)}
                                height={END_SCREEN_HEIGHT}
                                maxWidth={END_SCREEN_MAX_WIDTH}
                                centerMessage
                            />
                        </CenteredFeedbackContainer>
                    )}

                    {setupState.phase === 'completed' && (
                        <CenteredFeedbackContainer fill>
                            <StatusDisplay
                                {...publishedScreen(setupState.warnings)}
                                height={END_SCREEN_HEIGHT}
                                maxWidth={END_SCREEN_MAX_WIDTH}
                                centerMessage
                            />
                        </CenteredFeedbackContainer>
                    )}
                </SingleColumnLayout>
            </div>
        </div>
    );
}
