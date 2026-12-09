/**
 * One fake of the Updates window's row controls (`RowFixControls`), typed to the real interface so a
 * new control fails to compile here once rather than in every suite that hand-rolled its own.
 */

import type { RowFixControls } from '@/features/projects-dashboard/ui/hooks/useUpdatesModal';

/** Row controls with nothing being fixed or replaced; `overrides` set what a test needs. */
export function rowFixFake(overrides: Partial<RowFixControls> = {}): RowFixControls {
    return {
        fixes: {},
        retry: jest.fn(),
        fixWithAi: jest.fn(),
        checkAgain: jest.fn(),
        replaceLocalChanges: jest.fn(),
        replacing: new Set(),
        ...overrides,
    };
}
