/**
 * daLiveSiteConfig — applyDaLiveOrgConfigSettings routing tests
 *
 * applyDaLiveOrgConfigSettings reads two VS Code settings and routes each to a
 * config scope on DA.live. Both are now SITE-scoped (applySiteConfig):
 *   - aem.repositoryId (from demoBuilder.daLive.aemAuthorUrl) → SITE config —
 *     da.live's Library reads the AEM Assets binding from the per-site config.
 *   - editor.path (the authoring experience's editor) → SITE config. This
 *     is the LOAD-BEARING per-project isolation change: flipping one project's
 *     authoring experience must never clobber sibling sites sharing the same DA
 *     org, so editor.path is keyed on the per-site `/<org>/<site>` row and
 *     written via applySiteConfig — NOT applyOrgConfig.
 *
 * editor.path also branches on the resolved authoring experience:
 *   - DA.live Classic: NO row. da.live's own document editor is its default, so
 *     the row is cleared (EDS-71 step 5b: the Universal Editor punch-out it used
 *     to write opens an editor Adobe retired).
 *   - Experience Workspace: row value is the da.live-native canvas. The branch
 *     comes from the demoBuilder.daLive.ewCanvasBranch setting (default '' →
 *     the param-less production canvas `https://da.live/canvas#`). The
 *     getConfiguration mock returns the supplied default for unknown keys, so
 *     get('ewCanvasBranch','') yields '' here without extra wiring.
 *
 * Both keys land in the same per-site config, so they are written in a SINGLE
 * merged applySiteConfig call when both are present (one round-trip, no window
 * for a concurrent writer to slip between two writes). Either alone still writes
 * once; neither setting → no calls at all (skip silently).
 */

/* eslint-disable no-var */
var mockAemAuthorUrl: string | undefined;
var mockImsOrgId: string | undefined;
/* eslint-enable no-var */

// Own vscode mock: workspace.getConfiguration().get answers aemAuthorUrl and IMSOrgId from this
//   suite's variables; the shared one returns 3000 for every key.
jest.mock('vscode', () => {
    return {
        workspace: {
            getConfiguration: jest.fn().mockReturnValue({
                get: jest.fn((key: string, defaultValue?: unknown) => {
                    if (key === 'aemAuthorUrl') return mockAemAuthorUrl;
                    if (key === 'IMSOrgId') return mockImsOrgId;
                    return defaultValue;
                }),
            }),
        },
    };
}, { virtual: true });

// Service imports required by the daLiveSiteConfig module to load.
jest.mock('@/features/eds/services/github/githubTokenService');
jest.mock('@/features/eds/services/github/githubRepoOperations');
jest.mock('@/features/eds/services/github/githubFileOperations');
jest.mock('@/features/eds/services/github/githubOAuthService');
jest.mock('@/features/eds/services/daLive/daLiveAuthService');
jest.mock('@/features/eds/services/daLive/daLiveOrgOperations', () => ({
    hasWriteAccess: jest.fn(),
}));
jest.mock('@/features/eds/services/daLive/daLiveContentOperations', () => ({
    DaLiveContentOperations: jest.fn(),
}));
jest.mock('@/features/eds/services/daLive/daLiveConfigService', () => ({
    DaLiveConfigService: jest.fn(),
}));

import {
    applyDaLiveOrgConfigSettings,
    configureDaLivePermissions,
} from '@/features/eds/handlers/daLive/daLiveSiteConfig';
import { DaLiveConfigService } from '@/features/eds/services/daLive/daLiveConfigService';
import { DaLiveAuthError } from '@/features/eds/services/types';
import { plain } from '@/core/utils/plainText';
import type {
    DaLiveContentOperations,
} from '@/features/eds/services/daLive/daLiveContentOperations';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../../../helpers/loggerFake';

const AEM_AUTHOR_URL = 'author-p158081-e1683323.adobeaemcloud.com';
const IMS_ORG_ID = 'ABCDEF1234567890@AdobeOrg';
const DA_LIVE_ORG = 'avery';
const DA_LIVE_SITE = 'avery-b2b-demo';
const SITE_ROW_KEY = `/${DA_LIVE_ORG}/${DA_LIVE_SITE}`;

