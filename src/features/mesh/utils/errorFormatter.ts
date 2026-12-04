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

import { plain, PlainError, plainLine, plainName, plainOf, type PlainText } from '@/core/utils/plainText';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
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
 * A failed mesh deploy as the SC reads it: a sentence already carried, else the known cause in
 * plain words ({@link knownMeshFailure}), else {@link MESH_NOT_DEPLOYED}. It carries the formatted
 * CLI text as its raw message, for the log.
 *
 * @param error - what the deploy threw
 * @returns the failure
 */
export function meshDeploymentFailure(error: unknown): PlainError {
    const thrown = toError(error);
    const said = plainOf(error) ?? knownMeshFailure(thrown.message) ?? MESH_NOT_DEPLOYED;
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

/** The parts of an address that can hold a key, left out when one is shown or saved: login and query. */
const MAY_HOLD_A_KEY = /(?<=\/\/)[^/?#]*@|[?#].*$/gu;

/**
 * A mesh source that could not be reached: our sentence, naming the address from the failure's own
 * text. The address is the one part the SC needs to fix it, so it is kept (PL-124 slice 5).
 *
 * @param error - the raw mesh failure
 * @returns the sentence, or undefined
 */
function unreachableSource(error: string): PlainText | undefined {
    // URL is followed by ": GraphQLError" so we match non-whitespace until the trailing colon
    const introspectionMatch = /Failed to fetch introspection from (\S+):/i.exec(error);
    if (introspectionMatch) {
        const url = introspectionMatch[1];
        return plainLine`Could not reach GraphQL endpoint: ${plainName(url.replace(MAY_HOLD_A_KEY, ''))}\nThe server returned an error. Check that the URL in your .env file is correct.`;
    }
    const connectionMatch =
        /(?:ECONNREFUSED|ENOTFOUND|ETIMEDOUT|connect ECONNREFUSED) ([^\s]+)/i.exec(error);
    if (connectionMatch) {
        return plainLine`Could not connect to: ${plainName(connectionMatch[1].replace(MAY_HOLD_A_KEY, ''))}\nCheck that the server is running and the URL is correct.`;
    }
    return undefined;
}

/**
 * The mesh failures whose cause is known, in plain words: an unreachable source (named), an Adobe
 * permission or outage refusal, a mesh.json the validator rejected, a refused sign-in, a rate limit,
 * and a build that stopped without saying why. `undefined` for anything else.
 * The library's and Adobe's own words are dropped; the caller keeps them for the log. The order is
 * the behaviour: the first match wins.
 *
 * @param error - the raw mesh failure
 * @returns the sentence, or undefined
 */
export function knownMeshFailure(error: string): PlainText | undefined {
    const named = unreachableSource(error) ?? explainAdobeAccessFailure(error);
    if (named) return named;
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
        return plain(
            "The API Mesh build failed, and Adobe didn't say why. Check that the Commerce GraphQL endpoint is right, that Adobe can reach the Commerce instance, and that the API credentials are valid.",
        );
    }
    return undefined;
}

/**
 * The raw half of a failed mesh whose cause is not known ({@link knownMeshFailure}), in one line for
 * the log and an agent: the failing line of the build log.
 *
 * @example
 * Input: "Building Mesh with config: /usr/src/node-app/...💡 🕸️  Mesh Cleaning...
 *         💥 🕸️  Mesh - CommerceGraphQL Failed to build the schema"
 *
 * Output: "CommerceGraphQL Failed to build the schema"
 *
 * @param error - the raw mesh failure
 * @returns one line
 */
export function extractMeshErrorSummary(error: string): string {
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
