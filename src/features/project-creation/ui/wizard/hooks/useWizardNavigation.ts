import { useCallback, useRef, useEffect, useState } from 'react';
import {
    getNavigationDirection,
    filterCompletedStepsForBackwardNav,
    getAdobeStepIndices,
    computeStateUpdatesForBackwardNav,
} from '../wizardHelpers';
import { markStepCompleted } from '@/core/ui/utils/stepCompletion';
import { vscode } from '@/core/ui/utils/vscode-api';
import { webviewLogger } from '@/core/ui/utils/webviewLogger';
import { knownCause } from '@/core/utils/failureSentence';
import { COULDNT_TELL, plain, plainClause, PlainError, plainLine, type PlainText } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { DemoPackage } from '@/types/demoPackages';
import type { WizardState, WizardStep } from '@/types/webview';
import type { ImportedSettings } from '@/types/wizard';

const log = webviewLogger('useWizardNavigation');

interface UseWizardNavigationProps {
    state: WizardState;
    setState: React.Dispatch<React.SetStateAction<WizardState>>;
    WIZARD_STEPS: Array<{ id: WizardStep; name: string }>;
    completedSteps: WizardStep[];
    setCompletedSteps: React.Dispatch<React.SetStateAction<WizardStep[]>>;
    /** Steps confirmed by user in edit mode (clicked Continue) */
    confirmedSteps: WizardStep[];
    setConfirmedSteps: React.Dispatch<React.SetStateAction<WizardStep[]>>;
    highestCompletedStepIndex: number;
    setHighestCompletedStepIndex: React.Dispatch<React.SetStateAction<number>>;
    setAnimationDirection: React.Dispatch<React.SetStateAction<'forward' | 'backward'>>;
    setIsTransitioning: React.Dispatch<React.SetStateAction<boolean>>;
    setIsConfirmingSelection: React.Dispatch<React.SetStateAction<boolean>>;
    importedSettings?: ImportedSettings | null;
    /** Demo packages for resolving frontend source from storefronts */
    packages?: DemoPackage[];
}

interface UseWizardNavigationReturn {
    /** Navigate to the next step */
    goNext: () => Promise<void>;
    /** Navigate to the previous step */
    goBack: () => void;
    /** Cancel the wizard */
    handleCancel: () => void;
    /** Cancel mesh deployment and cleanup */
    handleMeshDeploymentCancel: () => void;
    /** Get the current step index */
    getCurrentStepIndex: () => number;
    /** Why Continue was refused, and what to do; undefined when it was not. */
    continueRefusal: PlainText | undefined;
}

const TRY_AGAIN = plain('Select Continue to try again.');

/** What the SC reads when Continue is refused: the reason when it is known, then the way to retry. */
function refusalWords(error: unknown): PlainText {
    const cause = knownCause(error);
    return cause ? plainLine`${plainClause(cause)}. ${TRY_AGAIN}` : TRY_AGAIN;
}

/** Ask the extension to accept one Adobe choice. Throws its sentence when it refuses. */
async function commitAdobeChoice(type: string, payload: Record<string, unknown>): Promise<void> {
    const result = await vscode.request<{ success: boolean; error?: PlainText }>(type, payload);
    if (result.success) return;
    throw new PlainError(result.error ?? COULDNT_TELL, `${type} was refused: ${result.error ?? 'no reason given'}`);
}

/**
 * Handle backend calls for step transitions (Backend Call on Continue pattern)
 */
async function handleStepBackendCalls(
    currentStep: string,
    _nextStepId: string,
    wizardState: WizardState,
    _importedSettings?: ImportedSettings | null,
    _packages?: DemoPackage[],
): Promise<void> {
    // Adobe I/O project + workspace are now picked INSIDE the build-your-project
    // step's Integrations (Mesh) tile, so their backend commits move here — fired
    // on Continue out of build-your-project. The handlers only VALIDATE
    // reachability + ack (Phase 4a: no shared `aio` global mutation); creation
    // reads adobeProject/adobeWorkspace from state. Only commit when a selection
    // exists (mesh-off / non-mesh stacks leave them unset — nothing to validate).
    if (currentStep === 'build-your-project') {
        if (wizardState.adobeProject?.id) {
            await commitAdobeChoice('select-project', { projectId: wizardState.adobeProject.id });
        }
        if (wizardState.adobeWorkspace?.id) {
            // Thread the project the workspace was chosen UNDER: the handler's drift
            // guard checks this selection, not the Adobe CLI's persisted one.
            await commitAdobeChoice('select-workspace', {
                workspaceId: wizardState.adobeWorkspace.id,
                projectId: wizardState.adobeProject?.id,
            });
        }
    }

    // Note: Project creation is now triggered by the step's pre-flight hook
    // (`useGitHubAppPreflight`, after the GitHub App check passes), not here during navigation
}

/**
 * Hook to manage wizard navigation including step transitions, backend calls, and animations
 *
 * Implements:
 * - Backend Call on Continue pattern (selections committed on Continue, not on change)
 * - Dependency-based step invalidation on backward navigation
 * - Import mode fast-forward to review
 * - Transition animations with proper cleanup
 */