describe('applyDaLiveOrgConfigSettings — config scope routing', () => {
    let mockApplySiteConfig: jest.Mock;
    let mockApplyOrgConfig: jest.Mock;
    let mockContentOps: DaLiveContentOperations;
    let mockLogger: Logger;

    beforeEach(() => {
        jest.clearAllMocks();
        mockAemAuthorUrl = undefined;
        mockImsOrgId = undefined;

        mockApplySiteConfig = jest.fn().mockResolvedValue({ success: true });
        mockApplyOrgConfig = jest.fn().mockResolvedValue({ success: true });
        mockContentOps = {
            configOps: {
                applySiteConfig: mockApplySiteConfig,
                applyOrgConfig: mockApplyOrgConfig,
            },
        } as unknown as DaLiveContentOperations;

        mockLogger = createMockLogger() as unknown as Logger;
    });

    it('routes aem.repositoryId to applySiteConfig with the org and site (regression guard)', async () => {
        mockAemAuthorUrl = AEM_AUTHOR_URL;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
        );

        // 4th arg is removeKeys. Classic has no editor.path row to write → a
        // stale row is cleared in the SAME call that writes aem.repositoryId. The no-op
        // optimization absorbs the case where no stale row actually exists.
        expect(mockApplySiteConfig).toHaveBeenCalledWith(DA_LIVE_ORG, DA_LIVE_SITE, {
            'aem.repositoryId': AEM_AUTHOR_URL,
        }, ['editor.path']);
        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });

    it('writes no editor.path row for DA.live Classic, even with an IMS org id set', async () => {
        // Classic opens da.live's own document editor, which is what da.live does
        // with no row. The org id used to build a Universal Editor punch-out here.
        mockImsOrgId = IMS_ORG_ID;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
        );

        expect(mockApplySiteConfig).toHaveBeenCalledTimes(1);
        const [org, site, updates, removeKeys] = mockApplySiteConfig.mock.calls[0];
        expect(org).toBe(DA_LIVE_ORG);
        expect(site).toBe(DA_LIVE_SITE);
        expect(updates).toStrictEqual({});
        expect([...removeKeys].sort()).toEqual(['aem.repositoryId', 'editor.path']);
        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });

    it('takes the old Universal Editor row off an existing Classic project in one apply', async () => {
        // A Classic project made before EDS-71 still has the punch-out row in its
        // site config. One call of this function, against a fake sheet that
        // applies updates and removals as applySiteConfig does, leaves no
        // editor.path and keeps every other row. That a Configure save reaches
        // this call is proven in configure-authoring-experience.test.ts.
        const ueRow = `${SITE_ROW_KEY}=https://experience.adobe.com/#/@${IMS_ORG_ID}` +
            `/aem/editor/canvas/main--${DA_LIVE_SITE}--${DA_LIVE_ORG}.ue.da.live`;
        const sheet = new Map<string, string>([
            ['editor.path', ueRow],
            ['aem.repositoryId', AEM_AUTHOR_URL],
        ]);
        mockApplySiteConfig.mockImplementation(
            async (_o: string, _s: string, updates: Record<string, string>, removeKeys: string[]) => {
                const removed = removeKeys.filter((key) => sheet.has(key));
                Object.entries(updates).forEach(([key, value]) => sheet.set(key, value));
                removeKeys.forEach((key) => sheet.delete(key));
                return { success: true, removed };
            },
        );
        mockAemAuthorUrl = AEM_AUTHOR_URL;
        mockImsOrgId = IMS_ORG_ID;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
        );

        expect(sheet.has('editor.path')).toBe(false);
        expect(sheet.get('aem.repositoryId')).toBe(AEM_AUTHOR_URL);
    });

    it('writes the default experience when the caller names none: a new storefront', async () => {
        await applyDaLiveOrgConfigSettings(mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger);

        expect(mockApplySiteConfig.mock.calls[0][2]['editor.path']).toBe(`${SITE_ROW_KEY}=https://da.live/canvas#`);
    });

    it('routes Experience Workspace editor.path to applySiteConfig with the canvas row', async () => {
        mockImsOrgId = IMS_ORG_ID;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'experience-workspace',
        );

        expect(mockApplySiteConfig).toHaveBeenCalledTimes(1);
        const [org, site, updates, removeKeys] = mockApplySiteConfig.mock.calls[0];
        expect(org).toBe(DA_LIVE_ORG);
        expect(site).toBe(DA_LIVE_SITE);
        expect(updates['editor.path']).toBe(`${SITE_ROW_KEY}=https://da.live/canvas#`);
        // EW always writes the canvas row → nothing to clear.
        // aemAuthorUrl is unset in this case, so the binding is cleared for the
        // same reason a valueless editor.path is — the two keys are symmetric now.
        expect(removeKeys).toEqual(['aem.repositoryId']);

        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });

    it('never calls applyOrgConfig for editor.path (sibling-site isolation proof)', async () => {
        mockAemAuthorUrl = AEM_AUTHOR_URL;
        mockImsOrgId = IMS_ORG_ID;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
        );

        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });

    it('writes BOTH site-scoped keys in a SINGLE merged applySiteConfig call', async () => {
        mockAemAuthorUrl = AEM_AUTHOR_URL;
        mockImsOrgId = IMS_ORG_ID;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'experience-workspace',
        );

        // One round-trip carrying both keys — not two separate writes to the
        // same per-site config document.
        expect(mockApplySiteConfig).toHaveBeenCalledTimes(1);
        const [org, site, updates] = mockApplySiteConfig.mock.calls[0];
        expect(org).toBe(DA_LIVE_ORG);
        expect(site).toBe(DA_LIVE_SITE);
        expect(updates['aem.repositoryId']).toBe(AEM_AUTHOR_URL);
        expect(updates['editor.path']).toBe(`${SITE_ROW_KEY}=https://da.live/canvas#`);
        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });

    /**
     * Losing the Assets panel because a setting is unset is the same silent
     * failure as the four bugs this branch fixed — and it bit the author within
     * an hour of shipping the no-default change: a reset quietly stripped
     * `aem.repositoryId` from a working site and said so only at info level.
     *
     * The warning fires ONLY when a binding was actually removed. A project that
     * never had one has lost nothing, and warning there would train people to
     * ignore the message that matters.
     */
    describe('losing an existing AEM binding is a warning, not a log line', () => {
        it('warns and names the setting when the binding was actually removed', async () => {
            mockAemAuthorUrl = undefined;
            mockImsOrgId = IMS_ORG_ID;
            mockApplySiteConfig.mockResolvedValue({ success: true, removed: ['aem.repositoryId'] });

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            const warned = JSON.stringify((mockLogger.warn as jest.Mock).mock.calls);
            expect(warned).toContain('demoBuilder.daLive.aemAuthorUrl');
        });

        it('stays quiet when there was no binding to lose', async () => {
            mockAemAuthorUrl = undefined;
            mockImsOrgId = IMS_ORG_ID;
            mockApplySiteConfig.mockResolvedValue({ success: true, removed: [] });

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            expect(mockLogger.warn).not.toHaveBeenCalled();
        });

        it('stays quiet when a binding was written', async () => {
            mockAemAuthorUrl = AEM_AUTHOR_URL;
            mockImsOrgId = IMS_ORG_ID;
            mockApplySiteConfig.mockResolvedValue({ success: true, removed: [] });

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            expect(mockLogger.warn).not.toHaveBeenCalled();
        });
    });

    /**
     * `demoBuilder.daLive.aemAuthorUrl` ships with NO default (2026-08-18). A
     * bundled one silently bound every user to one AEM environment and reported
     * success — and when the setting was renamed from `AEMRepositoryId` in
     * February, that fallback is what quietly replaced the author's own value on
     * every site created for six months.
     *
     * With no default, an unconfigured install writes no binding rather than
     * someone else's. This test is the guard on that: if a default is ever
     * reintroduced, `aemAuthorUrl` stops being empty here and this fails.
     */
    it('writes NO AEM binding when the setting is unconfigured', async () => {
        mockAemAuthorUrl = undefined;
        mockImsOrgId = IMS_ORG_ID;

        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
        );

        const [, , updates, removeKeys] = mockApplySiteConfig.mock.calls[0];
        expect(updates['aem.repositoryId']).toBeUndefined();
        expect(removeKeys).toContain('aem.repositoryId');
    });

    /**
     * Avery's 2026-08-18 log said `Applied: aem.repositoryId, editor.path` and
     * nothing more — a binding existed, and there was no way to tell WHAT it
     * pointed at. `demoBuilder.daLive.aemAuthorUrl` ships with a default
     * (a shared demo-system AEM host), so "the key was written" says nothing
     * about whether the user can reach the repository it names. The value is a
     * hostname already published in `package.json`; logging it costs no secrecy
     * and is the difference between a diagnosable report and another round trip.
     */
    describe('the applied binding is diagnosable from the log alone', () => {
        it('logs the AEM host it bound, not just the key name', async () => {
            mockAemAuthorUrl = AEM_AUTHOR_URL;

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            const logged = JSON.stringify([
                ...(mockLogger.info as jest.Mock).mock.calls,
                ...(mockLogger.debug as jest.Mock).mock.calls,
            ]);
            expect(logged).toContain(AEM_AUTHOR_URL);
        });
    });

    /**
     * `editor.path` is cleared when it has no value to write; `aem.repositoryId`
     * was not, so clearing the setting left the old binding on the site forever
     * — the one state a user cannot reach from the extension. The module's own
     * docblock already argues for this symmetry; only one half was implemented.
     */
    describe('clearing the setting clears the binding', () => {
        it('removes aem.repositoryId when aemAuthorUrl is empty', async () => {
            mockAemAuthorUrl = '';
            mockImsOrgId = IMS_ORG_ID;

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            const [, , updates, removeKeys] = mockApplySiteConfig.mock.calls[0];
            expect(updates['aem.repositoryId']).toBeUndefined();
            expect(removeKeys).toContain('aem.repositoryId');
        });

        it('does not remove aem.repositoryId when the setting has a value', async () => {
            mockAemAuthorUrl = AEM_AUTHOR_URL;
            mockImsOrgId = IMS_ORG_ID;

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            const [, , , removeKeys] = mockApplySiteConfig.mock.calls[0];
            expect(removeKeys).not.toContain('aem.repositoryId');
        });

        it('clears BOTH keys when neither setting has a value', async () => {
            mockAemAuthorUrl = '';
            mockImsOrgId = '';

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            const [, , updates, removeKeys] = mockApplySiteConfig.mock.calls[0];
            expect(updates).toStrictEqual({});
            expect([...removeKeys].sort()).toEqual(['aem.repositoryId', 'editor.path']);
        });
    });

    it('writes the EW editor.path even when no DA.live settings are configured', async () => {
        // EW's editor.path value (the da.live canvas) is a constant that needs
        // no setting, so flipping to EW must take effect on
        // DA even in a minimally-configured environment.
        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'experience-workspace',
        );

        expect(mockApplySiteConfig).toHaveBeenCalledTimes(1);
        const [org, site, updates] = mockApplySiteConfig.mock.calls[0];
        expect(org).toBe(DA_LIVE_ORG);
        expect(site).toBe(DA_LIVE_SITE);
        expect(updates['editor.path']).toBe(`${SITE_ROW_KEY}=https://da.live/canvas#`);
        expect(updates['aem.repositoryId']).toBeUndefined();
        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });

    /**
     * Everything in this module is non-fatal by design: a demo whose Assets panel
     * is missing is worse than a demo that failed to build. That promise is only
     * kept if the failure and throw paths actually report — and neither was
     * driven at all, so the whole `else` and `catch` could be deleted with the
     * suite green. The assertions are on WHETHER something was reported, never on
     * its wording.
     */
    describe('a failed or thrown write is reported, never swallowed', () => {
        it('warns instead of claiming success when applySiteConfig fails', async () => {
            mockAemAuthorUrl = AEM_AUTHOR_URL;
            mockApplySiteConfig.mockResolvedValue({ success: false, error: 'da.live said no' });

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            expect(mockLogger.warn).toHaveBeenCalledTimes(1);
            expect(mockLogger.info).not.toHaveBeenCalled();
        });

        it('reports a thrown write and still resolves', async () => {
            mockAemAuthorUrl = AEM_AUTHOR_URL;
            mockApplySiteConfig.mockRejectedValue(new Error('socket hang up'));

            await expect(
                applyDaLiveOrgConfigSettings(
                    mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
                ),
            ).resolves.toBeUndefined();

            expect(mockLogger.warn).toHaveBeenCalledTimes(1);
        });

        it('survives a result that carries no `removed` list at all', async () => {
            // The real applySiteConfig omits `removed` when it removed nothing.
            // Reading it unguarded throws into the catch above, which turns a
            // perfectly good write into a warning — invisible, because the outer
            // catch swallows it and the function still resolves.
            mockAemAuthorUrl = AEM_AUTHOR_URL;
            mockApplySiteConfig.mockResolvedValue({ success: true });

            await applyDaLiveOrgConfigSettings(
                mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
            );

            expect(mockLogger.warn).not.toHaveBeenCalled();
            expect(mockLogger.info).toHaveBeenCalledTimes(1);
        });
    });

    it('clears a stale editor.path when a project flips to DA.live Classic', async () => {
        // Classic writes no row, but da.live may still hold an Experience
        // Workspace canvas row from a prior flip. The correct Classic state is NO
        // editor.path row, so applySiteConfig must be CALLED with empty updates
        // and removeKeys: ['editor.path'] to clear it. (The applySiteConfig no-op
        // optimization absorbs the case where no stale row exists.)
        await applyDaLiveOrgConfigSettings(
            mockContentOps, DA_LIVE_ORG, DA_LIVE_SITE, mockLogger, 'da-live-classic',
        );

        expect(mockApplySiteConfig).toHaveBeenCalledTimes(1);
        const [org, site, updates, removeKeys] = mockApplySiteConfig.mock.calls[0];
        expect(org).toBe(DA_LIVE_ORG);
        expect(site).toBe(DA_LIVE_SITE);
        expect(updates).toStrictEqual({});
        // Neither setting has a value here, so BOTH rows are cleared.
        expect([...removeKeys].sort()).toEqual(['aem.repositoryId', 'editor.path']);
        expect(mockApplyOrgConfig).not.toHaveBeenCalled();
    });
});

