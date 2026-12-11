/**
 * byomOverlay — BYOM overlay tests
 *
 * The BYOM overlay URL stamps each storefront's `org` and `site` query params
 * onto a base URL drawn from the `demoBuilder.byom.overlayUrl` VS Code
 * setting (or a fallback fromConfig).
 *
 * No shared secret. The shared `render-pdp` action is multi-tenant and serves
 * a generic template, so no per-request auth is needed. See the BYOM design
 * note for the threat-model rationale.
 */

// jest.mock factories are hoisted above any imports / const declarations.
// References inside the factory must be prefixed `mock` (Jest's hoist rule) and
// usually require `var` (hoisted decl) + assignment inside the factory.
/* eslint-disable no-var */
var mockSettingValue: unknown;
var mockEnabledValue: unknown;
var mockWarn: jest.Mock;
/* eslint-enable no-var */

jest.mock('@/core/logging/debugLogger', () => {
    const { createMockLogger } = require('../../../helpers/loggerFake');
    mockWarn = jest.fn();
    return {
        getLogger: jest.fn().mockReturnValue(createMockLogger({ warn: mockWarn })),
        initializeLogger: jest.fn(),
    };
});

// Own vscode mock: workspace.getConfiguration().get answers the enabled and overlay-url settings
//   from this suite's variables; the shared one returns 3000 for every key.
jest.mock('vscode', () => {
    mockSettingValue = '';
    mockEnabledValue = undefined;  // honor the default
    return {
        workspace: {
            getConfiguration: jest.fn().mockReturnValue({
                get: jest.fn((key: string, defaultValue?: unknown) => {
                    if (key === 'enabled') {
                        return mockEnabledValue === undefined ? defaultValue : mockEnabledValue;
                    }
                    return mockSettingValue === undefined ? defaultValue : mockSettingValue;
                }),
            }),
        },
        window: { showWarningMessage: jest.fn() },
        commands: { executeCommand: jest.fn() },
    };
}, { virtual: true });



// Mock service imports required by byomOverlay module
jest.mock('@/features/eds/services/github/githubTokenService');
jest.mock('@/features/eds/services/github/githubRepoOperations');
jest.mock('@/features/eds/services/github/githubFileOperations');
jest.mock('@/features/eds/services/github/githubOAuthService');
jest.mock('@/features/eds/services/daLive/daLiveAuthService');
jest.mock('@/features/eds/services/daLive/daLiveOrgOperations', () => ({
    hasWriteAccess: jest.fn(),
}));

import { plain, type PlainText } from '@/core/utils/plainText';
import {
    appendOverlayParams,
    byomRegistrationFailureMessage,
    resolveByomOverlayConfig,
    resolveByomOverlayUrl,
    surfaceOverlayRegistrationFailure,
    addPdpCaveat,
    describeSmart404Skip,
    explainAbsentOverlay,
    BYOM_DISABLED_MESSAGE,
    BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE,
    BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE,
    BYOM_OVERLAY_URL_MISSING_MESSAGE,
} from '@/features/eds/handlers/byomOverlay';
import * as vscode from 'vscode';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../../helpers/loggerFake';

