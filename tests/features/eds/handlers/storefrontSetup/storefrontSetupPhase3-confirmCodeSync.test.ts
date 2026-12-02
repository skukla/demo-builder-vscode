/**
 * AEM Code Sync is verified AFTER the site exists — and says so when it passes.
 *
 * Every earlier check in this pipeline asked before there was anything to ask
 * about. `admin.hlx.page/status` reports on the SITE, and in Helix 5 a site is a
 * Configuration Service record created by `registerConfigurationService`.
 * Measured on skukla/acme-bodea 2026-08-20:
 *
 *   14:33:27.865  [ConfigAccess] access indeterminate (404)   <- no site
 *   14:33:34.018  PUT /config/skukla/sites/acme-bodea.json -> 201 OK
 *   ... and /status went 404 -> 401, aem.page 404 -> 200
 *
 * Two things are pinned here.
 *
 * ORDER: the check must run after registration. Run before it, `installed=false`
 * is guaranteed and meaningless — which is how a user whose App was installed
 * the whole time was told eleven times to install it.
 *
 * SUCCESS IS REPORTED: a check that only speaks when it fails cannot be told
 * apart from one that never ran. That ambiguity is most of what made this hard
 * to diagnose, and it was raised as "I expected to see it verified at some
 * point" before this test existed.
 */

jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn().mockResolvedValue(undefined) }));

const mockRegister = jest.fn().mockResolvedValue(undefined);
jest.mock('@/features/eds/handlers/configServiceRegistration', () => ({
    registerConfigurationService: (...a: unknown[]) => mockRegister(...a),
}));

jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    configureDaLivePermissions: jest.fn().mockResolvedValue({ success: true }),
}));

const mockResolve = jest.fn();
jest.mock('@/features/eds/services/appInstallationResolver', () => ({
    ...jest.requireActual('@/features/eds/services/appInstallationResolver'),
    resolveAppInstallation: (...a: unknown[]) => mockResolve(...a),
}));

import { executePhaseCodeSync } from '@/features/eds/handlers/storefrontSetup/storefrontSetupPhase3';
import { STOREFRONT_JOBS } from '@/core/utils/storefrontJobs';
import { configureDaLivePermissions } from '@/features/eds/handlers/edsHelpers';
import type { StorefrontSetupStartPayload } from '@/features/eds/handlers/storefrontSetup/storefrontSetupHandlers';
import type {
    RepoInfo,
    SetupServices,
} from '@/features/eds/handlers/storefrontSetup/storefrontSetupTypes';
import type { HandlerContext } from '@/types/handlers';
import {
    makePhase3Context,
    makePhase3Services,
    progressMessages,
    sentTypes,
} from './storefrontSetupPhase3.testUtils';
import { PREVIEW_CODE_APP_NOT_ON_REPO_ERROR } from '../../../../helpers/helixAdminFixtures';

const REPO: RepoInfo = {
    repoOwner: 'skukla',
    repoName: 'acme-bodea',
    repoUrl: 'https://github.com/skukla/acme-bodea',
};

/** Records the sequence whose ORDER is the thing under test. */
let order: string[];

const makeContext = makePhase3Context;
const makeServices = (): SetupServices => makePhase3Services(() => order.push('publishCode'));

const EDS_CONFIG = {
    daLiveOrg: 'skukla',
    daLiveSite: 'acme-bodea',
    repoMode: 'existing',
    githubAuth: { user: { login: 'skukla' } },
} as unknown as StorefrontSetupStartPayload['edsConfig'];

const TEAM_ORG_CONFIG = {
    ...EDS_CONFIG,
    githubAuth: { user: { login: 'someone-else' } },
} as unknown as StorefrontSetupStartPayload['edsConfig'];

const run = (context: HandlerContext, services: SetupServices, edsConfig = EDS_CONFIG) =>
    executePhaseCodeSync(context, edsConfig, services, REPO);

const appRequiredPayload = (context: HandlerContext): { message: string; isTeamOrg?: boolean } => {
    const send = context.sendMessage as unknown as jest.Mock;
    return send.mock.calls.find((c) => c[0] === 'storefront-setup-github-app-required')?.[1];
};

const messages = progressMessages;

/** The failed screen's sentence for a publish Helix answered 503 to: what it means, no raw words. */
const NOT_PUBLISHED_503 =
    'The storefront code for skukla/acme-bodea could not be published, so the site would serve no pages. ' +
    'The Helix service is temporarily unavailable. Please try again in a few minutes. ' +
    'Select Retry to publish it again.';