/**
 * configureDaLivePermissions — grant the SC write access to their own site.
 *
 * Same non-fatal contract as the config write above: it must not throw at its callers
 * (creation, reset and republish all call it mid-flow) for anything but an expired
 * DA.live sign-in, which every later step would hit too (EDS-54), and it must
 * report what happened in its return value rather than only in a log line. None
 * of that was driven — the entire function could have been deleted with the
 * suite green.
 */
describe('configureDaLivePermissions', () => {
    let mockGrantUserAccess: jest.Mock;
    let mockLogger: Logger;
    const tokenProvider = { getAccessToken: jest.fn().mockResolvedValue('da-live-token') };
    const USER_EMAIL = 'someone@adobe.com';

    beforeEach(() => {
        jest.clearAllMocks();
        mockGrantUserAccess = jest.fn().mockResolvedValue({ success: true });
        (DaLiveConfigService as unknown as jest.Mock).mockImplementation(() => ({
            grantUserAccess: mockGrantUserAccess,
        }));
        mockLogger = createMockLogger() as unknown as Logger;
    });

    it('grants access for the org/site/user it was given, and reports success', async () => {
        const result = await configureDaLivePermissions(
            tokenProvider, DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL, mockLogger,
        );

        // The arguments are the whole behaviour here — a grant against the wrong
        // site is indistinguishable from a correct one at the call site.
        expect(mockGrantUserAccess).toHaveBeenCalledWith(DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL);
        expect(result).toEqual({ success: true });
        expect(mockLogger.info).toHaveBeenCalledTimes(1);
        expect(mockLogger.warn).not.toHaveBeenCalled();
    });

    it('constructs the config service with the caller’s token source and logger', async () => {
        await configureDaLivePermissions(
            tokenProvider, DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL, mockLogger,
        );

        expect(DaLiveConfigService as unknown as jest.Mock).toHaveBeenCalledWith(
            tokenProvider,
            mockLogger,
        );
    });

    it('passes a refusal straight back to the caller and warns', async () => {
        mockGrantUserAccess.mockResolvedValue({ success: false, error: 'not an org admin' });

        const result = await configureDaLivePermissions(
            tokenProvider, DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL, mockLogger,
        );

        expect(result).toEqual({ success: false, error: 'not an org admin' });
        expect(mockLogger.warn).toHaveBeenCalledTimes(1);
        expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('turns a thrown error into a failed result rather than throwing at its caller', async () => {
        // Creation, reset and republish all call this mid-flow; a throw here
        // would abort a build over a permissions row.
        mockGrantUserAccess.mockRejectedValue(new Error('DA.live session expired'));

        const result = await configureDaLivePermissions(
            tokenProvider, DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL, mockLogger,
        );

        expect(result).toEqual({ success: false, error: 'DA.live session expired' });
        expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('lets an expired DA.live sign-in through, the one failure that is not non-fatal', async () => {
        mockGrantUserAccess.mockRejectedValue(new DaLiveAuthError(plain('Authentication expired. Please log in again.')));

        await expect(
            configureDaLivePermissions(tokenProvider, DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL, mockLogger),
        ).rejects.toBeInstanceOf(DaLiveAuthError);
    });

    it('does not put the raw address in the success log', async () => {
        // `info` IS buffered into the debug export, so an unmasked address ships
        // to whoever the SC sends their logs to.
        await configureDaLivePermissions(
            tokenProvider, DA_LIVE_ORG, DA_LIVE_SITE, USER_EMAIL, mockLogger,
        );

        const logged = JSON.stringify((mockLogger.info as jest.Mock).mock.calls);
        expect(logged).not.toContain(USER_EMAIL);
    });
});
