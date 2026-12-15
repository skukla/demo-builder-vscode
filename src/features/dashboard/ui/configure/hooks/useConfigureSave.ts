/**
 * useConfigureSave Hook
 *
 * Owns the Configure screen's footer actions: Save (one `save-configuration` request
 * carrying only what the SC changed, PL-76), Close, and the two busy flags that disable both —
 * our own save in flight, and a mesh/storefront deployment the extension reports over
 * `deployment-status`.
 *
 * A save that would point a project holding a datapack at another Commerce instance comes back
 * with a question instead (step-07 D6): `connectionQuestion` names the datapack, and
 * `answerConnectionQuestion` sends the same save again with the SC's answer, or drops it.
 *
 * Moved out of ConfigureScreen (EDS-8) unchanged.
 *
 * @module features/dashboard/ui/configure/hooks/useConfigureSave
 */

import { useCallback, useEffect, useState } from 'react';
import type { SaveConfigurationResponse } from '../configureTypes';
import { withStoredSecretsPreserved } from '../storedSecretPayload';
import type { BlockLibrarySelection } from './useBlockLibrarySelection';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import type { InstalledDatapackAnswer } from '@/features/dashboard/services/connectionChange';
import type { AuthoringExperience, CommerceAdminExperience } from '@/types/base';
import type { ComponentConfigs } from '@/types/webview';
import type { DeploymentStatusPayload } from '@/types/webviewPayloads';

export interface UseConfigureSaveProps {
    /**
     * Only the values that differ from what the screen loaded. Sending every loaded
     * value let a window opened before another change put the old values back.
     */
    configChanges: ComponentConfigs;
    /** Which declared secrets the project already holds (booleans only). */
    componentSecretFlags: Record<string, Record<string, boolean>>;
    /** Field keys the user has edited. */
    touchedFields: Set<string>;
    /** EDS project — gates sending the authoring-experience preference. */
    isEds: boolean;
    /** The authoring-experience choice (sent only for EDS projects, and only once changed). */
    authoringExperience: AuthoringExperience;
    /** The choice the screen loaded with. */
    initialAuthoringExperience: AuthoringExperience;
    /** The Commerce Admin choice, sent only once changed, and the one the screen loaded with. */
    commerceAdminExperience?: CommerceAdminExperience;
    initialCommerceAdminExperience?: CommerceAdminExperience;
    /**
     * The block libraries to record (EDS only). Undefined while the SC has not
     * touched the picker, and then nothing about them is sent.
     */
    blockLibrarySelection?: BlockLibrarySelection;
    /** Told what a successful save sent, so the field values can start over from it. */
    onSaved?: (sent: ComponentConfigs) => void;
}

export interface UseConfigureSaveReturn {
    /** A save request is in flight. */
    isSaving: boolean;
    /** The extension reports a deployment in progress. */
    isDeploying: boolean;
    /** Send what the SC changed to the extension. */
    handleSave: () => Promise<void>;
    /** The datapack a save would leave in the current Commerce instance, while the SC is asked. */
    connectionQuestion?: string;
    /** Send the save again with the SC's answer; none drops it (Cancel). */
    answerConnectionQuestion: (answer?: InstalledDatapackAnswer) => Promise<void>;
    /** Close the Configure panel. */
    handleCancel: () => void;
    /** An authoring or Commerce Admin choice differs from the last save (AI-101). */
    hasUnsavedChoices: boolean;
}

/**
 * Manage Save and Close for the Configure screen.
 *
 * @param props - everything the save payload is built from
 * @returns the busy flags and the two footer handlers
 */
export function useConfigureSave({
    configChanges,
    componentSecretFlags,
    touchedFields,
    isEds,
    authoringExperience,
    initialAuthoringExperience,
    commerceAdminExperience,
    initialCommerceAdminExperience,
    blockLibrarySelection,
    onSaved,
}: UseConfigureSaveProps): UseConfigureSaveReturn {
    const [isSaving, setIsSaving] = useState(false);
    const [isDeploying, setIsDeploying] = useState(false);
    // What the project holds as of the last save from this window. The window stays open after
    // Save; compared with what it OPENED with, a change and then a change back looked like "no
    // change" the second time (owner, 2026-10-17).
    const [savedAuthoring, setSavedAuthoring] = useState(initialAuthoringExperience);
    const [savedAdmin, setSavedAdmin] = useState(initialCommerceAdminExperience);
    const [connectionQuestion, setConnectionQuestion] = useState<string>();

    // Listen for deployment status updates from backend
    // This keeps the Save button disabled during mesh/storefront deployment
    useEffect(() => {
        const unsubscribe = webviewClient.onMessage('deployment-status', (data) => {
            const payload = data as DeploymentStatusPayload;
            setIsDeploying(payload.isDeploying);
        });
        return unsubscribe;
    }, []);

    const send = useCallback(async (installedDatapack?: InstalledDatapackAnswer) => {
        setIsSaving(true);
        try {
            // The authoring-experience preference is EDS-only, and like the block
            // libraries it rides only once changed.
            const authoringChanged = authoringExperience !== savedAuthoring;
            const result = await webviewClient.request<SaveConfigurationResponse>(
                'save-configuration',
                {
                    configChanges: withStoredSecretsPreserved(
                        configChanges,
                        componentSecretFlags,
                        touchedFields,
                    ),
                    ...(commerceAdminExperience !== savedAdmin ? { commerceAdminExperience } : {}),
                    ...(isEds
                        ? {
                              ...(authoringChanged ? { authoringExperience } : {}),
                              ...blockLibrarySelection,
                          }
                        : {}),
                    ...(installedDatapack ? { installedDatapack } : {}),
                },
            );
            // Asked instead of saved: the confirm takes it from here (step-07 D6).
            if (result.data?.installedDatapack) {
                setConnectionQuestion(result.data.installedDatapack);
                return;
            }
            if (!result.success) {
                throw new Error(result.error || 'Failed to save configuration');
            }
            if (isEds) setSavedAuthoring(authoringExperience);
            setSavedAdmin(commerceAdminExperience);
            onSaved?.(configChanges);
        } catch {
            // Error handled by extension - no action needed
            // Extension shows user-facing error message via webview communication
        } finally {
            setIsSaving(false);
        }
    }, [
        configChanges,
        // Both feed the stored-secret filter. A stale closure here would send the
        // blank placeholder and delete the credential — the exact failure the
        // filter exists to prevent.
        componentSecretFlags,
        touchedFields,
        // The baselines handleSave compares against. A stale closure here would compare a new
        // value against an old one and silently drop the change.
        savedAuthoring,
        savedAdmin,
        isEds,
        authoringExperience,
        commerceAdminExperience,
        blockLibrarySelection,
        onSaved,
    ]);

    const handleSave = useCallback(() => send(), [send]);

    const answerConnectionQuestion = useCallback(async (answer?: InstalledDatapackAnswer) => {
        setConnectionQuestion(undefined);
        if (answer) await send(answer);
    }, [send]);

    const handleCancel = useCallback(() => {
        webviewClient.postMessage('cancel');
    }, []);

    const hasUnsavedChoices =
        (isEds && authoringExperience !== savedAuthoring) || commerceAdminExperience !== savedAdmin;

    return {
        isSaving,
        isDeploying,
        handleSave,
        handleCancel,
        connectionQuestion,
        answerConnectionQuestion,
        hasUnsavedChoices,
    };
}