/**
 * The pass is said by its own push: progress moves to 48 with no words of its own, after the
 * "Verifying AEM Code Sync" push at 48 (the owner's 2026-11-19 wording: no past-tense line).
 */
function passPushed(context: HandlerContext): boolean {
    const pushes = (context.sendMessage as unknown as jest.Mock).mock.calls
        .filter((c) => c[0] === 'storefront-setup-progress')
        .map((c) => c[1] as { phase: string; message?: string; progress: number });
    return pushes.some((p) => p.phase === 'site-config' && p.progress === 48 && p.message === undefined);
}

const progressPayloads = (context: HandlerContext): unknown[] =>
    (context.sendMessage as unknown as jest.Mock).mock.calls
        .filter((c) => c[0] === 'storefront-setup-progress')
        .map((c) => c[1]);

const mockConfigurePermissions = configureDaLivePermissions as jest.Mock;



beforeEach(() => {
    jest.clearAllMocks();
    order = [];
    mockRegister.mockImplementation(async () => {
        order.push('registerSite');
    });
    mockResolve.mockImplementation(async () => {
        order.push('appCheck');
        return { kind: 'installed', codeStatus: 200 };
    });
});

describe('the App verdict waits for the site', () => {
    it('checks AFTER registration, the first moment /status can answer', async () => {
        const context = makeContext();

        await run(context, makeServices());

        expect(order).toEqual(['registerSite', 'publishCode', 'appCheck']);
    });

    it('tells the resolver the site was just created, so a lagging code sync is not a verdict', async () => {
        // Assert the ARGUMENT: the resolver is mocked, so it answers the same
        // either way. Without the flag, code sync trailing a seconds-old site
        // reads as a missing App.
        const context = makeContext();

        await run(context, makeServices());

        expect(mockResolve).toHaveBeenCalledWith(
            expect.anything(),
            expect.anything(),
            expect.anything(),
            { awaitRegistration: true }
        );
    });
});

describe('saying so when it passes', () => {
    it('reports success, so "verified" is distinguishable from "never ran"', async () => {
        const context = makeContext();

        const result = await run(context, makeServices());

        expect(result).toBeNull();
        expect(passPushed(context)).toBe(true);
    });
});

describe('the one measurement that earns a pause', () => {
    it('pauses on an inner code.status 404 — Helix HAS the site and reports no sync — then continues', async () => {
        mockResolve.mockResolvedValue({ kind: 'not-installed', codeStatus: 404 });
        const context = makeContext();
        const services = makeServices();
        const result = await run(context, services);
        expect(sentTypes(context)).toContain('storefront-setup-github-app-required');
        // The pause polled the App itself and found it, so the phase finished.
        expect(services.githubAppService.isAppInstalled).toHaveBeenCalled();
        expect(result).toBeNull();
        expect(messages(context)).toMatch(/^Resuming$/m);
        expect(messages(context)).toMatch(/Publishing code/i);
    });

    it('ends the run when it is cancelled while waiting for the App', async () => {
        mockResolve.mockResolvedValue({ kind: 'not-installed', codeStatus: 404 });
        const services = makeServices();
        const controller = new AbortController();
        (services.githubAppService.isAppInstalled as jest.Mock).mockImplementation(async () => {
            controller.abort();
            return { isInstalled: false, codeStatus: 404 };
        });
        await expect(
            executePhaseCodeSync(makeContext(), EDS_CONFIG, services, REPO, controller.signal)
        ).rejects.toThrow('Operation cancelled');
    });

    it('fails honestly when the App never appears within the wait', async () => {
        mockResolve.mockResolvedValue({ kind: 'not-installed', codeStatus: 404 });
        const services = makeServices();
        (services.githubAppService.isAppInstalled as jest.Mock).mockResolvedValue({
            isInstalled: false,
            codeStatus: 404,
        });
        const result = await run(makeContext(), services);
        expect(result).toMatchObject({
            success: false,
            error: expect.stringMatching(/Waited 30 minutes/),
        });
    });

    it('does NOT halt when the check merely failed', async () => {
        // A refused credential says nothing about the App, and setup has
        // otherwise succeeded. Blocking here is the eleven-reinstalls bug.
        mockResolve.mockResolvedValue({ kind: 'undetermined', httpStatus: 401 });
        const context = makeContext();

        const result = await run(context, makeServices());

        expect(result).toBeNull();
        expect(sentTypes(context)).not.toContain('storefront-setup-github-app-required');
        expect(messages(context)).toMatch(/could not verify/i);
    });

    it('does NOT halt on a site Helix still cannot place', async () => {
        // An outer 404 after registration is a settling site, not a missing App.
        mockResolve.mockResolvedValue({
            kind: 'not-installed',
            httpStatus: 404,
            codeStatus: undefined,
        });
        const context = makeContext();

        const result = await run(context, makeServices());

        expect(result).toBeNull();
        expect(sentTypes(context)).not.toContain('storefront-setup-github-app-required');
    });
});

