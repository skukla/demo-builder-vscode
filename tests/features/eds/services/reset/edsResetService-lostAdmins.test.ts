/**
 * EDS Reset Service: the site admins a reset lost are named at its end, whether it works or fails
 * (EDS-95). Only the progress lines named them, and the next step replaces those.
 */

const mockCodeServed = jest.fn();
jest.mock('@/features/eds/services/storefront/codeServed', () => ({
    ...jest.requireActual('@/features/eds/services/storefront/codeServed'),
    confirmStorefrontCodeServed: (...args: unknown[]) => mockCodeServed(...args),
}));

import {
    mockMigrate,
    mockPublishConfig,
    mockTakeOutProductPages,
    resetOrchestrationMocks,
    runReset,
} from './edsResetService.orchestrationHarness';

import { plain } from '@/core/utils/plainText';
import { lostGrantsMessage } from '@/features/eds/services/configService/lostGrantsMessage';
import { resetCaveats } from '@/features/eds/services/reset/resetCaveats';

jest.setTimeout(5000);

// Two people can have the same masked address, and both have to be added back.
const LOST = ['a***@example.com', 'b***@example.com', 'a***@example.com'];
const UPDATED = lostGrantsMessage(LOST, plain('The site configuration was updated'));
const REMOVED = lostGrantsMessage(LOST, plain('The old site configuration was removed'));

describe('executeEdsReset - the lost admins at its end', () => {
    beforeEach(() => {
        resetOrchestrationMocks();
        mockCodeServed.mockResolvedValue({ files: [] });
        mockMigrate.mockResolvedValue({
            skipped: false,
            migrated: true,
            lostGrants: LOST.slice(0, 1),
        });
        mockPublishConfig.mockResolvedValue({ configWritten: true, lostGrants: LOST.slice(1) });
    });

    // Repair Site Configuration's two wordings.
    it.each([
        [UPDATED, true],
        [REMOVED, false],
    ])('when it works, among what it finished around: %s', async (line, configWritten) => {
        mockPublishConfig.mockResolvedValue({ configWritten, lostGrants: LOST.slice(1) });

        const { result } = await runReset();

        expect(result).toMatchObject({ success: true, lostGrants: LOST });
        expect(resetCaveats(result)[0]).toBe(line);
    });

    it('when it fails later, in the failure itself', async () => {
        mockTakeOutProductPages.mockRejectedValueOnce(new Error('boom'));

        const { result } = await runReset();

        expect(result).toMatchObject({ success: false, lostGrants: LOST });
        expect(result.error).toMatch(/^The reset stopped at /);
        expect(result.error).toContain(UPDATED);
    });

    // A config step that names no lost grants (the field absent, not empty) lost nobody.
    it('names nobody when neither step lost an admin', async () => {
        mockMigrate.mockResolvedValue({ skipped: true, migrated: false });
        mockPublishConfig.mockResolvedValue({ configWritten: true });

        const { result } = await runReset();

        expect(result.success).toBe(true);
        expect(result).not.toHaveProperty('lostGrants');
    });
});
