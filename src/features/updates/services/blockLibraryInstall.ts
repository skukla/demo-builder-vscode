/**
 * Install a block library an EXISTING storefront has selected but never
 * received (EDS-28).
 *
 * Selecting a library on a project that already exists — `configure_project`,
 * or the settings UI — only records the id in `selectedBlockLibraries`. Until
 * this module, the block files reached the storefront repository at creation or
 * at a full reset and nowhere else, and the update check walked only
 * `installedBlockLibraries`, so the selection was never acted on.
 *
 * Two halves, both UI-free:
 *  - `findUninstalledBlockLibraries` — what is selected and not yet installed.
 *    Pure: it reads the project and the bundled catalog, no network.
 *  - `applyBlockLibraryInstall` — copies the blocks through the SAME installer
 *    updates use (`installBlockLibraryFiles` → `installBlockCollections`) and
 *    writes the record creation would have written (`toInstalledBlockLibrary`).
 *
 * `demoBuilder.blockLibraries.syncBehavior` does not gate an install. That
 * setting decides whether an UPDATE may replace block files the SC may have
 * edited; an install only adds block folders that are not there yet, so there
 * is nothing of the SC's for it to protect.
 */

import { getLatestBranchCommit } from './githubApiClient';
import { installBlockLibraryFiles, type UpdateContext } from './updateCore';
import { COMPONENT_IDS } from '@/core/constants';
import { refOfSource } from '@/core/releases/componentRelease';
import { PlainError, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import {
    getBlockLibraryName,
    getBlockLibrarySource,
    isBlockLibraryAvailableForPackage,
    withAlwaysIncludedBlockLibraries,
} from '@/features/components/services/blockLibraryLoader';
import type { BlockLibraryEntry } from '@/features/eds/services/blockCollectionHelpers';
import { toInstalledBlockLibrary } from '@/features/eds/services/installedBlockLibraryRecord';
import { sameRepo } from '@/features/updates/services/blockLibraryPlan';
import type { Project } from '@/types/base';
import type { LibraryVersionInfo } from '@/types/blockLibraries';

/** One library to install into one project's storefront. */
export interface BlockLibraryInstallTarget {
    project: Project;
    library: BlockLibraryEntry;
}

/** What an install did, in the terms both surfaces report. */
interface BlockLibraryInstallOutcome {
    name: string;
    /** Block folders added to the storefront; empty when every one already existed. */
    blockIds: string[];
}

/** Catalog ids → entries, with the same package filter creation and reset apply. */
function selectedLibraryEntries(project: Project): BlockLibraryEntry[] {
    const packageId = project.selectedPackage ?? '';
    const entries: BlockLibraryEntry[] = [];
    // An always-included library counts as selected, so an existing storefront
    // without it is offered it here (option A, owner 2026-10-15).
    for (const libraryId of withAlwaysIncludedBlockLibraries(project.selectedBlockLibraries, packageId)) {
        if (!isBlockLibraryAvailableForPackage(libraryId, packageId)) continue;
        const source = getBlockLibrarySource(libraryId);
        if (source) entries.push({ source, name: getBlockLibraryName(libraryId) });
    }
    for (const lib of project.customBlockLibraries ?? []) {
        if (lib.source?.owner && lib.source.repo && lib.source.branch) {
            entries.push({ source: lib.source, name: lib.name });
        }
    }
    return entries;
}

/**
 * The libraries this project has selected that its storefront does not have.
 *
 * Empty unless the project has an EDS storefront with a GitHub repository —
 * there is nowhere else to install to. A library is left out when it is already
 * recorded (matched by source repository, or by name), or when its source IS
 * the storefront's own template: those blocks arrived with the template and
 * creation records nothing for them either.
 */
export function findUninstalledBlockLibraries(project: Project): BlockLibraryEntry[] {
    const metadata = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata;
    const githubRepo = metadata?.githubRepo;
    if (typeof githubRepo !== 'string' || !githubRepo.includes('/')) return [];

    const template = {
        owner: typeof metadata?.templateOwner === 'string' ? metadata.templateOwner : undefined,
        repo: typeof metadata?.templateRepo === 'string' ? metadata.templateRepo : undefined,
    };
    const installed = project.installedBlockLibraries ?? [];

    return selectedLibraryEntries(project).filter((entry) => {
        if (sameRepo(entry.source, template)) return false;
        return !installed.some(
            (lib) => lib.name === entry.name || (lib.source && sameRepo(entry.source, lib.source)),
        );
    });
}

/** The line both surfaces show for a pending install: "Demo Builder Blocks: install". */
export function describePendingInstall(library: BlockLibraryEntry): string {
    return `${library.name}: install`;
}

/**
 * The line shown after an install ran: one short sentence. Which blocks it added go to
 * the log, not the notification.
 *
 * @param outcome - what the install did
 * @param projectName - the project's DISPLAY name, where the line may be one of several
 *   projects' (Check for Updates); omitted where the screen already names the project
 *   (Configure's progress modal), for the short form
 * @returns the sentence
 */
export function describeInstallOutcome(outcome: BlockLibraryInstallOutcome, projectName?: string): PlainText {
    const count = outcome.blockIds.length;
    const name = plainName(outcome.name);
    const blocks = count === 1 ? plainLine`${count} block` : plainLine`${count} blocks`;
    if (!projectName) {
        return count === 0 ? plainLine`${name} was already there.` : plainLine`Added ${name} (${blocks}).`;
    }
    const project = plainName(projectName);
    if (count === 0) {
        return plainLine`${name} is already in ${project}.`;
    }
    return plainLine`Added ${blocks} from ${name} to ${project}.`;
}

/**
 * Install one selected library into the project's storefront repository and
 * record it in `installedBlockLibraries`.
 *
 * This WRITES to the SC's GitHub repository (one commit on `main`), so it runs
 * only from an explicit apply — a row left ticked in the Updates modal, or
 * `apply_updates` with `confirm:true`.
 *
 * When every block already exists in the storefront the installer writes
 * nothing and reports no version. The library is still recorded, with no block
 * ids, at the source's current commit: it is selected and there is nothing left
 * to add, and without a record the check would offer the same install forever.
 */
export async function applyBlockLibraryInstall(
    item: BlockLibraryInstallTarget,
    ctx: UpdateContext,
): Promise<BlockLibraryInstallOutcome> {
    const { project, library } = item;
    const result = await installBlockLibraryFiles(item, ctx);

    const version = result.libraryVersions?.[0] ?? (await versionWithNoBlocks(library, ctx));
    const record = toInstalledBlockLibrary(version);

    const previous = project.installedBlockLibraries;
    project.installedBlockLibraries = [...(previous ?? []), record];
    try {
        await ctx.stateManager.saveProject(project);
    } catch (error) {
        // The files are in the repository; only the record failed. Restore the
        // in-memory list so a retry re-runs (the installer skips what exists).
        project.installedBlockLibraries = previous;
        throw error;
    }

    ctx.logger.info(
        `[Updates] ${describeInstallOutcome(record, project.name)}` +
            (record.blockIds.length ? ` (${record.blockIds.join(', ')})` : ''),
    );
    return { name: record.name, blockIds: record.blockIds };
}

async function versionWithNoBlocks(
    library: BlockLibraryEntry,
    ctx: UpdateContext,
): Promise<LibraryVersionInfo> {
    const { owner, repo } = library.source;
    const { ref, version } = await refOfSource(library.source, ctx.logger);
    const commitSha = await getLatestBranchCommit(ctx.secrets, owner, repo, ref);
    if (!commitSha) {
        throw new PlainError(plainLine`Could not read the latest commit of ${plainName(`${owner}/${repo}`)}`);
    }
    return { name: library.name, source: library.source, commitSha, blockIds: [], ...(version ? { version } : {}) };
}

/**
 * Put the blocks the installs added in each project's DA.live block list, once per project, through
 * the boundary's refresher (EDS-116). Without a refresher the list waits for Refresh Blocks.
 *
 * @param added - the block ids each project's installs added
 * @param ctx - carries the refresher
 * @param into - the category result; a project whose list was not refreshed gets a `leftOut`
 * line led by its name
 */
export async function refreshBlockListsAfterInstalls(
    added: Map<Project, string[]>,
    ctx: UpdateContext,
    into: { leftOut?: PlainText[] },
): Promise<void> {
    for (const [project, blockIds] of added) {
        const notListed = blockIds.length > 0 ? await ctx.refreshBlockList?.(project, blockIds) : undefined;
        if (notListed) (into.leftOut ??= []).push(plainLine`${plainName(getProjectDisplayName(project))}: ${notListed}`);
    }
}
