/**
 * The owner's surname stays out of the code, the tests and the docs (owner, 2026-12-01).
 *
 * This repository is public. The commit check is for clients' and colleagues' names, and the
 * owner's is not on its list: the author line carries it, and a release edits that file. This reads
 * the whole tree on every run, CI included. The name is never written here: it is the last word of
 * `package.json`'s `author`. (`no-credential-shaped-fixtures.test.ts` is the sibling for secrets;
 * it looks for shapes, under tests only.)
 *
 * Left out, on purpose:
 * - the two `author` lines, which are the owner's own attribution;
 * - `.rptc`, the working record: its backlog and test evidence name real Adobe projects, sites and
 *   repositories, and a record that names something else is wrong;
 * - the GitHub login that holds the name inside a longer word, a real address the product uses.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { workingTreeFiles } from './architectureScan';

const ROOT = join(__dirname, '..', '..');
const AUTHOR_FILES = ['package.json', 'package.json.backup'];

const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

const author: string = JSON.parse(read('package.json')).author;
const surname = author.split(' ').pop() ?? '';

/** The GitHub login, from the repository's own address. */
const login: string = new URL(JSON.parse(read('package.json')).repository.url).pathname.split(
    '/'
)[1];

/**
 * The lines of `text` that hold `name` anywhere, in any case, once `allowed` (the login) is taken
 * out. Anywhere, not as a word of its own: Adobe joins a title's words into machine names
 * ("DoeTest7g2k"), and test data is copied from them. The login is taken out only where no letter
 * or digit comes before it, or "Bodeas" joined to the name could pass for it.
 */
function linesHolding(text: string, name: string, allowed: string): number[] {
    const known = new RegExp(`(?<![a-z0-9])${allowed}`, 'gi');
    const wanted = new RegExp(name, 'i');
    return text
        .split('\n')
        .flatMap((line, i) => (wanted.test(line.replace(known, '')) ? [i + 1] : []));
}

describe("the owner's surname", () => {
    it('is in no file outside the working record', () => {
        const files = workingTreeFiles('.', ':!.rptc').filter((f) => !AUTHOR_FILES.includes(f));
        // The scan reads the whole tree: source, tests and docs.
        expect(files.length).toBeGreaterThan(3000);

        const found = files.flatMap((f) =>
            // The path is the first line, so a file named after a person is found too (as line 0).
            linesHolding(`${f}\n${read(f)}`, surname, login).map((line) => `${f}:${line - 1}`)
        );

        expect(found).toStrictEqual([]);
    });

    it.each(AUTHOR_FILES)('CONTROL: is found in %s, on its author line and no other', (file) => {
        expect(surname.length).toBeGreaterThan(2);
        const lines = read(file).split('\n');
        const found = linesHolding(read(file), surname, login).map((n) => lines[n - 1].trim());
        expect(found).toStrictEqual([`"author": "${author}",`]);
    });

    it('CONTROL: finds a name in any case, in a slug or joined to other words, not in the login', () => {
        const text = [
            'Doe Luma',
            'doe-luma',
            'DOE_STUDIOS',
            'DoeTest7g2k',
            'jdoe/repo',
            'jdoe/doe-x',
            'DJDoeTest',
        ];
        expect(linesHolding(text.join('\n'), 'Doe', 'jdoe')).toStrictEqual([1, 2, 3, 4, 6, 7]);
    });
});
