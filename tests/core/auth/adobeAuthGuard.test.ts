/**
 * Adobe Auth Guard Tests
 *
 * Tests for ensureAdobeIOAuth shared utility:
 * - Already authenticated (fast path)
 * - Expired token with sign-in prompt
 * - User cancellation
 * - Custom options (logPrefix, warningMessage, projectContext)
 * - Logger behavior
 */

import * as vscode from 'vscode';
import {
    ensureAdobeIOAuth,
    type AdobeAuthManager,
    type AdobeAuthResult,
} from '@/core/auth/adobeAuthGuard';
import { plain } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../helpers/loggerFake';

// =============================================================================
// Test Utilities
// =============================================================================

function createMockAuthManager(overrides: Partial<AdobeAuthManager> = {}): AdobeAuthManager {
    return {
        isAuthenticated: jest.fn().mockResolvedValue(false),
        loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        ...overrides,
    };
}

// =============================================================================
// Tests
// =============================================================================

describe('ensureAdobeIOAuth', () => {
    let mockLogger: Logger;

    beforeEach(() => {
        mockLogger = createMockLogger();
    });

    // =========================================================================
    // Already Authenticated (Fast Path)
    // =========================================================================

    it('should return authenticated true when already authenticated', async () => {
        // Given: User is already authenticated
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(true),
        });

        // When: ensureAdobeIOAuth is called
        const result: AdobeAuthResult = await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should return authenticated without showing UI
        expect(result).toEqual({ authenticated: true });
        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    });

    // =========================================================================
    // Expired Token - Sign In Flow
    // =========================================================================

    it('should return authenticated true when sign-in succeeds and post-check passes', async () => {
        // Given: Token expired, user clicks Sign In, login succeeds, post-check passes
        const authManager = createMockAuthManager({
            isAuthenticated: jest
                .fn()
                .mockResolvedValueOnce(false) // Initial check: expired
                .mockResolvedValueOnce(true), // Post-login check: valid
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');

        // When: ensureAdobeIOAuth is called
        const result = await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should return authenticated
        expect(result).toEqual({ authenticated: true });
    });

    it('should return authenticated false when login returns false', async () => {
        // Given: Token expired, user clicks Sign In, but login fails
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');

        // When: ensureAdobeIOAuth is called
        const result = await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should return not authenticated
        expect(result).toEqual({ authenticated: false });
    });

    it('should return authenticated false when login succeeds but post-check fails', async () => {
        // Given: Token expired, login returns true, but post-check still fails
        const authManager = createMockAuthManager({
            isAuthenticated: jest
                .fn()
                .mockResolvedValueOnce(false) // Initial check
                .mockResolvedValueOnce(false), // Post-login check fails
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');

        // When: ensureAdobeIOAuth is called
        const result = await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should return not authenticated
        expect(result).toEqual({ authenticated: false });
    });

    // =========================================================================
    // User Cancellation
    // =========================================================================

    it('should return cancelled when user clicks Cancel', async () => {
        // Given: Token expired, user clicks Cancel
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Cancel');

        // When: ensureAdobeIOAuth is called
        const result = await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should return cancelled
        expect(result).toEqual({ authenticated: false, cancelled: true });
    });

    it('should return cancelled when user dismisses the dialog (undefined)', async () => {
        // Given: Token expired, user dismisses dialog
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(undefined);

        // When: ensureAdobeIOAuth is called
        const result = await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should return cancelled
        expect(result).toEqual({ authenticated: false, cancelled: true });
    });

    it('does not also report an ANSWERED Cancel as unanswered', async () => {
        // `timedOut` is what separates "the SC clicked Cancel" from "nobody was
        // at the window", and the two are told apart only in the log an SC reads
        // when a headless deploy stalls. An answered Cancel warns ONCE — about
        // the expired token — never a second time claiming silence.
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Cancel');

        const result = await ensureAdobeIOAuth({ authManager, logger: mockLogger });

        expect(result).toEqual({ authenticated: false, cancelled: true });
        expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('times out an UNANSWERED sign-in prompt into cancelled — never hangs (2026-08-27)', async () => {
        // The measured failure: a headless deploy sat 9+ minutes on this prompt
        // in a window nobody was watching. Unanswered must resolve on its own.
        jest.useFakeTimers();
        try {
            const authManager = createMockAuthManager({
                isAuthenticated: jest.fn().mockResolvedValue(false),
            });
            (vscode.window.showWarningMessage as jest.Mock).mockReturnValue(
                new Promise(() => undefined) // never answered
            );

            const pending = ensureAdobeIOAuth({ authManager, logger: mockLogger });
            await jest.advanceTimersByTimeAsync(TIMEOUTS.LONG);
            const result = await pending;

            expect(result).toEqual({ authenticated: false, cancelled: true });
            expect(mockLogger.info).toHaveBeenCalledWith(
                expect.stringContaining('awaiting the sign-in prompt')
            );
            expect(mockLogger.warn).toHaveBeenCalledWith(
                expect.stringContaining('sign-in prompt unanswered')
            );
        } finally {
            jest.useRealTimers();
        }
    });

    it('still signs in when "Sign In" is pressed after the wait ended, without resuming the operation (2026-10-31)', async () => {
        // The dialog cannot be taken down from code, so it outlives the wait. The
        // owner pressed it seven hours on and nothing happened.
        jest.useFakeTimers();
        try {
            const authManager = createMockAuthManager({
                isAuthenticated: jest.fn().mockResolvedValue(false),
            });
            let answer: (choice: string) => void = () => undefined;
            (vscode.window.showWarningMessage as jest.Mock).mockReturnValue(
                new Promise((resolve) => { answer = resolve; })
            );

            const pending = ensureAdobeIOAuth({ authManager, logger: mockLogger });
            await jest.advanceTimersByTimeAsync(TIMEOUTS.LONG);
            expect(await pending).toEqual({ authenticated: false, cancelled: true });
            expect(authManager.loginAndRestoreProjectContext).not.toHaveBeenCalled();

            answer('Sign In');
            await jest.advanceTimersByTimeAsync(0);

            expect(authManager.loginAndRestoreProjectContext).toHaveBeenCalledWith({});
        } finally {
            jest.useRealTimers();
        }
    });

    it('a late Cancel after the wait ended signs nothing in', async () => {
        jest.useFakeTimers();
        try {
            const authManager = createMockAuthManager();
            let answer: (choice: string | undefined) => void = () => undefined;
            (vscode.window.showWarningMessage as jest.Mock).mockReturnValue(
                new Promise((resolve) => { answer = resolve; })
            );

            const pending = ensureAdobeIOAuth({ authManager, logger: mockLogger });
            await jest.advanceTimersByTimeAsync(TIMEOUTS.LONG);
            await pending;
            answer(undefined);
            await jest.advanceTimersByTimeAsync(0);

            expect(authManager.loginAndRestoreProjectContext).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    // =========================================================================
    // Custom Options
    // =========================================================================

    it('should pass custom warningMessage to showWarningMessage', async () => {
        // Given: Token expired with custom warning
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Cancel');

        // When: ensureAdobeIOAuth is called with custom warningMessage
        await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
            warningMessage: plain('Custom sign-in message for mesh.'),
        });

        // Then: showWarningMessage should receive the custom message
        expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
            'Custom sign-in message for mesh.',
            'Sign In',
            'Cancel'
        );
    });

    it('should use custom logPrefix in log messages', async () => {
        // Given: Token expired with custom prefix
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Cancel');

        // When: ensureAdobeIOAuth is called with custom logPrefix
        await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
            logPrefix: '[Mesh Deployment]',
        });

        // Then: Log messages should contain the custom prefix
        expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('[Mesh Deployment]'));
    });

    it('should forward projectContext to loginAndRestoreProjectContext', async () => {
        // Given: Token expired with project context
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');
        const projectContext = {
            organization: 'org-123',
            projectId: 'proj-456',
            workspace: 'ws-789',
        };

        // When: ensureAdobeIOAuth is called with projectContext
        await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
            projectContext,
        });

        // Then: loginAndRestoreProjectContext should receive the context
        expect(authManager.loginAndRestoreProjectContext).toHaveBeenCalledWith(projectContext);
    });

    // =========================================================================
    // Default Values
    // =========================================================================

    it('should use default values for optional parameters', async () => {
        // Given: Token expired, no optional params
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');

        // When: ensureAdobeIOAuth is called with only required params
        await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: Should use default warningMessage
        expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
            'Adobe sign-in required to continue.',
            'Sign In',
            'Cancel'
        );
        // And default empty projectContext
        expect(authManager.loginAndRestoreProjectContext).toHaveBeenCalledWith({});
        // And default logPrefix [Auth] in the warn call
        expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('[Auth]'));
    });

    // =========================================================================
    // Logger Behavior
    // =========================================================================

    it('should call logger.warn when token is expired', async () => {
        // Given: Token expired
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Cancel');

        // When: ensureAdobeIOAuth is called
        await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: logger.warn should be called
        expect(mockLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining('token expired or missing')
        );
    });

    it('should call logger.info on successful sign-in', async () => {
        // Given: Token expired, sign-in succeeds
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');

        // When: ensureAdobeIOAuth is called
        await ensureAdobeIOAuth({
            authManager,
            logger: mockLogger,
        });

        // Then: logger.info should be called for sign-in start and success
        expect(mockLogger.info).toHaveBeenCalledWith(
            expect.stringContaining('Starting Adobe sign-in')
        );
        expect(mockLogger.info).toHaveBeenCalledWith(expect.stringContaining('sign-in successful'));
    });

    // =========================================================================
    // Concurrent Sign-In Dedupe
    // =========================================================================

    it('dedupes concurrent sign-in prompts into a single notification', async () => {
        // Two callers (e.g. a double-fired store discovery) prompt at once. Only ONE
        // notification may show — a duplicate makes VS Code collapse them and resolve
        // the first prompt as a phantom cancel, which drops the UI to a premature
        // "sign-in was cancelled" fallback.
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        let resolvePrompt!: (v: string | undefined) => void;
        (vscode.window.showWarningMessage as jest.Mock).mockReturnValue(
            new Promise<string | undefined>((res) => {
                resolvePrompt = res;
            })
        );
        // The shared vscode mock accumulates calls across the suite; zero it here.
        (vscode.window.showWarningMessage as jest.Mock).mockClear();

        const p1 = ensureAdobeIOAuth({ authManager, logger: mockLogger });
        const p2 = ensureAdobeIOAuth({ authManager, logger: mockLogger });
        // Flush microtasks so both isAuthenticated checks settle and the first
        // prompt registers before the second caller reaches the guard.
        for (let i = 0; i < 5; i++) await Promise.resolve();

        expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);

        resolvePrompt('Cancel');
        const [r1, r2] = await Promise.all([p1, p2]);
        expect(r1).toEqual({ authenticated: false, cancelled: true });
        expect(r2).toEqual(r1);
    });

    it('allows a fresh prompt after an in-flight sign-in resolves', async () => {
        // The in-flight dedupe must clear so a later, non-overlapping call prompts again.
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValue(false),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Cancel');
        (vscode.window.showWarningMessage as jest.Mock).mockClear();

        await ensureAdobeIOAuth({ authManager, logger: mockLogger });
        await ensureAdobeIOAuth({ authManager, logger: mockLogger });

        expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(2);
    });

    // =========================================================================
    // Sign-In Progress Feedback
    // =========================================================================

    it('shows browser-opening progress while the sign-in runs', async () => {
        // Clicking "Sign In" opens a browser; surface that so the user is not left
        // staring at an unchanged screen.
        const authManager = createMockAuthManager({
            isAuthenticated: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
            loginAndRestoreProjectContext: jest.fn().mockResolvedValue(true),
        });
        (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Sign In');

        const result = await ensureAdobeIOAuth({ authManager, logger: mockLogger });

        expect(result).toEqual({ authenticated: true });
        expect(vscode.window.withProgress).toHaveBeenCalledWith(
            expect.objectContaining({
                location: vscode.ProgressLocation.Notification,
                title: expect.stringMatching(/browser|sign in/i),
            }),
            expect.any(Function)
        );
        // Login still runs (inside the progress task).
        expect(authManager.loginAndRestoreProjectContext).toHaveBeenCalledWith({});
    });
});
