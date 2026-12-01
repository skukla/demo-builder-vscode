/**
 * The mock wall the BLOCK-LIBRARY suites share, and only they.
 *
 * On 2026-09-02 the `storefrontSetupPhases` suites then in the family declared the
 * same six module mocks, but the BODIES only agreed in pairs: customBlockLibraries
 * and tracking were byte-identical across all six, while configService and recovery
 * each differed. So this file
 * serves the block-library suites, not the family — the family harness
 * (`storefrontSetupPhases.testUtils.ts`) keeps what every suite agrees on.
 *
 * IT TESTS A CLAIM. The family harness records that four of these "cannot move"
 * because the SPEC imports them, citing a deployMesh family that lost 23 tests
 * trying on 2026-08-31. The rule behind that is real — `jest.mock` hoists
 * above the imports of the module it appears in, not across modules — but the
 * conclusion was one step too strong. A mock CAN live here provided this file is
 * imported before the spec's own import of the mocked module, because requiring
 * this module runs its hoisted registrations at that moment. The handles are
 * re-exported below so a spec need not import the real module at all, which removes the ordering
 * question entirely.
 */

jest.mock('@/core/utils/timeoutConfig', () => ({
    TIMEOUTS: { QUICK: 5000, NORMAL: 30000, UI: { MIN_LOADING: 200 } },
}));

jest.mock('@/features/eds/services/blockCollectionHelpers', () => ({
    installBlockCollections: jest.fn(),
}));

jest.mock('@/features/components/services/blockLibraryLoader', () => ({
    // Pass-through: the always-included libraries are tested where they are added.
    withAlwaysIncludedBlockLibraries: (selected?: string[]) => selected ?? [],
    getBlockLibrarySource: jest.fn(),
    getBlockLibraryName: jest.fn(),
    isBlockLibraryAvailableForPackage: jest.fn().mockReturnValue(true),
}));

jest.mock('@/features/eds/services/edsPipeline', () => {
    // Typed through the canonical fake (EDS-55): a factory may load a module, not import one.
    const { createMockPipelineResult } = jest.requireActual<
        typeof import('../../../../helpers/pipelineResultFake')
    >('../../../../helpers/pipelineResultFake');
    return { executeEdsPipeline: jest.fn().mockResolvedValue(createMockPipelineResult()) };
});

jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    configureDaLivePermissions: jest.fn().mockResolvedValue({ success: true }),
    ensureDaLiveAuth: jest.fn().mockResolvedValue({ authenticated: true }),
    getDaLiveAuthService: jest.fn().mockReturnValue({
        getAccessToken: jest.fn().mockResolvedValue('mock-token'),
        getUserEmail: jest.fn().mockResolvedValue('test@example.com'),
    }),
}));

jest.mock('@/features/eds/services/github/githubRepoLifecycle', () => ({
    GitHubRepoLifecycle: jest.fn().mockImplementation(() => ({
        createFromTemplate: jest.fn().mockResolvedValue({
            fullName: 'owner/repo',
            htmlUrl: 'https://github.com/owner/repo',
        }),
        waitForContent: jest.fn().mockResolvedValue(undefined),
    })),
}));

// Below the factories on purpose — they hoist above these, so each handle is
// already the mocked one. `import/first` is not a registered rule here.
import { installBlockCollections } from '@/features/eds/services/blockCollectionHelpers';
import {
    getBlockLibrarySource,
    getBlockLibraryName,
    isBlockLibraryAvailableForPackage,
} from '@/features/components/services/blockLibraryLoader';
import { executeEdsPipeline } from '@/features/eds/services/edsPipeline';

/**
 * Exported ALREADY TYPED as mocks.
 *
 * The block-library suites otherwise repeat the same block of
 * `x as jest.MockedFunction<typeof x>` casts to reach `mockResolvedValue`. Doing
 * it once here removes that block and the six casts in it.
 */
export const mockInstallBlockCollections = installBlockCollections as jest.MockedFunction<
    typeof installBlockCollections
>;
export const mockGetBlockLibrarySource = getBlockLibrarySource as jest.MockedFunction<
    typeof getBlockLibrarySource
>;
export const mockGetBlockLibraryName = getBlockLibraryName as jest.MockedFunction<
    typeof getBlockLibraryName
>;
export const mockIsBlockLibraryAvailableForPackage =
    isBlockLibraryAvailableForPackage as jest.MockedFunction<
        typeof isBlockLibraryAvailableForPackage
    >;
export const mockExecuteEdsPipeline = executeEdsPipeline as jest.MockedFunction<
    typeof executeEdsPipeline
>;
