/**
 * The wizard's shared footer: Cancel on the left; Back (once there is somewhere
 * to go back to) and Continue on the right, with Continue's label decided by
 * `getNextButtonText`. Hidden on the steps that draw their own
 * (`shouldShowWizardFooter`, decided by the container).
 *
 * A Continue that was refused says why right above the row, beside the button that tries again
 * (PL-129).
 *
 * Moved out of WizardContainer.tsx on 2026-10-08 (EDS-8).
 *
 * @module features/project-creation/ui/wizard/wizardFooter
 */

import { Button, Flex, View } from '@adobe/react-spectrum';
import React from 'react';
import { getNextButtonText } from './wizardHelpers';
import { InlineNotice } from '@/core/ui/components/feedback/InlineNotice';
import { PageFooter } from '@/core/ui/components/layout/PageFooter';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { WizardState } from '@/types/webview';

export function WizardFooter(props: {
    canGoBack: boolean;
    canProceed: boolean;
    isConfirmingSelection: boolean;
    /** Why Continue was refused, and what to do (`useWizardNavigation`). */
    refusal: PlainText | undefined;
    currentStepIndex: number;
    stepCount: number;
    wizardMode: WizardState['wizardMode'];
    currentStep: WizardState['currentStep'];
    onCancel: () => void;
    onBack: () => void;
    onNext: () => void;
}) {
    const {
        canGoBack,
        canProceed,
        isConfirmingSelection,
        refusal,
        currentStepIndex,
        stepCount,
        wizardMode,
        currentStep,
        onCancel,
        onBack,
        onNext,
    } = props;

    return (
        <>
            {refusal && (
                <View paddingX="size-400">
                    <div className="footer-content-container">
                        <InlineNotice
                            title={plain("The Adobe project and workspace couldn't be confirmed")}
                            testId="continue-refused"
                        >
                            {refusal}
                        </InlineNotice>
                    </div>
                </View>
            )}
            <PageFooter
                leftContent={
                    <Button
                        variant="secondary"
                        onPress={onCancel}
                        isQuiet
                        isDisabled={isConfirmingSelection}
                    >
                        Cancel
                    </Button>
                }
                rightContent={
                    <Flex gap="size-100">
                        {canGoBack && (
                            <Button
                                variant="secondary"
                                onPress={onBack}
                                isQuiet
                                isDisabled={isConfirmingSelection}
                            >
                                Back
                            </Button>
                        )}
                        <Button
                            variant="accent"
                            onPress={onNext}
                            isDisabled={!canProceed || isConfirmingSelection}
                        >
                            {getNextButtonText(
                                isConfirmingSelection,
                                currentStepIndex,
                                stepCount,
                                wizardMode,
                                currentStep,
                            )}
                        </Button>
                    </Flex>
                }
                constrainWidth={true}
            />
        </>
    );
}
