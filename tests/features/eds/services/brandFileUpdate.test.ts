/**
 * planBlockReplacements, a brand's own files (EDS-113): the theme, scripts and data that creation
 * copies beside the blocks (`brandAssetPublisher.ts`), and their links in head.html.
 *
 * The rule is the blocks' rule, so what is read here is what only a brand file has: one the
 * storefront lacks (never came, or the SC took it out), and the links. The files are the real
 * shape of Bodea's: one linked from head.html and one that is not.
 */

import { createHash } from 'crypto';
import {
    BRAND_ASSETS_MARKER_END as END,
    BRAND_ASSETS_MARKER_START as START,
    HEAD_SNIPPET_MESSAGE,
} from '@/features/eds/services/brandAssetPublisher';
import { isStillAsRead, planBlockReplacements } from '@/features/eds/services/blockLibraryReplace';
import { RESET_TO_TEMPLATE_MESSAGE } from '@/features/eds/services/github/githubRepoArchive';
import { createMockLogger } from '../../../helpers/loggerFake';

type Files = Record<string, string>;

const THEME = 'styles/acme.css';
const DATA = 'data/finder.json';
const LINK = `<link rel="stylesheet" href="/${THEME}">`;
const BARE_HEAD = '<meta name="viewport">\n';
const HEAD = `${BARE_HEAD}\n${START}\n${LINK}\n${END}\n`;
const BRAND = {
    files: [
        { from: 'theme/acme.css', to: THEME },
        { from: DATA, to: DATA },
    ],
    headSnippet: LINK,
};
const DEST = { destOwner: 'me', destRepo: 'demo' };

/** The library's commits, newest first: the theme has a past version, the data never changed. */
const HISTORY: Array<[string, Files]> = [
    ['c2', { 'theme/acme.css': 'theme 2', [DATA]: 'data' }],
    ['c1', { 'theme/acme.css': 'theme 1', [DATA]: 'data' }],
];

const sha = (text: string): string =>
    createHash('sha1')
        .update(`blob ${Buffer.byteLength(text)}\0${text}`)
        .digest('hex');
const listing = (files: Files) =>
    Object.entries(files).map(([path, text]) => ({ path, type: 'blob' as const, sha: sha(text) }));

let storefront: Files;
/** The last commit that touched a path in the storefront, by its message. */
let lastTouched: Record<string, string>;

const ops = { listRepoFiles: jest.fn(), getBlobContent: jest.fn(), listCommitsTouching: jest.fn() };

beforeEach(() => {
    jest.clearAllMocks();
    storefront = { 'head.html': HEAD, [THEME]: 'theme 1', [DATA]: 'data' };
    lastTouched = {};
    ops.listRepoFiles.mockImplementation(async (owner: string, _repo: string, ref: string) =>
        listing(
            owner === 'me' ? storefront : (HISTORY.find(([commit]) => commit === ref)?.[1] ?? {})
        )
    );
    ops.getBlobContent.mockImplementation(async (_owner: string, _repo: string, wanted: string) =>
        [storefront, ...HISTORY.map(([, files]) => files)]
            .flatMap((f) => Object.values(f))
            .find((t) => sha(t) === wanted)
    );
    ops.listCommitsTouching.mockImplementation(
        async (owner: string, _repo: string, path: string) => {
            if (owner !== 'me')
                return HISTORY.map(([commit]) => ({ sha: commit, headline: 'feat' }));
            return path in lastTouched ? [{ sha: 'x', headline: lastTouched[path] }] : [];
        }
    );
});

async function plan(brand: Parameters<typeof planBlockReplacements>[0]['brand'] = BRAND) {
    const library = {
        name: 'Acme',
        source: { owner: 'acme', repo: 'brand', branch: 'main' },
        commitSha: 'c2',
        blockIds: [],
    };
    const made = await planBlockReplacements(
        { ...DEST, library, latestCommit: 'c2', patches: [], patchesComplete: true, brand },
        ops,
        createMockLogger()
    );
    if (!made) throw new Error('no plan');
    return made;
}

const write = (path: string, content: string) => ({ path, mode: '100644', type: 'blob', content });

describe('a brand file the storefront has', () => {
    it("gets the new version when it is the library's at any commit, at its path in the storefront", async () => {
        const made = await plan();

        expect(made.files).toEqual([THEME]);
        expect(made.entries).toEqual([write(THEME, 'theme 2')]);
        expect(made.leftFiles).toStrictEqual([]);
        expect(made.readAs).toEqual(new Map([[THEME, sha('theme 1')]]));
    });

    it('stays and is named when the SC edited it', async () => {
        storefront[THEME] = 'theme 1, our blue';

        const made = await plan();

        expect(made.leftFiles).toEqual([{ id: THEME, reason: 'changed' }]);
        expect(made.entries).toStrictEqual([]);
    });

    it('stays and is named when it could not be compared', async () => {
        ops.listCommitsTouching.mockRejectedValue(new Error('rate limit'));
        storefront[THEME] = 'theme 0';

        expect((await plan()).leftFiles).toEqual([{ id: THEME, reason: 'unverified' }]);
    });

    it('is left out without a word when it is current', async () => {
        storefront[THEME] = 'theme 2';
        expect(await plan()).toMatchObject({ files: [], leftFiles: [], entries: [] });
    });
});

