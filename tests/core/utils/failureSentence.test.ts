/**
 * `failureSentence` (PL-124): our stem, then the cause when it is known, else our stem alone. The
 * cause is a sentence of ours the error carries, or a meaning the area's translator knows (the core's
 * `knownPlain` by default).
 */

import {
    agentDetailOf,
    failureSentence,
    inBrackets,
    knownCause,
    rawWords,
    thenKnownCause,
    type KnownCause,
} from '@/core/utils/failureSentence';
import { plain, PlainError } from '@/core/utils/plainText';

const STEM = plain('Could not read the products');

describe('knownCause', () => {
    it('is the sentence of ours a PlainError carries, never its raw words', () => {
        expect(knownCause(new PlainError(plain('The store is not set up.'), 'raw words'))).toBe(
            'The store is not set up.'
        );
    });

    it('is a meaning the core knows, by default', () => {
        expect(knownCause(new Error('socket hang up'))).toBe('No answer came in time.');
    });

    it('is nothing for words no translator knows', () => {
        expect(knownCause(new Error('the shelf fell over'))).toBeUndefined();
    });

    it("asks the area's own translator when one is given", () => {
        const known: KnownCause = () => plain('The ERP is in downtime.');
        expect(knownCause(new Error('503'), known)).toBe('The ERP is in downtime.');
    });
});

describe('rawWords and agentDetailOf', () => {
    it("are a PlainError's own raw words when it carries more than its sentence", () => {
        const error = new PlainError(plain('The store is not set up.'), 'HTTP 500');

        expect(rawWords(error)).toBe('HTTP 500');
        expect(agentDetailOf(error)).toStrictEqual({ agentDetail: 'HTTP 500' });
    });

    it('are nothing when the sentence is all there is, so it is not said twice', () => {
        const error = new PlainError(plain('The store is not set up.'));

        expect(rawWords(error)).toBeUndefined();
        expect(agentDetailOf(error)).toStrictEqual({});
    });

    it("are any other error's message, and whatever else was thrown as text", () => {
        expect(rawWords(new Error('ECONNRESET'))).toBe('ECONNRESET');
        expect(agentDetailOf('a bare string')).toStrictEqual({ agentDetail: 'a bare string' });
    });
});

describe('inBrackets', () => {
    it('puts a cause in brackets with a space before and no full stop inside', () => {
        expect(inBrackets(plain('No answer came in time.'))).toBe(' (No answer came in time)');
    });

    it('is nothing when the cause is not known', () => {
        expect(inBrackets(undefined)).toBe('');
    });
});

describe('thenKnownCause', () => {
    const SENTENCE = plain('The reset stopped.');

    it.each([
        ['with a full stop', plain('GitHub is busy.')],
        ['without one', plain('GitHub is busy')],
    ])('ends with exactly one full stop for a cause written %s', (_label, cause) => {
        expect(thenKnownCause(SENTENCE, new PlainError(cause))).toBe('The reset stopped. GitHub is busy.');
    });

    it('is the sentence alone for a cause no translator knows', () => {
        expect(thenKnownCause(SENTENCE, new Error('the shelf fell over'))).toBe('The reset stopped.');
    });
});

describe('failureSentence', () => {
    it('follows the stem with a sentence of ours the error carries', () => {
        const error = new PlainError(plain('The store is not set up.'), 'raw words');

        expect(failureSentence(STEM, error)).toBe(
            'Could not read the products: The store is not set up.'
        );
    });

    it('follows the stem with a known network cause, by default', () => {
        expect(failureSentence(STEM, new Error('socket hang up'))).toBe(
            'Could not read the products: No answer came in time.'
        );
    });

    it('says the stem alone for a cause no translator knows, never the raw words', () => {
        expect(failureSentence(STEM, new Error('the shelf fell over'))).toBe(
            'Could not read the products.'
        );
    });

    describe("an area's own translator", () => {
        const knowsShelves: KnownCause = (error) =>
            error instanceof Error && /shelf/u.test(error.message)
                ? plain('A shelf fell over.')
                : undefined;

        it('follows the stem with a cause the translator knows', () => {
            expect(failureSentence(STEM, new Error('the shelf fell over'), knowsShelves)).toBe(
                'Could not read the products: A shelf fell over.'
            );
        });

        it('says the stem alone when the translator does not know the cause, even one the core knows', () => {
            expect(failureSentence(STEM, new Error('socket hang up'), knowsShelves)).toBe(
                'Could not read the products.'
            );
        });

        it('still keeps a sentence of ours ahead of the translator', () => {
            const error = new PlainError(plain('The store is not set up.'), 'shelf');

            expect(failureSentence(STEM, error, knowsShelves)).toBe(
                'Could not read the products: The store is not set up.'
            );
        });
    });
});
