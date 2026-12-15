/**
 * ConfigureScreen
 *
 * The Configure surface, laid out like a wizard area: a horizontal {@link StepRail}
 * across the top with one tab per configurable section, and exactly ONE section's fields
 * below it. It replaced a stacked form with a "Sections" sidebar that listed only the
 * service groups — so the sidebar was never the list of sections on screen.
 *
 * Three invariants survive the one-section-at-a-time layout, and each has a test:
 *   - Save submits EVERY section's changes. `componentConfigs` spans all of them and stays
 *     lifted here; an edit in a section that is not rendered still reaches Save. Only the
 *     values that differ from what the screen loaded are sent (PL-76).
 *   - Validation stays GLOBAL. The validation effect walks every service group, not the
 *     mounted one, so an error in a hidden section still disables Save.
 *   - That error stays FINDABLE. `hasError` rides each section onto its rail tab,
 *     because a disabled Save with no visible cause is a dead end.
 *
 * This file is the wiring and the page chrome. The jobs live in hooks (EDS-8): Save/Close and the
 * busy flags in `useConfigureSave`, the sections, global validation and rail in `useConfigureSections`,
 * and the field row with store discovery in `useConfigureFieldRow`. A new rail tab is a
 * new section kind in `buildConfigureSections` plus its body in `ConfigureSectionBody`.
 *
 * @module features/dashboard/ui/configure/ConfigureScreen
 */

import { Form, Button, Text, View } from '@adobe/react-spectrum';
import React, { useCallback, useEffect, useMemo } from 'react';
import { ConfigureSectionBody } from './ConfigureSectionBody';
import type { UniqueField } from './configureTypes';
import { useBlockLibraryChoices } from './hooks/useBlockLibraryChoices';
import { useBlockLibrarySelection } from './hooks/useBlockLibrarySelection';
import { useConfigureFieldRow } from './hooks/useConfigureFieldRow';
import { useConfigureFieldValues } from './hooks/useConfigureFieldValues';
import { useConfigureSave } from './hooks/useConfigureSave';
import { useConfigureSections } from './hooks/useConfigureSections';
import { useFollowedChoice } from './hooks/useFollowedChoice';
import { useRepublishProgress } from './hooks/useRepublishProgress';
import { useSelectedComponents } from './hooks/useSelectedComponents';
import { useServiceGroups } from './hooks/useServiceGroups';
import { OperationProgressModal } from '@/core/ui/components/feedback/OperationProgressModal';
import { PageFooter } from '@/core/ui/components/layout/PageFooter';
import { PageHeader } from '@/core/ui/components/layout/PageHeader';
// Direct paths, not the barrels: several Configure suites mock `components/layout`
// wholesale to stub PageHeader/PageFooter, and a barrel import would hand this screen an
// undefined shell/rail. Both are plain presentational markup, so tests render the REAL
// ones and drive the rail the way a user does.
import { StepAreaShell } from '@/core/ui/components/layout/StepAreaShell';
import { StepRail } from '@/core/ui/components/navigation/StepRail';
import { ConfirmActionDialog } from '@/core/ui/components/ui/ConfirmActionDialog';
import { useFocusTrap } from '@/core/ui/hooks/useFocusTrap';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import type { AuthoringExperience, CommerceAdminExperience } from '@/types/base';
import type { ComponentConfigs } from '@/types/webview';
import type { ConfigureInitialData } from '@/types/webviewPayloads';

/** Stable empty reference for an optional prop (avoid hook churn). */
const EMPTY_SECRET_FLAGS: Record<string, Record<string, boolean>> = {};

/**
 * Init payload (`ConfigureInitialData`): `project` and `componentsData` stay
 * required (the entry guards on them before mounting); the rest is relaxed to
 * Partial because tests render the screen without the full wire.
 */
export type ConfigureScreenProps = Pick<ConfigureInitialData, 'project' | 'componentsData'> &
    Partial<Omit<ConfigureInitialData, 'project' | 'componentsData'>> & {
        /**
         * Told whether the screen is settled: nothing running or asking (a save, a deploy, the
         * Republish window, the connection question). A save made elsewhere is handed in only
         * then (`ConfigureRoot`, AI-101).
         */
        onSettledChange?: (settled: boolean) => void;
    };

