/**
 * The block library rules `apply_updates` adds around Configure's own work.
 *
 * EDS-118: `configure_project` records an unticked library, and until now nothing on the
 * agent surface took its blocks out; only Configure's Save reached the removal. The tool
 * now calls that same door, `runPendingBlockLibraryWork`, held to the removals, and this
 * module keeps an update of a removed library from putting its blocks back.
 *
 * EDS-116: a library the project records but its demo package cannot take is skipped by
 * the installer without a word, so the check said "up to date". This module names them.
 *
 * @module features/ai/server/applyUpdatesBlockLibraries
 */

import {
    getBlockLibraryName,
    isBlockLibraryAvailableForPackage,
} from '@/features/components/services/blockLibraryLoader';
import { sameRepo } from '@/features/updates/services/blockLibraryPlan';
import type { UpdateSelections } from '@/features/updates/services/updateSelections';
import type { Project } from '@/types/base';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';

/**
 * The selections without block library updates for a library just removed: its blocks
 * are gone, and updating them would put them back.
 */
export function withoutRemovedLibraries(
    selections: UpdateSelections,
    removed: InstalledBlockLibrary[],
): UpdateSelections {
    if (removed.length === 0) return selections;
    const gone = (library: InstalledBlockLibrary): boolean =>
        removed.some((one) => sameRepo(one.source, library.source));
    return {
        ...selections,
        blockLibrary: selections.blockLibrary.filter((item) => !gone(item.library)),
    };
}

/**
 * The recorded libraries the installer will never install for this project: unknown ids,
 * or ones another demo package owns. The same test the installer skips them by
 * (`isBlockLibraryAvailableForPackage`), so a library native to the project's own package
 * is not named.
 *
 * @returns each one as "Name (id)"
 */
export function librariesItCannotTake(project: Project): string[] {
    const packageId = project.selectedPackage ?? '';
    return (project.selectedBlockLibraries ?? [])
        .filter((id) => !isBlockLibraryAvailableForPackage(id, packageId))
        .map((id) => `${getBlockLibraryName(id)} (${id})`);
}
