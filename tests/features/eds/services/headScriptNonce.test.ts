/**
 * The CSP nonce on scripts Demo Builder writes into head.html (EDS-122): the storefront's policy runs
 * only scripts that carry it.
 */

import { withNoncedLines, withScriptNonces } from '@/features/eds/services/headScriptNonce';

const SCRIPT = '<script type="module" src="/scripts/a.js"></script>';
const NONCED = '<script nonce="aem" type="module" src="/scripts/a.js"></script>';

describe('withScriptNonces', () => {
    it("gives a script head.html's own nonce", () => {
        expect(withScriptNonces(SCRIPT, '<script nonce="xyz" src="/x.js"></script>')).toBe(
            NONCED.replace('aem', 'xyz')
        );
    });

    it("gives the boilerplate's nonce when head.html has no nonced script", () => {
        expect(withScriptNonces(SCRIPT, '<meta charset="UTF-8">')).toBe(NONCED);
    });

    it('leaves a script that has a nonce, and anything that is not a script, as it is', () => {
        const link = '<link rel="stylesheet" href="/a.css">';
        expect(withScriptNonces(`${link}\n${NONCED}`, '')).toBe(`${link}\n${NONCED}`);
    });
});

describe('withNoncedLines', () => {
    it('gives the nonce back to a line written without it, and nothing else', () => {
        const block = `<!-- start -->\n  ${SCRIPT}\n${SCRIPT.replace('a.js', 'mine.js')}\n`;

        expect(withNoncedLines(block, [NONCED])).toBe(
            `<!-- start -->\n${NONCED}\n${SCRIPT.replace('a.js', 'mine.js')}\n`
        );
    });
});
