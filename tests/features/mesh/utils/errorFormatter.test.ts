/**
 * ErrorFormatter — every formatter this module exports.
 *
 * One suite rather than three: the module is pure, so there is no scaffolding
 * for split suites to share, and the whole file fits comfortably under the
 * size limit.
 */

import { COULDNT_TELL, PlainError, plain, plainFailure, plainOf } from '@/core/utils/plainText';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
import {
    extractMeshErrorSummary,
    formatAdobeCliError,
    formatApiAccessError,
    formatMeshDeploymentError,
    knownApiAccessFailure,
    knownMeshFailure,
    MESH_NOT_DEPLOYED,
    meshDeploymentFailure,
} from '@/features/mesh/utils/errorFormatter';

const API_ACCESS_RETRY = 'Adobe had a temporary problem turning on API access. Try again.';
const API_ACCESS_REFUSED = "Couldn't turn on API access. Try again, or check your Adobe permissions.";
// The sign-in and rate-limit sentences are our own words, kept word for word in slice 2.
const SIGN_IN_REFUSED =
    'Authentication failed. Your Adobe credentials may have expired.\nTry signing out and back in via the Project Dashboard.';
const RATE_LIMITED = 'Adobe API rate limit reached. Please wait a few minutes and try again.';
const SCHEMA_REJECTED = "The mesh.json file isn't in the shape API Mesh takes. Check it for mistakes.";
const BUILD_STOPPED =
    "The API Mesh build failed, and Adobe didn't say why. Check that the Commerce GraphQL endpoint is right, that Adobe can reach the Commerce instance, and that the API credentials are valid.";

