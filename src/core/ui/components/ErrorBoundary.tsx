/**
 * ErrorBoundary
 *
 * React Error Boundary component to catch and display errors gracefully.
 * Prevents blank screens when components throw errors.
 *
 * Usage:
 * ```tsx
 * <ErrorBoundary>
 *   <MyComponent />
 * </ErrorBoundary>
 * ```
 */

import { View, Text, Heading } from '@adobe/react-spectrum';
import React, { Component, ReactNode, ErrorInfo } from 'react';
import { StatusIcon } from '@/core/ui/components/feedback/StatusIcon';
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { webviewLogger } from '@/core/ui/utils/webviewLogger';
import { plain } from '@/core/utils/plainText';

const log = webviewLogger('ErrorBoundary');

interface Props {
    children: ReactNode;
    fallback?: ReactNode;
    onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
    hasError: boolean;
}

/** What the SC reads. React's message and the component stack go to the Debug Logs only. */
const SCREEN_STOPPED = plain('This screen stopped working. Close it and open it again.');

export class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = {
            hasError: false,
        };
    }

    static getDerivedStateFromError(error: Error): Partial<State> {
        log.error('Error caught:', error);
        return { hasError: true };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
        webviewClient.log('error', `A screen stopped: ${error.message}${errorInfo.componentStack ?? ''}`);

        // Call optional error handler
        if (this.props.onError) {
            this.props.onError(error, errorInfo);
        }
    }

    render(): ReactNode {
        if (this.state.hasError) {
            // Use custom fallback if provided
            if (this.props.fallback) {
                return this.props.fallback;
            }

            // Default error UI
            return (
                <View
                    padding="size-400"
                    backgroundColor="gray-100"
                    borderRadius="medium"
                    borderWidth="thin"
                    borderColor="negative"
                >
                    <View marginBottom="size-200">
                        <StatusIcon status="error" size="L" />
                    </View>
                    <Heading level={3} marginBottom="size-100">
                        Something went wrong
                    </Heading>
                    <Text>{SCREEN_STOPPED}</Text>
                </View>
            );
        }

        return this.props.children;
    }
}
