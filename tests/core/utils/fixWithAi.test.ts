/**
 * Retry, then Fix with AI — and Fix with AI at once for a failure a retry cannot help (owner,
 * 2026-11-19: a merge that cannot find its files left the SC with a Retry that would fail again).
 */

import {
    failedButtonLabel,
    operationFixPrompt,
    RETRIES_BEFORE_FIX,
    retryableFrom,
} from '@/core/utils/fixWithAi';

describe('failedButtonLabel', () => {
    it('offers Retry until retrying has not helped, when a retry can help', () => {
        expect(failedButtonLabel(0)).toBe('Retry');
        expect(failedButtonLabel(RETRIES_BEFORE_FIX)).toBe('Fix with AI');
    });

    it('offers Fix with AI at once when a retry cannot help', () => {
        expect(failedButtonLabel(0, false)).toBe('Fix with AI');
    });
});

describe('retryableFrom', () => {
    it('says nothing when the failure left no words of its own', () => {
        expect(retryableFrom(undefined)).toBeUndefined();
        expect(retryableFrom('')).toBeUndefined();
    });

    it('reads a timeout or a network failure as one a retry can help', () => {
        expect(retryableFrom(new Error('request timed out after 30s'))).toBe(true);
        expect(retryableFrom('getaddrinfo ENOTFOUND api.example.com')).toBe(true);
    });

    it('reads any other failure as one a retry cannot help', () => {
        expect(retryableFrom('401 Unauthorized')).toBe(false);
        expect(retryableFrom('ENOENT: .demo-builder.json')).toBe(false);
    });
});

describe('operationFixPrompt', () => {
    it('names what failed and why, and sends the agent to the logs tool', () => {
        const prompt = operationFixPrompt(
            "Couldn't Redeploy ERP Integration",
            'Adobe refused this.'
        );

        expect(prompt).toContain("In Demo Builder: Couldn't Redeploy ERP Integration.");
        expect(prompt).toContain('Reason: Adobe refused this.');
        expect(prompt).toContain('read_debug_logs');
    });
});
