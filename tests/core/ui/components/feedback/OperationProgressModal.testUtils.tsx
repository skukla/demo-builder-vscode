/**
 * Shared setup for the progress window's suites (the question it is paused on, and what a failed run
 * offers): the reduced Spectrum, the reduced Modal, and the progress the window reads. The window is
 * imported here, below the mocks, so it binds to them (webview-test-authoring §3); specs import it
 * from this file and never directly.
 */

import userEvent from '@testing-library/user-event';
import React from 'react';
import type { OperationProgressPayload } from '@/types/webviewPayloads';

jest.mock('@adobe/react-spectrum', () => ({
    DialogContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Flex: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    TextField: ({ label, type, value, onChange, description }: any) => (
        <label>
            {label}
            <input
                aria-label={label}
                type={type === 'password' ? 'password' : 'text'}
                value={value}
                onChange={(event) => onChange(event.target.value)}
            />
            {description ? <span data-testid={`${label}-description`}>{description}</span> : null}
        </label>
    ),
}));

// The real Modal, reduced to what these assertions read: its title and the title's status,
// its buttons and its dismiss affordance. Buttons carry their label, which is what a guard
// supplies.
jest.mock('@/core/ui/components/ui/Modal', () => ({
    Modal: ({ title, status, size, actionButtons = [], closeLabel, onClose, children }: any) => (
        <div role="dialog" aria-label={title} data-status={status} data-size={size}>
            {children}
            <button onClick={onClose}>{closeLabel}</button>
            {actionButtons.map((button: any) => (
                <button key={button.label} data-variant={button.variant} onClick={button.onPress}>
                    {button.label}
                </button>
            ))}
        </div>
    ),
}));

jest.mock('@/core/ui/components/feedback/LoadingDisplay', () => ({
    LoadingDisplay: ({ message }: { message: string }) => (
        <div data-testid="loading">{message}</div>
    ),
}));

/** The progress the window reads; a spec sets `mockShown.progress` before it renders. */
export const mockShown: { progress: OperationProgressPayload | null } = { progress: null };
jest.mock('@/core/ui/hooks/useOperationProgress', () => ({
    useOperationProgress: () => mockShown.progress,
}));

// The mocks hoist above this import; the window must bind to them, not the real ones.
export { OperationProgressModal } from '@/core/ui/components/feedback/OperationProgressModal';

/** Clears the mocks and the progress; each spec calls it from its own `beforeEach`. */
export function resetProgressModalMocks(): void {
    jest.clearAllMocks();
    mockShown.progress = null;
}

/** A user whose waits advance the fake timers. */
export const user = (): ReturnType<typeof userEvent.setup> =>
    userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
