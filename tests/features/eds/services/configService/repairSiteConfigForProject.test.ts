/**
 * repairSiteConfigForProject — the param assembly `repairSiteConfig` needs.
 *
 * This module exists so the command and an MCP tool cannot assemble the same
 * five dependencies two different ways. Every assertion here pins a piece of
 * that assembly whose absence is SILENT at runtime:
 *
 * - the package's own `byomOverlayUrl` is the fallback when the VS Code setting
 *   is blank. Drop it and the site registers with NO overlay — and the read-back
 *   then reports `verified`, because there was no overlay to look for.
 * - `ConfigurationService` must be built over the DA.live token provider, which
 *   is the identity the Configuration Service authorizes. Any other credential
 *   403s.
 * - a blank user email must arrive as `undefined`, not `''`: the headless
 *   service skips the admin pin on absent, and pins an empty address on `''`.
 */

const mockRepairSiteConfig = jest.fn();
const mockResolveByomOverlayConfig = jest.fn();
const mockGetUserEmail = jest.fn();
const mockResolveStorefrontConfig = jest.fn();

jest.mock('@/features/eds/handlers/edsHelpers', () => ({
    getDaLiveAuthService: jest.fn(() => ({ getUserEmail: mockGetUserEmail })),
    resolveByomOverlayConfig: (...args: unknown[]) => mockResolveByomOverlayConfig(...args),
}));

jest.mock('@/features/eds/services/daLive/daLiveTokenProviders', () => ({
    createDaLiveServiceTokenProvider: jest.fn(() => ({ getAccessToken: jest.fn() })),
}));

jest.mock('@/features/eds/services/configService/repairSiteConfigHeadless', () => ({
    repairSiteConfig: (...args: unknown[]) => mockRepairSiteConfig(...args),
}));

jest.mock('@/features/eds/services/storefront/storefrontNameMigrationForProject');

jest.mock('@/features/eds/services/reset/edsResetParams', () => ({
    resolveStorefrontConfig: (...args: unknown[]) => mockResolveStorefrontConfig(...args),
}));

import { plain } from '@/core/utils/plainText';
import { ConfigurationService } from '@/features/eds/services/configService/configurationService';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import { repairSiteConfigForProject } from '@/features/eds/services/configService/repairSiteConfigForProject';
import type { Logger } from '@/types/logger';
import { createMockLogger } from '../../../../helpers/loggerFake';
import { createMockProject } from '../../../../helpers/projectFake';
import { createMockExtensionContext } from '../../../../helpers/extensionContextFake';

const logger = createMockLogger() as unknown as Logger;

const project = createMockProject({ name: 'demo', selectedPackage: 'citisignal' });
const context = createMockExtensionContext();

/** The single argument object `repairSiteConfig` was called with. */
const callParams = () => mockRepairSiteConfig.mock.calls[0][0];

const persistFn = jest.fn().mockResolvedValue(undefined);

const {
    findStorefrontNameMismatch: mockFindMismatch,
    migrateStorefrontNameForProject: mockMigrateForProject,
} = jest.requireMock('@/features/eds/services/storefront/storefrontNameMigrationForProject');

beforeEach(() => {
    jest.clearAllMocks();
    mockRepairSiteConfig.mockResolvedValue({ status: 'repaired', verified: true });
    mockResolveStorefrontConfig.mockReturnValue({});
    mockGetUserEmail.mockResolvedValue('someone@example.com');
    (mockFindMismatch as jest.Mock).mockReturnValue(null);
    (mockMigrateForProject as jest.Mock).mockResolvedValue({
        skipped: false,
        migrated: true,
        publishKeyRenewed: true,
    });
});

