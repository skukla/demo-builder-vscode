/**
 * SelectionStepContent - Reusable UI for selection steps
 *
 * Handles the common UI patterns for selection steps:
 * - Loading state with spinner
 * - Error state with retry button
 * - Empty state with message
 * - List view with search/filter (delegates to SearchableList)
 *
 * Used by AdobeProjectPicker and AdobeWorkspacePicker to reduce duplication.
 *
 * A whole wizard screen draws its error and empty states large and centred. Hosted in a dialog
 * (`dialogHost`), those states are the dialog's title instead (the dialog design rules), what they
 * offer goes in its footer, its wait is silent and the list's count goes, as the SC can see it.
 */
import {
    Flex,
    Heading,
    Item,
    Text,
} from '@adobe/react-spectrum';
import Login from '@spectrum-icons/workflow/Login';
import React from 'react';
import { isSignedOut, SignedOutOutcome, type SelectionDialogHost } from './selectionDialogHost';
import { EmptyState } from '@/core/ui/components/feedback/EmptyState';
import { LoadingDisplay } from '@/core/ui/components/feedback/LoadingDisplay';
import { retryOrFix, useFailureRetries } from '@/core/ui/components/feedback/retryOrFix';
import { StatusDisplay } from '@/core/ui/components/feedback/StatusDisplay';
import { CenteredFeedbackContainer } from '@/core/ui/components/layout/CenteredFeedbackContainer';
import { SearchableList } from '@/core/ui/components/navigation/SearchableList';
import { DialogOutcomeBody, DialogWaitBody } from '@/core/ui/components/ui/DialogOutcome';
import type { PlainText } from '@/core/utils/plainText';
import { ErrorCode } from '@/types/errorCodes';

/**
 * Props for a selectable item (must have id and display text)
 */
export interface SelectableItem {
    id: string;
    name: string;
    title?: string;
    description?: string | null | undefined;
}

/**
 * Labels configuration for the selection step
 */
export interface SelectionLabels {
    /** Heading text for the step (optional - omit if PageHeader provides context) */
    heading?: string;
    /** Message shown during loading */
    loadingMessage: string;
    /** Sub-message shown during loading (optional) */
    loadingSubMessage?: string;
    /**
     * A line under the wait for a list that is slow for a known reason ("Adobe can be slow to
     * respond…"). The caller's: it showed over GitHub repositories when it was written here (walk F202).
     */
    loadingHelper?: string;
    /** Title shown when error occurs; plain words, since Fix with AI carries it (PL-106) */
    errorTitle: PlainText;
    /** Title shown when no items found */
    emptyTitle: string;
    /** Message shown when no items found */
    emptyMessage: string;
    /** Placeholder for search field */
    searchPlaceholder: string;
    /** Singular noun for the item type (e.g., "project") */
    itemNoun: string;
    /** Plural noun for the item type (e.g., "repositories") - optional, defaults to itemNoun + 's' */
    itemNounPlural?: string;
    /** Aria label for the list */
    ariaLabel: string;
}

/**
 * Props for SelectionStepContent
 */
