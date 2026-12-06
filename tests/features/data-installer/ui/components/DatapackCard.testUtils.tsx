/**
 * Shared fixtures for the DatapackCard suites: one curated Data Installer pack
 * (`bodea/main`, with a cover and a thumbnail), the render helper, and the tag
 * reader. Moved here from DatapackCard.test.tsx unchanged when a second suite
 * needed them.
 *
 * Spectrum comes from the repo-wide moduleNameMapper mock (jest.config.js), so
 * there is no per-suite preamble to hoist and importing the SUT here is safe.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { DatapackCard } from '@/features/data-installer/ui/components/DatapackCard';
import type { DatapackGroup } from '@/features/data-installer/services/datapackCatalog';
import type { DatapackSummary } from '@/features/data-installer/types';

export { DatapackCard };

export const COVER = 'https://example.invalid/Bodea-B2B.png';
export const THUMB = 'https://example.invalid/300/200';

export function makeVersion(overrides: Partial<DatapackSummary> = {}): DatapackSummary {
    return {
        id: { name: 'bodea', version: 'main' },
        displayName: 'Bodea',
        shared: true,
        dataTypes: ['categories', 'products'],
        art: { cover: COVER, thumbnail: THUMB },
        ...overrides,
    };
}

export function makeGroup(overrides: Partial<DatapackGroup> = {}): DatapackGroup {
    return {
        key: 'installer:bodea',
        name: 'bodea',
        displayName: 'Bodea',
        store: 'installer',
        shared: true,
        mine: false,
        team: false,
        versions: [makeVersion()],
        ...overrides,
    };
}

export function renderCard(group: DatapackGroup, selectedVersion = group.versions[0].id.version) {
    const onVersionChange = jest.fn();
    const onOpen = jest.fn();
    const view = render(
        <DatapackCard
            group={group}
            selectedVersion={selectedVersion}
            onVersionChange={onVersionChange}
            onOpen={onOpen}
        />
    );
    return { ...view, onVersionChange, onOpen, card: screen.getByTestId('datapack-card') };
}

/** Every tag the card shows, in order: the whole list, so a tag added or lost is seen. */
export function tagsShown(): string[] {
    const tags = document.querySelector('.datapack-card-tags');
    return tags ? Array.from(tags.children, (tag) => tag.textContent ?? "") : [];
}