describe('ErrorFormatter', () => {
    describe('knownApiAccessFailure', () => {
        it('says a 5xx SDK error in plain words, without the status or the SDK', () => {
            const raw =
                '[CoreConsoleAPISDK:ERROR_GET_SERVICES_FOR_ORG] 500 - Internal Server Error ' +
                '({"id":"abc","messages":[{"template":"ERR_MSG_RETRY_ON_INTERNAL_ERROR",' +
                '"message":"a very long nested json blob that would flood the row"}]})';

            expect(knownApiAccessFailure(raw)).toBe(API_ACCESS_RETRY);
        });

        it('says a 4xx as a permission-oriented sentence, without the status', () => {
            expect(knownApiAccessFailure('Request failed: 403 - Forbidden')).toBe(API_ACCESS_REFUSED);
        });

        it('CONTROL: a failure that names no status is not known', () => {
            expect(knownApiAccessFailure('subscribe boom')).toBeUndefined();
        });
    });

    describe('formatApiAccessError (the raw first line)', () => {
        it('passes a short message through unchanged', () => {
            expect(formatApiAccessError('subscribe boom')).toBe('subscribe boom');
        });

        it('keeps the status line as the CLI wrote it: the log half of a known refusal', () => {
            expect(formatApiAccessError('Request failed: 403 - Forbidden')).toBe('Request failed: 403 - Forbidden');
        });

        it('caps a long status-less blob with an ellipsis', () => {
            const result = formatApiAccessError('x'.repeat(500));

            expect(result.length).toBeLessThanOrEqual(201);
            expect(result.endsWith('…')).toBe(true);
        });
    });

    describe('formatAdobeCliError', () => {
        it('should replace arrows with newlines in error messages', () => {
            const input = 'Error: Issue in .env file › missing keys › ADOBE_CATALOG_ENDPOINT';
            const expected = 'Error: Issue in .env file\nmissing keys\nADOBE_CATALOG_ENDPOINT';

            const result = formatAdobeCliError(input);

            expect(result).toBe(expected);
        });

        it('should handle Error objects', () => {
            const error = new Error('First part › Second part › Third part');
            const expected = 'First part\nSecond part\nThird part';

            const result = formatAdobeCliError(error);

            expect(result).toBe(expected);
        });

        it('should handle arrows without spaces', () => {
            const input = 'Error›without›spaces';
            const expected = 'Error\nwithout\nspaces';

            const result = formatAdobeCliError(input);

            expect(result).toBe(expected);
        });

        it('should handle messages with no arrows', () => {
            const input = 'Simple error message';
            const expected = 'Simple error message';

            const result = formatAdobeCliError(input);

            expect(result).toBe(expected);
        });

        it('should handle empty strings', () => {
            const input = '';
            const expected = '';

            const result = formatAdobeCliError(input);

            expect(result).toBe(expected);
        });

        it('should handle multiple consecutive arrows', () => {
            const input = 'Error › › multiple arrows';
            const expected = 'Error\n\nmultiple arrows';

            const result = formatAdobeCliError(input);

            expect(result).toBe(expected);
        });

        // Regression: aio api-mesh stderr STARTS with an arrow (" ›   Error: ...").
        // The arrow→newline replacement turned that leading arrow into a LEADING
        // NEWLINE, so the first line of the formatted message was empty and
        // single-line renderers (the error log, toasts) displayed a blank error.
        it('puts content on the FIRST line when the CLI message starts with an arrow', () => {
            const liveStderr =
                ' ›   Error: Unable to create a mesh. Check the mesh configuration file and try \n' +
                ' ›   again. If the error persists please contact support. RequestId: \n' +
                ' ›   551a7566-51c5-4f1b-b6c1-b66aff0223da\n';

            const result = formatAdobeCliError(liveStderr);

            const firstLine = result.split('\n')[0];
            expect(firstLine).toContain('Error: Unable to create a mesh');
            expect(result).toBe(result.trim());
        });
    });

    describe('formatMeshDeploymentError', () => {
        it('should add mesh deployment context to error', () => {
            const input = 'Config error › invalid schema › missing field';
            const expected =
                'Failed to deploy Adobe Commerce API Mesh:\nConfig error\ninvalid schema\nmissing field';

            const result = formatMeshDeploymentError(input);

            expect(result).toBe(expected);
        });

        it('should handle Error objects', () => {
            const error = new Error('Deploy failed › connection timeout');
            const expected =
                'Failed to deploy Adobe Commerce API Mesh:\nDeploy failed\nconnection timeout';

            const result = formatMeshDeploymentError(error);

            expect(result).toBe(expected);
        });

        it('should handle simple errors', () => {
            const input = 'Network error';
            const expected = 'Failed to deploy Adobe Commerce API Mesh:\nNetwork error';

            const result = formatMeshDeploymentError(input);

            expect(result).toBe(expected);
        });
    });

    /**
     * A failed deploy as the SC reads it (PL-124 slice 2c): the known cause in plain words, else
     * "Couldn't deploy the API Mesh.", with the CLI's formatted words as the raw message.
     */
    describe('meshDeploymentFailure', () => {
        it('says the known cause and keeps the CLI words behind it', () => {
            const failed = meshDeploymentFailure(new Error('Mesh API responded 429 › slow down'));

            expect(plainOf(failed)).toBe(RATE_LIMITED);
            expect(failed.message).toBe('Failed to deploy Adobe Commerce API Mesh:\nMesh API responded 429\nslow down');
            expect(plainFailure(failed)).toBe(RATE_LIMITED);
        });

        it('says our own sentence when nothing names the cause, never the CLI text', () => {
            const failed = meshDeploymentFailure(new Error('Error: Unable to create a mesh › RequestId: 551a'));

            expect(plainOf(failed)).toBe(MESH_NOT_DEPLOYED);
            expect(plainOf(failed)).toBe("Couldn't deploy the API Mesh.");
            expect(failed.message).toContain('RequestId: 551a');
        });

        it('reads a status only as a whole number: a request id holding 401 or 429 is no sign-in or rate limit', () => {
            const failed = meshDeploymentFailure(new Error('Error: Unable to create a mesh › RequestId: 7f4013ab-4290-b429'));

            expect(plainOf(failed)).toBe(MESH_NOT_DEPLOYED);
        });

        it("names an unreachable source's address in our sentence, the CLI words behind it", () => {
            const failed = meshDeploymentFailure(new Error('connect ECONNREFUSED 127.0.0.1:8080'));

            expect(failed.message).toContain('connect ECONNREFUSED 127.0.0.1:8080');
            expect(failed.plain).toBe('Could not connect to: 127.0.0.1:8080\nCheck that the server is running and the URL is correct.');
        });

        it("says Adobe's licence refusal as that, not as an expired sign-in", () => {
            const failed = meshDeploymentFailure(new Error("403 - Forbidden: user doesn't have the matching licenses"));

            expect(failed.plain).not.toBe(SIGN_IN_REFUSED);
            expect(failed.plain).toBe(explainAdobeAccessFailure('matching licenses'));
        });

        it.each([
            'https://someone@shop.example.test/graphql?page=1',
            'https://some@one@shop.example.test/graphql',
            'https://shop.example.test/graphql?from=a@b',
        ])('names %s without its login or query string, which can hold a key', (address) => {
            const failed = meshDeploymentFailure(new Error(`Failed to fetch introspection from ${address}: GraphQLError`));

            expect(failed.plain).toContain('endpoint: https://shop.example.test/graphql\n');
        });

        it('keeps a sentence the deploy already carried, word for word', () => {
            const said = plain('Mesh deployment verification timed out. The mesh may still be deploying - check the Developer Console.');

            expect(plainOf(meshDeploymentFailure(new PlainError(said)))).toBe(said);
        });

        it('CONTROL: the same CLI text thrown as a plain Error is not kept by the plain-words door', () => {
            expect(plainFailure(new Error('Error: Unable to create a mesh › RequestId: 551a'))).toBe(COULDNT_TELL);
        });
    });
});