describe('resolveByomOverlayUrl', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockSettingValue = '';
    });

    it('returns the setting value when non-empty and valid', () => {
        mockSettingValue = 'https://overlay.example.com/render-pdp';

        const result = resolveByomOverlayUrl();

        expect(result).toBe('https://overlay.example.com/render-pdp');
    });

    it('trims leading and trailing whitespace', () => {
        mockSettingValue = '  https://overlay.example.com/render-pdp  ';

        const result = resolveByomOverlayUrl();

        expect(result).toBe('https://overlay.example.com/render-pdp');
    });

    it('falls back to fromConfig when the setting is empty', () => {
        mockSettingValue = '';

        const result = resolveByomOverlayUrl('https://fallback.example.com/render-pdp');

        expect(result).toBe('https://fallback.example.com/render-pdp');
    });

    it('returns undefined when neither setting nor fromConfig provides a URL', () => {
        mockSettingValue = '';

        const result = resolveByomOverlayUrl();

        expect(result).toBeUndefined();
    });

    it('stays silent when the setting is empty — an unset overlay is not a misconfiguration', () => {
        mockSettingValue = '';

        expect(resolveByomOverlayUrl('https://fallback.example.com/render-pdp')).toBe(
            'https://fallback.example.com/render-pdp',
        );
        // The warning channel is for a value that was supplied and rejected.
        // Firing it for "nothing configured" is how a channel stops being read.
        expect(mockWarn).not.toHaveBeenCalled();
    });

    it('accepts a URL of exactly the safety cap length', () => {
        // The cap is inclusive. Off by one here and the longest legal overlay
        // URL is silently dropped in favour of the fallback.
        const head = 'https://overlay.example.com/';
        mockSettingValue = head + 'a'.repeat(2048 - head.length);

        expect(resolveByomOverlayUrl()).toBe(mockSettingValue);
        expect(mockWarn).not.toHaveBeenCalled();
    });

    it('rejects an http:// URL on a host that merely LOOKS local', () => {
        // Loopback is an allowlist, not a substring rule: only an exact
        // localhost/127.0.0.1/[::1] host may drop TLS.
        mockSettingValue = 'http://localhost.evil.example.com/render-pdp';

        expect(resolveByomOverlayUrl('https://fallback.example.com/x')).toBe(
            'https://fallback.example.com/x',
        );
    });

    it('rejects a loopback host on a scheme that is neither http nor https', () => {
        // The loopback exception exists to let local dev drop TLS on http. It
        // is not a blanket "localhost is fine" — ftp://localhost must not pass
        // just because the host matches.
        mockSettingValue = 'ftp://localhost/render-pdp';

        expect(resolveByomOverlayUrl('https://fallback.example.com/x')).toBe(
            'https://fallback.example.com/x',
        );
    });

    it('does not echo the rejected URL into the log', () => {
        // Users paste debug logs into tickets, and a mistyped overlay URL can
        // carry a token in its query string. The warning fingerprints the value
        // (scheme, host, length) and never reproduces it.
        mockSettingValue = 'http://evil.example.com/render-pdp?token=fake-test-pw-not-a-secret';

        resolveByomOverlayUrl();

        const warned = mockWarn.mock.calls[0][0] as string;
        expect(warned).not.toContain('fake-test-pw-not-a-secret');
        expect(warned).not.toContain('/render-pdp');
    });

    it('treats an empty fromConfig fallback as no fallback', () => {
        mockSettingValue = '';

        expect(resolveByomOverlayUrl('')).toBeUndefined();
    });

    it('accepts http://localhost URLs (for local dev)', () => {
        mockSettingValue = 'http://localhost:9080/render-pdp';

        const result = resolveByomOverlayUrl();

        expect(result).toBe('http://localhost:9080/render-pdp');
    });

    it('rejects http:// URLs that are not localhost', () => {
        mockSettingValue = 'http://overlay.example.com/render-pdp';

        const result = resolveByomOverlayUrl('https://fallback.example.com/render-pdp');

        expect(result).toBe('https://fallback.example.com/render-pdp');
        expect(mockWarn).toHaveBeenCalledWith(
            expect.stringContaining('demoBuilder.byom.overlayUrl'),
        );
    });

    it('rejects URLs longer than the safety cap', () => {
        const tooLong = 'https://overlay.example.com/' + 'a'.repeat(2100);
        mockSettingValue = tooLong;

        const result = resolveByomOverlayUrl('https://fallback.example.com/render-pdp');

        expect(result).toBe('https://fallback.example.com/render-pdp');
        expect(mockWarn).toHaveBeenCalled();
    });

    it('rejects unparseable URLs', () => {
        mockSettingValue = 'not a url';

        const result = resolveByomOverlayUrl('https://fallback.example.com/render-pdp');

        expect(result).toBe('https://fallback.example.com/render-pdp');
        expect(mockWarn).toHaveBeenCalled();
    });

    it('returns undefined for non-string values (defensive against corrupted settings.json)', () => {
        mockSettingValue = null;

        expect(resolveByomOverlayUrl()).toBeUndefined();

        mockSettingValue = 42;

        expect(resolveByomOverlayUrl()).toBeUndefined();
    });

    it('reads from the demoBuilder.byom configuration section', () => {
        mockSettingValue = 'https://overlay.example.com/render-pdp';

        resolveByomOverlayUrl();

        expect(vscode.workspace.getConfiguration).toHaveBeenCalledWith('demoBuilder.byom');
    });
});

