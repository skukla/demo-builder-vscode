/**
 * The own-sentences scan's control corpus (`tests/sop/own-sentences.test.ts`): sites of every kind
 * and every sink, and the shapes that must NOT count, so the scan is counted exactly. Never
 * imported; read as text. Typechecked by `npm run typecheck:tests`, so it stays real TypeScript.
 */

import { plain, PlainError } from '@/core/utils/plainText';

declare const logger: { error(...parts: unknown[]): void };
declare const window: {
    showErrorMessage(text: string): void;
    showWarningMessage(text: string, options?: object): void;
};
declare function messageOf(error: unknown): string;
declare function errorText(error: unknown): string;
declare function describeLater(): string;
declare const REASON: string;
declare const NOT_OURS_YET: string;

// class: read from the heritage clause, so a name without "Error" still counts.
export class FixtureRefused extends Error {}

// class: its message is the FIRST parameter, so `new FixtureCoded(REASON, 'code')` is passedOn.
export class FixtureCoded extends Error {
    constructor(
        message: string,
        readonly code: string
    ) {
        super(message);
    }
}

// Not a site: a class built on PlainError carries plain words.
export class FixtureMarked extends PlainError {}

export function thrownSites(error: unknown): never[] {
    return [
        // ownLiteral, spread over lines: a one-line grep misses it. Kept split on purpose.
        (() => {
            // prettier-ignore
            throw new Error(
                'The fixture could not be read.',
            );
        })(),
        (() => {
            throw new Error(`The fixture could not be read: ${(error as Error).message}`);
        })(),
        (() => {
            throw new FixtureRefused(REASON);
        })(),
        (() => {
            throw new FixtureCoded(REASON, 'fixture-code');
        })(),
        (() => {
            // An ownLiteral the test's ledger lists as an internal invariant.
            throw new Error('Fixture service not initialized.');
        })(),
    ];
}

/** A failure helper: its parameter becomes the `error` field. */
function refuse(error: string): { success: false; error: string } {
    return { success: false, error };
}

/** Two parameters, so it is not itself a raw-text helper: it hands a raw reason to its caller. */
export function layerReason(_step: string, error: unknown): string {
    return errorText(error);
}

/** A wording function: its result becomes an `error` field, so its returned words are ours. */
function fixtureRefusal(state: string): string {
    return `The fixture is ${state}.`;
}

export function fieldSites(
    error: unknown,
    result: { error?: string },
    report: { errors: string[] }
): unknown[] {
    result.error = 'The fixture failed.';
    report.errors.push('The fixture has no pages.');
    window.showErrorMessage(`The fixture failed: ${String(error)}`);
    window.showWarningMessage('The fixture is out of date.');
    // Read at its use: the const in the same function holds our words.
    const why = 'The fixture was refused.';
    return [
        { success: false, error: messageOf(error) },
        { success: false, error: NOT_OURS_YET },
        { success: false, error: why },
        { success: false, error: fixtureRefusal('busy') },
        { ran: false, reason: 'Nothing was recorded for the fixture.' },
        refuse('That is not allowed in the fixture.'),
    ];
}

// Not sites. Three are counted gaps: a field handed on twice (once through the helper) and a
// call the scan cannot resolve; plus one modal question and one message field.
export function notSites(result: { error?: string }, error: unknown): unknown[] {
    logger.error('fixture failed', { error: (error as Error).message });
    window.showWarningMessage('Delete the fixture?', { modal: true });
    return [
        new PlainError(plain('The fixture is marked plain.')),
        { error: plain('The fixture is marked plain too.') },
        { error: result.error },
        { error: describeLater() },
        { done: true, message: 'The fixture finished.' },
        refuse(result.error ?? ''),
        new Error(),
    ];
}

// Planted rule breaks for the plain-sentence listing.
export const MIDDLE_DOT = plain('Open · Close.');
export const STATUS_CODE = plain('Commerce answered 503.');