describe('a brand file the storefront does not have', () => {
    it('is added when the storefront never had it', async () => {
        delete storefront[DATA];

        const made = await plan({ files: BRAND.files.slice(1) });

        expect(ops.listCommitsTouching).toHaveBeenCalledWith('me', 'demo', DATA, 'main', 1);
        expect(made).toMatchObject({ files: [DATA], entries: [write(DATA, 'data')] });
        expect(made.readAs.size).toBe(0);
    });

    it('stays out and is named when the SC took it out', async () => {
        delete storefront[DATA];
        lastTouched[DATA] = 'we have no finder';

        const made = await plan({ files: BRAND.files.slice(1) });

        expect(made).toMatchObject({
            files: [],
            leftFiles: [{ id: DATA, reason: 'removed' }],
            entries: [],
        });
    });

    it('is added when it was a reset that took it out and failed to put it back', async () => {
        delete storefront[DATA];
        lastTouched[DATA] = RESET_TO_TEMPLATE_MESSAGE;

        expect((await plan({ files: BRAND.files.slice(1) })).files).toEqual([DATA]);
    });

    it('is never written outside the folders creation may write', async () => {
        const to = '.github/workflows/x.yml';
        expect(await plan({ files: [{ from: DATA, to }] })).toMatchObject({
            files: [],
            leftFiles: [],
            entries: [],
        });
    });
});