/**
 * formatAdobeCliError — stripping HTML response bodies, and what
 * knownApiAccessFailure makes of a status buried in JSON.
 *
 * The Adobe CLI sometimes pastes an entire error PAGE into an error message.
 * Rendered verbatim that is tens of kilobytes in a status row, so the formatter
 * truncates at the first HTML marker it finds and tidies the separator that was
 * introducing it.
 */
describe('formatAdobeCliError - HTML response bodies', () => {
    it.each([
        ['<!DOCTYPE', '<!DOCTYPE html><html><body>Not Found</body></html>'],
        ['<html', '<html><body>Not Found</body></html>'],
        ['<HTML', '<HTML><BODY>Not Found</BODY></HTML>'],
        ['<!doctype', '<!doctype html><body>Not Found</body>'],
    ])('truncates at %s and drops the separator introducing it', (_marker, body) => {
        expect(formatAdobeCliError(`HTTP error: 404 - ${body}`)).toBe('HTTP error: 404');
    });

    it('cuts once, at the first marker in its own list, and stops looking', () => {
        // The markers are tried in list order, not by position: '<!DOCTYPE' is
        // checked first, so the cut lands at index 30 even though '<html' sits at
        // index 7. Without the break the loop would go on and cut again at the
        // earlier one, which is a different — and shorter — message.
        const result = formatAdobeCliError('Broke: <html>page</html> then <!DOCTYPE html>');

        expect(result).toBe('Broke: <html>page</html> then');
    });

    it('keeps a message that carries no HTML at all', () => {
        expect(formatAdobeCliError('HTTP error: 404 - Not Found')).toBe('HTTP error: 404 - Not Found');
    });

    it('still splits the arrows in the part it kept', () => {
        const result = formatAdobeCliError('Error › config missing: <!DOCTYPE html><body/>');

        expect(result).toBe('Error\nconfig missing');
    });

    it('leaves nothing behind when the message is only HTML', () => {
        expect(formatAdobeCliError('<!DOCTYPE html><body>x</body>')).toBe('');
    });
});

describe('knownApiAccessFailure - a status inside the JSON body', () => {
    it('reads a 5xx off a "status" field when there is no "NNN - " prefix', () => {
        expect(knownApiAccessFailure('SDK failure ({"status": 503, "detail":"upstream"})')).toBe(API_ACCESS_RETRY);
    });

    it('reads a 4xx off a "status" field the same way', () => {
        expect(knownApiAccessFailure('SDK failure ({"status": 404})')).toBe(API_ACCESS_REFUSED);
    });

    it('prefers the "NNN - " form when both are present', () => {
        expect(knownApiAccessFailure('500 - Internal ({"status": 404})')).toBe(API_ACCESS_RETRY);
    });

    it('ignores a status that is neither 4xx nor 5xx', () => {
        expect(knownApiAccessFailure('302 - Found')).toBeUndefined();
        expect(formatApiAccessError('302 - Found')).toBe('302 - Found');
    });

    it('tolerates a status written without spaces around the dash', () => {
        // The prefix pattern allows any run of whitespace on either side of the
        // dash, including none — SDK wrappers are not consistent about it.
        expect(knownApiAccessFailure('502- Bad Gateway')).toBe(API_ACCESS_RETRY);
    });

    it('tolerates a status field written with no space after the colon', () => {
        expect(knownApiAccessFailure('SDK failure ({"status":429})')).toBe(API_ACCESS_REFUSED);
    });
});

