/**
 * PL-124 slice 2c's proof: the App Builder code's own sentences reach the SC word for word through the
 * plain-words door, whatever raw text they carry, and never become "Demo Builder couldn't tell what
 * went wrong." The converted class and two real refusals are driven here; each shared sentence and
 * each cause the mesh and API-access translators name is shown to survive as a PlainError.
 *
 * Which sites throw a PlainError at all is guarded site by site elsewhere: a site that goes back to a
 * plain `Error` adds an unmarked row that `tests/sop/own-sentences.test.ts` refuses (the ledger in step,
 * and the area's count may only fall). Planted on 2026-11-30 in `erpProducts.ts`: three tests failed.
 *
 * The door is `readableFailure` (the add and redeploy runs' catch): a PlainError's sentence goes to the
 * screen and the raw words behind it to the log.
 */

import { readableFailure } from '@/features/app-builder/services/appBuilderDeploySteps';
import { NO_ADOBE_PROJECT } from '@/features/app-builder/services/componentWorkspace';
import { ErpActionStillRunningError } from '@/features/app-builder/services/erpActionRun';
import { WORKSPACE_CONFIG_NOT_DOWNLOADED } from '@/features/app-builder/services/runtimeCredentials';
import { RUNTIME_LIST_UNREAD } from '@/features/app-builder/services/runtimeNamespace';
import { profileForTenant } from '@/features/app-builder/services/subscriptionList';
import { buildApiAccessCatalog } from '@/features/authentication/services/apiAccessCatalog';
import type { ServiceLicenseConfig } from '@/features/authentication/services/types';
import {
    MESH_NOT_DEPLOYED,
    knownApiAccessFailure,
    knownMeshFailure,
} from '@/features/mesh/utils/errorFormatter';
import { createMockLogger } from '../../helpers/loggerFake';
import { COULDNT_TELL, PlainError, plain, plainFailure, type PlainText } from '@/core/utils/plainText';

const SAID = plain('The integration is still publishing the prices.');
/** Raw text the door would otherwise not keep: a CLI's words. */
const RAW = 'aio app deploy: › Error: 403 Forbidden (ERR_MSG_OPERATION_NOT_ALLOWED)';

describe('a marked App Builder sentence survives the plain-words door word for word (PL-124 2c)', () => {
    it('ErpActionStillRunningError carries only its sentence', () => {
        const thrown = new ErpActionStillRunningError(SAID);

        expect(thrown).toBeInstanceOf(PlainError);
        expect(plainFailure(thrown)).toBe(SAID);
        expect(thrown.message).toBe(SAID);
        expect(thrown.name).toBe('ErpActionStillRunningError');
    });

    it('a refusal of ours thrown while choosing a product profile', () => {
        const licenseConfigs: ServiceLicenseConfig[] = [
            { id: 'a', productId: 'p' },
            { id: 'b', productId: 'p' },
        ];
        const service = { sdkCode: 'ACCS-REST-API', name: 'Commerce Cloud Service', licenseConfigs };

        const thrown = (() => {
            try {
                return profileForTenant(service, undefined);
            } catch (error) {
                return error;
            }
        })();

        expect(plainFailure(thrown)).toBe(
            'Commerce Cloud Service needs a product profile, and this project has no Commerce instance configured to choose one for. No API access was changed.',
        );
    });

    it('names an API with no display name the way the API picker does: by its code', () => {
        const service = { sdkCode: 'ACCS-REST-API', licenseConfigs: [] as ServiceLicenseConfig[] };
        const [row] = buildApiAccessCatalog([{ code: 'ACCS-REST-API', enabled: true }]);

        const thrown = (() => {
            try {
                return profileForTenant(service, undefined);
            } catch (error) {
                return error;
            }
        })();

        expect(row.name).toBe('ACCS-REST-API');
        expect(plainFailure(thrown)).toBe(
            `${row.name} needs a product profile, and this project has no Commerce instance configured to choose one for. No API access was changed.`,
        );
    });

    // Every shared sentence this slice made (thrown or returned as an error field), and every cause the
    // mesh and API-access translators name, carried by a PlainError with raw words behind it.
    const MESH_CAUSES = [
        'data/sources/0 must NOT have additional properties',
        '401 Unauthorized',
        '429 Too Many Requests',
        'Building Mesh with config: /usr/src/node-app/',
    ];
    const sentences: Array<[string, PlainText]> = [
        ['WORKSPACE_CONFIG_NOT_DOWNLOADED', WORKSPACE_CONFIG_NOT_DOWNLOADED],
        ['RUNTIME_LIST_UNREAD', RUNTIME_LIST_UNREAD],
        ['NO_ADOBE_PROJECT', NO_ADOBE_PROJECT],
        ['MESH_NOT_DEPLOYED', MESH_NOT_DEPLOYED],
        ...MESH_CAUSES.map((cause): [string, PlainText] => [`mesh: ${cause}`, knownMeshFailure(cause)!]),
        ['API access, a 503', knownApiAccessFailure('[SDK] 503 - Service Unavailable')!],
        ['API access, a 403', knownApiAccessFailure('[SDK] 403 - Forbidden')!],
    ];

    it.each(sentences)('%s survives the door word for word', (_name, said) => {
        expect(said).toEqual(expect.any(String));

        const thrown = new PlainError(said, RAW);

        expect(plainFailure(thrown)).toBe(said);
        expect(plainFailure(thrown)).not.toBe(COULDNT_TELL);
        expect(thrown.message).toBe(RAW);
    });

    it('CONTROL: the same raw text thrown as a plain Error is not kept', () => {
        expect(plainFailure(new Error(RAW))).toBe(COULDNT_TELL);
    });
});

describe('readableFailure: the screen gets the sentence, the log gets the raw words', () => {
    it('answers a PlainError with its sentence and logs what is behind it', () => {
        const logger = createMockLogger();
        const said = plain("The app didn't deploy.");

        expect(readableFailure(new PlainError(said, RAW), logger)).toBe(said);

        const logged = (logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(logged.some((line) => line.includes(RAW))).toBe(true);
    });

    it('logs nothing for a sentence with nothing behind it', () => {
        const logger = createMockLogger();

        expect(readableFailure(new PlainError(SAID), logger)).toBe(SAID);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it("still explains Adobe's refusal when the failure is raw, and keeps Adobe's words in the log", () => {
        const logger = createMockLogger();

        expect(readableFailure(new Error(RAW), logger)).toContain('not a developer on every product profile');
        const logged = (logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(logged.some((line) => line.includes(RAW))).toBe(true);
    });

    it('CONTROL: an unknown raw failure is passed through as before (slice 5 types it)', () => {
        expect(readableFailure(new Error('npm ERR! code E404'), createMockLogger())).toBe('npm ERR! code E404');
        expect(readableFailure('npm ERR! code E404', createMockLogger())).toBe('npm ERR! code E404');
    });
});
