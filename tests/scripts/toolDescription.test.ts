/**
 * The tool catalog reads each description whole (AI-96): every string joined with `+`, at any
 * length. Rows in docs/systems/mcp-tools.md used to stop mid-sentence. The module is ESM `.mjs`,
 * which this repo's jest transform does not parse, so it is asked from a node child process, as
 * `typeAwareLintVerdict.test.ts` does.
 */

import { execFileSync } from 'child_process';
import * as path from 'path';

const repoRoot = path.resolve(__dirname, '../..');

/** What readDescription answers for this source window. */
function read(window: string): string {
    const script = [
        "import { readDescription } from './scripts/lib/toolDescription.mjs';",
        'process.stdout.write(JSON.stringify(readDescription(process.argv[1])));',
    ].join('\n');
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script, window], {
        cwd: repoRoot,
        encoding: 'utf8',
    });
    return JSON.parse(out) as string;
}

describe('readDescription', () => {
    it('joins every string of a description written in pieces', () => {
        const window =
            "registerTool('list_content', {\n    description:\n        'List pages (defaults to ' +\n        \"the project's site).\",\n";

        expect(read(window)).toBe("List pages (defaults to the project's site).");
    });

    it('keeps a long single string whole', () => {
        const long = `${'word '.repeat(80)}end.`;

        expect(read(`description: '${long}', inputSchema: {}`)).toBe(long);
    });

    it('reads an escaped quote as the quote', () => {
        expect(read("description: 'A demo\\'s pages.'")).toBe("A demo's pages.");
    });

    it('shows a template placeholder as an ellipsis, not as code', () => {
        expect(read('description: `For one of: ${KINDS.join(\', \')}; each item.`')).toBe('For one of: …; each item.');
    });

    it('reads a line escape as a space and a line continuation as nothing', () => {
        expect(read("description: 'One\\ntwo, thr\\\nee.'")).toBe('One two, three.');
    });

    it('stops at the end of the description, not at the next field', () => {
        expect(read("description: 'One.', title: 'Two'")).toBe('One.');
    });

    it('is empty when the description is not written as strings', () => {
        expect(read('description: DESCRIPTION,')).toBe('');
        expect(read("title: 'Only a title'")).toBe('');
    });
});
