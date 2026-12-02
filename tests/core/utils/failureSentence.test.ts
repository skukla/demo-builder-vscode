/**
 * `failureSentence` (PL-124): our stem, then the cause when it is known, else our stem alone. The
 * cause is a sentence of ours the error carries, or a meaning the area's translator knows (the core's
 * `knownPlain` by default).
 */

import { failureSentence, knownCause, type KnownCause } from '@/core/utils/failureSentence';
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