describe('who can actually fix it', () => {
    /**
     * Carried over from the pre-registration gate this replaced. An SC can
     * install a GitHub App on their own account but usually cannot on an
     * organization, so the org case has to point at an admin instead of
     * implying they can do it themselves.
     *
     * What is NEW is that the message can state the cause outright. Every
     * earlier version hedged ("the usual cause is...") because it was reading a
     * missing SITE and inferring a missing App. Here Helix has the site and
     * reports code.status 404, which is a measurement about code sync.
     */
    beforeEach(() => {
        mockResolve.mockResolvedValue({ kind: 'not-installed', codeStatus: 404 });
    });

    it('tells an org user to ask their admin', async () => {
        const context = makeContext();

        await run(context, makeServices(), TEAM_ORG_CONFIG);

        // The org/own-repo distinction is observable in the message itself;
        // the isTeamOrg flag that used to ride along was never read webview-side
        // and was deleted by the 2026-08-21 channel inventory.
        const payload = appRequiredPayload(context);
        expect(payload.message).toMatch(/admin rights/i);
    });

    it('does not send someone chasing an admin for their own repository', async () => {
        const context = makeContext();

        await run(context, makeServices());

        const payload = appRequiredPayload(context);
        expect(payload.message).not.toMatch(/admin rights/i);
    });

    it('states the cause outright, because this one is measured', async () => {
        const context = makeContext();

        await run(context, makeServices());

        // No "the usual cause is" hedging: Helix HAS the site and reports no
        // code sync for it.
        expect(appRequiredPayload(context).message).not.toMatch(/usual cause/i);
    });
});

/**
 * The phase AROUND the verdict.
 *
 * Everything this phase does reaches the outside world as an ARGUMENT — the
 * progress payloads the webview renders, the repo coordinates handed to Helix,
 * the email handed to the DA.live permissions call. A mocked collaborator
 * answers the same whatever it is passed, so asserting what came back says
 * nothing about whether the call was well formed.
 */
describe('what the phase reports and calls', () => {
    // Line 2 under 'Publishing code and settings' (progress vocabulary, owner 2026-10-16):
    // the jobs in the vocabulary's words; the repository was named on the step before.
    it('reports each step in order, each job in the vocabulary', async () => {
        const context = makeContext();

        await run(context, makeServices());

        expect(progressPayloads(context)).toEqual([
            {
                phase: 'code-sync',
                message: expect.stringContaining('Verifying code sync'),
                progress: 40,
            },
            {
                phase: 'site-config',
                message: STOREFRONT_JOBS.settingSitePermissions,
                progress: 46,
            },
            {
                phase: 'code-sync',
                message: STOREFRONT_JOBS.publishingCode,
                progress: 47,
            },
            {
                phase: 'code-sync',
                message: expect.stringContaining('Code synchronized'),
                progress: 47,
            },
            {
                phase: 'site-config',
                message: expect.stringContaining('Verifying AEM Code Sync'),
                progress: 48,
            },
            {
                phase: 'site-config',
                progress: 48,
            },
            {
                phase: 'site-config',
                message: expect.stringContaining('Publishing code'),
                progress: 49,
            },
        ]);
    });

    it('publishes the whole repo from main to the CDN', async () => {
        const services = makeServices();

        await run(makeContext(), services);

        expect(services.helixService.previewCode).toHaveBeenCalledWith(
            'skukla',
            'acme-bodea',
            '/*',
            'main'
        );
    });

    it('fails the setup when the code publish fails — a site with no code is not ready', async () => {
        // It used to carry on ("the code is on GitHub either way"), and the project
        // was marked ready while aem.page served no scripts (scratch-1022, 2026-10-22).
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock).mockRejectedValue(new Error('helix 503'));
        const context = makeContext();

        const result = await run(context, services);

        expect(result).toMatchObject({
            success: false,
            error: NOT_PUBLISHED_503,
            agentDetail: 'helix 503',
            repoOwner: 'skukla',
            repoName: 'acme-bodea',
        });
        expect(messages(context)).toMatch(/Code not published to the CDN/);
        expect(messages(context)).not.toMatch(/503/);
        expect(messages(context)).not.toMatch(/Code synchronized/);
        expect(messages(context)).not.toMatch(/Publishing code/);
    });
});

