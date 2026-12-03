/**
 * Configure Screen Types
 *
 * Type definitions for the Configure Screen component.
 */

import type { PlainText } from '@/core/utils/plainText';
import type { InstalledDatapackQuestion } from '@/features/dashboard/services/connectionChange';
import type { EnvVarDefinition } from '@/types/components';
import type { ConfigureComponentsData } from '@/types/webviewPayloads';

/**
 * Feature-local alias for the wire shape. The one declaration lives in
 * `@/types/webviewPayloads` (`ConfigureInitialData.componentsData`); component
 * entries are full `TransformedComponentDefinition`s — the registry passes
 * them through untransformed, so there is no narrower "ComponentData" view.
 */
export type ComponentsData = ConfigureComponentsData;

export interface UniqueField extends EnvVarDefinition {
    componentIds: string[];
}

export interface ServiceGroup {
    id: string;
    label: string;
    fields: UniqueField[];
}

export interface ComponentInstance {
    type?: string;
}

export interface SaveConfigurationResponse {
    success: boolean;
    error?: PlainText;
    /** A save that would leave a datapack in the current Commerce instance asks first (step-07 D6). */
    data?: InstalledDatapackQuestion;
}

/**
 * Context for rendering form fields
 */
export interface FormFieldRenderContext {
    getFieldValue: (field: UniqueField) => string | boolean | undefined;
    validationErrors: Record<string, PlainText>;
    touchedFields: Set<string>;
    updateField: (field: UniqueField, value: string | boolean) => void;
    selectableDefaultProps: Record<string, unknown>;
}