describe('the links in head.html', () => {
    it('fail the plan when head.html cannot be read: a file added without its link stays without it', async () => {
        storefront = { 'head.html': BARE_HEAD, [DATA]: 'data' };
        const read = ops.getBlobContent.getMockImplementation() as (...args: string[]) => Promise<string>;
        ops.getBlobContent.mockImplementation(async (owner: string, ...rest: string[]) => {
            if (owner === 'me') throw new Error('rate limit');
            return read(owner, ...rest);
        });

        await expect(plan()).rejects.toThrow('rate limit');
    });

    it('come with the file they are for, as creation writes them', async () => {
        storefront = { 'head.html': BARE_HEAD, [DATA]: 'data' };

        const made = await plan();

        expect(made.files).toEqual([THEME, 'head.html']);
        expect(made.entries).toEqual([write(THEME, 'theme 2'), write('head.html', HEAD)]);
        expect(made.readAs).toEqual(new Map([['head.html', sha(BARE_HEAD)]]));
    });

    it("go into the brand's own lines when those are there already", async () => {
        const other = '<link rel="stylesheet" href="/styles/other.css">';
        storefront = {
            'head.html': `${BARE_HEAD}\n${START}\n${other}\n${END}\n<!-- mine -->\n`,
            [DATA]: 'data',
        };

        const made = await plan({ ...BRAND, headSnippet: `${other}\n${LINK}` });

        const head = made.entries.at(-1)?.content ?? '';
        expect(head.split(START)).toHaveLength(2);
        expect(head).toContain(`${other}\n${LINK}\n${END}`);
        expect(head).toContain('<!-- mine -->');
    });

    it('stay out when head.html has more history than was looked through: they may have come', async () => {
        storefront = { 'head.html': BARE_HEAD, [THEME]: 'theme 2', [DATA]: 'data' };
        ops.listCommitsTouching.mockResolvedValue(Array.from({ length: 30 }, () => ({ sha: 'x', headline: 'mine' })));

        expect(await plan()).toMatchObject({ files: [], leftFiles: [{ id: 'head.html', reason: 'changed' }] });
    });

    // Two files with a link each, as Bodea has. The script goes in with the page's nonce (EDS-122).
    const SCRIPT = 'scripts/acme.js';
    const BARE_SCRIPT_LINK = `<script type="module" src="/${SCRIPT}"></script>`;
    const SCRIPT_LINK = BARE_SCRIPT_LINK.replace('<script ', '<script nonce="aem" ');
    const TWO = {
        files: [BRAND.files[0], { from: DATA, to: SCRIPT }],
        headSnippet: `${LINK}\n${SCRIPT_LINK}`,
    };

    it('go in one by one: a file that stays out does not keep another file\'s link out', async () => {
        storefront = { 'head.html': BARE_HEAD };
        lastTouched[THEME] = 'our own theme';
        lastTouched['head.html'] = HEAD_SNIPPET_MESSAGE;

        const made = await plan(TWO);

        expect(made.files).toEqual([SCRIPT, 'head.html']);
        expect(made.leftFiles).toEqual([{ id: THEME, reason: 'removed' }]);
        expect(made.entries.at(-1)).toEqual(
            write('head.html', `${BARE_HEAD}\n${START}\n${SCRIPT_LINK}\n${END}\n`)
        );
    });

    it('keep what the SC put among them', async () => {
        const mine = HEAD.replace(LINK, '<!-- our own theme -->');
        storefront = { 'head.html': mine, [THEME]: 'theme 2' };

        const made = await plan(TWO);

        expect(made.entries.at(-1)?.content).toBe(mine.replace(END, `${SCRIPT_LINK}\n${END}`));
    });

    // EDS-122: a script an earlier version wrote without the nonce never ran.
    it.each([
        ['as the package now ships it, with the nonce', `${LINK}\n${SCRIPT_LINK}`],
        ['in a package that still has none', `${LINK}\n${BARE_SCRIPT_LINK}`],
    ])('give the nonce to a brand script an earlier version wrote without one: snippet %s', async (_what, headSnippet) => {
        const old = `${BARE_HEAD}\n${START}\n${LINK}\n${BARE_SCRIPT_LINK}\n${END}\n<!-- mine -->\n`;
        storefront = { 'head.html': old, [THEME]: 'theme 2', [SCRIPT]: 'data' };

        const made = await plan({ ...TWO, headSnippet });

        expect(made).toMatchObject({ files: ['head.html'], leftFiles: [] });
        expect(made.entries).toEqual([write('head.html', old.replace(BARE_SCRIPT_LINK, SCRIPT_LINK))]);
    });

    it('give the nonce, and still name head.html, when the SC took a brand link out', async () => {
        const old = `${BARE_HEAD}\n${START}\n${BARE_SCRIPT_LINK}\n${END}\n`;
        storefront = { 'head.html': old, [THEME]: 'theme 2', [SCRIPT]: 'data' };
        lastTouched['head.html'] = 'mine';

        const made = await plan(TWO);

        expect(made.leftFiles).toEqual([{ id: 'head.html', reason: 'changed' }]);
        expect(made.entries).toEqual([write('head.html', old.replace(BARE_SCRIPT_LINK, SCRIPT_LINK))]);
    });

    it('leave a script that already has its nonce alone', async () => {
        storefront = {
            'head.html': `${BARE_HEAD}\n${START}\n${LINK}\n${SCRIPT_LINK}\n${END}\n`,
            [THEME]: 'theme 2',
            [SCRIPT]: 'data',
        };

        expect(await plan(TWO)).toMatchObject({ files: [], leftFiles: [] });
    });

    it.each([
        ['creation copied the files and could not write head.html', undefined],
        ['a reset did', RESET_TO_TEMPLATE_MESSAGE],
    ])('all go in when %s', async (_what, headline) => {
        storefront = { 'head.html': BARE_HEAD, [THEME]: 'theme 2', [DATA]: 'data' };
        if (headline) lastTouched['head.html'] = headline;

        const made = await plan();

        expect(made).toMatchObject({ files: ['head.html'], leftFiles: [] });
        expect(made.entries).toEqual([write('head.html', HEAD)]);
    });

    it.each([
        ['took out what creation put in', BARE_HEAD, HEAD_SNIPPET_MESSAGE, true],
        ['took out what an update put in', BARE_HEAD, 'chore: update Acme (1 file)', true],
        ['took a link out of the brand\'s lines', HEAD.replace(LINK, ''), 'x', true],
        ["cut the brand's lines off", `${BARE_HEAD}${START}\n`, 'x', false],
    ])('stay as they are, and are named, when the SC %s', async (_what, head, headline, hasTheme) => {
        lastTouched['head.html'] = headline;
        storefront = {
            'head.html': head,
            [DATA]: 'data',
            ...(hasTheme ? { [THEME]: 'theme 2' } : {}),
        };

        const made = await plan();

        expect(made.leftFiles).toEqual([{ id: 'head.html', reason: 'changed' }]);
        expect(made.entries.map((entry) => entry.path)).not.toContain('head.html');
    });
});

describe('isStillAsRead', () => {
    const stillThere = async (edit: Files): Promise<boolean> => {
        storefront = { 'head.html': BARE_HEAD, [DATA]: 'data' };
        const made = await plan();
        storefront = { ...storefront, ...edit };
        return isStillAsRead(DEST, made, ops, 'head');
    };

    it('is true while the files are as they were, whatever else changed', async () => {
        expect(await stillThere({ 'styles/mine.css': 'new' })).toBe(true);
    });

    it.each([
        ['head.html was edited', { 'head.html': 'mine' }],
        ['the file to add has come in the meantime', { [THEME]: 'mine' }],
    ])('is false when %s', async (_what, edit) => {
        expect(await stillThere(edit as Files)).toBe(false);
    });
});
