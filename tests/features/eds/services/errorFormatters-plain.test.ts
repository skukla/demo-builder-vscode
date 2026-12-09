/**
 * The GitHub translator (PL-124 slice 2b, owner decision 4, 2026-11-19): a GitHub failure whose
 * meaning the table knows is said in the table's plain words; our own sentence passes word for
 * word; anything else is not known, so the door keeps today's behaviour until slice 5.
 */

import { plain, PlainError } from '@/core/utils/plainText';
import { helixCauseInBrackets, knownGitHubPlain, knownHelixPlain } from '@/features/eds/services/errorFormatters';

describe('knownGitHubPlain', () => {
    it("says a failure the table knows in the table's plain words", () => {
        expect(knownGitHubPlain(new Error('HttpError: Bad credentials'))).toBe(
            'Your GitHub session has expired. Please sign in again to continue.',
        );
        expect(knownGitHubPlain(new Error('name already exists on this account'))).toBe(
            'A repository with this name already exists. Please choose a different name for your project.',
        );
    });

    it("keeps Demo Builder's own sentence word for word", () => {
        const ours = new PlainError(plain('The repository is still being created.'), 'raw: 409 Conflict');

        expect(knownGitHubPlain(ours)).toBe('The repository is still being created.');
    });

    it('knows a dropped connection the table does not list', () => {
        expect(knownGitHubPlain(new Error('read ECONNRESET'))).toBe('No answer came in time.');
    });

    it('answers nothing for a failure the table does not know, so the door decides', () => {
        expect(knownGitHubPlain(new Error('Validation Failed: {"resource":"Repository"}'))).toBeUndefined();
        expect(knownGitHubPlain('not an error')).toBeUndefined();
    });
});

describe('knownHelixPlain', () => {
    it('says a connection that failed in plain words, without the status', () => {
        const said = knownHelixPlain(new Error('helix 503'));

        expect(said).toBe(
            'The Helix service is temporarily unavailable. Please try again in a few minutes.',
        );
    });

    it("keeps Demo Builder's own sentence word for word", () => {
        const ours = new PlainError(plain("Adobe didn't accept the code."), 'HTTP 400 bad ref');

        expect(knownHelixPlain(ours)).toBe("Adobe didn't accept the code.");
    });

    it.each(['fetch failed', 'socket hang up', 'read ECONNRESET'])('knows a dropped connection: %s', (raw) => {
        expect(knownHelixPlain(new Error(raw))).toBe('No answer came in time.');
        expect(helixCauseInBrackets(new Error(raw))).toBe(' (No answer came in time)');
    });

    it('answers nothing for a failure that is not about the connection, so the caller says its own', () => {
        expect(knownHelixPlain(new Error('config for site not found'))).toBeUndefined();
        expect(knownHelixPlain('not an error')).toBeUndefined();
    });
});
