/**
 * planBlockReplacements (EDS-91): which of a library's blocks an update may replace.
 *
 * Replacing is what can destroy an SC's work, so every case reads the plan's own entries: which
 * paths would be written or deleted, and with what text. The library here is a small repository
 * with a history (commit → files), and the fake GitHub answers from it, so a block that matches an
 * older version is recognised by its content and not by what a mock was told to say.
 */

import { createHash } from 'crypto';
import {
    isStillAsRead,
    planBlockReplacements,
    type BlockReplacementFileOps,
} from '@/features/eds/services/blockLibraryReplace';
import type { CodePatch } from '@/features/eds/services/patches/codePatchRegistry';
import { TEASER_IMPORT, TEASER_JS, TEASER_LINK } from '../../../helpers/knownPatchFixtures';
import { createMockLogger } from '../../../helpers/loggerFake';

const sha = (text: string): string =>
    createHash('sha1')
        .update(`blob ${Buffer.byteLength(text)}\0`)
        .update(text)
        .digest('hex');

type Files = Record<string, string>;

const SOURCE = { owner: 'acme', repo: 'blocks', branch: 'main' };
const DEST = { destOwner: 'me', destRepo: 'demo-storefront' };

const HERO_1: Files = { 'blocks/hero/hero.js': 'hero 1', 'blocks/hero/hero.css': '.hero {}' };
const HERO_2: Files = { 'blocks/hero/hero.js': 'hero 2', 'blocks/hero/hero.css': '.hero {}' };
const HERO_3: Files = { 'blocks/hero/hero.js': 'hero 3', 'blocks/hero/parts/card.js': 'card' };
const QUOTE: Files = { 'blocks/quote/quote.js': 'quote' };
const TEMPLATE: Files = { 'scripts/aem.js': 'template' };

/** The library's commits, newest first. */
let history: Array<[commit: string, files: Files]>;
/** What the storefront's main branch holds. */
let storefront: Files;

const ops = {
    listRepoFiles: jest.fn(),
    getBlobContent: jest.fn(),
    listCommitsTouching: jest.fn(),
} satisfies Record<keyof BlockReplacementFileOps, jest.Mock>;

const listing = (files: Files) =>
    Object.entries(files).map(([path, text]) => ({ path, type: 'blob' as const, sha: sha(text) }));

beforeEach(() => {
    jest.clearAllMocks();
    history = [
        ['c3', { ...HERO_3, ...QUOTE }],
        ['c2', { ...HERO_2, ...QUOTE }],
        ['c1', HERO_1],
    ];
    storefront = { ...TEMPLATE, ...HERO_2 };
    ops.listRepoFiles.mockImplementation(async (owner: string, _repo: string, ref: string) =>
        listing(
            owner === DEST.destOwner
                ? storefront
                : (history.find(([commit]) => commit === ref)?.[1] ?? {})
        )
    );
    ops.getBlobContent.mockImplementation(async (_owner: string, _repo: string, wanted: string) => {
        const text = history
            .flatMap(([, files]) => Object.values(files))
            .find((each) => sha(each) === wanted);
        if (text === undefined) throw new Error(`no blob ${wanted}`);
        return text;
    });
    ops.listCommitsTouching.mockImplementation(
        async (_owner: string, _repo: string, path: string, _from: string, limit: number) =>
            history
                .filter(([, files]) =>
                    Object.keys(files).some((file) => file.startsWith(`${path}/`))
                )
                .map(([commit]) => ({ sha: commit, headline: 'feat' }))
                .slice(0, limit)
    );
});

function planFor(recordedCommit: string, blockIds = ['hero'], patches: readonly CodePatch[] = []) {
    const library = { name: 'Acme Blocks', source: SOURCE, commitSha: recordedCommit, blockIds };
    return planBlockReplacements(
        { ...DEST, library, latestCommit: 'c3', patches, patchesComplete: true },
        ops,
        createMockLogger()
    );
}

/** The plan of a library GitHub has. */
async function plan(...args: Parameters<typeof planFor>) {
    const made = await planFor(...args);
    if (!made) throw new Error('no plan');
    return made;
}

