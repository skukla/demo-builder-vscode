/**
 * VerifiedField
 *
 * Presentational component for text fields that require backend verification.
 * Shows verifying spinner and verified checkmark states.
 *
 * @example
 * <VerifiedField
 *   label="Organization"
 *   value={org}
 *   onChange={setOrg}
 *   onBlur={handleVerify}
 *   isVerifying={isVerifying}
 *   isVerified={isVerified}
 *   error={error}
 *   placeholder="your-org"
 *   description="Your DA.live organization name"
 * />
 */

import { TextField, Flex, Text, ProgressCircle } from '@adobe/react-spectrum';
import React from 'react';
import { StatusIcon } from '@/core/ui/components/feedback/StatusIcon';
import { getValidationState } from '@/core/ui/utils/validationState';
import type { PlainText } from '@/core/utils/plainText';

/** Props for VerifiedField component */
export interface VerifiedFieldProps {
    /** Field label */
    label: string;
    /** Current value */
    value: string;
    /** Called when value changes */
    onChange: (value: string) => void;
    /** Called when field loses focus */
    onBlur: () => void;
    /** Whether verification is in progress */
    isVerifying: boolean;
    /** Whether field is verified */
    isVerified: boolean;
    /** Error message to display */
    error?: PlainText;
    /** Placeholder text */
    placeholder?: string;
    /** Description text below field */
    description?: string;
    /** Whether field is required */
    isRequired?: boolean;
    /** Full width */
    width?: string;
}

/**
 * Check if verified indicator should be shown (SOP §10 extraction)
 *
 * Condition: isVerified && !isVerifying && !error
 * Shows checkmark only when verified, not currently verifying, and no error
 */
function shouldShowVerified(isVerified: boolean, isVerifying: boolean, error: PlainText | undefined): boolean {
    return isVerified && !isVerifying && !error;
}

/**
 * VerifiedField Component
 *
 * TextField with verification status indicators.
 * Pure presentational component - no business logic.
 */
export function VerifiedField({
    label,
    value,
    onChange,
    onBlur,
    isVerifying,
    isVerified,
    error,
    placeholder,
    description,
    isRequired,
    width = '100%',
}: VerifiedFieldProps): React.ReactElement {
    return (
        <Flex direction="column" gap="size-100" width={width}>
            <Flex alignItems="end" gap="size-200">
                <TextField
                    label={label}
                    value={value}
                    onChange={onChange}
                    onBlur={onBlur}
                    placeholder={placeholder}
                    description={description}
                    isRequired={isRequired}
                    width="100%"
                    validationState={getValidationState(error, isVerified)}
                />

                {isVerifying && (
                    <ProgressCircle
                        aria-label="Verifying"
                        isIndeterminate
                        size="S"
                    />
                )}

                {shouldShowVerified(isVerified, isVerifying, error) && (
                    <Flex alignItems="center" gap="size-100">
                        <StatusIcon status="success" />
                        <Text UNSAFE_className="text-positive">
                            Verified
                        </Text>
                    </Flex>
                )}
            </Flex>

            {error && (
                <Flex alignItems="center" gap="size-100">
                    <StatusIcon status="error" />
                    <Text UNSAFE_className="text-negative">
                        {error}
                    </Text>
                </Flex>
            )}
        </Flex>
    );
}