describe('appendOverlayParams', () => {
    it('appends org and site as query parameters to a URL with no existing query string', () => {
        const result = appendOverlayParams(
            'https://overlay.example.com/render-pdp',
            'adobe-commerce',
            'boilerplate-b2b',
        );

        expect(result).toBe(
            'https://overlay.example.com/render-pdp?org=adobe-commerce&site=boilerplate-b2b',
        );
    });

    it('preserves and extends an existing query string', () => {
        const result = appendOverlayParams(
            'https://overlay.example.com/render-pdp?env=prod',
            'adobe-commerce',
            'boilerplate-b2b',
        );

        expect(result).toMatch(/^https:\/\/overlay\.example\.com\/render-pdp\?/);
        expect(result).toContain('env=prod');
        expect(result).toContain('org=adobe-commerce');
        expect(result).toContain('site=boilerplate-b2b');
    });

    it('overwrites pre-existing org/site query params (idempotent stamping)', () => {
        const result = appendOverlayParams(
            'https://overlay.example.com/render-pdp?org=old&site=stale',
            'fresh-org',
            'fresh-site',
        );

        expect(result).toContain('org=fresh-org');
        expect(result).toContain('site=fresh-site');
        expect(result).not.toContain('org=old');
        expect(result).not.toContain('site=stale');
    });

    it('URL-encodes special characters in org and site values', () => {
        const result = appendOverlayParams(
            'https://overlay.example.com/render-pdp',
            'org with spaces',
            'site&with=specials',
        );

        // URLSearchParams encodes space as '+', not '%20', but both forms are valid
        expect(result).toMatch(/org=org(\+|%20)with(\+|%20)spaces/);
        expect(result).toContain('site=site%26with%3Dspecials');
    });

    it('preserves the URL path and fragment when present', () => {
        const result = appendOverlayParams(
            'https://overlay.example.com/api/v1/web/accs-discovery/render-pdp#anchor',
            'adobe-commerce',
            'b2b',
        );

        expect(result).toContain('/api/v1/web/accs-discovery/render-pdp');
        expect(result).toContain('#anchor');
    });

    it('throws when org is empty', () => {
        expect(() =>
            appendOverlayParams('https://overlay.example.com/render-pdp', '', 'b2b'),
        ).toThrow();
    });

    it('throws when site is empty', () => {
        expect(() =>
            appendOverlayParams('https://overlay.example.com/render-pdp', 'adobe-commerce', ''),
        ).toThrow();
    });

    it('throws on malformed URL input', () => {
        expect(() =>
            appendOverlayParams('not-a-url', 'org', 'site'),
        ).toThrow();
    });

    it('returns the same shape regardless of input port or trailing slash', () => {
        const a = appendOverlayParams('https://overlay.example.com/path', 'o', 's');
        const b = appendOverlayParams('https://overlay.example.com/path/', 'o', 's');

        expect(a).toContain('org=o&site=s');
        expect(b).toContain('org=o&site=s');
    });
});

