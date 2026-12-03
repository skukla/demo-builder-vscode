/**
 * Which of a library's blocks an update may replace in a storefront (EDS-91), and with what.
 *
 * An update used to copy only blocks the storefront did not have, and still recorded the new
 * version, so a fixed block never reached a storefront that had the old one.
 *
 * An SC edits the blocks a library installs, so a block is replaced only with positive proof it is
 * still the library's (the rule `blockLibraryRemoval.ts` removes by, and the same comparison): its
 * folder holds exactly the files the library had at SOME commit, each with the same git blob sha.
 * The recorded commit is looked at first. It is not enough: every update before this one moved the
 * record on without replacing anything, so an untouched block can be older than its record. So the
 * commits that changed the block are looked through too, newest first. A block that matches none of
 * them is the SC's and stays, and so does one that could not be compared.
 *
 * Demo Builder's own code patches change some blocks after they are copied (the product teaser's).
 * A library file with them applied counts as the library's, and a new version gets them in the same
 * commit.
 *
 * Reads only. The caller commits `entries` and `copies`, and tells the SC about `left`.
 *
 * @module features/eds/services/blockLibraryReplace
 */

import { gitBlobSha, isAsInstalled, pathsOfBlock, type LeftBlock } from './blockLibraryRemoval';
import type { GitHubFileOperations } from './github/githubFileOperations';
import { isTextFile } from './libraryFileEntry';
import type { CodePatch } from './patches/codePatchRegistry';
import { applyKnownPatches, knownPatchTargets } from './patches/knownPatches';
import type { GitHubTreeInput } from './types';
import { plainLine, plainName, PlainError } from '@/core/utils/plainText';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { Logger } from '@/types/logger';

/** The GitHub reads a plan makes. */
export type BlockReplacementFileOps = Pick<
    GitHubFileOperations,
    'listRepoFiles' | 'getBlobContent' | 'listCommitsTouching'
>;

export interface BlockReplacementRequest {
    destOwner: string;
    destRepo: string;
    library: Pick<InstalledBlockLibrary, 'name' | 'source' | 'commitSha' | 'blockIds'>;
    /** The library commit the update moves to. */
    latestCommit: string;
    /** Demo Builder's live code patches (`readShippedPatches`). */
    patches: readonly CodePatch[];
    /**
     * Whether every patch list could be read. When one could not, a block that matches nothing may
     * only be carrying a patch from it, so it is not called the SC's.
     */
    patchesComplete: boolean;
}

export interface BlockReplacementPlan {
    /** The blocks whose folder gets the new version. */
    replaced: string[];
    /** The blocks left as they are, each with why. */
    left: LeftBlock[];
    /** What the commit writes as text, and deletes. */
    entries: GitHubTreeInput[];
    /** The library files it copies as bytes, an image or a font: path and the library's blob sha. */
    copies: Array<{ path: string; sha: string }>;
    /** The storefront files under the replaced blocks, as they were read: path to blob sha. */
    readAs: Map<string, string>;
}

/** How many of a block's past versions are looked through. One with more counts as not compared. */
const MAX_PAST_VERSIONS = 30;

type Files = Map<string, string>;

/** The library as this plan reads it: each commit's listing and each file's text once. */
interface LibraryReader {
    /** A block's files at a commit, path to blob sha; empty when the library had none. */
    blockAt(commit: string, blockId: string): Promise<Files>;
    /** A library file's text with Demo Builder's patches applied, and the shas it can be installed under. */
    installed(path: string, sha: string): Promise<{ text: string; shas: string[] }>;
    /** Whether one of Demo Builder's patches is for this file. */
    isPatched(path: string): boolean;
}

function readerOf({ library, patches }: BlockReplacementRequest, ops: BlockReplacementFileOps): LibraryReader {
    const { owner, repo } = library.source;
    const patched = new Set(knownPatchTargets(patches));
    const listings = new Map<string, Promise<Files>>();
    const listing = (commit: string): Promise<Files> => {
        const known = listings.get(commit)
            ?? ops.listRepoFiles(owner, repo, commit).then((files) => new Map(files.map((f) => [f.path, f.sha])));
        listings.set(commit, known);
        return known;
    };
    return {
        blockAt: async (commit, blockId) => pathsOfBlock(await listing(commit), blockId),
        async installed(path, sha) {
            const original = await ops.getBlobContent(owner, repo, sha);
            const text = applyKnownPatches(new Map([[path, original]]), patches).files.get(path) ?? original;
            // The second is an image or a font an install before EDS-91 wrote as text (`installedShas`).
            return { text, shas: [sha, gitBlobSha(Buffer.from(original)), gitBlobSha(Buffer.from(text))] };
        },
        isPatched: (path) => patched.has(path),
    };
}

/**
 * Whether the storefront's folder is the library's, byte for byte.
 *
 * @param orBrokenCopy - also count an image or a font that an install before EDS-91 wrote as text
 */
async function isLibraryVersion(
    storefront: Files,
    library: Files,
    reader: LibraryReader,
    orBrokenCopy: boolean,
): Promise<boolean> {
    if (storefront.size !== library.size) return false;
    const accepted = new Map<string, readonly string[]>();
    for (const [path, sha] of library) {
        const canDiffer = reader.isPatched(path) || (orBrokenCopy && !isTextFile(path));
        const readIt = canDiffer && storefront.get(path) !== sha;
        accepted.set(path, readIt ? (await reader.installed(path, sha)).shas : [sha]);
    }
    return isAsInstalled(storefront, accepted);
}

