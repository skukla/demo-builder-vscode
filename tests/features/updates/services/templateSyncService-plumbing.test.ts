/**
 * Syncing a storefront with its upstream template — the plumbing.
 *
 * The sibling `-safety` suite pins the guarantees (preserved files survive, a
 * failed step never pushes, conflicts surface). This one pins what the service
 * actually HANDS its collaborators: the exact git commands and their cwd /
 * timeout / shell options in order for each strategy, the token in the clone
 * URL, the temp-dir cleanup, the metadata guards, and what each result carries.
 */

import { _clearExternalPatchCacheForTests } from '@/features/eds/services/patches/externalPatchFetcher';
import {
    BASE_SHA,
    PATCH_FILE,
    REPO_DIR,
    TEMPLATE_HEAD,
    TEMP_DIR,
    answer,
    applyStops,
    edsProject,
    failOn,
    gitCalls,
    happyGit,
    mockExecute,
    mockGetToken,
    mockMkdir,
    mockMkdtemp,
    mockReadFile,
    mockRm,
    mockWriteFile,
    pushed,
    resetFakes,
    service,
} from './templateSyncService.testUtils';
import { DEFAULT_SHELL } from '@/core/shell/defaultShell';
import { LABEL_SHEET_FILES } from '@/features/updates/services/templateSyncMessages';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';

const opts = (cwd: string, timeout: number) => ({ cwd, timeout, shell: DEFAULT_SHELL });
const TEMPLATE_URL = 'https://github.com/adobe/aem-boilerplate-commerce.git';
const MISSING = 'Missing required metadata: githubRepo, templateOwner, or templateRepo';
const NO_EDS = 'No EDS metadata found in project';
/** The default preserved files: the site config, then every label sheet (EDS-53). */
const DEFAULT_PRESERVED = ['fstab.yaml', 'config.json', ...LABEL_SHEET_FILES];
/** The base..head range and the pathspec that leaves `.github` and the default preserved files out. */
const RANGE_AND_SPEC = `${BASE_SHA} ${TEMPLATE_HEAD} -- . ":(exclude).github" ${DEFAULT_PRESERVED.map((f) => `":(exclude)${f}"`).join(' ')}`;

/** The steps both strategies share once the user repo is on disk. */
const FETCH_STEPS = [
    [`git remote add template "${TEMPLATE_URL}"`, opts(REPO_DIR, TIMEOUTS.QUICK)],
    ['git fetch template main', opts(REPO_DIR, TIMEOUTS.LONG)],
];
/** The merge checks the recorded version is a commit on the template's main. */
const BASE_CHECK_STEPS = [
    [`git cat-file -e "${BASE_SHA}^{commit}"`, opts(REPO_DIR, TIMEOUTS.QUICK)],
    [`git merge-base ${BASE_SHA} template/main`, opts(REPO_DIR, TIMEOUTS.NORMAL)],
];
const RESET_STEPS = [
    ['git rev-parse template/main', opts(REPO_DIR, TIMEOUTS.QUICK)],
    ['git read-tree --reset -u template/main', opts(REPO_DIR, TIMEOUTS.NORMAL)],
    ['git add -A', opts(REPO_DIR, TIMEOUTS.QUICK)],
    ['git status --porcelain', opts(REPO_DIR, TIMEOUTS.QUICK)],
    ['git commit -m "chore: sync with template (reset)"', opts(REPO_DIR, TIMEOUTS.QUICK)],
    ['git push origin main --force', opts(REPO_DIR, TIMEOUTS.LONG)],
];

/** A project whose EDS component exists but carries no metadata. */
function edsWithoutMetadata() {
    return createMockProject({
        componentInstances: {
            'eds-storefront': { id: 'eds-storefront', name: 'EDS', status: 'ready' },
        },
    });
}

/** git answers: a dirty status, everything else as a successful sync. */
function dirtyTree(): void {
    answer(/git status/, 'M x\n');
}

/** git answers: a dirty status, and the commit step failing. */
function commitFails(stderr: string): void {
    mockExecute.mockImplementation(async (cmd: string) => {
        if (/git status/.test(cmd)) return { code: 0, stdout: 'M x\n', stderr: '' };
        if (/git commit/.test(cmd)) return { code: 1, stdout: '', stderr };
        return happyGit(cmd);
    });
}