describe('who the DA.live site is opened up to', () => {
    it('grants permissions to the signed-in DA.live user', async () => {
        const services = makeServices();

        await run(makeContext(), services);

        expect(mockConfigurePermissions).toHaveBeenCalledWith(
            services.daLiveTokenProvider,
            'skukla',
            'acme-bodea',
            'k@adobe.com',
            expect.anything()
        );
    });

    it('falls back to the GitHub account email when DA.live has none', async () => {
        const services = makeServices();
        (services.daLiveAuthService.getUserEmail as jest.Mock).mockResolvedValue(undefined);
        const config = {
            ...EDS_CONFIG,
            githubAuth: { user: { login: 'skukla', email: 'gh@example.com' } },
        } as unknown as StorefrontSetupStartPayload['edsConfig'];

        await run(makeContext(), services, config);

        expect(mockConfigurePermissions).toHaveBeenCalledWith(
            expect.anything(),
            'skukla',
            'acme-bodea',
            'gh@example.com',
            expect.anything()
        );
    });

    it('skips permissions when no email is known anywhere, without failing the phase', async () => {
        const services = makeServices();
        (services.daLiveAuthService.getUserEmail as jest.Mock).mockResolvedValue(undefined);
        const config = {
            daLiveOrg: 'skukla',
            daLiveSite: 'acme-bodea',
            repoMode: 'existing',
        } as unknown as StorefrontSetupStartPayload['edsConfig'];

        const result = await run(makeContext(), services, config);

        expect(result).toBeNull();
        expect(mockConfigurePermissions).not.toHaveBeenCalled();
    });

    it('skips permissions when the GitHub record carries no user', async () => {
        const services = makeServices();
        (services.daLiveAuthService.getUserEmail as jest.Mock).mockResolvedValue(undefined);
        const config = {
            ...EDS_CONFIG,
            githubAuth: {},
        } as unknown as StorefrontSetupStartPayload['edsConfig'];

        const result = await run(makeContext(), services, config);

        expect(result).toBeNull();
        expect(mockConfigurePermissions).not.toHaveBeenCalled();
    });

    it('surfaces a partial permissions result through the UI and keeps going', async () => {
        mockConfigurePermissions.mockResolvedValueOnce({
            success: false,
            error: 'not a site admin',
        });
        const context = makeContext();

        const result = await run(context, makeServices());

        expect(result).toBeNull();
        expect(progressPayloads(context)).toContainEqual({
            phase: 'site-config',
            // The service's own words are in the log, where configureDaLivePermissions writes them.
            message: expect.stringMatching(/Permissions partially configured$/),
            progress: 47,
        });
    });
});

describe('the App-required payload', () => {
    beforeEach(() => {
        mockResolve.mockResolvedValue({ kind: 'not-installed', codeStatus: 404 });
    });

    it('names the repo and the install URL', async () => {
        const context = makeContext();

        await run(context, makeServices());

        expect(appRequiredPayload(context)).toEqual({
            owner: 'skukla',
            repo: 'acme-bodea',
            installUrl: 'https://github.com/apps/aem-code-sync',
            message: expect.any(String),
        });
    });

    it('does not chase an admin when the GitHub identity is unknown', async () => {
        const context = makeContext();
        const config = {
            daLiveOrg: 'skukla',
            daLiveSite: 'acme-bodea',
            repoMode: 'existing',
        } as unknown as StorefrontSetupStartPayload['edsConfig'];

        const result = await run(context, makeServices(), config);

        expect(result).toBeNull();
        expect(appRequiredPayload(context).message).not.toMatch(/admin rights/i);
    });

    it('does not chase an admin when the GitHub record carries no user', async () => {
        const context = makeContext();
        const config = {
            ...EDS_CONFIG,
            githubAuth: {},
        } as unknown as StorefrontSetupStartPayload['edsConfig'];

        const result = await run(context, makeServices(), config);

        expect(result).toBeNull();
        expect(appRequiredPayload(context).message).not.toMatch(/admin rights/i);
    });
});

/**
 * EDS-23 — the code endpoint decides, because `/status` cannot.
 *
 * On skukla/acme-tailspin `/status` answered an inner 400 while the App did NOT
 * cover the repository, and again after it did. The code POST this phase already
 * makes said which: `x-error: [admin] github bot not installed on repository.`
 * That answer earns the same pause as an inner 404 (EDS-20), and the pause ends
 * when the same POST stops saying it — `/status` would read 400 throughout.
 */