describe('repairSiteConfigForProject', () => {
    it('passes the project straight through', async () => {
        await repairSiteConfigForProject(project, context, logger, persistFn);
        expect(callParams().project).toBe(project);
    });

    it('returns what the headless service returned, unchanged', async () => {
        const result = { status: 'not_authorized', verified: false };
        mockRepairSiteConfig.mockResolvedValue(result);
        await expect(repairSiteConfigForProject(project, context, logger, persistFn)).resolves.toBe(
            result
        );
    });

    it('builds the ConfigurationService over the DA.live token provider', async () => {
        await repairSiteConfigForProject(project, context, logger, persistFn);
        const params = callParams();
        const provider = (createDaLiveServiceTokenProvider as jest.Mock).mock.results[0].value;

        expect(params.tokenProvider).toBe(provider);
        expect(params.configurationService).toBeInstanceOf(ConfigurationService);
        // The service and the pin must authorize as the SAME identity.
        expect(
            (params.configurationService as unknown as { tokenProvider: unknown }).tokenProvider
        ).toBe(provider);
    });

    it("resolves the overlay against the PACKAGE's url, not just the setting", async () => {
        mockResolveStorefrontConfig.mockReturnValue({
            byomOverlayUrl: 'https://pkg.example/overlay',
        });

        await repairSiteConfigForProject(project, context, logger, persistFn);
        callParams().resolveOverlayUrl('acme', 'storefront');

        expect(mockResolveByomOverlayConfig).toHaveBeenCalledWith(
            'https://pkg.example/overlay',
            'acme',
            'storefront'
        );
    });

    it('reads the storefront config for THIS project', async () => {
        await repairSiteConfigForProject(project, context, logger, persistFn);
        expect(mockResolveStorefrontConfig).toHaveBeenCalledWith(project);
    });

    it('passes the DA.live user email through for the admin pin', async () => {
        await repairSiteConfigForProject(project, context, logger, persistFn);
        expect(callParams().userEmail).toBe('someone@example.com');
    });

    it('sends undefined rather than a blank email', async () => {
        mockGetUserEmail.mockResolvedValue('');
        await repairSiteConfigForProject(project, context, logger, persistFn);
        expect(callParams().userEmail).toBeUndefined();
    });

    it('forwards progress to the caller when one is given', async () => {
        const onProgress = jest.fn();
        await repairSiteConfigForProject(project, context, logger, persistFn, onProgress);

        await callParams().onProgress?.('Re-registering...');
        expect(onProgress).toHaveBeenCalledWith('Re-registering...');
    });
});

describe('migrate-first (decided 2026-08-23)', () => {
    it('names every admin lost, by the migration and by the repair after it', async () => {
        (mockFindMismatch as jest.Mock).mockReturnValue({ projectName: 'demo' });
        (mockMigrateForProject as jest.Mock).mockResolvedValue({ skipped: false, migrated: true, lostGrants: ['a****@x.test'] });
        mockRepairSiteConfig.mockResolvedValue({ status: 'repaired', verified: true, lostGrants: ['b****@x.test'] });

        const result = await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(result).toEqual({ status: 'repaired', verified: true, lostGrants: ['a****@x.test', 'b****@x.test'] });
    });

    // EDS-86: the names are the only record of who must be added again.
    it.each([
        ['the repair', () => mockRepairSiteConfig.mockRejectedValue(new Error('read ECONNRESET at 10.0.0.1'))],
        ['reading who is signed in', () => mockGetUserEmail.mockRejectedValue(new Error('read ECONNRESET at 10.0.0.1'))],
    ])('still names the admins the migration lost when %s throws', async (_, fail) => {
        (mockFindMismatch as jest.Mock).mockReturnValue({ projectName: 'demo' });
        (mockMigrateForProject as jest.Mock).mockResolvedValue({ skipped: false, migrated: true, lostGrants: ['a****@x.test'] });
        fail();

        const result = await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(result).toMatchObject({ status: 'failed', verified: false, lostGrants: ['a****@x.test'] });
        // Our words for the SC; the raw ones go to the agent and the log.
        expect(result.error).toBeTruthy();
        expect(result.error).not.toContain('10.0.0.1');
        expect(result.agentDetail).toBe('read ECONNRESET at 10.0.0.1');
        expect(logger.error).toHaveBeenCalled();
    });

    // Repair used to register straight off the manifest's daLiveSite, which on
    // an unmigrated legacy project meant repairing INTO the mismatched state —
    // and it was the last live consumer of the legacyLookupKey cleanup. Repair
    // now runs the same name migration reset runs first, so every path
    // heals-before-registers and the legacy infrastructure retires.
    it('runs the name migration BEFORE registering when the names mismatch', async () => {
        const candidate = { projectName: 'demo', repoName: 'demo-repo', daLiveSite: 'old-name' };
        (mockFindMismatch as jest.Mock).mockReturnValue(candidate);

        const result = await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(result.status).toBe('repaired');
        expect(mockMigrateForProject).toHaveBeenCalledWith(
            candidate,
            context,
            logger,
            persistFn,
            undefined
        );
        const migrationOrder = (mockMigrateForProject as jest.Mock).mock.invocationCallOrder[0];
        const repairOrder = mockRepairSiteConfig.mock.invocationCallOrder[0];
        expect(migrationOrder).toBeLessThan(repairOrder);
    });

    it('does NOT register when the migration fails — repairing into the broken name is not a repair', async () => {
        (mockFindMismatch as jest.Mock).mockReturnValue({ projectName: 'demo' });
        (mockMigrateForProject as jest.Mock).mockResolvedValue({
            skipped: false,
            migrated: false,
            publishKeyRenewed: false,
            error: plain('DA copy failed'),
            agentDetail: 'HTTP 507',
            lostGrants: ['a****@x.test'],
        });

        const result = await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(result.status).toBe('failed');
        expect(result.verified).toBe(false);
        // As it is: the repair command puts its own words before it.
        expect(result.error).toBe('DA copy failed');
        expect(result.agentDetail).toBe('HTTP 507');
        // Said to the SC, since nothing in the app can give them back.
        expect(result.lostGrants).toEqual(['a****@x.test']);
        expect(mockRepairSiteConfig).not.toHaveBeenCalled();
    });

    it('stops on a move that could not be saved, still naming the admins it lost', async () => {
        (mockFindMismatch as jest.Mock).mockReturnValue({ projectName: 'demo' });
        (mockMigrateForProject as jest.Mock).mockResolvedValue({
            skipped: false,
            migrated: true,
            error: plain('The project could not be saved.'),
            lostGrants: ['a****@x.test'],
        });

        const result = await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(result).toMatchObject({ status: 'failed', error: 'The project could not be saved.', lostGrants: ['a****@x.test'] });
        expect(mockRepairSiteConfig).not.toHaveBeenCalled();
    });

    it('says the move failed when the migration gives no words of its own', async () => {
        (mockFindMismatch as jest.Mock).mockReturnValue({ projectName: 'demo' });
        (mockMigrateForProject as jest.Mock).mockResolvedValue({
            skipped: true,
            migrated: false,
            publishKeyRenewed: false,
        });

        const result = await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(result).toEqual({
            status: 'failed',
            verified: false,
            error: "The storefront couldn't be moved to its new name.",
        });
    });

    it('goes straight to registration when the names already match', async () => {
        await repairSiteConfigForProject(project, context, logger, persistFn);

        expect(mockMigrateForProject).not.toHaveBeenCalled();
        expect(mockRepairSiteConfig).toHaveBeenCalledTimes(1);
    });
});