describe('planBlockReplacements', () => {
    it('replaces an untouched block with the new version, and deletes the files it dropped', async () => {
        const result = await plan('c2');

        expect(result.replaced).toEqual(['hero']);
        expect(result.left).toStrictEqual([]);
        expect(result.entries).toEqual([
            { path: 'blocks/hero/hero.js', mode: '100644', type: 'blob', content: 'hero 3' },
            { path: 'blocks/hero/parts/card.js', mode: '100644', type: 'blob', content: 'card' },
            { path: 'blocks/hero/hero.css', mode: '100644', type: 'blob', sha: null },
        ]);
        // Read at the commit the update moves to, never at the branch.
        expect(ops.listRepoFiles).toHaveBeenCalledWith('acme', 'blocks', 'c3');
        expect(ops.listRepoFiles).toHaveBeenCalledWith('me', 'demo-storefront', 'main');
        // The record was enough, so no history was read.
        expect(ops.listCommitsTouching).not.toHaveBeenCalled();
    });

    it('replaces an untouched block older than its record: earlier updates moved the record and not the files', async () => {
        storefront = { ...TEMPLATE, ...HERO_1 };

        const result = await plan('c2');

        expect(result.replaced).toEqual(['hero']);
        expect(ops.listCommitsTouching).toHaveBeenCalledWith(
            'acme',
            'blocks',
            'blocks/hero',
            'c3',
            30
        );
    });

    it('replaces it too when the record already says the newest commit', async () => {
        storefront = { ...TEMPLATE, ...HERO_1 };

        expect((await plan('c3')).replaced).toEqual(['hero']);
    });

    it.each<[string, Files]>([
        ['a file was edited', { ...HERO_2, 'blocks/hero/hero.js': 'hero 2, mine' }],
        ['a file was added', { ...HERO_2, 'blocks/hero/notes.md': 'mine' }],
        ['a file was deleted', { 'blocks/hero/hero.js': 'hero 2' }],
        [
            'only its style was edited',
            { ...HERO_2, 'blocks/hero/hero.css': '.hero { color: red }' },
        ],
    ])('leaves a block alone and names it when %s', async (_case, files) => {
        storefront = { ...TEMPLATE, ...files };

        const result = await plan('c2');

        expect(result.left).toEqual([{ id: 'hero', reason: 'changed' }]);
        expect(result.replaced).toStrictEqual([]);
        expect(result.entries).toStrictEqual([]);
    });

    it('leaves a block it could not compare, and says so rather than call it changed', async () => {
        storefront = { ...TEMPLATE, ...HERO_1 };
        ops.listCommitsTouching.mockRejectedValue(new Error('rate limit'));

        const result = await plan('c2');

        expect(result.left).toEqual([{ id: 'hero', reason: 'unverified' }]);
        expect(result.entries).toStrictEqual([]);
    });

    it('does not call a block changed when it has more versions than were looked through', async () => {
        storefront = { ...TEMPLATE, 'blocks/hero/hero.js': 'very old' };
        ops.listCommitsTouching.mockResolvedValue(Array.from({ length: 30 }, () => ({ sha: 'c2', headline: 'feat' })));

        expect((await plan('c2')).left).toEqual([{ id: 'hero', reason: 'unverified' }]);
    });

    it('touches only the blocks the record names, and only those both sides have', async () => {
        // The storefront has its own quote block, hero was deleted, and the library dropped gone.
        storefront = { ...TEMPLATE, ...QUOTE, 'blocks/gone/gone.js': 'gone' };

        const result = await plan('c2', ['hero', 'gone']);

        expect(result).toMatchObject({ replaced: [], left: [], entries: [] });
    });

    it('leaves a block already at the new version without a word', async () => {
        storefront = { ...TEMPLATE, ...HERO_3 };

        expect(await plan('c2')).toMatchObject({ replaced: [], left: [], entries: [] });
    });

    describe("a block Demo Builder's own fixes change after it is copied", () => {
        const PATH = 'blocks/product-teaser/product-teaser.js';
        const PATCHES = [TEASER_LINK, TEASER_IMPORT];
        const OLD = `${TEASER_JS}// 1\n`;
        const NEW = `${TEASER_JS}// 2\n`;
        const patched = (text: string) =>
            text
                .replace(TEASER_IMPORT.precondition, TEASER_IMPORT.replacement)
                .replace(TEASER_LINK.precondition, TEASER_LINK.replacement);

        beforeEach(() => {
            history = [
                ['c3', { [PATH]: NEW }],
                ['c2', { [PATH]: OLD }],
            ];
        });

        it("counts as the library's, and the new version gets the fixes too", async () => {
            storefront = { ...TEMPLATE, [PATH]: patched(OLD) };
            expect(patched(OLD)).not.toBe(OLD);

            const result = await plan('c2', ['product-teaser'], PATCHES);

            expect(result.replaced).toEqual(['product-teaser']);
            expect(result.entries).toEqual([
                { path: PATH, mode: '100644', type: 'blob', content: patched(NEW) },
            ]);
        });

        it('still counts as changed when the SC edited it as well', async () => {
            storefront = { ...TEMPLATE, [PATH]: `${patched(OLD)}// mine` };

            const result = await plan('c2', ['product-teaser'], PATCHES);

            expect(result.left).toEqual([{ id: 'product-teaser', reason: 'changed' }]);
        });
    });

    describe('a block with an image', () => {
        const IMAGE = 'blocks/hero/icon.png';

        it('is replaced without touching an image that has no new version', async () => {
            history = [
                ['c3', { ...HERO_3, [IMAGE]: 'png 1' }],
                ['c2', { ...HERO_2, [IMAGE]: 'png 1' }],
            ];
            storefront = { ...TEMPLATE, ...HERO_2, [IMAGE]: 'png 1' };

            const result = await plan('c2');

            expect(result.replaced).toEqual(['hero']);
            expect(result.entries.map((entry) => entry.path)).not.toContain(IMAGE);
            expect(result.copies).toStrictEqual([]);
        });

        it('is offered again when the only difference is a copy an older install broke', async () => {
            // A byte no text has: reading it as text and writing it back gives other bytes.
            ops.getBlobContent.mockResolvedValue('�');
            history = [['c3', { ...QUOTE, 'blocks/hero/icon.png': 'png 1' }]];
            storefront = { ...TEMPLATE, 'blocks/hero/icon.png': '�' };

            const result = await plan('c3');

            expect(result.replaced).toEqual(['hero']);
            expect(result.entries).toStrictEqual([]);
            expect(result.copies).toEqual([{ path: IMAGE, sha: sha('png 1') }]);
        });

        it('names an image with a new version apart, to be copied as bytes and not as text', async () => {
            history = [
                ['c3', { ...HERO_3, [IMAGE]: 'png 2' }],
                ['c2', { ...HERO_2, [IMAGE]: 'png 1' }],
            ];
            storefront = { ...TEMPLATE, ...HERO_2, [IMAGE]: 'png 1' };

            const result = await plan('c2');

            expect(result.copies).toEqual([{ path: IMAGE, sha: sha('png 2') }]);
            expect(result.entries.map((entry) => entry.path)).not.toContain(IMAGE);
        });
    });

    it('is undefined when GitHub has no library at the new commit', async () => {
        history = [];
        expect(await planFor('c2')).toBeUndefined();
    });

    it('refuses when the storefront cannot be found, rather than read it as empty', async () => {
        storefront = {};
        await expect(plan('c2')).rejects.toThrow(
            'Could not read the storefront repository me/demo-storefront'
        );
    });
});

describe('isStillAsRead', () => {
    it('is true while the replaced blocks are as they were, whatever else changed', async () => {
        const made = await plan('c2');
        storefront = { ...storefront, 'scripts/aem.js': 'edited since' };

        expect(await isStillAsRead(DEST, made, ops, 'head')).toBe(true);
        expect(ops.listRepoFiles).toHaveBeenLastCalledWith('me', 'demo-storefront', 'head');
    });

    it.each<[string, Files]>([
        ['edited', { 'blocks/hero/hero.js': 'mine, just now' }],
        ['given a file', { 'blocks/hero/new.js': 'mine, just now' }],
    ])('is false when a replaced block was %s in the meantime', async (_case, edit) => {
        const made = await plan('c2');
        storefront = { ...storefront, ...edit };

        expect(await isStillAsRead(DEST, made, ops, 'head')).toBe(false);
    });
});
