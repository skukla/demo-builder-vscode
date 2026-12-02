/**
 * PL-124 slice 2b's proof: a storefront (EDS) error class built on `PlainError` keeps the sentence an
 * SC reads word for word through the plain-words door, whatever raw text it carries, and never
 * becomes "Demo Builder couldn't tell what went wrong." A class that stops carrying its sentence
 * fails here by name.
 */

import { COULDNT_TELL, plain, plainFailure, PlainError, type PlainText } from '@/core/utils/plainText';
import { NoMenuCategoriesError } from '@/features/eds/services/catalogMenu/catalogMenuService';
import { ADMIN_API_401_MESSAGE, adminApi401 } from '@/features/eds/services/helix/helixAdminErrors';
import { HelixApiError } from '@/features/eds/services/helix/helixApiClient';
import { CodePatchCriticalError } from '@/features/eds/services/patches/codePatchRegistry';
import { GitOperationError, PushRejectedError } from '@/features/eds/services/storefront/storefrontSyncService';
import {
    DaLiveAuthError,
    DaLiveError,
    DaLiveNetworkError,
    EdsProjectError,
    GitHubAppNotInstalledError,
    ToolManagerError,
} from '@/features/eds/services/types';

const SAID = plain("DA.live didn't accept the sign-in. Sign in to DA.live again.");
/** Raw text the door would otherwise not keep: a status and a body. */
const RAW = 'HTTP 401 Unauthorized: {"error":"invalid_token"}';

const CLASSES: Array<[string, (said: PlainText, raw: string) => PlainError]> = [
    ['DaLiveError', (s, r) => new DaLiveError(s, 'AUTH_ERROR', 401, r)],
    ['DaLiveAuthError', (s, r) => new DaLiveAuthError(s, r)],
    ['DaLiveNetworkError', (s, r) => new DaLiveNetworkError(s, undefined, r)],
    ['ToolManagerError', (s, r) => new ToolManagerError(s, 'clone', undefined, r)],
    ['GitOperationError', (s, r) => new GitOperationError(s, 'push', undefined, r)],
    ['HelixApiError', (s, r) => new HelixApiError(s, r, 401)],
];

describe('a marked storefront sentence survives the plain-words door word for word (PL-124 2b)', () => {
    it.each(CLASSES)('%s', (_name, make) => {
        const thrown = make(SAID, RAW);

        expect(plainFailure(thrown)).toBe(SAID);
        expect(thrown.message).toBe(RAW);
    });

    it('the classes that carry only their sentence', () => {
        const pushed = new PushRejectedError(plain('git push rejected.'), 'non-fast-forward');
        const project = new EdsProjectError(plain('The repository could not be made.'), 'repository');

        expect(plainFailure(pushed)).toBe('git push rejected.');
        expect(plainFailure(project)).toBe('The repository could not be made.');
        expect(plainFailure(new GitHubAppNotInstalledError('o', 'r', 'https://example.test'))).toBe(
            'GitHub App not installed. Code sync requires the AEM Code Sync app.',
        );
        expect(plainFailure(new NoMenuCategoriesError())).not.toBe(COULDNT_TELL);
    });

    it('a fix that could not be applied names the fix, and keeps why for the log', () => {
        const failed = new CodePatchCriticalError({ patchId: 'header-nav', target: 'blocks/header/header.js', applied: false, reason: 'ENOENT: header.js' });

        expect(plainFailure(failed)).toBe("A fix this storefront needs (header-nav) couldn't be applied.");
        expect(failed.message).toContain('ENOENT: header.js');
    });

    it("Adobe's 401 says what to do without the status, and keeps the message the wait for a new role matches", () => {
        const refused = adminApi401();

        expect(plainFailure(refused)).toMatch(/^Adobe rejected the request\. If this site has site-access admins/);
        expect(plainFailure(refused)).not.toContain('401');
        expect(refused.message).toBe(ADMIN_API_401_MESSAGE);
    });

    it('CONTROL: the same raw text thrown as a plain Error is not kept', () => {
        expect(plainFailure(new Error(RAW))).toBe(COULDNT_TELL);
    });
});