/** Derive save button label from saving/deploying state */
function getSaveButtonLabel(isSaving: boolean, isDeploying: boolean): string {
    if (isSaving) return 'Saving';
    if (isDeploying) return 'Deploying';
    return 'Save Changes';
}

export function ConfigureScreen({
    project,
    componentsData,
    existingEnvValues,
    isEds = false,
    authoringExperience: initialAuthoringExperience,
    hasAdminChoice = false,
    commerceAdminExperience: initialCommerceAdminExperience = 'unified-shell',
    blockLibraryChoices: initialBlockLibraryChoices,
    componentSecretFlags = EMPTY_SECRET_FLAGS,
    onSettledChange,
}: ConfigureScreenProps) {
    // Each follows the project, a save made elsewhere included, unless the SC changed it (AI-101).
    const authoring = useFollowedChoice<AuthoringExperience>(
        initialAuthoringExperience ?? 'experience-workspace',
        project,
    );
    const commerceAdmin = useFollowedChoice<CommerceAdminExperience>(
        initialCommerceAdminExperience,
        project,
    );
    const authoringExperience = authoring.value;
    const commerceAdminExperience = commerceAdmin.value;
    // What the Block Libraries tab offers; the custom list follows the VS Code setting.
    const blockLibraryChoices = useBlockLibraryChoices(initialBlockLibraryChoices);
    // The block libraries ticked on the Block Libraries tab — lifted, like every value here.
    const {
        selectedBlockLibraries,
        customBlockLibraries,
        toggleBlockLibrary,
        toggleCustomLibrary,
        changedSelection,
        markSaved: markLibrariesSaved,
    } = useBlockLibrarySelection({ project });
    const blockLibraries = useMemo(
        () =>
            blockLibraryChoices && {
                choices: blockLibraryChoices,
                selectedBlockLibraries,
                customBlockLibraries,
                onBlockLibraryToggle: toggleBlockLibrary,
                onCustomLibraryToggle: toggleCustomLibrary,
            },
        [
            blockLibraryChoices,
            selectedBlockLibraries,
            customBlockLibraries,
            toggleBlockLibrary,
            toggleCustomLibrary,
        ],
    );
    // Focus trap for keyboard navigation
    const containerRef = useFocusTrap<HTMLDivElement>({
        enabled: true,
        autoFocus: false,
        containFocus: true,
    });

    // Every section's field values, lifted so an edit survives switching sections.
    const {
        componentConfigs,
        configChanges,
        touchedFields,
        getFieldValue,
        getValueFromConfigs,
        isFieldComplete,
        updateField,
        normalizeUrlField,
        markSaved,
    } = useConfigureFieldValues({ project, existingEnvValues });

    // A save records the fields sent, the picker and the choices as they stand. The window stays
    // open after Save; compared with what it OPENED with, a change and then a change back looked
    // like "no change" the second time (owner, 2026-10-17).
    const { markSaved: markAuthoringSaved } = authoring;
    const { markSaved: markAdminSaved } = commerceAdmin;
    const onSaved = useCallback(
        (sent: ComponentConfigs) => {
            markSaved(sent);
            markLibrariesSaved();
            if (isEds) markAuthoringSaved();
            markAdminSaved();
        },
        [markSaved, markLibrariesSaved, isEds, markAuthoringSaved, markAdminSaved],
    );

    const {
        isSaving,
        isDeploying,
        handleSave,
        handleCancel,
        connectionQuestion,
        answerConnectionQuestion,
    } = useConfigureSave({
        configChanges,
        componentSecretFlags,
        touchedFields,
        isEds,
        authoringExperience,
        savedAuthoringExperience: authoring.saved,
        commerceAdminExperience,
        savedCommerceAdminExperience: commerceAdmin.saved,
        blockLibrarySelection: changedSelection,
        onSaved,
    });

    // The storefront Republish a save offers, told in this screen's progress modal.
    const republish = useRepublishProgress();

    const settled =
        !isSaving && !isDeploying && !republish.open && connectionQuestion === undefined;
    useEffect(() => {
        onSettledChange?.(settled);
    }, [settled, onSettledChange]);

    // Get all selected components with their data (using extracted hook)
    const selectedComponents = useSelectedComponents({ project, componentsData });

    // Deduplicate fields and organize by service group
    const serviceGroups = useServiceGroups({ selectedComponents, componentsData });

    // The same rule the field row uses to show "Saved — type to replace" (StoreConfigFieldRow).
    const isStoredSecret = useCallback(
        (field: UniqueField) =>
            Object.values(componentSecretFlags).some((perVar) => perVar[field.key] === true),
        [componentSecretFlags],
    );

    const { validationErrors, activeSection, railTabs, setActiveSectionId, canSave } =
        useConfigureSections({
            serviceGroups,
            getValueFromConfigs,
            isStoredSecret,
            isFieldComplete,
            isEds,
        });

    const { renderFieldRow, autoDetectKey } = useConfigureFieldRow({
        project,
        componentConfigs,
        componentSecretFlags,
        getFieldValue,
        updateField,
        validationErrors,
        touchedFields,
        normalizeUrlField,
    });

    return (
        <div ref={containerRef} className="container-configure">
            <View width="100%" height="100%">
                <div className="content-area">
                    {/* Header */}
                    <PageHeader title="Configure Project" subtitle={getProjectDisplayName(project)} />

                    {/* Content — the wizard's area shell: rail on top, one section below.
                        `.step-view` is the single scroller, so the Form is a plain block
                        (no `container-form`) and there is no second scroll parent. */}
                    <StepAreaShell
                        areaLabel="Configure"
                        viewKey={activeSection?.id ?? 'nothing'}
                        rail={
                            activeSection ? (
                                <StepRail
                                    steps={railTabs}
                                    activeId={activeSection.id}
                                    onSelect={setActiveSectionId}
                                />
                            ) : undefined
                        }
                    >
                        {activeSection ? (
                            <Form>
                                <ConfigureSectionBody
                                    section={activeSection}
                                    serviceGroups={serviceGroups}
                                    renderFieldRow={renderFieldRow}
                                    // Same signal StoreConfigFieldRow discloses on, so the
                                    // Business Structure heading and its fields appear together.
                                    storeStructureReady={Boolean(autoDetectKey)}
                                    authoringExperience={authoringExperience}
                                    onAuthoringExperienceChange={authoring.setValue}
                                    hasAdminChoice={hasAdminChoice}
                                    commerceAdminExperience={commerceAdminExperience}
                                    onCommerceAdminExperienceChange={commerceAdmin.setValue}
                                    blockLibraries={blockLibraries}
                                />
                            </Form>
                        ) : (
                            <Text UNSAFE_className="text-gray-600">No components requiring configuration were found.</Text>
                        )}
                    </StepAreaShell>

                    {/* Footer */}
                    <PageFooter
                        leftContent={
                            <Button
                                variant="secondary"
                                onPress={handleCancel}
                                isQuiet
                                isDisabled={isSaving || isDeploying}
                            >
                                Close
                            </Button>
                        }
                        rightContent={
                            <Button
                                variant="accent"
                                onPress={handleSave}
                                isDisabled={!canSave || isSaving || isDeploying}
                            >
                                {getSaveButtonLabel(isSaving, isDeploying)}
                            </Button>
                        }
                    />
                </div>
            </View>
            <OperationProgressModal
                operation={republish.open}
                onRetry={republish.retry}
                onClose={republish.close}
            />
            {/* A save that would leave the datapack in the current Commerce instance (step-07 D6).
                Uninstall First is red: it removes (prototype conventions, rule 20). */}
            <ConfirmActionDialog
                isOpen={connectionQuestion !== undefined}
                title="Change the Commerce Connection?"
                actionLabel="Uninstall First"
                actionVariant="negative"
                otherAction={{ label: 'Change Anyway', onPress: () => void answerConnectionQuestion('keep') }}
                onConfirm={() => void answerConnectionQuestion('uninstall')}
                onClose={() => void answerConnectionQuestion()}
            >
                {`${connectionQuestion ?? ''} can't be uninstalled after the change.`}
            </ConfirmActionDialog>
        </div>
    );
}
