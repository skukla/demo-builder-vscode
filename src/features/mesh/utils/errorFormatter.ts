/**
 * Error Formatting for Adobe CLI Errors
 *
 * Adobe CLI uses arrow separators (›) which need conversion to newlines
 * for better readability in VS Code UI. This module provides formatters
 * specifically for Adobe I/O CLI errors (mesh deployment, project creation).
 *
 * **Use this formatter for:**
 * - Adobe I/O CLI errors (mesh deployment, project creation)
 * - Errors with arrow separators (›)
 * - Simple string-based error display
 *
 * The SC reads plain words (PL-124 slice 2c): {@link knownMeshFailure} and
 * {@link knownApiAccessFailure} say the failures whose cause is known, and
 * {@link meshDeploymentFailure} carries the sentence with the formatted CLI text behind it for the
 * log. The formatters that return CLI text are the raw half.
 *
 * **See also**: `@/features/authentication/services/authenticationErrorFormatter.ts`
 * for structured authentication errors with categorization
 *
 * @example
 * ```typescript
 * // Generic Adobe CLI error
 * const formatted = formatAdobeCliError(error);
 * // Output: "Error: Config › missing › field" → "Error: Config\nmissing\nfield"
 * ```
 */

import { plain, PlainError, plainOf, type PlainText } from '@/core/utils/plainText';
import { toError } from '@/types/typeGuards';

/** A mesh deploy that failed for a reason nobody named. */
export const MESH_NOT_DEPLOYED = plain("Couldn't deploy the API Mesh.");

/**
 * Format Adobe CLI error messages for better readability
 *
 * Adobe CLI errors often use arrows (›) as separators between error parts.
 * This function replaces those with newlines for clearer display in UI.
 * Also strips HTML response bodies that Adobe CLI sometimes includes in errors.
 *
 * @example
 * Input:  "Error: Issue in .env file › missing keys › ADOBE_CATALOG_ENDPOINT"
 * Output: "Error: Issue in .env file\nmissing keys\nADOBE_CATALOG_ENDPOINT"
 *
 * @example
 * Input:  "HTTP error: 404 - <!DOCTYPE html>...(50KB of HTML)..."
 * Output: "HTTP error: 404"
 *
 * @param error - Error object or string to format
 * @returns Formatted error message with arrows replaced by newlines
 */
export function formatAdobeCliError(error: Error | string): string {
    let errorMessage = toError(error).message;

    // Strip HTML response bodies (Adobe CLI sometimes includes entire error pages)
    // Look for HTML content markers and truncate there
    const htmlMarkers = ['<!DOCTYPE', '<html', '<HTML', '<!doctype'];
    for (const marker of htmlMarkers) {
        const htmlIndex = errorMessage.indexOf(marker);
        if (htmlIndex !== -1) {
            // Keep everything before the HTML, trim whitespace and trailing separators
            errorMessage = errorMessage.substring(0, htmlIndex).replace(/[\s\-:]+$/, '');
            break;
        }
    }

    // Trim so a message that STARTS with an arrow (aio api-mesh stderr does)
    // never yields a leading newline — single-line renderers (the error log,
    // toasts) would otherwise display a blank first line as an empty error.
    return errorMessage.replace(/\s*›\s*/g, '\n').trim();
}

/**
 * Format mesh deployment errors with context: the raw text a failed deploy logs.
 *
 * @param error - The error from mesh deployment
 * @returns the CLI's words under a header
 */
export function formatMeshDeploymentError(error: Error | string): string {
    const formatted = formatAdobeCliError(error);
    return `Failed to deploy Adobe Commerce API Mesh:\n${formatted}`;
}

/**
 * A failed mesh deploy as the SC reads it: a sentence already carried, else an unreachable source's
 * line word for word and unmarked (as the dashboard's deploy shows it, address included), else the
 * known cause in plain words, else {@link MESH_NOT_DEPLOYED}. A plain sentence carries the formatted
 * CLI text as its raw message, for the log.
 *
 * @param error - what the deploy threw
 * @returns the failure
 */
export function meshDeploymentFailure(error: unknown): Error {
    const thrown = toError(error);
    const carried = plainOf(error);
    if (carried) return new PlainError(carried, formatMeshDeploymentError(thrown));
    const unreachable = unreachableSource(thrown.message);
    if (unreachable) return new Error(unreachable);
    const said = knownMeshFailure(thrown.message) ?? MESH_NOT_DEPLOYED;
    return new PlainError(said, formatMeshDeploymentError(thrown));
}

/** The HTTP status an Adobe SDK failure carries, when it names a 4xx or 5xx one. */
function apiAccessStatus(raw: string): string | undefined {
    return (/\b([45]\d\d)\s*-\s/.exec(raw) ?? /"status":\s*([45]\d\d)/.exec(raw))?.[1];
}

/**
 * Turning on API access failed with a status Adobe named: what the SC reads, without the status.
 * `undefined` when the failure names none; its first line ({@link formatApiAccessError}) then stands.
 *
 * @param error - the raw error (Error or string)
 * @returns the sentence, or undefined
 */
export function knownApiAccessFailure(error: Error | string): PlainText | undefined {
    const status = apiAccessStatus(formatAdobeCliError(error));
    if (!status) return undefined;
    return status.startsWith('5')
        ? plain('Adobe had a temporary problem turning on API access. Try again.')
        : plain("Couldn't turn on API access. Try again, or check your Adobe permissions.");
}

/**
 * Condense a verbose SDK/HTTP error into its first line, hard-capped so an unrecognized blob can
 * never overwhelm a status row or the log. The Console SDK surfaces failures as
 * `[CoreConsoleAPISDK:CODE] 500 - Internal Server Error ({…large nested JSON…})`.
 *
 * @param error - the raw error (Error or string)
 * @param maxLen - truncation length
 * @returns a single line
 */
