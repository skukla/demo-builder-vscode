/**
 * One block library file, as the entry that writes it into a storefront's commit.
 *
 * A commit entry holds text. Until EDS-91 an image or a font was read as text too, which changed its
 * bytes and broke it. Anything not known to be text now goes over as bytes: a blob made in the
 * storefront's repository first, and named by the entry.
 *
 * @module features/eds/services/libraryFileEntry
 */

import type { GitHubFileOperations } from './github/githubFileOperations';
import type { GitHubTreeInput } from './types';

const TEXT_FILE = /\.(?:js|mjs|css|json|md|html|txt|svg)$/i;

/** Whether a file is written as text, so its sha in the storefront is its sha in the library. */
export const isTextFile = (path: string): boolean => TEXT_FILE.test(path);

/** Copy one file, by its blob sha in the library, into the storefront's repository. */
export async function libraryFileEntry(
    ops: Pick<GitHubFileOperations, 'getBlobContent' | 'getBlobBase64' | 'treeCommits'>,
    from: { owner: string; repo: string },
    to: { destOwner: string; destRepo: string },
    { path, sha }: { path: string; sha: string },
): Promise<GitHubTreeInput> {
    const entry = { path, mode: '100644', type: 'blob' } as const;
    if (isTextFile(path))
        return { ...entry, content: await ops.getBlobContent(from.owner, from.repo, sha) };
    const bytes = await ops.getBlobBase64(from.owner, from.repo, sha);
    return { ...entry, sha: await ops.treeCommits.createBlob(to.destOwner, to.destRepo, bytes) };
}
