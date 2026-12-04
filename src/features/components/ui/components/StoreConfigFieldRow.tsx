/**
 * StoreConfigFieldRow
 *
 * Renders a single config field with commerce-store-aware routing:
 * - Connection fields: always shown
 * - Store group fields: hidden until connection fields are complete
 * - Website code: shows discovery progress and store selection pickers, and (ACCS)
 *   a one-line warning when the chosen store view shows guests no products
 * - Store/view code fields: skipped (rendered by StoreSelectionRow)
 * - Other fields: standard renderer
 *
 * Used by ConnectStoreStepContent.
 */
import { Button, Flex, Text } from '@adobe/react-spectrum';
import React from 'react';
import {
    CONNECTION_FIELDS,
    isStoreCodeField,
    isWebsiteCodeField,
} from '../../config/storeFieldHelpers';
import type { ServiceGroup, UniqueField } from '../hooks/useComponentConfig';
import type { StoreListItem } from '../hooks/useStoreDiscovery';
import { ConfigFieldRenderer } from './ConfigFieldRenderer';
import { StoreSelectionRow } from './StoreSelectionRow';
import { StoreViewProductsNotice } from './StoreViewProductsNotice';
import { LoadingDisplay } from '@/core/ui/components/feedback/LoadingDisplay';
import type { PlainText } from '@/core/utils/plainText';

export interface StoreConfigFieldRowProps {
    field: UniqueField;
    group: ServiceGroup;
    autoDetectKey: string | undefined;
    isFetching: boolean;
    hasStoreData: boolean;
    fetchError: PlainText | null;
    isStoreGroup: (groupId: string) => boolean;
    getFieldValue: (field: UniqueField) => string | boolean | undefined;
    updateField: (field: UniqueField, value: string | boolean) => void;
    validationErrors: Record<string, PlainText | undefined>;
    touchedFields: Set<string>;
    normalizeUrlField: (field: UniqueField) => void;
    getWebsiteItems: () => StoreListItem[];
    getStoreGroupItems: (websiteCode: string) => StoreListItem[];
    getStoreViewItems: (storeGroupCode: string) => StoreListItem[];
    /** Called when user clicks the Re-Detect button to re-run store discovery */
    onRefresh?: () => void;
    /**
     * Component-declared secrets the project holds, booleans only.
     *
     * A migrated value is in the OS keychain and never reaches this webview, so a
     * required password field would otherwise render empty — indistinguishable
     * from "not configured", and a save would write the blank over it.
     */
    secretFlags?: Record<string, Record<string, boolean>>;
    /**
     * The ACCS GraphQL endpoint store detection keyed on (`useAutoStoreDetect`).
     * Present only on ACCS; the store-view product check asks Catalog Service here.
     */
    accsEndpoint?: string;
}

export function StoreConfigFieldRow({
    field,
    group,
    autoDetectKey,
    isFetching,
    hasStoreData,
    fetchError,
    isStoreGroup,
    getFieldValue,
    updateField,
    validationErrors,
    touchedFields,
    normalizeUrlField,
    getWebsiteItems,
    getStoreGroupItems,
    getStoreViewItems,
    onRefresh,
    secretFlags,
    accsEndpoint,
}: StoreConfigFieldRowProps): React.ReactNode {
    // A stored secret with no typed value: show that one EXISTS rather than an
    // empty box, and drop the error — the field is satisfied, just not visible.
    const isStoredSecret =
        !getFieldValue(field) &&
        Object.values(secretFlags ?? {}).some((perVar) => perVar[field.key] === true);

    const fieldProps = {
        field: isStoredSecret
            ? { ...field, placeholder: 'Saved — type to replace', required: false }
            : field,
        value: getFieldValue(field),
        error: isStoredSecret ? undefined : validationErrors[field.key],
        isTouched: touchedFields.has(field.key),
        onUpdate: updateField,
        onNormalizeUrl: normalizeUrlField,
    };

    if (CONNECTION_FIELDS.has(field.key)) {
        /* Connection fields (endpoint, URL, credentials) — always shown */
        return <ConfigFieldRenderer {...fieldProps} />;
    }

    if (!isStoreGroup(group.id)) {
        /* Non-store group — always show */
        return <ConfigFieldRenderer {...fieldProps} />;
    }

    if (!autoDetectKey) {
        /* Store group awaiting connection fields — hide until ready */
        return null;
    }

    if (isWebsiteCodeField(field.key)) {
        /*
         * Store selection — one loading treatment, used for the INITIAL detect AND
         * any Re-Detect: a compact spinner+label row anchored directly under the
         * connection fields (NOT vertically centered in a tall band — centering
         * put the spinner at the fold and its label below it at short viewports).
         * On success the populated dropdowns ARE the result (no separate
         * "detected" confirmation). The fetchError branch keeps its fallback inputs.
         */
        if (fetchError) {
            return (
                <div>
                    <Text UNSAFE_className="text-negative" marginBottom="size-200">
                        {fetchError}
                    </Text>
                    <ConfigFieldRenderer {...fieldProps} />
                </div>
            );
        }

        if (isFetching || !hasStoreData) {
            return (
                <Flex marginTop="size-300" marginBottom="size-300" justifyContent="center">
                    <LoadingDisplay size="M" message="Loading business structure" />
                </Flex>
            );
        }

        return (
            <div>
                <StoreSelectionRow
                    group={group}
                    getFieldValue={getFieldValue}
                    updateField={updateField}
                    getWebsiteItems={getWebsiteItems}
                    getStoreGroupItems={getStoreGroupItems}
                    getStoreViewItems={getStoreViewItems}
                />
                <StoreViewProductsNotice
                    group={group}
                    getFieldValue={getFieldValue}
                    accsEndpoint={accsEndpoint}
                />
                {onRefresh && (
                    <Flex marginTop="size-100" marginStart="size-50">
                        <Button
                            variant="secondary"
                            onPress={onRefresh}
                            UNSAFE_className="btn-standard text-base"
                        >
                            Re-Detect
                        </Button>
                    </Flex>
                )}
            </div>
        );
    }

    if (isStoreCodeField(field.key) && !fetchError) {
        /* Store/view fields rendered by StoreSelectionRow — skip */
        return null;
    }

    /* Other dependent fields — show after prerequisites met */
    return <ConfigFieldRenderer {...fieldProps} />;
}
