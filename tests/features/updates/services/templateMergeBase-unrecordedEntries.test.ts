/**
 * A template update that deletes the Universal Editor files from a storefront whose block
 * library entries were never recorded (EDS-135), run against real git (the fixture:
 * `templateMergeBase.testUtils.ts`).
 *
 * The measured case: the patch canary storefront `skukla/patch-canary-b2b` differs from
 * Adobe's B2B template at f8eb94d5fd42d164a21e7894e4e47a502564a626 only by Demo Builder
 * Blocks' `catalog-menu`: one component, one model, and `"catalog-menu"` appended to the
 * section filter. Its project (`canaryProject`) records no `installedBlockLibraries`, so on
 * 2026-12-14 the update stopped on "the template deletes component-definition.json, which
 * this storefront changed". The fixtures below are those three files cut down to a few of
 * their real entries (read with `gh api repos/<repo>/contents/<file>` on 2026-12-14); the
 * library's files are `skukla/demo-builder-block-library` main's, verbatim.
 */

// FIRST: the shared fixture owns the jest.mock calls the services under test must see.
import {
    REAL_GIT_TIMEOUT_MS,
    TEMPLATE,
    applyChangeKeepingConflicts,
    buildFixture,
    git,
    gitEnv,
    installedLibrary,
    mergeAnswering,
    originHead,
    recorded,
    write,
    type Fixture,
    type GitStep,
    type LibraryFileAnswer,
} from './templateMergeBase.testUtils';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const DEFINITION = 'component-definition.json';
const FILTERS = 'component-filters.json';
const MODELS = 'component-models.json';
const ALL = [DEFINITION, FILTERS, MODELS];
const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

// The template's entries, as f8eb94d has them.
const TEXT = { title: 'Text', id: 'text', plugins: { da: { name: 'text', rows: 1, columns: 2 } } };
const WISHLIST = {
    title: 'Commerce Wishlist',
    id: 'commerce-wishlist',
    model: 'commerce-wishlist',
    plugins: { da: { type: 'key-value-block' } },
};
const FRAGMENT_MODEL = {
    id: 'fragment',
    fields: [{ component: 'text', name: 'fragment', label: 'Fragment', valueType: 'string' }],
};
const MAIN_FILTER = { id: 'main', components: ['section'] };

// The canary's additions, key order as the canary has them.
const CATALOG_MENU = {
    title: 'Catalog Menu',
    id: 'catalog-menu',
    plugins: {
        da: {
            name: 'catalog-menu',
            rows: 1,
            columns: 1,
            unsafeHTML: '<div class="catalog-menu"><div><div></div></div></div>',
        },
    },
};
const CATALOG_MENU_MODEL = { id: 'catalog-menu', fields: [] };
const HERO = { title: 'Hero', id: 'hero' };

const definition = (blocks: object[]) =>
    json({
        groups: [
            { title: 'Default Content', id: 'default', components: [TEXT] },
            { title: 'Commerce Blocks', id: 'commerce', components: [WISHLIST, ...blocks] },
        ],
    });
const filters = (section: string[]) =>
    json([MAIN_FILTER, { id: 'section', components: ['fragment', 'text', ...section] }]);
const models = (extra: object[]) => json([FRAGMENT_MODEL, ...extra]);

const TEMPLATE_FILES = {
    [DEFINITION]: definition([]),
    [FILTERS]: filters([]),
    [MODELS]: models([]),
};

/** `skukla/demo-builder-block-library` at main, byte for byte (read 2026-12-14). */
const DEMO_BUILDER_BLOCKS: Record<string, string> = {
    [DEFINITION]: `{
  "groups": [
    {
      "title": "Blocks",
      "id": "blocks",
      "components": [
        {
          "title": "Catalog Menu",
          "id": "catalog-menu",
          "plugins": {
            "da": {
              "name": "catalog-menu",
              "rows": 1,
              "columns": 1,
              "unsafeHTML": "<div class=\\"catalog-menu\\"><div><div></div></div></div>"
            }
          }
        }
      ]
    }
  ]
}
`,
    [FILTERS]: '[\n  {\n    "id": "section",\n    "components": ["catalog-menu"]\n  }\n]\n',
    [MODELS]: '[\n  {\n    "id": "catalog-menu",\n    "fields": []\n  }\n]\n',
};

