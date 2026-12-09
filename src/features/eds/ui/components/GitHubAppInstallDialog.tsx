/**
 * GitHub App Install Message
 *
 * Wizard step message displayed when EDS code sync requires the AEM Code Sync GitHub app.
 * Uses StatusDisplay and NumberedInstructions to match the mesh modal's look and feel.
 */

import { Text } from '@adobe/react-spectrum';
import LinkOut from '@spectrum-icons/workflow/LinkOut';
import Refresh from '@spectrum-icons/workflow/Refresh';
import React, { useEffect, useRef, useState } from 'react';
import {
    CODE_SYNC_INSTALL_ACTION,
    CODE_SYNC_RECHECK_ACTION,
    buildCodeSyncInstallSteps,
    buildCodeSyncInstallSummary,
} from '../helpers/codeSyncInstallContent';
import { LoadingDisplay } from '@/core/ui/components/feedback/LoadingDisplay';
import { StatusDisplay } from '@/core/ui/components/feedback/StatusDisplay';
import { SuccessStateDisplay } from '@/core/ui/components/feedback/SuccessStateDisplay';
import { CenteredFeedbackContainer } from '@/core/ui/components/layout/CenteredFeedbackContainer';
import { NumberedInstructions } from '@/core/ui/components/ui/NumberedInstructions';
import { vscode, webviewClient } from '@/core/ui/utils/vscode-api';
import { plainLine, plainName } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';

interface GitHubAppInstallDialogProps {
    /** GitHub repository owner */
    owner: string;
    /** GitHub repository name */
    repo: string;
    /** URL to install the AEM Code Sync app */
    installUrl: string;
    /** Error message from code sync failure */
    message: string;
    /** Called when app installation is detected */
    onInstallDetected: () => void;
}

export function GitHubAppInstallDialog({
    owner,
    repo,
    installUrl,
    onInstallDetected,
}: GitHubAppInstallDialogProps) {
    const [isChecking, setIsChecking] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [isDetected, setIsDetected] = useState(false);
    // Held in a ref: a caller's inline callback is a new function each render, and
    // as an effect dependency it would restart the hold on every redraw.
    const onDetected = useRef(onInstallDetected);
    onDetected.current = onInstallDetected;

    // A found app is confirmed for a glance before setup carries on, so the SC
    // sees that "Check Again" worked (owner, 2026-10-15). Same hold as a finished
    // operation's result.
    useEffect(() => {
        if (!isDetected) return undefined;
        const timer = setTimeout(() => onDetected.current(), TIMEOUTS.UI.RESULT_GLANCE);
        return () => clearTimeout(timer);
    }, [isDetected]);

    const handleOpenInstallPage = () => {
        // Open the URL in the system browser via VS Code API
        vscode.postMessage('openExternal', { url: installUrl });
    };

    const handleCheckInstallation = async () => {
        setIsChecking(true);
        setHasError(false);

        try {
            // Use lenient mode for post-install verification (user just installed the app)
            const result = await webviewClient.request<{
                success: boolean;
                isInstalled: boolean;
            }>('check-github-app', { owner, repo, lenient: true });

            if (result.success && result.isInstalled) {
                setIsDetected(true);
            } else {
                setHasError(true);
            }
        } catch (error) {
            console.error('[GitHub App] Check failed:', error);
            setHasError(true);
        } finally {
            setIsChecking(false);
        }
    };

    if (isDetected) {
        return (
            <SuccessStateDisplay
                title="AEM Code Sync is installed"
                message={plainLine`${plainName(`${owner}/${repo}`)} is connected. Continuing setup.`}
                height="auto"
            />
        );
    }

    // Show loading state while checking for app installation
    if (isChecking) {
        return (
            <CenteredFeedbackContainer>
                <LoadingDisplay
                    size="M" centered
                    message="Checking for GitHub App Installation"
                    subMessage={`Verifying ${owner}/${repo}`}
                />
            </CenteredFeedbackContainer>
        );
    }

    return (
        <StatusDisplay
            variant="info"
            title="GitHub App Installation Required"
            height="auto"
            actions={[
                {
                    label: CODE_SYNC_INSTALL_ACTION,
                    icon: <LinkOut />,
                    variant: 'accent',
                    onPress: handleOpenInstallPage,
                },
                {
                    label: CODE_SYNC_RECHECK_ACTION,
                    icon: <Refresh />,
                    variant: 'secondary',
                    onPress: handleCheckInstallation,
                },
            ]}
        >
            {/* The lead-in is shared too. This surface had written its own, which
                is the drift the steps below were already extracted to stop. */}
            <NumberedInstructions
                description={buildCodeSyncInstallSummary(owner, repo)}
                instructions={buildCodeSyncInstallSteps(owner, repo)}
            />

            {hasError && (
                <Text UNSAFE_className="text-sm text-notice text-center" marginTop="size-200">
                    {/* This branch is now reached ONLY for a measured inner 404 --
                        Helix knows the site and reports no code sync -- so the
                        install advice is warranted. The old `codeStatus === undefined`
                        arm claimed "still being registered ... for new repositories"
                        about the outer 404, which is a different repo state entirely
                        and is handled above. */}
                    ⚠️ App not detected yet. Please complete the installation and try again.
                </Text>
            )}
        </StatusDisplay>
    );
}
