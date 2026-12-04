/**
 * How a destination is named to the SC: by its names, never by an id or "undefined" (PL-124).
 * The Integrations screen and an Edit both name it with these.
 */

import {
    destinationLabel,
    destinationProjectName,
} from '@/features/dashboard/services/destinationLabel';

describe('destinationLabel', () => {
    it('says the project and the workspace by their titles', () => {
        expect(
            destinationLabel(
                { id: 'p', name: 'NewProject', title: 'New Project' },
                { id: 'w', name: 'Stage', title: 'Stage' }
            )
        ).toBe('New Project, Stage');
    });

    it('falls back to each name when a side has no title', () => {
        expect(destinationLabel({ id: 'p', name: 'NewProject' }, { id: 'w', name: 'Stage' })).toBe(
            'NewProject, Stage'
        );
    });

    it('leaves out a workspace with no name, and never shows either id', () => {
        expect(destinationLabel({ id: 'p', title: 'New Project' }, { id: 'w' })).toBe(
            'New Project'
        );
        expect(destinationLabel({ id: 'p' }, { id: 'w' })).toBe('the new Adobe project');
    });
});

describe('destinationProjectName', () => {
    it('is the title, else the name, else words for it', () => {
        expect(destinationProjectName({ id: 'p', name: 'NewProject', title: 'New Project' })).toBe(
            'New Project'
        );
        expect(destinationProjectName({ id: 'p', name: 'NewProject' })).toBe('NewProject');
        expect(destinationProjectName({ id: 'p' })).toBe('the new Adobe project');
    });
});