describe('resolveByomOverlayConfig', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockSettingValue = '';
        mockEnabledValue = undefined;  // honor the default (true)
    });

    it('returns a fully-stamped URL when the overlay URL is configured', () => {
        mockSettingValue = 'https://overlay.example.com/render-pdp';

        const result = resolveByomOverlayConfig(undefined, 'adobe-commerce', 'b2b');

        expect(result).toBe('https://overlay.example.com/render-pdp?org=adobe-commerce&site=b2b');
    });

    it('returns undefined when no URL is available (neither setting nor fromConfigUrl)', () => {
        mockSettingValue = '';

        const result = resolveByomOverlayConfig(undefined, 'adobe-commerce', 'b2b');

        expect(result).toBeUndefined();
    });

    it('falls back to fromConfigUrl when the setting is empty', () => {
        mockSettingValue = '';

        const result = resolveByomOverlayConfig('https://fallback.example.com/render-pdp', 'org', 'site');

        expect(result).toBe('https://fallback.example.com/render-pdp?org=org&site=site');
    });

    it('throws if org is empty (propagates from appendOverlayParams)', () => {
        mockSettingValue = 'https://overlay.example.com/render-pdp';

        expect(() => resolveByomOverlayConfig(undefined, '', 'site')).toThrow();
    });

    it('throws if site is empty (propagates from appendOverlayParams)', () => {
        mockSettingValue = 'https://overlay.example.com/render-pdp';

        expect(() => resolveByomOverlayConfig(undefined, 'org', '')).toThrow();
    });

    // demoBuilder.byom.enabled toggle — the user-facing on/off switch.
    // Default is on (true). Off short-circuits before reading the URL.
    describe('enabled toggle', () => {
        it('returns undefined when the toggle is explicitly off, even with a valid URL', () => {
            mockEnabledValue = false;
            mockSettingValue = 'https://overlay.example.com/render-pdp';

            const result = resolveByomOverlayConfig(undefined, 'org', 'site');

            expect(result).toBeUndefined();
        });

        it('does not warn when the toggle is off (off is a deliberate state, not a misconfiguration)', () => {
            mockEnabledValue = false;
            mockSettingValue = '';

            resolveByomOverlayConfig(undefined, 'org', 'site');

            expect(mockWarn).not.toHaveBeenCalled();
        });

        it('stamps the URL when the toggle is explicitly on', () => {
            mockEnabledValue = true;
            mockSettingValue = 'https://overlay.example.com/render-pdp';

            const result = resolveByomOverlayConfig(undefined, 'org', 'site');

            expect(result).toBe('https://overlay.example.com/render-pdp?org=org&site=site');
        });

        it('defaults to on when the toggle is missing from settings (treats absent key as true)', () => {
            mockEnabledValue = undefined;  // simulates the user never having touched the setting
            mockSettingValue = 'https://overlay.example.com/render-pdp';

            const result = resolveByomOverlayConfig(undefined, 'org', 'site');

            expect(result).toBe('https://overlay.example.com/render-pdp?org=org&site=site');
        });

        it('warns when the toggle is on but the URL resolves to nothing (a real misconfiguration)', () => {
            mockEnabledValue = true;
            mockSettingValue = '';

            const result = resolveByomOverlayConfig(undefined, 'org', 'site');

            expect(result).toBeUndefined();
            expect(mockWarn).toHaveBeenCalledWith(
                expect.stringContaining('demoBuilder.byom.overlayUrl is empty'),
            );
        });
    });
});