export function formatApiAccessError(error: Error | string, maxLen = 200): string {
    const firstLine = formatAdobeCliError(error).split('\n')[0].trim();
    return firstLine.length > maxLen ? `${firstLine.slice(0, maxLen - 1)}…` : firstLine;
}

/**
 * Check if a line is meaningful error content (not noise)
 *
 * SOP §10: Extracted 4-condition AND chain to named predicate
 *
 * @param line - The line to check
 * @returns true if the line contains meaningful error content
 */
function isMeaningfulErrorLine(line: string): boolean {
    if (!line.trim()) return false;
    if (line.includes('Building Mesh')) return false;
    if (line.includes('💡')) return false;
    if (line.includes('Cleaning existing')) return false;
    return true;
}

/** The mesh.json validator's own complaints. */
const MESH_SCHEMA_COMPLAINT =
    /must NOT have additional properties|missing required property|should be (string|array|object|number|boolean)/i;

/**
 * A mesh source that could not be reached, with the address taken from the failure's own text. The
 * address is library text and need not be one the SC set (a mesh can carry a third-party source,
 * `mesh/config/mesh-config.json`), so these stay unmarked, word for word (PL-124 slice 2c review).
 *
 * @param error - the raw mesh failure
 * @returns the line, or undefined
 */
function unreachableSource(error: string): string | undefined {
    // URL is followed by ": GraphQLError" so we match non-whitespace until the trailing colon
    const introspectionMatch = /Failed to fetch introspection from (\S+):/i.exec(error);
    if (introspectionMatch) {
        const url = introspectionMatch[1];
        return `Could not reach GraphQL endpoint: ${url}\nThe server returned an error. Check that the URL in your .env file is correct.`;
    }
    const connectionMatch =
        /(?:ECONNREFUSED|ENOTFOUND|ETIMEDOUT|connect ECONNREFUSED) ([^\s]+)/i.exec(error);
    if (connectionMatch) {
        return `Could not connect to: ${connectionMatch[1]}\nCheck that the server is running and the URL is correct.`;
    }
    return undefined;
}

/**
 * The mesh failures whose cause is known, in plain words: a mesh.json the validator rejected, a
 * refused sign-in, a rate limit, and a build that stopped without saying why. `undefined` for
 * anything else, and for an unreachable source ({@link unreachableSource}), which is checked first.
 * The library's and Adobe's own words are dropped; the caller keeps them for the log. The order is
 * the behaviour: the first match wins.
 *
 * @param error - the raw mesh failure
 * @returns the sentence, or undefined
 */
export function knownMeshFailure(error: string): PlainText | undefined {
    if (unreachableSource(error)) return undefined;
    if (MESH_SCHEMA_COMPLAINT.test(error)) {
        return plain("The mesh.json file isn't in the shape API Mesh takes. Check it for mistakes.");
    }
    if (/unauthorized|\b403\b|\b401\b|access denied|not authorized/i.test(error)) {
        return plain(
            'Authentication failed. Your Adobe credentials may have expired.\nTry signing out and back in via the Project Dashboard.',
        );
    }
    if (/rate limit|too many requests|\b429\b/i.test(error)) {
        return plain('Adobe API rate limit reached. Please wait a few minutes and try again.');
    }
    // Adobe returned only the start of the build log: the build failed and did not say why.
    if (/Building Mesh with config:.*\/$/.test(error) || /^Building Mesh with config:/.test(error)) {
        // Our own words, kept as they were in slice 2 (bullets and all); slice 5 rewords them.
        return plain(
            'Mesh build failed. This is usually caused by:\n• Invalid Commerce GraphQL endpoint URL\n• Commerce instance not reachable from Adobe I/O\n• Missing or invalid API credentials',
        );
    }
    return undefined;
}

/**
 * Extract user-friendly summary from verbose mesh deployment errors: an unreachable source with its
 * address, else the known cause in plain words ({@link knownMeshFailure}), else the failing line of
 * the build log.
 *
 * @example
 * Input: "Building Mesh with config: /usr/src/node-app/...💡 🕸️  Mesh Cleaning...
 *         💥 🕸️  Mesh - CommerceGraphQL Failed to fetch introspection from
 *         https://example.com/graphq: GraphQLError: Unexpected response: \"<!doctype..."
 *
 * Output: "Could not reach GraphQL endpoint: https://example.com/graphq
 *          The server returned an error. Check that the URL in your .env file is correct."
 *
 * @param error - the raw mesh failure
 * @returns one line
 */
export function extractMeshErrorSummary(error: string): string {
    const known = unreachableSource(error) ?? knownMeshFailure(error);
    if (known) return known;

    // Try to extract the 💥 error line (the actual failure)
    const fatalMatch = /💥[^💥\n]*?(?:Failed|Error)[^💥\n]*/iu.exec(error);
    if (fatalMatch) {
        // Clean up the match - remove emojis and internal paths
        let summary = fatalMatch[0]
            .replace(/💥\s*🕸️\s*Mesh\s*-?\s*/g, '')
            .replace(/\/usr\/src\/node-app\/[^\s]+/g, '')
            .trim();

        // Strip HTML if present
        summary = formatAdobeCliError(summary);
        return summary;
    }

    // Fallback: just strip HTML and return first meaningful line
    const cleaned = formatAdobeCliError(error);
    const lines = cleaned.split('\n').filter(isMeaningfulErrorLine);

    return lines[0] || 'Mesh deployment failed.';
}