/**
 * The clone step, read back by PART. The command carries the token inside the URL
 * (the token-colon-x-oauth-basic-at-github form), and that literal — even with a fake
 * token — is a credential-shaped string the public repo's secret scanner flags
 * (GitGuardian, 2026-09-03). Parsing the URL proves the same contract without ever
 * spelling it.
 */
function expectClone(call: unknown[] | undefined, depth: number): void {
    const [cmd, options] = call ?? [];
    const m = String(cmd).match(/^git clone --depth (\d+) --branch main "([^"]+)" repo$/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(depth);
    const url = new URL(m![2]);
    expect(url.username).toBe('gh-token');
    expect(url.password).toBe('x-oauth-basic');
    expect(url.host).toBe('github.com');
    expect(url.pathname).toBe('/skukla/demo-storefront.git');
    expect(options).toEqual(opts(TEMP_DIR, TIMEOUTS.LONG));
}

beforeEach(() => {
    resetFakes();
});

describe('before touching git', () => {
    it.each([
        ['no EDS component at all', createMockProject({ componentInstances: undefined }), NO_EDS],
        ['an EDS component without metadata', edsWithoutMetadata(), NO_EDS],
        ['no githubRepo', edsProject({ githubRepo: undefined }), MISSING],
        ['no templateOwner', edsProject({ templateOwner: undefined }), MISSING],
        ['no templateRepo', edsProject({ templateRepo: undefined }), MISSING],
        [
            'a githubRepo with no slash',
            edsProject({ githubRepo: 'nodash' }),
            'Invalid githubRepo format: nodash',
        ],
        [
            'a githubRepo with an empty name',
            edsProject({ githubRepo: 'skukla/' }),
            'Invalid githubRepo format: skukla/',
        ],
    ])(
        '%s: refuses with the requested strategy and runs nothing',
        async (_label, project, error) => {
            const result = await service().syncWithTemplate(project, { strategy: 'reset' });

            expect(result).toEqual({ success: false, strategy: 'reset', syncedCommit: '', error });
            expect(mockExecute).not.toHaveBeenCalled();
            expect(mockMkdtemp).not.toHaveBeenCalled();
        }
    );

    it.each(['merge', 'reset'] as const)(
        '%s without a GitHub token: refuses before making a temp dir',
        async (strategy) => {
            mockGetToken.mockResolvedValue(null);

            const result = await service().syncWithTemplate(edsProject(), { strategy });

            expect(result).toEqual({
                success: false,
                strategy,
                syncedCommit: '',
                error: 'Not authenticated with GitHub',
                said: 'Not authenticated with GitHub',
            });
            expect(mockMkdtemp).not.toHaveBeenCalled();
            expect(mockExecute).not.toHaveBeenCalled();
        }
    );

    it('backs up the default files, and only those, when no extras are asked for', async () => {
        await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(mockReadFile.mock.calls.map((c) => c[0])).toEqual(
            DEFAULT_PRESERVED.map((file) => `${REPO_DIR}/${file}`),
        );
    });

    // Label text lives in DA.live. A label file in the repository hides the sheet at
    // its path, so a template update must never bring one in or change ours (EDS-53:
    // the B2B template's placeholders/checkout.json hid CitiSignal's checkout sheet).
    it('counts the label sheets among the files a template update leaves alone', () => {
        expect(LABEL_SHEET_FILES).toContain('placeholders/checkout.json');
        expect(LABEL_SHEET_FILES).toContain('placeholders/cart.json');
    });

    it('backs up the extra files after the defaults', async () => {
        await service().syncWithTemplate(edsProject(), {
            strategy: 'reset',
            preserveFiles: ['custom.txt'],
        });

        expect(mockReadFile.mock.calls.map((c) => c[0])).toEqual([
            ...DEFAULT_PRESERVED.map((file) => `${REPO_DIR}/${file}`),
            `${REPO_DIR}/custom.txt`,
        ]);
    });
});

