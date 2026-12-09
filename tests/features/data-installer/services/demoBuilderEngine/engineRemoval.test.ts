/**
 * What a removal says about the settings it put back, built plain where it is written (PL-124
 * slice 5): a count, never a Commerce path.
 */

import { settingsPutBackWords } from '@/features/data-installer/services/demoBuilderEngine/engineRemoval';

describe('settingsPutBackWords: the uninstall line about settings', () => {
    it('counts what it put back, never naming a Commerce path', () => {
        const line = settingsPutBackWords({
            changes: [
                'catalog/frontend/grid_per_page: 24 → 12',
                'catalog/frontend/list_mode: grid → list',
            ],
            notes: [],
            kept: [],
        });

        expect(line).toBe('Put back 2 settings.');
        expect(line).not.toContain('catalog/');
    });

    it('says one setting, and that settings changed since were kept', () => {
        expect(
            settingsPutBackWords({
                changes: ['web/x: 1 → 2'],
                notes: ['Kept web/y: you changed it.'],
                kept: ['web/y'],
            })
        ).toBe('Put back 1 setting. Settings changed since the install were kept as they are.');
    });

    it('CONTROL: says nothing when nothing was put back or kept', () => {
        expect(settingsPutBackWords({ changes: [], notes: [], kept: [] })).toBeUndefined();
        expect(settingsPutBackWords(undefined)).toBeUndefined();
    });
});