/** GitHub as the catalog fallback reads it: Demo Builder Blocks at its branch; no other library has the files. */
const catalogOnly: LibraryFileAnswer = (owner, repo, file, ref) =>
    owner === 'skukla' && repo === 'demo-builder-block-library' && ref === 'main'
        ? DEMO_BUILDER_BLOCKS[file]
        : undefined;

const STOP_ON_DEFINITION =
    `The template update could not be applied: the template deletes ${DEFINITION}, which ` +
    "this storefront changed. Delete it from the storefront's repository on GitHub (save a copy first " +
    'if you need it) or put it back as the template had it, then update again.';

/** The canary's three files, with `extraBlocks` in the definition after its catalog-menu. */
function canaryFiles(work: string, extraBlocks: object[] = [], menu: object = CATALOG_MENU): void {
    write(work, DEFINITION, definition([menu, ...extraBlocks]));
    write(work, FILTERS, filters(['catalog-menu']));
    write(work, MODELS, models([CATALOG_MENU_MODEL]));
}

describe('when the template deletes Universal Editor files no record explains (EDS-135)', () => {
    let fx: Fixture;

    afterEach(() => {
        if (fx) fs.rmSync(fx.root, { recursive: true, force: true });
    });

    const originHas = (file: string): boolean =>
        spawnSync('git', ['cat-file', '-e', `main:${file}`], {
            cwd: fx.scBare,
            env: gitEnv(fx.home),
        }).status === 0;

    it(
        "deletes all three on the canary's project shape: no installed libraries, entries a catalog library ships",
        async () => {
            fx = buildFixture((work) => canaryFiles(work), TEMPLATE_FILES);

            const { result, read } = await mergeAnswering(fx, undefined, catalogOnly);

            expect(result).toEqual({ success: true, strategy: 'merge', syncedCommit: fx.t2 });
            expect(ALL.filter(originHas)).toStrictEqual([]);
            // The proof came from the catalog library at its branch.
            expect(read).toHaveBeenCalledWith(
                'skukla',
                'demo-builder-block-library',
                DEFINITION,
                'main'
            );
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        "stops, naming only that file, when one extra entry is the SC's own, and pushes nothing",
        async () => {
            fx = buildFixture((work) => canaryFiles(work, [HERO]), TEMPLATE_FILES);
            const before = originHead(fx);

            const { result } = await mergeAnswering(fx, undefined, catalogOnly);

            expect(result.success).toBe(false);
            expect(result.error).toBe(STOP_ON_DEFINITION);
            expect(originHead(fx)).toBe(before);
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        "stops when the SC changed the library's entry, since it is no longer what the library ships",
        async () => {
            fx = buildFixture(
                (work) => canaryFiles(work, [], { ...CATALOG_MENU, title: 'Our Menu' }),
                TEMPLATE_FILES
            );

            const { result } = await mergeAnswering(fx, undefined, catalogOnly);

            expect(result.error).toBe(STOP_ON_DEFINITION);
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        "stops when no library's files can be read, since nothing proves the entries are ours",
        async () => {
            fx = buildFixture((work) => canaryFiles(work), TEMPLATE_FILES);
            const before = originHead(fx);

            const { result } = await mergeAnswering(fx, undefined, () => undefined);

            expect(result.success).toBe(false);
            expect(result.error).toContain(
                `the template deletes ${DEFINITION}, ${FILTERS}, ${MODELS}, which this storefront changed`
            );
            expect(originHead(fx)).toBe(before);
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        'deletes the file when a record explains one entry and a catalog library the other',
        async () => {
            const TABS = { id: 'tabs', title: 'Tabs' };
            fx = buildFixture((work) => canaryFiles(work, [TABS]), TEMPLATE_FILES);
            // An older install from acme/blocks recorded tabs; nothing recorded catalog-menu.
            const acme: Record<string, string> = {
                [DEFINITION]: json({ groups: [{ components: [TABS] }] }),
            };
            const answer: LibraryFileAnswer = (owner, repo, file, ref) =>
                owner === 'acme' ? acme[file] : catalogOnly(owner, repo, file, ref);

            const { result, project, read } = await mergeAnswering(
                fx,
                [installedLibrary(recorded({ definition: ['tabs'] }))],
                answer
            );

            expect(result).toEqual({ success: true, strategy: 'merge', syncedCommit: fx.t2 });
            expect(ALL.filter(originHas)).toStrictEqual([]);
            expect(project.installedBlockLibraries?.[0].addedEntries).toBeUndefined();
            // The recorded library is both a record and a known library: read once, not twice.
            const acmeReads = read.mock.calls.filter(
                ([owner, , file]) => owner === 'acme' && file === DEFINITION
            );
            expect(acmeReads).toHaveLength(1);
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        'reads an installed catalog library at its recorded commit, not its branch',
        async () => {
            fx = buildFixture((work) => canaryFiles(work), TEMPLATE_FILES);
            const installed = {
                ...installedLibrary(recorded({})),
                name: 'Demo Builder Blocks',
                source: { owner: 'skukla', repo: 'demo-builder-block-library', branch: 'main' },
                commitSha: 'def5678',
            };
            const { addedEntries: _none, ...withoutRecord } = installed;
            const atCommit: LibraryFileAnswer = (owner, repo, file, ref) =>
                ref === 'def5678' ? catalogOnly(owner, repo, file, 'main') : undefined;

            const { result, read } = await mergeAnswering(fx, [withoutRecord], atCommit);

            expect(result).toEqual({ success: true, strategy: 'merge', syncedCommit: fx.t2 });
            const libraryRefs = read.mock.calls
                .filter(
                    ([owner, repo]) => owner === 'skukla' && repo === 'demo-builder-block-library'
                )
                .map(([, , , ref]) => ref);
            expect(new Set(libraryRefs)).toEqual(new Set(['def5678']));
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        "reads no library when the only difference is an edit to one of the template's own entries",
        async () => {
            // The SC renamed the template's Text; no entry goes beyond the template's.
            fx = buildFixture(
                (work) => write(work, DEFINITION, definition([]).replace('"Text"', '"Our Text"')),
                TEMPLATE_FILES
            );

            const { result, read } = await mergeAnswering(fx, undefined, catalogOnly);

            expect(result.error).toBe(STOP_ON_DEFINITION);
            expect(read).not.toHaveBeenCalled();
        },
        REAL_GIT_TIMEOUT_MS
    );

    /** The change applied in a local copy of the storefront (Fix with AI), as `pendingClash` applies it. */
    async function applyInLocalCopy(extraBlocks: object[]) {
        fx = buildFixture((work) => canaryFiles(work, extraBlocks), TEMPLATE_FILES);
        const copy = path.join(fx.root, 'local-copy');
        git(fx, fx.root, 'clone', '-q', fx.scBare, copy);
        git(
            fx,
            copy,
            'fetch',
            '-q',
            path.join(fx.root, 'github', TEMPLATE.owner, `${TEMPLATE.repo}.git`),
            'main'
        );
        const step: GitStep = async (command) => {
            const run = spawnSync('/bin/bash', ['-c', command], {
                cwd: copy,
                env: gitEnv(fx.home),
                encoding: 'utf8',
            });
            return { code: run.status ?? 1, stdout: run.stdout, stderr: run.stderr, duration: 0 };
        };
        const outcome = await applyChangeKeepingConflicts(step, {
            base: fx.t1,
            target: fx.t2,
            preserveFiles: ['config.json'],
            patchFile: path.join(fx.root, 'local.patch'),
            authorship: { recorded: async () => [], libraries: async () => [DEMO_BUILDER_BLOCKS] },
        });
        return { outcome, copy };
    }

    it(
        'the local copy (Fix with AI) deletes them the same way',
        async () => {
            const { outcome, copy } = await applyInLocalCopy([]);

            expect(outcome).toEqual({ kind: 'applied' });
            expect(ALL.filter((file) => fs.existsSync(path.join(copy, file)))).toStrictEqual([]);
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        "the local copy stops the same way on the SC's own entry",
        async () => {
            const { outcome, copy } = await applyInLocalCopy([HERO]);

            expect(outcome).toEqual({
                kind: 'failed',
                reason: expect.stringContaining(`deletes ${DEFINITION}`),
                said: expect.stringContaining(`deletes ${DEFINITION}`),
            });
            expect(fs.existsSync(path.join(copy, DEFINITION))).toBe(true);
        },
        REAL_GIT_TIMEOUT_MS
    );
});