describe('merge strategy — the exact git conversation', () => {
    it('clones 50 deep, checks the recorded version, applies the change 3-way, commits and pushes', async () => {
        dirtyTree();

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expectClone(mockExecute.mock.calls[0], 50);
        expect(mockExecute.mock.calls.slice(1)).toEqual([
            ...FETCH_STEPS,
            ...BASE_CHECK_STEPS,
            ['git rev-parse template/main', opts(REPO_DIR, TIMEOUTS.QUICK)],
            // What the template deletes, checked against the storefront before anything applies.
            [`git diff-tree -r -z --name-only --diff-filter=D ${RANGE_AND_SPEC}`, opts(REPO_DIR, TIMEOUTS.NORMAL)],
            [`git diff-tree -r --name-only ${RANGE_AND_SPEC}`, opts(REPO_DIR, TIMEOUTS.NORMAL)],
            [
                `git diff-tree -r -p --binary --full-index --output="${PATCH_FILE}" ${RANGE_AND_SPEC}`,
                opts(REPO_DIR, TIMEOUTS.NORMAL),
            ],
            [`git apply --3way --index "${PATCH_FILE}"`, opts(REPO_DIR, TIMEOUTS.NORMAL)],
            ['git add -A', opts(REPO_DIR, TIMEOUTS.QUICK)],
            ['git status --porcelain', opts(REPO_DIR, TIMEOUTS.QUICK)],
            ['git commit -m "chore: sync with template"', opts(REPO_DIR, TIMEOUTS.QUICK)],
            ['git push origin main', opts(REPO_DIR, TIMEOUTS.LONG)],
        ]);
        // The TEMPLATE's commit, not the storefront's head: that is what the update
        // checker compares the record against.
        expect(result).toEqual({ success: true, strategy: 'merge', syncedCommit: TEMPLATE_HEAD });
    });

    // Measured 2026-10-20: a repository generated from the B2B template has none of
    // Adobe's CI workflows (the template's cleanup-on-create deletes them; skukla/
    // my-commerce-demo keeps only sync-from-upstream.yml), and Adobe's change from
    // 71a67e0 to the tested 48bed04 edits 14 of them. Applied, every one stops the
    // update on a file the storefront does not have.
    it("leaves the template's .github out of every template change", async () => {
        await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(gitCalls()).toContainEqual(expect.stringMatching(/^git diff-tree -r --name-only \S+ \S+ -- \. ":\(exclude\)\.github" /));
    });

    it('leaves the extra preserved files out of the template change too', async () => {
        await service().syncWithTemplate(edsProject(), { strategy: 'merge', preserveFiles: ['custom.txt'] });

        expect(gitCalls()).toContainEqual(
            expect.stringMatching(/^git diff-tree -r --name-only .* ":\(exclude\)config.json" .* ":\(exclude\)custom.txt"$/),
        );
    });

    it.each([
        ['reading the template head', /rev-parse template/, "Could not read the template's latest commit."],
        ['listing the change', /diff-tree -r --name-only/, "Could not compare the template's versions."],
        ['writing the patch', /--output=/, "Could not prepare the template's change."],
        ['staging', /git add -A/, "Could not stage the template's changes."],
    ])('a failure %s is reported and never pushed', async (_step, pattern, error) => {
        failOn(pattern);

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result).toEqual({ success: false, strategy: 'merge', syncedCommit: '', error, said: error });
        expect(pushed()).toBe(false);
    });

    // git answers 1 for "this file differs"; anything else is git failing, never an edit.
    it('a git error while checking a deleted file is reported as one, and never pushed', async () => {
        mockExecute.mockImplementation(async (cmd: string) => {
            if (/--diff-filter=D /.test(cmd)) return { code: 0, stdout: 'blocks/old/old.js\0', stderr: '' };
            if (/^git ls-files -z$/.test(cmd)) return { code: 0, stdout: 'blocks/old/old.js\0', stderr: '' };
            if (/^git diff --quiet /.test(cmd)) return { code: 128, stdout: '', stderr: 'fatal: bad object' };
            return happyGit(cmd);
        });

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result).toEqual({
            success: false,
            strategy: 'merge',
            syncedCommit: '',
            error: 'Could not compare blocks/old/old.js with the template\'s.',
            said: 'Could not compare blocks/old/old.js with the template\'s.',
        });
        expect(gitCalls()).toContainEqual(`git diff --quiet ${BASE_SHA} -- "blocks/old/old.js"`);
        expect(pushed()).toBe(false);
    });

    it('a template head that reads back empty is a failure, not an empty record', async () => {
        answer(/rev-parse template/, '\n');

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result).toMatchObject({ success: false, error: "Could not read the template's latest commit." });
        expect(pushed()).toBe(false);
    });

    it('does not commit when the working tree is clean — whitespace-only status included', async () => {
        answer(/git status --porcelain/, '\n');

        await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(gitCalls()).not.toContainEqual(expect.stringMatching(/git commit/));
        expect(pushed()).toBe(true);
    });

    it.each([
        [
            "git's first error line",
            "Applied patch to 'x' cleanly.\nerror: A.txt: does not exist in index\n",
            'A.txt: does not exist in index',
        ],
        ['a fatal line', 'fatal: corrupt patch at line 9\n', 'corrupt patch at line 9'],
        ['the first line when none is marked', 'something odd\nmore\n', 'something odd'],
        ['a stand-in when git says nothing', '', 'git gave no reason'],
    ])('an apply that fails without conflicts reports %s and restores nothing', async (_label, stderr, reason) => {
        // Whitespace-only probe output is no conflicts at all.
        applyStops(' \n', stderr);

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result).toEqual({
            success: false,
            strategy: 'merge',
            syncedCommit: '',
            error: `The template update could not be applied: ${reason}.`,
            said: 'The template update could not be applied.',
        });
        expect(gitCalls()).not.toContainEqual(expect.stringMatching(/reset --hard|read-tree/));
        expect(pushed()).toBe(false);
    });

    it('an unmerged-file probe that itself fails is not read as a list of conflicts', async () => {
        applyStops('blocks/hero/hero.js\n', 'error: patch failed', 128);

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result.conflicts).toBeUndefined();
        expect(result.error).toBe('The template update could not be applied: patch failed.');
    });

    it('on conflicts: restores the clone and stops — the restore is the last git command', async () => {
        applyStops('blocks/hero/hero.js\n');

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(mockExecute.mock.calls.slice(-2)).toEqual([
            ['git diff --name-only --diff-filter=U', opts(REPO_DIR, TIMEOUTS.QUICK)],
            ['git reset --hard HEAD', opts(REPO_DIR, TIMEOUTS.QUICK)],
        ]);
        expect(result).toEqual({
            success: false,
            strategy: 'merge',
            syncedCommit: '',
            said: expect.stringMatching(/^The update stopped on 1 file/),
            conflicts: ['blocks/hero/hero.js'],
            clash: {
                source: { owner: 'adobe', repo: 'aem-boilerplate-commerce' },
                base: BASE_SHA,
                target: TEMPLATE_HEAD,
                preserveFiles: expect.arrayContaining(['fstab.yaml', 'config.json']),
            },
            edits: [{ file: 'blocks/hero/hero.js', whose: 'storefront' }],
            error:
                'The update stopped on 1 file that was edited (blocks/hero/hero.js, an edit made in this storefront). '
                + 'Nothing was changed: the storefront on GitHub is as it was.',
        });
        expect(mockRm).toHaveBeenCalledWith(TEMP_DIR, { recursive: true, force: true });
    });

    it('on conflicts, a restore that fails still reports the conflicts and pushes nothing', async () => {
        mockExecute.mockImplementation(async (cmd: string) => {
            if (/^git apply |reset --hard/.test(cmd)) return { code: 1, stdout: '', stderr: 'locked' };
            if (/diff-filter=U/.test(cmd)) return { code: 0, stdout: 'a.js\n', stderr: '' };
            return happyGit(cmd);
        });

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result.conflicts).toEqual(['a.js']);
        expect(pushed()).toBe(false);
    });

    it('a failed commit is reported and never pushed', async () => {
        commitFails('hook rejected');

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'merge' });

        expect(result).toEqual({
            success: false,
            strategy: 'merge',
            syncedCommit: '',
            error: "Could not commit the template's changes.",
            said: "Could not commit the template's changes.",
        });
        expect(pushed()).toBe(false);
    });
});

