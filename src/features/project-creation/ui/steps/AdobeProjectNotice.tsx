/**
 * The Integrations area's ask for an Adobe project while none is chosen, carrying its own action
 * (F283). An import or copy opens with none — the file's is the sender's, and deploying there
 * replaced the sender's mesh (F280) — so an import gets its own words. It is the shared
 * `InlineNotice` with a button; nothing here is a new visual pattern.
 *
 * Split from `IntegrationsStep.tsx` (2026-12-01), which was over the component size limit.
 *
 * @module features/project-creation/ui/steps/AdobeProjectNotice
 */

import { Button } from '@adobe/react-spectrum';
import React from 'react';
import { InlineNotice } from '@/core/ui/components/feedback/InlineNotice';
import { plain } from '@/core/utils/plainText';

const IMPORT_PROJECT_BODY =
    "Imported demos don't bring an Adobe project. Choose one or create a new one for this " +
    "demo's integrations.";
const NEW_PROJECT_BODY =
    "This demo's integrations deploy into an Adobe project. Choose one or create a new one.";

/**
 * The notice, with the button that opens the Adobe project picker.
 *
 * @param isImport - whether the project was imported or copied
 * @param onChoose - opens the picker
 */
export function AdobeProjectNotice({
    isImport,
    onChoose,
}: {
    isImport: boolean;
    onChoose: () => void;
}): React.ReactElement {
    return (
        <InlineNotice
            title={plain('Choose an Adobe Project')}
            testId="adobe-project-notice"
            action={
                <Button variant="secondary" onPress={onChoose}>
                    Choose Adobe Project
                </Button>
            }
        >
            {isImport ? IMPORT_PROJECT_BODY : NEW_PROJECT_BODY}
        </InlineNotice>
    );
}