export interface SelectionStepContentProps<T extends SelectableItem> {
    /** All items available for selection */
    items: T[];
    /** Filtered items (after search) */
    filteredItems: T[];
    /** Whether to show loading state */
    showLoading: boolean;
    /** Whether data is currently loading */
    isLoading: boolean;
    /** Whether data is refreshing (background) */
    isRefreshing: boolean;
    /** Whether data has been loaded at least once */
    hasLoadedOnce: boolean;
    /** Error message if loading failed */
    error: PlainText | null;
    /** Typed failure code — ORG_MISMATCH swaps Retry for the org recovery. */
    errorCode?: ErrorCode | null;
    /**
     * Whether a retry can help the failure (the extension reads its raw words, PL-106). Retry while
     * it can, Fix with AI once it cannot; unknown, Retry until two retries have not helped.
     */
    errorRetryable?: boolean;
    /**
     * Start a FORCED sign-in to land in a different IMS org. Supplied only where the
     * host can perform it; without it an org mismatch falls back to Retry.
     */
    onSwitchOrg?: () => void;
    /** Current search query */
    searchQuery: string;
    /** Callback to update search query */
    onSearchChange: (query: string) => void;
    /** Callback to load/reload items */
    onLoad: () => void;
    /** Callback to refresh items */
    onRefresh: () => void;
    /** Currently selected item ID */
    selectedId: string | undefined;
    /** Callback when item is selected */
    onSelect: (item: T) => void;
    /** UI labels */
    labels: SelectionLabels;
    /** Custom item renderer (optional) */
    renderItem?: (item: T) => React.ReactNode;
    /** Custom description renderer (optional) */
    renderDescription?: (item: T) => React.ReactNode;
    /** Optional action element to show in header (e.g., "+ New" button) */
    headerAction?: React.ReactNode;
    /** Item IDs that cannot be selected (rendered greyed/disabled) */
    disabledIds?: string[];
    /** Reason text shown under each disabled item, keyed by item ID */
    disabledReasons?: Record<string, string>;
    /** Hosted in a dialog: see {@link SelectionDialogHost}. Absent on a whole wizard screen. */
    dialogHost?: SelectionDialogHost;
}

/**
 * SelectionStepContent - Renders the content area for a selection step
 *
 * Handles four states:
 * 1. Loading - Shows loading spinner
 * 2. Error - Shows error message with retry button
 * 3. Empty - Shows empty state message
 * 4. Data - Shows searchable list
 */
