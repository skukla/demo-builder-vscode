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
 * A brand's own files (`brandAssets`: its theme, scripts and data) are in the same repository as its
 * block library, and are judged by the same rule, each as a folder of one file (EDS-113). The
 * library's `blockIds` says which blocks it copied; a brand file has no such record, so one the
 * storefront lacks is looked up in the storefront's own history: the SC took it out, or it never came.
 *
 * Reads only. The caller commits `entries` and `copies`, and tells the SC about `left`.
 *
 * @module features/eds/services/blockLibraryReplace
 */

import { gitBlobSha, isAsInstalled, pathsOfBlock, type LeftBlock, type LeftBlockReason } from './blockLibraryRemoval';
import {
    BRAND_ASSETS_MARKER_START,
    HEAD_SNIPPET_MESSAGE,
    brandHeadState,
    isAllowedTarget,
    withHeadLinks,
} from './brandAssetPublisher';
import type { GitHubFileOperations } from './github/githubFileOperations';
import { RESET_TO_TEMPLATE_MESSAGE } from './github/githubRepoArchive';
import { isTextFile } from './libraryFileEntry';
import type { CodePatch } from './patches/codePatchRegistry';
import { applyKnownPatches, knownPatchTargets } from './patches/knownPatches';
import type { GitHubTreeInput } from './types';
import { plainLine, plainName, PlainError } from '@/core/utils/plainText';
import type { InstalledBlockLibrary } from '@/types/blockLibraries';
import type { BrandAssetsConfig } from '@/types/demoPackages';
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
    /** The brand's own files, when this library's repository is the brand's. */
    brand?: Pick<BrandAssetsConfig, 'files' | 'headSnippet'>;
}

export interface BlockReplacementPlan {
    /** The blocks whose folder gets the new version. */
    replaced: string[];
    /** The brand's files it replaces or adds, by their path in the storefront. */
    files: string[];
    /** The blocks left as they are, each with why. */
    left: LeftBlock[];
    /** The brand's files left as they are, each with why. */
    leftFiles: LeftBlock[];
    /** What the commit writes as text, and deletes. */
    entries: GitHubTreeInput[];
    /** The library files it copies as bytes, an image or a font: path and the library's blob sha. */
    copies: Array<{ path: string; sha: string }>;
    /** The storefront files it replaces, as they were read: path to blob sha. A file it adds is not here. */
    readAs: Map<string, string>;
}

/** How many of a block's past versions are looked through. One with more counts as not compared. */
const MAX_PAST_VERSIONS = 30;

const HEAD = 'head.html';

/** How the commit of a library's update starts; what it brought follows. */
export const libraryUpdateTitle = (name: string): string => `chore: update ${name} (`;

type Files = Map<string, string>;

/** What an update replaces as a whole: a block's folder, or one of a brand's files. */
interface Unit {
    /** The block's id, or the file's path in the storefront. */
    id: string;
    /** Its files in the storefront, by their path in the LIBRARY, to blob sha. */
    mine: Files;
    /** Its files at a library commit; empty when the library had none. */
    at(commit: string): Promise<Files>;
    /** The library path whose commits changed it. */
    source: string;
    /** Where a library file of it is in the storefront. */
    to(path: string): string;
}

/** The library as this plan reads it: each commit's listing and each file's text once. */
interface LibraryReader {
    /** Every file at a commit, path to blob sha. */
    listing(commit: string): Promise<Files>;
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
        listing,
        async installed(path, sha) {
            const original = await ops.getBlobContent(owner, repo, sha);
            const text = applyKnownPatches(new Map([[path, original]]), patches).files.get(path) ?? original;
            // The second is an image or a font an install before EDS-91 wrote as text (`installedShas`).
            return { text, shas: [sha, gitBlobSha(Buffer.from(original)), gitBlobSha(Buffer.from(text))] };
        },
        isPatched: (path) => patched.has(path),
    };
}

const blockUnit = (id: string, storefront: Files, reader: LibraryReader): Unit => ({
    id,
    mine: pathsOfBlock(storefront, id),
    at: async (commit) => pathsOfBlock(await reader.listing(commit), id),
    source: `blocks/${id}`,
    to: (path) => path,
});

