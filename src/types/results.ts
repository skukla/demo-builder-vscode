/**
 * Result Types
 *
 * Common result patterns for operations that may succeed or fail.
 */

import type { ErrorCode } from './errorCodes';

/**
 * SimpleResult - Basic success/failure result
 *
 * The `code` field provides programmatic error identification for frontend handling.
 * Use ErrorCode enum values for consistent error categorization.
 */
export interface SimpleResult<T = unknown> {
    success: boolean;
    data?: T;
    error?: string;
    /**
     * For agents only (PL-124): raw text and words meant only for an agent. No webview reads it
     * off this type (`tests/sop/agent-detail-off-screen.test.ts`).
     */
    detail?: string;
    /** Programmatic error code for frontend handling */
    code?: ErrorCode;
}

/**
 * DataResult - Type alias for SimpleResult
 *
 * Used in authentication handlers for typed responses.
 * Identical structure to SimpleResult, provided for semantic clarity.
 */
export type DataResult<T = unknown> = SimpleResult<T>;