describe('reset strategy — the exact git conversation', () => {
    it('clones 1 deep, reads the template tree over the checkout, force-pushes, records the template commit', async () => {
        dirtyTree();

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expectClone(mockExecute.mock.calls[0], 1);
        expect(mockExecute.mock.calls.slice(1)).toEqual([...FETCH_STEPS, ...RESET_STEPS]);
        expect(result).toEqual({ success: true, strategy: 'reset', syncedCommit: TEMPLATE_HEAD });
    });

    it('resets a repository with no project, preserving nothing unless asked', async () => {
        dirtyTree();

        const result = await service().resetRepository({
            repoOwner: 'skukla',
            repoName: 'demo-storefront',
            templateOwner: 'adobe',
            templateRepo: 'aem-boilerplate-commerce',
        });

        expectClone(mockExecute.mock.calls[0], 1);
        expect(mockExecute.mock.calls.slice(1)).toEqual([...FETCH_STEPS, ...RESET_STEPS]);
        expect(mockReadFile).not.toHaveBeenCalled();
        expect(result).toEqual({ success: true, strategy: 'reset', syncedCommit: TEMPLATE_HEAD });
    });

    it("rewrites the named branch from the template's named branch, fetched into template/main", async () => {
        dirtyTree();

        const result = await service().resetRepository(
            {
                repoOwner: 'skukla',
                repoName: 'demo-storefront',
                templateOwner: 'robin',
                templateRepo: 'isle5-demo',
                repoBranch: 'trunk',
                templateBranch: 'demo-2026',
            },
            [],
            'chore: start from the demo',
        );

        const calls = gitCalls();
        expect(calls[0]).toMatch(/^git clone --depth 1 --branch trunk "/);
        expect(calls).toContain('git fetch template demo-2026:refs/remotes/template/main');
        expect(calls).toContain('git read-tree --reset -u template/main');
        expect(calls).toContain('git commit -m "chore: start from the demo"');
        expect(calls).toContain('git push origin trunk --force');
        expect(result).toEqual({ success: true, strategy: 'reset', syncedCommit: TEMPLATE_HEAD });
    });

    it('does not commit when the tree already matches the template', async () => {
        answer(/git status --porcelain/, '\n');

        await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(gitCalls()).not.toContainEqual(expect.stringMatching(/git commit/));
        expect(pushed()).toBe(true);
    });

    it.each([
        ['clone', /git clone/, 'Could not clone skukla/demo-storefront from GitHub.'],
        ['fetch', /git fetch/, 'Could not fetch the template adobe/aem-boilerplate-commerce from GitHub.'],
        ['read-tree', /git read-tree/, "Could not read the template's files."],
    ])('a failed %s is reported and never pushed', async (_step, pattern, error) => {
        failOn(pattern);

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(result).toEqual({ success: false, strategy: 'reset', syncedCommit: '', error, said: error });
        expect(pushed()).toBe(false);
    });

    it('a failed commit is reported and never pushed', async () => {
        commitFails('nope');

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(result).toEqual({
            success: false,
            strategy: 'reset',
            syncedCommit: '',
            error: "Could not commit the template's changes.",
            said: "Could not commit the template's changes.",
        });
        expect(pushed()).toBe(false);
    });

    it('a failed push is reported as a failure', async () => {
        failOn(/git push/);

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(result).toEqual({
            success: false,
            strategy: 'reset',
            syncedCommit: '',
            error: 'Could not push the update to GitHub.',
            said: 'Could not push the update to GitHub.',
        });
    });

    it("keeps git's own words out of the result", async () => {
        failOn(/git push/, 'remote: error: GH006: Protected branch update failed');
        const logger = createMockLogger();

        const result = await service(logger).syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(result.error).toBe('Could not push the update to GitHub.');
        // ...and they reach the log instead (PL-124 slice 2d: the door answers with the sentence).
        const logged = logger.error.mock.calls.map(([line]) => String(line));
        expect(logged.some((line) => line.includes('GH006: Protected branch update failed'))).toBe(true);
    });

    it('an unexpected error gets an honest generic rather than its own text', async () => {
        mockExecute.mockImplementation(async (cmd: string) => {
            if (/git push/.test(cmd)) throw new Error('spawn git ENOENT');
            return happyGit(cmd);
        });

        const result = await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(result.error).toBe('The template update could not finish.');
    });
});

describe('temp dir and preserved-file plumbing', () => {
    it.each(['merge', 'reset'] as const)(
        '%s: removes the temp dir recursively after success',
        async (strategy) => {
            await service().syncWithTemplate(edsProject(), { strategy });

            expect(mockRm).toHaveBeenCalledWith(TEMP_DIR, { recursive: true, force: true });
        }
    );

    it.each(['merge', 'reset'] as const)(
        '%s: removes the temp dir after a failed step too',
        async (strategy) => {
            failOn(/git clone/);

            await service().syncWithTemplate(edsProject(), { strategy });

            expect(mockRm).toHaveBeenCalledWith(TEMP_DIR, { recursive: true, force: true });
        }
    );

    it.each(['merge', 'reset'] as const)(
        '%s: a cleanup failure is warned about and does not fail the sync',
        async (strategy) => {
            const logger = createMockLogger();
            mockRm.mockRejectedValue(new Error('EBUSY'));

            const result = await service(logger).syncWithTemplate(edsProject(), { strategy });

            expect(result.success).toBe(true);
            expect(logger.warn).toHaveBeenCalledTimes(1);
        }
    );

    it('a successful cleanup warns about nothing', async () => {
        const logger = createMockLogger();

        await service(logger).syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('restores each backup by creating its directory first', async () => {
        await service().syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(mockMkdir).toHaveBeenCalledWith(REPO_DIR, { recursive: true });
        // Written back as read, bytes and all (no text encoding), so an image in a kept folder survives.
        expect(mockWriteFile).toHaveBeenCalledWith(`${REPO_DIR}/fstab.yaml`, 'MOUNTS');
    });

    it('a file that cannot be restored is warned about and the sync still completes', async () => {
        const logger = createMockLogger();
        mockWriteFile.mockRejectedValue(new Error('EACCES'));

        const result = await service(logger).syncWithTemplate(edsProject(), { strategy: 'reset' });

        expect(result.success).toBe(true);
        // One warning per preserved file it could not write back.
        expect(logger.warn).toHaveBeenCalledTimes(DEFAULT_PRESERVED.length);
    });
});

describe('updateLastSyncedCommit', () => {
    afterEach(() => _clearExternalPatchCacheForTests());

    function thinLayerProject() {
        const project = edsProject();
        const instance = project.componentInstances!['eds-storefront'];
        instance.metadata = {
            ...instance.metadata,
            lkgSource: { owner: 'skukla', repo: 'eds-demo-patches', lkgFile: 'b2b/last-known-good' },
        };
        return project;
    }

    it('records the patches release a thin-layer storefront moved to, as its version', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ tag_name: 'v1.2.0' }),
        });
        const project = thinLayerProject();

        await service().updateLastSyncedCommit(project, 'abc1234567', { saveProject: jest.fn() });

        expect(project.componentInstances!['eds-storefront'].metadata).toMatchObject({
            patchesRelease: 'v1.2.0',
        });
    });

    it('leaves the version alone when the release cannot be read', async () => {
        global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
        const project = thinLayerProject();

        await service().updateLastSyncedCommit(project, 'abc1234567', { saveProject: jest.fn() });

        expect(project.componentInstances!['eds-storefront'].metadata).not.toHaveProperty('patchesRelease');
    });

    it('writes the commit onto the EDS metadata and saves the project', async () => {
        const project = edsProject();
        const saveProject = jest.fn().mockResolvedValue(undefined);

        await service().updateLastSyncedCommit(project, 'abc1234567', { saveProject });

        expect(project.componentInstances!['eds-storefront'].metadata).toMatchObject({
            lastSyncedCommit: 'abc1234567',
        });
        expect(saveProject).toHaveBeenCalledWith(project);
    });

    it.each([
        ['no EDS component', createMockProject({ componentInstances: undefined })],
        ['an EDS component without metadata', edsWithoutMetadata()],
    ])('%s: saves nothing and does not throw', async (_label, project) => {
        const saveProject = jest.fn();

        await expect(
            service().updateLastSyncedCommit(project, 'abc', { saveProject })
        ).resolves.toBeUndefined();

        expect(saveProject).not.toHaveBeenCalled();
    });
});