/**
 * PL-101 slice 5: a repair that wrote the site configuration settles the project's Repair the
 * Site Configuration step here, at the one entry the command and the tool both call, and saves it.
 */
describe('the Finish Setup step a repair settles', () => {
    const withStep = () =>
        createMockProject({ name: 'demo', finishSetup: { 'site-config': { refused: true } } });

    it('marks the step done and saves it when the repair reads back', async () => {
        const stepped = withStep();

        await repairSiteConfigForProject(stepped, context, logger, persistFn);

        expect(persistFn).toHaveBeenCalledWith(stepped);
        expect(stepped.finishSetup?.['site-config']).toMatchObject({
            state: 'done',
            lastCheck: 'passed',
            refused: true,
        });
    });

    it('leaves the step open, saying why, when the write did not read back', async () => {
        mockRepairSiteConfig.mockResolvedValue({ status: 'repaired', verified: false });
        const stepped = withStep();
        stepped.finishSetup = { 'site-config': { state: 'dismissed' } };

        await repairSiteConfigForProject(stepped, context, logger, persistFn);

        const record = stepped.finishSetup?.['site-config'];
        expect(record?.state).toBeUndefined();
        expect(record?.lastCheck).toBe('failed');
        expect(record?.note).toEqual(expect.any(String));
        expect(persistFn).toHaveBeenCalledWith(stepped);
    });

    it.each(['not_authorized', 'failed', 'invalid'])(
        'leaves the step as it was when the repair ended %s',
        async (status) => {
            mockRepairSiteConfig.mockResolvedValue({ status, verified: false });
            const stepped = withStep();

            await repairSiteConfigForProject(stepped, context, logger, persistFn);

            expect(stepped.finishSetup).toEqual({ 'site-config': { refused: true } });
            expect(persistFn).not.toHaveBeenCalled();
        },
    );

    it('saves nothing when the project has no such step', async () => {
        const plainProject = createMockProject({ name: 'demo' });

        await repairSiteConfigForProject(plainProject, context, logger, persistFn);

        expect(plainProject.finishSetup).toBeUndefined();
        expect(persistFn).not.toHaveBeenCalled();
    });

    it('still answers the repair when the save throws', async () => {
        persistFn.mockRejectedValueOnce(new Error('disk full'));

        const result = await repairSiteConfigForProject(withStep(), context, logger, persistFn);

        expect(result).toEqual({ status: 'repaired', verified: true });
        expect(logger.warn).toHaveBeenCalled();
    });
});
