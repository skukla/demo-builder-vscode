/**
 * Shared fixtures for the apply_updates suites: an empty selection set and a whole apply
 * result, both typed to the real shapes so a new category fails to compile here once.
 */

import {
    emptyResult,
    type ApplyUpdatesResult,
} from '@/features/updates/services/updateApplyResult';
import type { UpdateSelections } from '@/features/updates/services/updateSelections';

/** Nothing to update in any category. */
export const EMPTY_SELECTIONS: UpdateSelections = {
    forkSync: [],
    template: [],
    boilerplate: [],
    finish: [],
    component: [],
    adobeMcp: [],
    blockLibrary: [],
    blockLibraryInstall: [],
    integration: [],
};

/** A whole apply result, typed to the real one: every category the tool reads is there. */
export function applyResult(overrides: Partial<ApplyUpdatesResult> = {}): ApplyUpdatesResult {
    return {
        forkSync: emptyResult(),
        template: emptyResult(),
        boilerplate: emptyResult(),
        finish: emptyResult(),
        component: emptyResult(),
        adobeMcp: emptyResult(),
        addon: emptyResult(),
        blockLibraryInstall: emptyResult(),
        integration: emptyResult(),
        totalApplied: 0,
        totalFailed: 0,
        ...overrides,
    };
}