type Verdict = 'current' | 'replace' | 'changed' | 'unverified';

/** Whether the block is still the library's, from its record or from any past version of it. */
async function verdictOf(
    blockId: string,
    storefront: Files,
    request: BlockReplacementRequest,
    reader: LibraryReader,
    ops: BlockReplacementFileOps,
): Promise<Verdict> {
    const { library, latestCommit } = request;
    const { owner, repo } = library.source;
    const matches = async (commit: string, orBrokenCopy = true): Promise<boolean> =>
        isLibraryVersion(storefront, await reader.blockAt(commit, blockId), reader, orBrokenCopy);
    if (await matches(latestCommit, false)) return 'current';
    if (await matches(library.commitSha)) return 'replace';
    const past = await ops.listCommitsTouching(owner, repo, `blocks/${blockId}`, latestCommit, MAX_PAST_VERSIONS);
    for (const commit of past) {
        if (await matches(commit)) return 'replace';
    }
    return past.length < MAX_PAST_VERSIONS && request.patchesComplete ? 'changed' : 'unverified';
}

/** What turns the storefront's folder into the library's new version. */
async function writesFor(
    storefront: Files,
    next: Files,
    reader: LibraryReader,
): Promise<Pick<BlockReplacementPlan, 'entries' | 'copies'>> {
    const entries: GitHubTreeInput[] = [];
    const copies: BlockReplacementPlan['copies'] = [];
    for (const [path, sha] of next) {
        if (storefront.get(path) === sha && !reader.isPatched(path)) continue;
        if (!isTextFile(path)) {
            copies.push({ path, sha });
            continue;
        }
        const { text } = await reader.installed(path, sha);
        entries.push({ path, mode: '100644', type: 'blob', content: text });
    }
    for (const path of storefront.keys()) {
        if (!next.has(path)) entries.push({ path, mode: '100644', type: 'blob', sha: null });
    }
    return { entries, copies };
}

/**
 * Work out which of the library's recorded blocks an update may replace.
 *
 * Left out without a word: a block whose folder the SC deleted (the installer names it), one the
 * library no longer has (it stays), and one already at the new version.
 *
 * @returns the plan, or undefined when GitHub has no library at the new commit
 * @throws PlainError when the storefront cannot be found: reading it as empty would plan nothing
 */
export async function planBlockReplacements(
    request: BlockReplacementRequest,
    ops: BlockReplacementFileOps,
    logger: Logger,
): Promise<BlockReplacementPlan | undefined> {
    const { destOwner, destRepo, library, latestCommit } = request;
    const { owner, repo } = library.source;
    const [inStorefront, inLibrary] = await Promise.all([
        ops.listRepoFiles(destOwner, destRepo, 'main'),
        ops.listRepoFiles(owner, repo, latestCommit),
    ]);
    // The lister answers an empty list for a repository or commit it cannot find.
    if (inLibrary.length === 0) return undefined;
    if (inStorefront.length === 0) {
        throw new PlainError(
            plainLine`Could not read the storefront repository ${plainName(`${destOwner}/${destRepo}`)}`,
        );
    }

    const storefront: Files = new Map(inStorefront.map((f) => [f.path, f.sha]));
    const reader = readerOf(request, ops);
    const plan: BlockReplacementPlan = { replaced: [], left: [], entries: [], copies: [], readAs: new Map() };
    for (const id of library.blockIds) {
        const mine = pathsOfBlock(storefront, id);
        const next = await reader.blockAt(latestCommit, id);
        if (mine.size === 0 || next.size === 0) continue;
        let verdict: Verdict;
        let writes: Awaited<ReturnType<typeof writesFor>> | undefined;
        try {
            verdict = await verdictOf(id, mine, request, reader, ops);
            if (verdict === 'replace') writes = await writesFor(mine, next, reader);
        } catch (error) {
            logger.warn(`[Block Collection] ${library.name}: could not compare ${id}: ${(error as Error).message}`);
            verdict = 'unverified';
        }
        if (verdict === 'changed' || verdict === 'unverified') plan.left.push({ id, reason: verdict });
        if (verdict !== 'replace' || !writes) continue;
        plan.replaced.push(id);
        plan.entries.push(...writes.entries);
        plan.copies.push(...writes.copies);
        mine.forEach((sha, path) => plan.readAs.set(path, sha));
    }
    logger.info(
        `[Block Collection] ${library.name}: ${plan.replaced.length} block(s) to replace`
            + `${plan.replaced.length ? ` (${plan.replaced.join(', ')})` : ''}, ${plan.left.length} left as they are`,
    );
    return plan;
}

/**
 * Whether the storefront, at `commit`, still holds exactly what a plan was made from, under the
 * blocks it replaces. An edit pushed since would otherwise be written over.
 */
export async function isStillAsRead(
    { destOwner, destRepo }: Pick<BlockReplacementRequest, 'destOwner' | 'destRepo'>,
    plan: Pick<BlockReplacementPlan, 'replaced' | 'readAs'>,
    ops: Pick<BlockReplacementFileOps, 'listRepoFiles'>,
    commit: string,
): Promise<boolean> {
    const now: Files = new Map((await ops.listRepoFiles(destOwner, destRepo, commit)).map((f) => [f.path, f.sha]));
    const under = new Map(plan.replaced.flatMap((id) => [...pathsOfBlock(now, id)]));
    return under.size === plan.readAs.size && [...under].every(([path, sha]) => plan.readAs.get(path) === sha);
}
