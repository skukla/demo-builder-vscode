/**
 * A typed project name gives a folder name and a title (AI-86), the same for a rename and for an
 * agent's creation.
 */

import { projectNaming } from '@/core/validation/projectNaming';

describe('projectNaming', () => {
    it.each([
        ['Bodea B2B Demo', { name: 'bodea-b2b-demo', title: 'Bodea B2B Demo' }],
        ['  Acme Demo ', { name: 'acme-demo', title: 'Acme Demo' }],
        ['acme-demo', { name: 'acme-demo', title: 'acme-demo' }],
        // The old check refused a path; the folder name made from one can't hold it.
        ['../etc', { name: 'etc', title: '../etc' }],
    ])('%s', (typed, expected) => {
        expect(projectNaming(typed)).toEqual(expected);
    });

    it.each([
        ['   ', 'Project name cannot be empty'],
        ['!!!', '"!!!" has no letters to build a folder name from'],
        // A folder name starts with a letter.
        ['2024', '"2024" has no letters to build a folder name from'],
        ['a'.repeat(101), 'Project name must be less than 100 characters'],
        ['CON', 'Project name cannot be a reserved system name: con'],
    ])('refuses %s', (typed, refused) => {
        expect(projectNaming(typed)).toEqual({ said: refused });
    });
});