describe('surfaceOverlayRegistrationFailure', () => {
    function createLogger(): Logger {
        return createMockLogger() as unknown as Logger;
    }

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('invokes the showWarning callback with the product-pages message when wired', () => {
        const showWarning = jest.fn();

        surfaceOverlayRegistrationFailure(createLogger(), showWarning);

        expect(showWarning).toHaveBeenCalledWith(BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE);
        expect(BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE).toContain('Product detail pages');
    });

    it('names the repair command, as the Finish Setup step does, not a reset', () => {
        // Owner decision 5 (PL-101, 2026-12-11): the step and the message name the same fix, which
        // runs the same write without rewriting the repository and content a reset would.
        expect(BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE).toContain(
            '"Demo Builder: Repair Site Configuration"',
        );
        expect(BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE).not.toContain('Reset the storefront');
    });

    it('logs at error level even with no showWarning (headless safety)', () => {
        const logger = createLogger();

        // No showWarning callback — MCP / AI contexts must not toast, only log.
        expect(() => surfaceOverlayRegistrationFailure(logger)).not.toThrow();
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('BYOM'));
    });

    it('ignores a callback that returns a plain value instead of a thenable', () => {
        // The callback is typed `void` for headless callers, so it may return
        // anything at all. The guard reads for `.then` rather than trusting the
        // type — a truthy non-thenable must not be awaited, or a plain sink
        // crashes the whole failure report it was meant to carry.
        const showWarning: (message: string, ...actions: string[]) => void = jest
            .fn()
            .mockReturnValue('logged');

        expect(() =>
            surfaceOverlayRegistrationFailure(createLogger(), showWarning, 403),
        ).not.toThrow();
        expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
    });

    it('names the authorization cause on a 403 instead of prescribing a reset', () => {
        // Regression (2026-08-13, avery-b2b-demo): the registration failed with 403
        // "[admin] not authorized" — an account-role problem — and the surfaced
        // message said "Reset the storefront to register it". A reset repeats the
        // same PUT with the same account and 403s again; the honest remedy is the
        // AEM Code Sync installation that grants the Config Service admin role.
        const showWarning = jest.fn();

        surfaceOverlayRegistrationFailure(createLogger(), showWarning, 403);

        // The 403 toast is ACTIONABLE: diagnose, then retry — the order the user
        // actually has to do them in. Both are palette commands, so the buttons
        // and the message text lead to the same place.
        expect(showWarning).toHaveBeenCalledWith(
            BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE,
            'Manage Site Access',
            'Repair Site Configuration',
        );
        expect(BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE).not.toContain('Reset the storefront');
        expect(BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE).toContain('AEM Code Sync');
        // The AEM setup page is NOT a remedy anyone can reach from a link. It
        // authenticates only with a one-time key that the Code Sync bot puts in
        // the URL during a GitHub App install; opened any other way it cannot read
        // the config or add a user (reproduced 2026-09-14 on a reported site: "We
        // couldn't load your configuration for editing"). Naming it sent people
        // to a page that could never grant the role.
        expect(BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE).not.toContain('tools.aem.live');
        // Both halves of the route, named exactly as the palette shows them.
        expect(BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE).toContain('Manage Site Access');
        expect(BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE).toContain('Repair Site Configuration');
    });

    it.each([
        ['Manage Site Access', 'demoBuilder.manageSiteAccess'],
        ['Repair Site Configuration', 'demoBuilder.repairSiteConfiguration'],
    ])('routes the %s button to its command', async (label, commandId) => {
        // The dispatch branch is the POINT of the actionable toast, and the two
        // command ids are string literals with no compile-time link to
        // commandManager — nothing else would catch a rename.
        const showWarning = jest.fn().mockResolvedValue(label);

        surfaceOverlayRegistrationFailure(createLogger(), showWarning, 403);
        await Promise.resolve();
        await Promise.resolve();

        expect(vscode.commands.executeCommand).toHaveBeenCalledWith(commandId);
    });

    it('dispatches nothing when the toast is dismissed', async () => {
        const showWarning = jest.fn().mockResolvedValue(undefined);

        surfaceOverlayRegistrationFailure(createLogger(), showWarning, 403);
        await Promise.resolve();
        await Promise.resolve();

        expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
    });

    it('offers NO actions on a non-403 failure', () => {
        // Offering a repair that will fail the same way is worse than offering
        // nothing: only a 403 has an in-app route.
        const showWarning = jest.fn();

        surfaceOverlayRegistrationFailure(createLogger(), showWarning, 500);

        expect(showWarning).toHaveBeenCalledWith(expect.any(String));
    });
});