function brandUnit({ from, to }: { from: string; to: string }, storefront: Files, reader: LibraryReader): Unit {
    const only = (sha: string | undefined): Files => new Map(sha === undefined ? [] : [[from, sha]]);
    return {
        id: to,
        mine: only(storefront.get(to)),
        at: async (commit) => only((await reader.listing(commit)).get(from)),
        source: from,
        to: () => to,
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

type Verdict = 'current' | 'replace' | 'changed' | 'unverified' | 'removed';

/** Whether the block or file is still the library's, from its record or from any past version of it. */
async function verdictOf(
    unit: Unit,
    request: BlockReplacementRequest,
    reader: LibraryReader,
    ops: BlockReplacementFileOps,
): Promise<Verdict> {
    const { library, latestCommit } = request;
    const { owner, repo } = library.source;
    const matches = async (commit: string, orBrokenCopy = true): Promise<boolean> =>
        isLibraryVersion(unit.mine, await unit.at(commit), reader, orBrokenCopy);
    if (await matches(latestCommit, false)) return 'current';
    if (await matches(library.commitSha)) return 'replace';
    const past = await ops.listCommitsTouching(owner, repo, unit.source, latestCommit, MAX_PAST_VERSIONS);
    for (const { sha } of past) {
        if (await matches(sha)) return 'replace';
    }
    return past.length < MAX_PAST_VERSIONS && request.patchesComplete ? 'changed' : 'unverified';
}

/**
 * For a brand file the storefront does not have: whether the SC took it out. The last commit that
 * touched it says so. None means it never came, and a reset takes every file out before it puts the
 * brand's back, so a reset's own commit means putting it back failed.
 */
async function missingVerdict(
    path: string,
    { destOwner, destRepo }: BlockReplacementRequest,
    ops: BlockReplacementFileOps,
): Promise<Verdict> {
    const [last] = await ops.listCommitsTouching(destOwner, destRepo, path, 'main', 1);
    return !last || last.headline === RESET_TO_TEMPLATE_MESSAGE ? 'replace' : 'removed';
}

type Writes = Pick<BlockReplacementPlan, 'entries' | 'copies'>;

/** What turns the storefront's copy into the library's new version. */
async function writesFor({ mine, to }: Unit, next: Files, reader: LibraryReader): Promise<Writes> {
    const entries: GitHubTreeInput[] = [];
    const copies: BlockReplacementPlan['copies'] = [];
    for (const [path, sha] of next) {
        if (mine.get(path) === sha && !reader.isPatched(path)) continue;
        if (!isTextFile(path)) {
            copies.push({ path: to(path), sha });
            continue;
        }
        const { text } = await reader.installed(path, sha);
        entries.push({ path: to(path), mode: '100644', type: 'blob', content: text });
    }
    for (const path of mine.keys()) {
        if (!next.has(path)) entries.push({ path: to(path), mode: '100644', type: 'blob', sha: null });
    }
    return { entries, copies };
}

/** What a plan is made with. */
interface Planning {
    request: BlockReplacementRequest;
    storefront: Files;
    reader: LibraryReader;
    ops: BlockReplacementFileOps;
    logger: Logger;
}

const leave = (left: LeftBlock[], id: string, reason: LeftBlockReason): void => void left.push({ id, reason });

/** Judge one block or file, and put what replaces it in the plan. One that can't be judged is left. */
async function planUnit(
    unit: Unit,
    next: Files,
    into: { plan: BlockReplacementPlan; replaced: string[]; left: LeftBlock[] },
    { request, reader, ops, logger }: Planning,
): Promise<void> {
    let verdict: Verdict;
    let writes: Writes | undefined;
    try {
        verdict = unit.mine.size === 0
            ? await missingVerdict(unit.id, request, ops)
            : await verdictOf(unit, request, reader, ops);
        if (verdict === 'replace') writes = await writesFor(unit, next, reader);
    } catch (error) {
        logger.warn(`[Block Collection] ${request.library.name}: could not compare ${unit.id}: ${(error as Error).message}`);
        verdict = 'unverified';
    }
    if (verdict !== 'current' && verdict !== 'replace') leave(into.left, unit.id, verdict);
    if (verdict !== 'replace' || !writes) return;
    into.replaced.push(unit.id);
    into.plan.entries.push(...writes.entries);
    into.plan.copies.push(...writes.copies);
    unit.mine.forEach((sha, path) => into.plan.readAs.set(unit.to(path), sha));
}

/**
 * Whether the brand's links were ever put into this head.html: by creation, a reset or an update, since
 * the last reset. Creation and a reset go on when that write fails. A longer history counts as a yes.
 */
async function hadLinks({ destOwner, destRepo, library }: BlockReplacementRequest, ops: BlockReplacementFileOps): Promise<boolean> {
    const past = await ops.listCommitsTouching(destOwner, destRepo, HEAD, 'main', MAX_PAST_VERSIONS);
    const reset = past.findIndex(({ headline }) => headline === RESET_TO_TEMPLATE_MESSAGE);
    if (reset < 0 && past.length >= MAX_PAST_VERSIONS) return true;
    return past.slice(0, reset < 0 ? undefined : reset).some(
        ({ headline }) => headline === HEAD_SNIPPET_MESSAGE || headline.startsWith(libraryUpdateTitle(library.name)),
    );
}

/**
 * What an update does to head.html: the link of a file it adds goes in, and every link when none ever
 * came. Another one missing for a file the storefront has was taken out by the SC, and stays out.
 * A brand script written without its nonce gets it (EDS-122); a link the SC took out is still named.
 */
async function headVerdict(
    now: string, snippet: string, added: readonly string[], { request, storefront, ops }: Planning,
): Promise<{ verdict: Verdict; content?: string }> {
    const head = brandHeadState(now, snippet);
    const missing = head.missing.filter(({ file }) => storefront.has(file) || added.includes(file));
    const neverCame = missing.length > 0 && !now.includes(BRAND_ASSETS_MARKER_START) && !(await hadLinks(request, ops));
    const lines = missing.filter(({ file }) => neverCame || added.includes(file)).map(({ line }) => line);
    const content = lines.length > 0 ? withHeadLinks(head.content, lines) : head.content;
    const leftOut = missing.length > 0 && lines.length === 0;
    if (content === undefined) return { verdict: 'changed' };
    if (content === now) return { verdict: leftOut ? 'changed' : 'current' };
    return { verdict: leftOut ? 'changed' : 'replace', content };
}

/**
 * The brand's files, and then their links in head.html. A head.html that can't be read fails the
 * plan: a file added without its link would look like a link the SC took out.
 */
async function planBrand(plan: BlockReplacementPlan, planning: Planning): Promise<void> {
    const { request, storefront, reader, ops } = planning;
    const { files, headSnippet } = request.brand ?? { files: [] };
    const into = { plan, replaced: plan.files, left: plan.leftFiles };
    // Creation refuses the same targets.
    for (const file of files.filter(({ to }) => isAllowedTarget(to))) {
        const unit = brandUnit(file, storefront, reader);
        const next = await unit.at(request.latestCommit);
        if (next.size > 0) await planUnit(unit, next, into, planning);
    }

    const headSha = storefront.get(HEAD);
    if (!headSnippet || headSha === undefined) return;
    const added = plan.files.filter((path) => !storefront.has(path));
    const now = await ops.getBlobContent(request.destOwner, request.destRepo, headSha);
    const { verdict, content } = await headVerdict(now, headSnippet, added, planning);
    if (verdict === 'changed') leave(plan.leftFiles, HEAD, verdict);
    if (content === undefined) return;
    plan.files.push(HEAD);
    plan.entries.push({ path: HEAD, mode: '100644', type: 'blob', content });
    plan.readAs.set(HEAD, headSha);
}

/**
 * Work out which of the library's recorded blocks, and of the brand's own files, an update may replace.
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
    const planning: Planning = { request, storefront, reader: readerOf(request, ops), ops, logger };
    const plan: BlockReplacementPlan = {
        replaced: [], files: [], left: [], leftFiles: [], entries: [], copies: [], readAs: new Map(),
    };
    for (const id of library.blockIds) {
        const unit = blockUnit(id, storefront, planning.reader);
        const next = await unit.at(latestCommit);
        if (unit.mine.size === 0 || next.size === 0) continue;
        await planUnit(unit, next, { plan, replaced: plan.replaced, left: plan.left }, planning);
    }
    await planBrand(plan, planning);
    const going = [...plan.replaced, ...plan.files];
    logger.info(
        `[Block Collection] ${library.name}: ${going.length} block(s) and file(s) to replace or add`
            + `${going.length ? ` (${going.join(', ')})` : ''}, ${plan.left.length + plan.leftFiles.length} left as they are`,
    );
    return plan;
}

/**
 * Whether the storefront, at `commit`, still holds exactly what a plan was made from, in the blocks
 * and files it replaces or adds. An edit pushed since would otherwise be written over.
 */
export async function isStillAsRead(
    { destOwner, destRepo }: Pick<BlockReplacementRequest, 'destOwner' | 'destRepo'>,
    plan: Pick<BlockReplacementPlan, 'replaced' | 'files' | 'readAs'>,
    ops: Pick<BlockReplacementFileOps, 'listRepoFiles'>,
    commit: string,
): Promise<boolean> {
    const now: Files = new Map((await ops.listRepoFiles(destOwner, destRepo, commit)).map((f) => [f.path, f.sha]));
    const files = [...now].filter(([path]) => plan.files.includes(path));
    const under = new Map([...plan.replaced.flatMap((id) => [...pathsOfBlock(now, id)]), ...files]);
    return under.size === plan.readAs.size && [...under].every(([path, sha]) => plan.readAs.get(path) === sha);
}
