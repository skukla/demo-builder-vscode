/**
 * Shared harness for the `storefrontSetupPhases` suite family.
 *
 * NINETEEN DEAD MOCK DECLARATIONS came out of these four files first, measured
 * 2026-08-31 by deleting each and re-running — individually, then all five modules
 * together:
 *
 *   vscode                    DEAD in three (jest.config.js already maps it)
 *   githubTokenService        DEAD in all four
 *   fstabGenerator            DEAD in all four
 *   daLiveAuthService         DEAD in all four
 *   daLiveContentOperations   DEAD in all four
 *
 * WHAT IS LEFT IS LOAD-BEARING, and most of it still cannot move:
 *
 *   @/core/logging            NEEDED (34 fail) — moved HERE
 *   githubFileOperations      NEEDED (30 fail) — moved HERE
 *   timeoutConfig             NEEDED (9 fail)  — 3 variants, stays local
 *   githubRepoLifecycle       NEEDED           — 2 variants, stays local (was githubRepoOperations until the 2026-10-08 split)
 *   blockLibraryLoader        NEEDED (6 fail)  — SPEC-imported, cannot move
 *   blockCollectionHelpers    NEEDED (6 fail)  — SPEC-imported, cannot move
 *   edsPipeline               NEEDED (12 fail) — SPEC-imported, cannot move
 *   edsHelpers                NEEDED           — SPEC-imported, cannot move
 *
 * "SPEC-imported, cannot move" was the rule the deployMesh family taught by failing
 * 23 tests on 2026-08-31: a `jest.mock` only hoists above the imports of the module it appears in,
 * not across modules.
 *
 * CORRECTED 2026-09-02: the rule is real, the conclusion was one step too strong.
 * Such a mock CAN live in a shared file — it just has to be imported BEFORE the
 * harness that loads the subject. This file re-exports
 * `executeStorefrontSetupPhases`, so requiring it loads the subject and binds its
 * collaborators; a mock registered after that arrives too late. Import order in the
 * spec is the whole difference, and it failed five tests the wrong way round before
 * passing 125 the right way.
 *
 * The four "cannot move" mocks now live in
 * `storefrontSetupPhases.blockLibraries.testUtils.ts` for the suites whose
 * bodies agree, imported ahead of this one. They stay out of THIS file because the
 * family's bodies agreed only in pairs when this was measured (2026-09-02):
 * configService and recovery each differed, so a family-wide version would have
 * been wrong for half its callers.
 *
 * @see tests/sop/test-family-setup.test.ts
 */

import { createMockHandlerContext } from '../../../../helpers/handlerContextTestHelpers';
import type { HandlerContext } from '@/types/handlers';
import { createMockStateManager } from '../../../../helpers/stateManagerFake';

jest.mock('@/features/eds/services/github/githubFileOperations', () => ({
    GitHubFileOperations: jest.fn().mockImplementation(() => ({
        getFileContent: jest.fn().mockResolvedValue(null),
        createOrUpdateFile: jest.fn().mockResolvedValue(undefined),
        // A library whose blocks were all present is recorded at its source's
        // latest commit (EDS-51).
        getLatestCommitSha: jest.fn().mockResolvedValue('f00dfeed00000000000000000000000000000000'),
    })),
}));

/**
 * The code publish answers "published". Phase 3 FAILS a run whose code did not
 * reach the CDN (scratch-1022, 2026-10-22), and the real `HelixService` cannot
 * publish here — it reads a GitHub token from `context.secrets`, which is `{}`.
 * Until that change the failure was swallowed, so every suite in this family ran
 * over a failed publish without knowing it. What a failed publish does is pinned in
 * `storefrontSetupPhase3-confirmCodeSync.test.ts`, not here.
 */
jest.mock('@/features/eds/services/helix/helixService', () => ({
    HelixService: jest.fn().mockImplementation(() => ({
        previewCode: jest.fn().mockResolvedValue(undefined),
    })),
}));

// Below the factories on purpose — they hoist above it, so the subject binds to the
// mocked modules. `import/first` is not a registered eslint rule here.
export { executeStorefrontSetupPhases } from '@/features/eds/handlers/storefrontSetup/storefrontSetupPhases';

/**
 * A handler context for storefront setup.
 *
 * CONTENT over a canonical SHAPE (ADR-016 rule 3b). Until 2026-09-02, all four suites
 * carried their own 24-line `createMockContext` — the same name PL-16 measured as defined ten
 * times across six return types, and the second family in this batch to have its
 * own copy. The shape now comes from `createMockHandlerContext`; only what setup
 * genuinely needs differently is overridden.
 *
 * The three overrides, each because the canonical default is wrong here:
 *   `panel`       — canonical default is undefined; these phases post progress to
 *                   the webview.
 *   `authManager` — setup checks Adobe auth and reads a token; the canonical
 *                   default is an empty object.
 *   `sharedState` — present and empty, which is what the phases expect.
 */
export function createSetupContext(
    /**
     * What `stateManager.getCurrentProject` resolves.
     *
     * Defaults to `undefined`, which is what most suites passed by hand before 2026-09-02. The
     * tracking suite passes a real one to prove setup leaves it ALONE: in the wizard
     * the open project is not the one being created, and setup once saved its
     * installed-library records onto it (fixed 2026-10-09).
     */
    currentProject?: unknown,
): HandlerContext {
    return createMockHandlerContext({
        panel: {
            webview: { postMessage: jest.fn() },
        } as unknown as HandlerContext['panel'],
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(currentProject),
            saveProject: jest.fn().mockResolvedValue(undefined),
        }),
        context: {
            secrets: {},
            globalState: { get: jest.fn(), update: jest.fn() },
        } as unknown as HandlerContext['context'],
        sharedState: {} as unknown as HandlerContext['sharedState'],
        authManager: {
            isAuthenticated: jest.fn().mockResolvedValue(true),
            getTokenManager: jest.fn().mockReturnValue({
                getAccessToken: jest.fn().mockResolvedValue('mock-token'),
            }),
        } as unknown as HandlerContext['authManager'],
    });
}

import type { StorefrontSetupStartPayload } from '@/types/webviewRequests';

/**
 * The EDS config the phase suites drive.
 *
 * Two variants existed across the phase suites: one taking overrides, one taking
 * none and using different template names. No suite asserts those names — checked
 * 2026-09-02 — so the overrides form is the one kept, being strictly the more
 * capable of the two.
 */
export function createEdsConfig(
    overrides?: Partial<StorefrontSetupStartPayload['edsConfig']>
): StorefrontSetupStartPayload['edsConfig'] {
    return {
        repoName: 'test-repo',
        repoMode: 'new',
        daLiveOrg: 'test-org',
        daLiveSite: 'test-site',
        githubOwner: 'test-owner',
        templateOwner: 'template-owner',
        templateRepo: 'template-repo',
        createdRepo: {
            owner: 'test-owner',
            name: 'test-repo',
            url: 'https://github.com/test-owner/test-repo',
            fullName: 'test-owner/test-repo',
        },
        ...overrides,
    };
}