export function SelectionStepContent<T extends SelectableItem>({
    items,
    filteredItems,
    showLoading,
    isLoading,
    isRefreshing,
    hasLoadedOnce,
    error,
    searchQuery,
    onSearchChange,
    onLoad,
    errorCode,
    errorRetryable,
    onSwitchOrg,
    onRefresh,
    selectedId,
    onSelect,
    labels,
    renderItem,
    renderDescription,
    headerAction,
    disabledIds,
    disabledReasons,
    dialogHost,
}: SelectionStepContentProps<T>) {
    // Counted across the reload a Retry starts, and from nothing once a list arrives.
    const { retries, retry } = useFailureRetries(labels.errorTitle, !error && !isLoading, onLoad);
    // Header with heading (headerAction is now passed to SearchableList for inline display)
    const header = labels.heading ? (
        <Flex justifyContent="space-between" alignItems="center" marginBottom="size-300">
            <Heading level={2} margin={0}>{labels.heading}</Heading>
        </Flex>
    ) : null;

    // State 1: Loading
    if (showLoading || (isLoading && !hasLoadedOnce)) {
        if (dialogHost) {
            return (
                <DialogWaitBody
                    lines={{ label: labels.loadingMessage, detail: labels.loadingSubMessage }}
                    onWaiting={dialogHost.onWaiting}
                />
            );
        }
        return (
            <>
                {header}
                <CenteredFeedbackContainer>
                    <LoadingDisplay
                        size="L"
                        message={labels.loadingMessage}
                        subMessage={labels.loadingSubMessage}
                        helperText={labels.loadingHelper}
                    />
                </CenteredFeedbackContainer>
            </>
        );
    }

    // State 2: Error
    if (error && !isLoading) {
        if (dialogHost && isSignedOut(errorCode)) return <SignedOutOutcome host={dialogHost} onLoad={onLoad} />;
        // An org mismatch is NOT retryable: the token reaches exactly one org, so
        // re-running the same call fails identically. The canonical recovery is a
        // FORCED sign-in ("Switch IMS Org") — see the adobe-org-context model. Try
        // Again stays as the secondary, for the genuinely transient case.
        const isOrgMismatch = errorCode === ErrorCode.ORG_MISMATCH && onSwitchOrg;
        // Retry while a retry can help, Fix with AI once it cannot (PL-106).
        const tryAgain = retryOrFix(
            { failureTitle: labels.errorTitle, reason: error, retryable: errorRetryable, retries },
            retry,
        );
        if (dialogHost) {
            return (
                <DialogOutcomeBody
                    onOutcome={dialogHost.onOutcome}
                    outcome={{
                        title: labels.errorTitle,
                        status: 'error',
                        lines: [error],
                        actions: isOrgMismatch ? [tryAgain, { label: 'Switch IMS Org', onPress: onSwitchOrg }] : [tryAgain],
                    }}
                />
            );
        }
        return (
            <>
                {header}
                <StatusDisplay
                    variant="error"
                    title={labels.errorTitle}
                    message={error}
                    actions={
                        isOrgMismatch
                            ? [
                                  {
                                      label: 'Switch IMS Org',
                                      icon: <Login size="S" />,
                                      onPress: onSwitchOrg,
                                      variant: 'accent' as const,
                                  },
                                  { ...tryAgain, variant: 'secondary' as const },
                              ]
                            : [{ ...tryAgain, variant: 'accent' as const }]
                    }
                />
            </>
        );
    }

    // State 3: Empty
    if (items.length === 0 && !isLoading) {
        if (dialogHost) {
            return (
                <DialogOutcomeBody
                    onOutcome={dialogHost.onOutcome}
                    // The title says it. The way on is the footer's New, so no line sends the SC to
                    // Adobe Console, which the whole wizard screen still names.
                    outcome={{
                        title: labels.emptyTitle,
                        status: 'warning',
                        lines: [],
                        actions: [{ label: 'New', onPress: dialogHost.onCreate }],
                    }}
                />
            );
        }
        return (
            <>
                {header}
                <EmptyState
                    title={labels.emptyTitle}
                    description={labels.emptyMessage}
                />
            </>
        );
    }

    // State 4: Data loaded - show list (delegates to SearchableList)

    // Adapter: Convert Set-based onSelectionChange to item-based onSelect
    const handleSelectionChange = (keys: Set<React.Key>) => {
        const itemId = Array.from(keys)[0] as string;
        const item = items.find(i => i.id === itemId);
        if (item) {
            onSelect(item);
        }
    };

    // Adapter: Create combined renderItem that wraps content in Item with description support.
    // For non-selectable items, surface the reason as the item description so it reads
    // as a greyed-out row with an inline "why" (e.g. the account-switch hint).
    const combinedRenderItem = (item: T) => {
        const disabledReason = disabledReasons?.[item.id];
        return (
            <Item key={item.id} textValue={item.title || item.name}>
                {renderItem ? renderItem(item) : (
                    <Text>{item.title || item.name}</Text>
                )}
                {disabledReason ? (
                    <Text slot="description" UNSAFE_className="text-sm text-gray-600">
                        {disabledReason}
                    </Text>
                ) : (
                    renderDescription && renderDescription(item)
                )}
            </Item>
        );
    };

    return (
        <div className="selection-step-content">
            {header}
            <SearchableList
                items={items}
                selectedKeys={selectedId ? [selectedId] : []}
                disabledKeys={disabledIds}
                onSelectionChange={handleSelectionChange}
                searchQuery={searchQuery}
                onSearchQueryChange={onSearchChange}
                filteredItems={filteredItems}
                isLoading={isLoading}
                isRefreshing={isRefreshing}
                onRefresh={onRefresh}
                hasLoadedOnce={hasLoadedOnce}
                ariaLabel={labels.ariaLabel}
                renderItem={combinedRenderItem}
                itemNoun={labels.itemNoun}
                itemNounPlural={labels.itemNounPlural}
                searchPlaceholder={labels.searchPlaceholder}
                refreshAriaLabel={`Refresh ${labels.itemNounPlural || labels.itemNoun + 's'}`}
                action={headerAction}
                hideCount={Boolean(dialogHost)}
            />
        </div>
    );
}