describe('formatApiAccessError - the first line it keeps', () => {
    it('keeps only the first line of a multi-line message', () => {
        expect(formatApiAccessError('first line › second line')).toBe('first line');
    });

    it('trims the line it keeps', () => {
        expect(formatApiAccessError('padded message   \nsecond line')).toBe('padded message');
    });

    it('leaves a message exactly at the cap alone', () => {
        const exact = 'z'.repeat(20);

        const result = formatApiAccessError(exact, 20);

        expect(result).toBe(exact);
        expect(result.endsWith('…')).toBe(false);
    });

    it('honours a caller-supplied cap', () => {
        const result = formatApiAccessError('y'.repeat(80), 20);

        expect(result).toHaveLength(20);
        expect(result.endsWith('…')).toBe(true);
    });
});

/**
 * knownMeshFailure — the cause of a failed mesh in plain words, when it is known.
 *
 * The function is a ladder: the most specific recognisable failure wins. Several tests
 * here feed an error that would match TWO rungs, because the order is the
 * behaviour — a connection failure reported alongside a 401 is still a
 * connection failure.
 */
describe('knownMeshFailure', () => {
    describe('a GraphQL endpoint it could not reach', () => {
        it('names the URL introspection failed against', () => {
            const result = knownMeshFailure(
                'Failed to fetch introspection from https://demo.example.com/graphql: GraphQLError',
            );

            expect(result).toBe(
                'Could not reach GraphQL endpoint: https://demo.example.com/graphql\n' +
                    'The server returned an error. Check that the URL in your .env file is correct.',
            );
        });

        it('wins over a connection error reported in the same dump', () => {
            const result = knownMeshFailure(
                'connect ECONNREFUSED 127.0.0.1:8080\n' +
                    'Failed to fetch introspection from https://demo.example.com/graphql: err',
            );

            expect(result).toContain('Could not reach GraphQL endpoint');
            expect(result).not.toContain('Could not connect to');
        });
    });

    describe('a host it could not connect to', () => {
        it.each([
            ['ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:8080', '127.0.0.1:8080'],
            ['ENOTFOUND', 'Error: ENOTFOUND commerce.invalid', 'commerce.invalid'],
            ['ETIMEDOUT', 'ETIMEDOUT 10.0.0.5:443', '10.0.0.5:443'],
        ])('names the target of a %s', (_label, raw, target) => {
            const result = knownMeshFailure(raw);

            expect(result).toBe(
                `Could not connect to: ${target}\nCheck that the server is running and the URL is correct.`,
            );
        });

        it('wins over a schema complaint in the same dump', () => {
            const result = knownMeshFailure(
                'must NOT have additional properties\nENOTFOUND commerce.invalid',
            );

            expect(result).toContain('Could not connect to: commerce.invalid');
        });
    });

    describe('a mesh.json the validator rejected', () => {
        it.each([
            ['must NOT have additional properties'],
            ['missing required property'],
            ['should be string'],
            ['should be array'],
            ['should be object'],
            ['should be number'],
            ['should be boolean'],
        ])('says it in plain words, without the validator\'s: %s', (complaint) => {
            const result = knownMeshFailure(`mesh.json: ${complaint} at /sources/0`);

            expect(result).toBe(SCHEMA_REJECTED);
            expect(result).not.toContain(complaint);
        });

        it('wins over an authentication complaint in the same dump', () => {
            const result = knownMeshFailure('401 unauthorized\nmissing required property');

            expect(result).toBe(SCHEMA_REJECTED);
        });
    });

    describe('a refused sign-in', () => {
        it.each([['unauthorized'], ['403'], ['401'], ['access denied'], ['not authorized']])(
            'reads %s as an expired Adobe sign-in',
            (marker) => {
                expect(knownMeshFailure(`Mesh API responded ${marker}`)).toBe(SIGN_IN_REFUSED);
            },
        );

        it('wins over a rate-limit mention in the same dump', () => {
            expect(knownMeshFailure('rate limit reached after a 403')).toBe(SIGN_IN_REFUSED);
        });
    });

    describe('rate limiting', () => {
        it.each([['rate limit'], ['too many requests'], ['429']])(
            'reads %s as an Adobe rate limit',
            (marker) => {
                expect(knownMeshFailure(`Mesh API responded: ${marker}`)).toBe(RATE_LIMITED);
            },
        );

        it('wins over a truncated build header in the same dump', () => {
            const result = knownMeshFailure(
                'Building Mesh with config: /usr/src/node-app/\ntoo many requests',
            );

            expect(result).toBe(RATE_LIMITED);
        });
    });

    describe('a build header with nothing after it', () => {
        it('explains the usual causes when the dump only starts with the header', () => {
            const result = knownMeshFailure('Building Mesh with config: /usr/src/x');

            expect(result).toBe(BUILD_STOPPED);
        });

        it('ignores a header that is neither at the start nor at the end', () => {
            // The first regex is anchored at the END (the dump stops mid-path),
            // the second at the START. This message satisfies neither.
            expect(knownMeshFailure('aio: Building Mesh with config: /usr/src/x')).toBeUndefined();
        });

        it('explains them too when the header is buried but the dump ends at the path', () => {
            const result = knownMeshFailure(
                'aio: Building Mesh with config: /usr/src/node-app/',
            );

            expect(result).toBe(BUILD_STOPPED);
        });
    });

    it('CONTROL: an unknown failure is not known, so its raw line is left to the caller', () => {
        expect(knownMeshFailure('💥 🕸️  Mesh - CommerceGraphQL Failed to build here')).toBeUndefined();
        expect(knownMeshFailure('')).toBeUndefined();
    });
});