export function useWizardNavigation({
    state,
    setState,
    WIZARD_STEPS,
    completedSteps,
    setCompletedSteps,
    confirmedSteps,
    setConfirmedSteps,
    highestCompletedStepIndex,
    setHighestCompletedStepIndex,
    setAnimationDirection,
    setIsTransitioning,
    setIsConfirmingSelection,
    importedSettings,
    packages,
}: UseWizardNavigationProps): UseWizardNavigationReturn {
    const [continueRefusal, setContinueRefusal] = useState<PlainText | undefined>();

    // A refusal is about this step and these Adobe choices: it goes when one of them changes.
    useEffect(() => {
        setContinueRefusal(undefined);
    }, [state.currentStep, state.adobeOrg?.id, state.adobeProject?.id, state.adobeWorkspace?.id]);

    // Refs for tracking navigation transition timeout (prevents race conditions)
    const transitionTimerRef = useRef<NodeJS.Timeout | null>(null);

    // Cleanup timer on unmount
    useEffect(() => {
        return () => {
            if (transitionTimerRef.current) {
                clearTimeout(transitionTimerRef.current);
                transitionTimerRef.current = null;
            }
        };
    }, []);

    const getCurrentStepIndex = useCallback(() => {
        return WIZARD_STEPS.findIndex((step) => step.id === state.currentStep);
    }, [state.currentStep, WIZARD_STEPS]);

    // Internal navigation function used by both timeline and Continue button
    const navigateToStep = useCallback(
        (step: WizardStep, targetIndex: number, currentIndex: number) => {
            setAnimationDirection(getNavigationDirection(targetIndex, currentIndex));
            setIsTransitioning(true);

            // If moving backward, filter completed steps (remove target step and all steps after it)
            if (targetIndex < currentIndex) {
                setCompletedSteps((prev) =>
                    filterCompletedStepsForBackwardNav(prev, step, targetIndex, WIZARD_STEPS),
                );

                const adobeIndices = getAdobeStepIndices(WIZARD_STEPS);

                if (transitionTimerRef.current) {
                    clearTimeout(transitionTimerRef.current);
                }

                transitionTimerRef.current = setTimeout(() => {
                    setState((prev) => {
                        const updates = computeStateUpdatesForBackwardNav(
                            prev,
                            step,
                            targetIndex,
                            adobeIndices,
                        );
                        return { ...prev, ...updates };
                    });
                    setIsTransitioning(false);
                    transitionTimerRef.current = null;
                }, TIMEOUTS.STEP_TRANSITION);
            } else {
                if (transitionTimerRef.current) {
                    clearTimeout(transitionTimerRef.current);
                }

                transitionTimerRef.current = setTimeout(() => {
                    setState((prev) => ({ ...prev, currentStep: step }));
                    setIsTransitioning(false);
                    transitionTimerRef.current = null;
                }, TIMEOUTS.STEP_TRANSITION);
            }
        },
        [WIZARD_STEPS, setAnimationDirection, setIsTransitioning, setCompletedSteps, setState],
    );

    const handleCancel = useCallback(() => {
        vscode.postMessage('cancel');
    }, []);

    const handleMeshDeploymentCancel = useCallback(() => {
        vscode.postMessage('cancel-project-creation');
        handleCancel();
    }, [handleCancel]);

    const goNext = useCallback(async () => {
        const currentIndex = getCurrentStepIndex();
        const isReviewMode = state.wizardMode && state.wizardMode !== 'create';

        // Standard navigation: go to next step sequentially
        if (currentIndex < WIZARD_STEPS.length - 1) {
            const nextStep = WIZARD_STEPS[currentIndex + 1];

            try {
                setIsConfirmingSelection(true);
                setContinueRefusal(undefined);
                await handleStepBackendCalls(
                    state.currentStep,
                    nextStep.id,
                    state,
                    importedSettings,
                    packages,
                );

                if (!completedSteps.includes(state.currentStep)) {
                    setCompletedSteps((prev) => markStepCompleted(prev, state.currentStep));
                    setHighestCompletedStepIndex(Math.max(highestCompletedStepIndex, currentIndex));
                }

                // In review mode, mark step as confirmed (user explicitly clicked Continue)
                if (isReviewMode && !confirmedSteps.includes(state.currentStep)) {
                    setConfirmedSteps((prev) => [...prev, state.currentStep]);
                }

                setIsConfirmingSelection(false);
                navigateToStep(nextStep.id, currentIndex + 1, currentIndex);
            } catch (error) {
                log.error(
                    'Failed to proceed to next step',
                    error instanceof Error ? error : undefined,
                );
                setContinueRefusal(refusalWords(error));
                setIsConfirmingSelection(false);
            }
        }
    }, [
        state,
        completedSteps,
        confirmedSteps,
        highestCompletedStepIndex,
        getCurrentStepIndex,
        navigateToStep,
        WIZARD_STEPS,
        importedSettings,
        packages,
        setCompletedSteps,
        setConfirmedSteps,
        setHighestCompletedStepIndex,
        setIsConfirmingSelection,
    ]);

    const goBack = useCallback(() => {
        const currentIndex = getCurrentStepIndex();
        if (currentIndex === 0) {
            handleCancel();
        } else if (currentIndex > 0) {
            const targetIndex = currentIndex - 1;
            navigateToStep(WIZARD_STEPS[targetIndex].id, targetIndex, currentIndex);
        }
    }, [getCurrentStepIndex, navigateToStep, handleCancel, WIZARD_STEPS]);

    return {
        goNext,
        goBack,
        handleCancel,
        handleMeshDeploymentCancel,
        getCurrentStepIndex,
        continueRefusal,
    };
}
