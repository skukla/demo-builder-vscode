/**
 * PL-124 slice 2e's proof for the shared core: its own thrown sentences reach the SC word for word
 * through the plain-words door, whatever raw text they carry, and never become "Demo Builder
 * couldn't tell what went wrong."
 *
 * Driven here, each to its real throw with no I/O but one missing-file read: the newest-release
 * refusal (`ReleaseUnreadableError`), the URL safety refusals, the project-name safety refusals, and
 * the bundled-configuration read. The returned sentences marked in this slice (the field validators,
 * the project and shared-demo file refusals, the projects-list "Project not found", the
 * half-written component's card) are returned as strings and are not driven here; their own suites
 * pin their words. The critical-error notification's door is driven in `errorLogger.test.ts`.
 */

import { ConfigurationLoader } from '@/core/config/ConfigurationLoader';
import { ReleaseUnreadableError } from '@/core/releases/componentRelease';
import { COULDNT_TELL, PlainError, plainFailure, rawBehind } from '@/core/utils/plainText';
import { validateURL } from '@/core/validation/URLValidator';
import { validateProjectNameSecurity } from '@/core/validation/validators/ProjectNameValidator';

function thrownBy(run: () => unknown): unknown {
    try {
        run();
    } catch (error) {
        return error;
    }
    throw new Error('expected a throw');
}

async function rejectionOf(run: () => Promise<unknown>): Promise<unknown> {
    try {
        await run();
    } catch (error) {
        return error;
    }
    throw new Error('expected a rejection');
}

describe('a marked core sentence survives the plain-words door word for word (PL-124 2e)', () => {
    it('ReleaseUnreadableError carries its sentence, naming the repository', () => {
        const thrown = new ReleaseUnreadableError('skukla/commerce-mesh');
        const said =
            'Could not read the newest release of skukla/commerce-mesh, so nothing was changed. Try again later.';

        expect(thrown).toBeInstanceOf(PlainError);
        expect(plainFailure(thrown)).toBe(said);
        expect(thrown.message).toBe(said);
        expect(thrown.name).toBe('ReleaseUnreadableError');
        expect(thrown.repo).toBe('skukla/commerce-mesh');
    });

    it.each([
        ['https://localhost:3000', 'URLs pointing to localhost are not allowed'],
        ['https://192.168.1.1', 'URLs pointing to local/private networks are not allowed'],
        ['https://[fd12::1]', 'URLs pointing to private IPv6 networks are not allowed'],
        ['not a url', 'Invalid URL format'],
    ])('the URL check refuses %s in its own words', (url, said) => {
        const thrown = thrownBy(() => validateURL(url, ['https']));

        expect(plainFailure(thrown)).toBe(said);
        expect((thrown as Error).message).toBe(said);
    });

    it.each([
        ['', 'Project name must be a non-empty string'],
        ['a'.repeat(101), 'Project name must be less than 100 characters'],
        ['../etc', 'Project name cannot contain path separators or parent directory references'],
        ['my project!', 'Project name can only contain letters, numbers, hyphens, and underscores'],
        ['CON', 'Project name cannot be a reserved system name: CON'],
    ])('the project name check refuses %j in its own words', (name, said) => {
        const thrown = thrownBy(() => validateProjectNameSecurity(name));

        expect(plainFailure(thrown)).toBe(said);
        expect((thrown as Error).message).toBe(said);
    });

    it("a bundled configuration file that can't be read says so, and keeps the file system's words", async () => {
        const loader = new ConfigurationLoader<unknown>('/nonexistent/demo-builder/stacks.json');

        const thrown = await rejectionOf(() => loader.load({ validationErrorMessage: 'Failed to parse stacks' }));

        expect(plainFailure(thrown)).toBe("Couldn't read Demo Builder's configuration.");
        expect(thrown).toBeInstanceOf(PlainError);
        // The raw message is what it always was: the caller's stem, then the reason.
        expect(rawBehind(thrown as PlainError)).toMatch(/^Failed to parse stacks: .*ENOENT/u);
    });

    it('CONTROL: the same words as a plain Error are not kept', () => {
        expect(plainFailure(new Error('URLs pointing to localhost are not allowed'))).toBe(COULDNT_TELL);
        expect(plainFailure(new Error('Project name must be less than 100 characters'))).toBe(COULDNT_TELL);
    });
});
