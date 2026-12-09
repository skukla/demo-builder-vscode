/**
 * A project is found by its folder name or its title (AI-86): an SC says the title.
 */

import { projectByName } from '@/core/utils/projectByName';

const PROJECTS = [
    { name: 'bodea-b2b-demo', title: 'Bodea B2B Demo' },
    { name: 'bodea', title: 'Bodea B2B Demo' },
    { name: 'acme-demo', title: 'Acme Demo' },
    // Made before projects had titles.
    { name: 'old-demo' },
];

describe('projectByName', () => {
    it.each([
        ['the folder name', 'acme-demo', 'acme-demo'],
        ['the title', 'Acme Demo', 'acme-demo'],
        ['the title in another letter case, with a space around it', ' acme DEMO ', 'acme-demo'],
        ['the folder name in another letter case', 'Old-Demo', 'old-demo'],
        // It is also the start of another project's name, and has that project's title.
        ['a folder name before any title', 'bodea', 'bodea'],
    ])('finds it by %s', (_, asked, name) => {
        expect(projectByName(PROJECTS, asked)).toMatchObject({ project: { name } });
    });

    it('refuses a title several projects have, and names them', () => {
        expect(projectByName(PROJECTS, 'Bodea B2B Demo')).toEqual({
            said:
                'Several projects are named "Bodea B2B Demo": bodea-b2b-demo, bodea. Use the folder name of the one you mean.',
        });
    });

    it('says when there is none', () => {
        expect(projectByName(PROJECTS, 'nope')).toEqual({
            said: 'There is no project named "nope".',
        });
    });
});