describe('the code endpoint says the App is not on the repository', () => {
    const appMissing = () => new Error(PREVIEW_CODE_APP_NOT_ON_REPO_ERROR);

    it('pauses for the App, naming the repository, without asking /status', async () => {
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock)
            .mockRejectedValueOnce(appMissing())
            .mockResolvedValue(undefined);
        const context = makeContext();

        const result = await run(context, services);

        expect(mockResolve).not.toHaveBeenCalled();
        expect(appRequiredPayload(context)).toEqual({
            owner: 'skukla',
            repo: 'acme-bodea',
            installUrl: 'https://github.com/apps/aem-code-sync',
            message: expect.stringContaining('skukla/acme-bodea'),
        });
        expect(result).toBeNull();
        expect(messages(context)).toMatch(/^Resuming$/m);
    });

    it('ends the wait by publishing the code again — the same call, the same arguments', async () => {
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock)
            .mockRejectedValueOnce(appMissing())
            .mockRejectedValueOnce(appMissing())
            .mockResolvedValue(undefined);

        await run(makeContext(), services);

        expect(services.helixService.previewCode).toHaveBeenCalledTimes(3);
        for (const call of (services.helixService.previewCode as jest.Mock).mock.calls) {
            expect(call).toEqual(['skukla', 'acme-bodea', '/*', 'main']);
        }
        // /status reads the same 400 before and after — it must not end this wait.
        expect(services.githubAppService.isAppInstalled).not.toHaveBeenCalled();
    });

    it('says in the code line that the App is missing, not just the raw reason', async () => {
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock)
            .mockRejectedValueOnce(appMissing())
            .mockResolvedValue(undefined);
        const context = makeContext();

        await run(context, services);

        expect(messages(context)).toMatch(
            /Code not published to the CDN — the AEM Code Sync GitHub App is not on skukla\/acme-bodea/
        );
    });

    it('stops waiting once the endpoint gives a different reason — and reports that reason', async () => {
        // The App is no longer the blocker, but the code is still not on the CDN,
        // so the run must not go on to call the storefront ready.
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock)
            .mockRejectedValueOnce(appMissing())
            .mockRejectedValue(new Error('helix 503'));
        const context = makeContext();

        const result = await run(context, services);

        expect(services.helixService.previewCode).toHaveBeenCalledTimes(2);
        expect(result).toMatchObject({ success: false, error: NOT_PUBLISHED_503, agentDetail: 'helix 503' });
        expect(messages(context)).not.toMatch(/Publishing code/);
    });

    it('fails honestly when the App never covers the repository within the wait', async () => {
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock).mockRejectedValue(appMissing());

        const result = await run(makeContext(), services);

        expect(result).toMatchObject({
            success: false,
            error: expect.stringMatching(/Waited 30 minutes/),
        });
    });
});

describe('an inner 400 from /status', () => {
    it('is verified by a code publish that succeeded', async () => {
        mockResolve.mockResolvedValue({ kind: 'undetermined', codeStatus: 400 });
        const context = makeContext();

        const result = await run(context, makeServices());

        expect(result).toBeNull();
        expect(passPushed(context)).toBe(true);
        expect(sentTypes(context)).not.toContain('storefront-setup-github-app-required');
    });

    it('cannot turn a FAILED code publish into success', async () => {
        // scratch-1022, 2026-10-22: the publish failed, /status read 400 twice, and
        // the run logged "Setup succeeded". After a failed publish the 400 is not
        // asked at all — the publish's own failure is the answer.
        mockResolve.mockResolvedValue({ kind: 'undetermined', codeStatus: 400 });
        const services = makeServices();
        (services.helixService.previewCode as jest.Mock).mockRejectedValue(new Error('helix 503'));
        const context = makeContext();

        const result = await run(context, services);

        expect(result).toMatchObject({ success: false, error: NOT_PUBLISHED_503, agentDetail: 'helix 503' });
        expect(mockResolve).not.toHaveBeenCalled();
        expect(messages(context)).not.toMatch(/AEM Code Sync verified/);
        expect(messages(context)).not.toMatch(/setup completed anyway/i);
    });

    it('is NOT verified when the answer was a definite "not installed"', async () => {
        // The publish only settles an answer Helix DECLINED to give. A definite
        // "not installed" carrying the same number is still a "no", and reporting
        // it as verified would tell the SC the App is there when Helix said it is not.
        mockResolve.mockResolvedValue({ kind: 'not-installed', codeStatus: 400 });
        const context = makeContext();

        const result = await run(context, makeServices());

        expect(result).toBeNull();
        expect(messages(context)).not.toMatch(/AEM Code Sync verified/);
        expect(messages(context)).toMatch(/could not verify/i);
    });
});