/** extractMeshErrorSummary — the one line worth reading in the log of a failure with no known cause. */
describe('extractMeshErrorSummary', () => {
    describe('the fatal 💥 line', () => {
        it('strips the mesh banner and the container path around the failure', () => {
            const result = extractMeshErrorSummary(
                'aio mesh: starting run\n' +
                    '💥 🕸️  Mesh - CommerceGraphQL Failed to build /usr/src/node-app/mesh.json here',
            );

            expect(result).toBe('CommerceGraphQL Failed to build  here');
        });

        it('also strips an HTML body the fatal line dragged in', () => {
            const result = extractMeshErrorSummary(
                '💥 🕸️  Mesh - Failed: <!DOCTYPE html><html><body>oops</body></html>',
            );

            expect(result).toBe('Failed');
        });


        it.each([
            ['no space after the burst', '💥🕸️ Mesh - Boom Failed here'],
            ['no space before the dash', '💥 🕸️ Mesh- Boom Failed here'],
            ['no dash at all', '💥 🕸️ Mesh Boom Failed here'],
            ['no space after the dash', '💥 🕸️ Mesh -Boom Failed here'],
        ])('strips the banner with %s', (_label, raw) => {
            expect(extractMeshErrorSummary(raw)).toBe('Boom Failed here');
        });

        it('is preferred over the plain first-line fallback', () => {
            const result = extractMeshErrorSummary(
                'some earlier noise line\n💥 Mesh Error while compiling',
            );

            expect(result).toContain('Error while compiling');
            expect(result).not.toContain('some earlier noise line');
        });
    });

    describe('the fallback: the first line that says anything', () => {
        it('skips blank lines, the build banner, hints and cleaning chatter', () => {
            // The blank and whitespace-only lines sit in the MIDDLE on purpose:
            // the formatter trims the whole message first, so leading blanks
            // never reach the filter and would test nothing.
            const result = extractMeshErrorSummary(
                'Building Mesh step 2\n' +
                    '\n' +
                    '   \n' +
                    '💡 tip: check your config\n' +
                    'Cleaning existing artifacts\n' +
                    'Something specific went wrong\n' +
                    'a later line nobody should see',
            );

            expect(result).toBe('Something specific went wrong');
        });

        it('splits an arrow-separated message before picking the line', () => {
            const result = extractMeshErrorSummary('› first part › second part');

            expect(result).toBe('first part');
        });

        it('falls all the way back when every line is noise', () => {
            const result = extractMeshErrorSummary(
                '💡 hint\n\nCleaning existing artifacts\n   \nBuilding Mesh step 2',
            );

            expect(result).toBe('Mesh deployment failed.');
        });

        it('falls back on an empty dump', () => {
            expect(extractMeshErrorSummary('')).toBe(
                'Mesh deployment failed.',
            );
        });
    });
});
