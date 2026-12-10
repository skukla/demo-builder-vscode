/**
 * mcpToolResult.ts, the module itself: what the envelope carries, and the helpers
 * beside the two builders.
 *
 * Which answers are FLAGGED as failed is owned by
 * `mcpToolResult-failureFlag.test.ts`; here a flagged result appears only to show it
 * keeps the same text. This suite owns the rest: the text an agent receives, the
 * sentence a failed answer carries for the SC (`saidBehind`), the refused-creation
 * builder (`notCreated`), and the prose builder that marks a line starting "Error: "
 * (`asRawTextMarkingErrors`).
 */
import {
    asRawText,
    asRawTextMarkingErrors,
    asText,
    notCreated,
    saidBehind,
} from '@/features/ai/server/mcpToolResult';
import { plain } from '@/core/utils/plainText';

const WHY = plain('The storefront could not be reached.');

describe('the envelope', () => {
    it('asText answers one text block holding the value as JSON', () => {
        expect(asText({ a: 1, b: ['x'] })).toEqual({
            content: [{ type: 'text', text: '{"a":1,"b":["x"]}' }],
        });
    });

    it('asRawText answers one text block holding the string exactly as given', () => {
        expect(asRawText('Refused: confirm is required.')).toEqual({
            content: [{ type: 'text', text: 'Refused: confirm is required.' }],
        });
    });

    it('a failed answer keeps the same text and adds only the flag', () => {
        expect(asText({ success: false, error: 'nope' })).toEqual({
            content: [{ type: 'text', text: '{"success":false,"error":"nope"}' }],
            isError: true,
        });
    });
});

describe('saidBehind: the sentence a failed answer carries for the SC', () => {
    it('returns the sentence handed to asText with a failed answer', () => {
        expect(saidBehind(asText({ success: false, error: 'nope' }, WHY))).toBe(WHY);
    });

    it('returns the sentence handed to asRawText with a failure', () => {
        expect(saidBehind(asRawText('Error: nope', { isError: true, said: WHY }))).toBe(WHY);
    });

    it('keeps no sentence for an answer that did not fail', () => {
        expect(saidBehind(asText({ success: true }, WHY))).toBeUndefined();
        expect(saidBehind(asRawText('fine', { said: WHY }))).toBeUndefined();
    });

    it('answers undefined for a failure given no sentence, and for anything that is not a result', () => {
        expect(saidBehind(asText({ success: false }))).toBeUndefined();
        expect(saidBehind(null)).toBeUndefined();
        expect(saidBehind('Error: nope')).toBeUndefined();
    });
});

describe('notCreated', () => {
    it('answers created: false ahead of what the agent reads, flagged as failed', () => {
        const result = notCreated({ error: 'Name taken' });

        expect(result.isError).toBe(true);
        expect(JSON.parse(result.content[0].text)).toEqual({ created: false, error: 'Name taken' });
    });

    it('tells the SC the request needs a change, unless the caller says why', () => {
        expect(saidBehind(notCreated({ error: 'Name taken' }))).toBe(
            "The agent's request needs a change first."
        );
        expect(saidBehind(notCreated({ error: 'Signed out' }, WHY))).toBe(WHY);
    });
});

describe('asRawTextMarkingErrors', () => {
    it('flags a line that starts "Error: "', () => {
        expect(asRawTextMarkingErrors('Error: signed out')).toEqual({
            content: [{ type: 'text', text: 'Error: signed out' }],
            isError: true,
        });
    });

    it('leaves any other text unflagged, including one that only mentions an error later', () => {
        expect(asRawTextMarkingErrors('3 rows written').isError).toBeUndefined();
        expect(asRawTextMarkingErrors('Done. Error: none').isError).toBeUndefined();
    });
});