describe('byomRegistrationFailureMessage', () => {
    it('selects the not-authorized message for 403', () => {
        expect(byomRegistrationFailureMessage(403)).toBe(BYOM_OVERLAY_NOT_AUTHORIZED_MESSAGE);
    });

    it('keeps the generic message for other/unknown failures', () => {
        expect(byomRegistrationFailureMessage(500)).toBe(BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE);
        expect(byomRegistrationFailureMessage(undefined)).toBe(
            BYOM_OVERLAY_REGISTRATION_FAILED_MESSAGE,
        );
    });
});

// ==========================================================================
// The caveat helpers
//
// These answer "why can this storefront not serve a PDP?" after the fact.
// They exist because setup used to report plain success in exactly these
// cases: the "overlay not registered" check was gated on the overlay URL
// being truthy, so turning BYOM off, or supplying a URL the resolver
// rejected, skipped the check entirely and the run ended on "Storefront
// setup completed successfully!" for a storefront whose every product page
// would 401.
// ==========================================================================

describe('explainAbsentOverlay', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockEnabledValue = undefined;
    });

    it('blames the missing URL when BYOM is on', () => {
        mockEnabledValue = true;
        expect(explainAbsentOverlay()).toBe(BYOM_OVERLAY_URL_MISSING_MESSAGE);
    });

    it('blames the toggle when BYOM is off', () => {
        // Two different causes need two different sentences: "not registered"
        // is wrong when there was nothing to register, and one of the two may
        // be deliberate while the other is a misconfiguration the SC can fix.
        mockEnabledValue = false;
        expect(explainAbsentOverlay()).toBe(BYOM_DISABLED_MESSAGE);
    });

    it('treats an unset toggle as on, so the caveat names the URL', () => {
        // The declared default is true. Reading it as false would tell every SC
        // who never touched the setting to go turn on something already on.
        mockEnabledValue = undefined;
        expect(explainAbsentOverlay()).toBe(BYOM_OVERLAY_URL_MISSING_MESSAGE);
    });
});

describe('addPdpCaveat', () => {
    it('creates the list on a carrier that has none yet', () => {
        const target: { pdpCaveats?: PlainText[] } = {};
        addPdpCaveat(target, plain('first'));
        expect(target.pdpCaveats).toEqual(['first']);
    });

    it('appends to an existing list, preserving order', () => {
        const target = { pdpCaveats: [plain('first')] };
        addPdpCaveat(target, plain('second'));
        expect(target.pdpCaveats).toEqual(['first', 'second']);
    });

    it('skips a caveat already present', () => {
        // Phase 3's catch path and its success path can both fire for one run,
        // and the SC should not read the same sentence twice.
        const target = { pdpCaveats: [plain('first')] };
        addPdpCaveat(target, plain('first'));
        expect(target.pdpCaveats).toEqual(['first']);
    });

    it('keeps a pre-populated list rather than replacing it', () => {
        const existing = [plain('kept')];
        const target = { pdpCaveats: existing };
        addPdpCaveat(target, plain('added'));
        expect(target.pdpCaveats).toBe(existing);
        expect(target.pdpCaveats).toEqual(['kept', 'added']);
    });
});

describe('describeSmart404Skip', () => {
    it('names the publisher’s own reason in parentheses when it gave one', () => {
        expect(describeSmart404Skip(plain('404 handler already present'))).toBe(
            'Product detail pages may not recover on first visit: the smart-404 handler ' +
                'was not installed (404 handler already present). Reset the storefront to ' +
                'reinstall it.',
        );
    });

    it('reads cleanly when no reason was given', () => {
        expect(describeSmart404Skip()).toBe(
            'Product detail pages may not recover on first visit: the smart-404 handler ' +
                'was not installed. Reset the storefront to reinstall it.',
        );
    });

    it('reads an empty reason as no reason, not as empty parentheses', () => {
        expect(describeSmart404Skip(plain(''))).toBe(describeSmart404Skip());
    });
});
