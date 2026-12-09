/**
 * refreshLocalStorefront — the local storefront copy follows GitHub and loses nothing
 * (EDS-57 step 1), run against real git.
 *
 * WHY REAL GIT. The rules are about what git refuses: a fast-forward over a dirty file, a
 * merge onto local commits. A scripted git answers whatever it is told and cannot see
 * either. "GitHub" here is a local bare repository; the copy is a clone of it.
 *
 * SAFETY. Every git process runs with every `GIT_*` variable removed and HOME in the temp
 * root (the pre-push gate runs jest with GIT_DIR set; see templateMergeBase.test.ts).
 */

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import {
    checkLocalStorefront,
    refreshLocalStorefront,
    refreshLocalStorefronts,
    replaceLocalChanges,
} from '@/features/updates/services/localStorefrontRefresh';
import { checkProjectLocalCopy, replaceProjectLocalChanges } from '@/features/updates/services/localCopyReplace';
import type { GitStep } from '@/features/updates/services/templateMergeBase';
import type { UpdateContext } from '@/features/updates/services/updateCore';
import type { Project } from '@/types/base';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockSecretStorage } from '../../../helpers/secretStorageFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import { gitEnv, realGitExecutor, runGit } from '../../../helpers/realGit';

// The SC's GitHub token; the token service is the one thing faked on the wrapper's path.
const mockGetToken = jest.fn();
jest.mock('@/features/eds/handlers/edsServiceCache', () => ({
    getGitHubServices: () => ({ tokenService: { getToken: () => mockGetToken() } }),
}));

const REAL_GIT_TIMEOUT_MS = 60_000;
const SC_REPO = 'skukla/demo-storefront';

interface Fixture {
    root: string;
    home: string;
    bare: string;
    /** A second clone standing in for GitHub-side commits (the API, a colleague). */
    upstream: string;
    /** The project's local copy. */
    local: string;
}

let fx: Fixture;

function git(cwd: string, ...args: string[]): string {
    return runGit(fx.home, cwd, ...args);
}

function write(dir: string, file: string, content: string): void {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
}

/** Commit on "GitHub" (through the upstream clone) and push. */
function commitOnGitHub(files: Record<string, string>, message: string): string {
    for (const [file, content] of Object.entries(files)) write(fx.upstream, file, content);
    git(fx.upstream, 'add', '-A');
    git(fx.upstream, 'commit', '-q', '-m', message);
    git(fx.upstream, 'push', '-q', 'origin', 'main');
    return git(fx.upstream, 'rev-parse', 'HEAD');
}

/** The production GitStep shape, running real git (only git) in the local copy. */
const runInLocal: GitStep = async (command) => {
    if (!command.startsWith('git ')) throw new Error(`not a git command: ${command}`);
    const started = Date.now();
    const r = spawnSync('/bin/bash', ['-c', command], { cwd: fx.local, env: gitEnv(fx.home), encoding: 'utf8' });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr, duration: Date.now() - started };
};

const request = () => ({
    storefrontPath: fx.local,
    remoteUrl: pathToFileURL(fx.bare).href,
    branch: 'main',
});

beforeEach(() => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'local-refresh-')));
    const home = path.join(root, 'home');
    fs.mkdirSync(home);
    fx = { root, home, bare: path.join(root, 'github', `${SC_REPO}.git`), upstream: path.join(root, 'upstream'), local: path.join(root, 'local') };
    fs.mkdirSync(fx.bare, { recursive: true });
    git(fx.bare, 'init', '-q', '--bare', '-b', 'main');
    git(root, 'clone', '-q', fx.bare, 'upstream');
    commitOnGitHub({ 'config.json': '{"v":1}\n', 'blocks/header/header.js': 'header 1\n' }, 'Initial commit');
    git(root, 'clone', '-q', fx.bare, 'local');
});

afterEach(() => {
    fs.rmSync(fx.root, { recursive: true, force: true });
});

describe('refreshLocalStorefront', () => {
    it('fast-forwards a clean copy that is behind GitHub', async () => {
        const from = git(fx.local, 'rev-parse', 'HEAD');
        const to = commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toEqual({ kind: 'refreshed', from, to });

        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(to);
        expect(fs.readFileSync(path.join(fx.local, 'scripts/scripts.js'), 'utf8')).toBe('vendored\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('says current when the copy already matches GitHub', async () => {
        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toEqual({ kind: 'current' });
    }, REAL_GIT_TIMEOUT_MS);

    it("drops a local change GitHub already holds (Tailspin's config.json), then fast-forwards", async () => {
        const to = commitOnGitHub({ 'config.json': '{"v":2}\n' }, 'chore: sync config.json');
        // The extension wrote the same config locally and through GitHub.
        write(fx.local, 'config.json', '{"v":2}\n');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toMatchObject({ kind: 'refreshed', to });

        expect(git(fx.local, 'status', '--porcelain')).toBe('');
    }, REAL_GIT_TIMEOUT_MS);

    it('drops an untracked file GitHub already holds, so the fast-forward can write it', async () => {
        const to = commitOnGitHub({ 'head.html': '<meta>\n' }, 'chore: add head.html');
        write(fx.local, 'head.html', '<meta>\n');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toMatchObject({ kind: 'refreshed', to });
    }, REAL_GIT_TIMEOUT_MS);

    it('leaves the copy as it is when it holds a change GitHub does not have', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const head = git(fx.local, 'rev-parse', 'HEAD');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toEqual({
            kind: 'left',
            reason: 'it has a local change GitHub does not have (blocks/header/header.js)',
            // The SC's row names no file (owner, 2026-10-24); the log and the agent keep it.
            plain: 'it has a local change GitHub does not have',
            // What Replace Changed Files would replace, after the SC's yes (EDS-130).
            files: ['blocks/header/header.js'],
        });

        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(head);
        expect(fs.readFileSync(path.join(fx.local, 'blocks/header/header.js'), 'utf8')).toBe('an edit only here\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('drops nothing when any one change is not on GitHub, even if another is', async () => {
        commitOnGitHub({ 'config.json': '{"v":2}\n' }, 'chore: sync config.json');
        write(fx.local, 'config.json', '{"v":2}\n');
        write(fx.local, 'blocks/header/header.js', 'only here\n');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toMatchObject({ kind: 'left' });

        expect(fs.readFileSync(path.join(fx.local, 'config.json'), 'utf8')).toBe('{"v":2}\n');
        expect(fs.readFileSync(path.join(fx.local, 'blocks/header/header.js'), 'utf8')).toBe('only here\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('names every changed file GitHub does not have, not just the first', async () => {
        commitOnGitHub({ 'head.html': '<meta github>\n' }, 'chore: add head.html');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');
        write(fx.local, 'head.html', '<meta local>\n');

        const outcome = await refreshLocalStorefront(runInLocal, request());

        expect(outcome).toMatchObject({ kind: 'left', files: ['blocks/header/header.js', 'head.html'] });
    }, REAL_GIT_TIMEOUT_MS);

    it('keeps a new file GitHub does not have, and refreshes around it', async () => {
        const to = commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        // A file only on this computer: the fast-forward cannot touch it, so it blocks nothing.
        write(fx.local, 'notes.txt', 'only here\n');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toMatchObject({ kind: 'refreshed', to });

        expect(fs.readFileSync(path.join(fx.local, 'notes.txt'), 'utf8')).toBe('only here\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('leaves the copy as it is when it has commits GitHub does not have', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        write(fx.local, 'blocks/header/header.js', 'committed only here\n');
        git(fx.local, 'commit', '-q', '-am', 'a local commit');
        const head = git(fx.local, 'rev-parse', 'HEAD');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toEqual({
            kind: 'left',
            reason: 'it has commits GitHub does not have',
            plain: 'it has commits GitHub does not have',
        });

        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(head);
    }, REAL_GIT_TIMEOUT_MS);

    it('leaves a copy on another branch alone', async () => {
        git(fx.local, 'checkout', '-q', '-b', 'experiment');

        await expect(refreshLocalStorefront(runInLocal, request())).resolves.toEqual({
            kind: 'left',
            reason: 'it is on experiment, not main',
            plain: 'it is on experiment, not main',
        });
    }, REAL_GIT_TIMEOUT_MS);

    it('answers the outcome of a refresh it does not run, when the check finds a change', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const head = git(fx.local, 'rev-parse', 'HEAD');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');

        await expect(checkLocalStorefront(runInLocal, request())).resolves.toMatchObject({
            kind: 'left',
            files: ['blocks/header/header.js'],
        });

        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(head);
        expect(fs.readFileSync(path.join(fx.local, 'blocks/header/header.js'), 'utf8')).toBe('an edit only here\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('checks a clean copy behind GitHub without moving it', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const head = git(fx.local, 'rev-parse', 'HEAD');

        await expect(checkLocalStorefront(runInLocal, request())).resolves.toBeUndefined();

        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(head);
    }, REAL_GIT_TIMEOUT_MS);

    it('never writes the fetch URL into the copy\'s git config', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');

        await refreshLocalStorefront(runInLocal, request());

        // The URL handed in (in production, the one carrying the token) is not stored...
        const config = fs.readFileSync(path.join(fx.local, '.git', 'config'), 'utf8');
        expect(config).not.toContain(request().remoteUrl);
        // ...and, as a control that this reads the right file, the clone's own origin is.
        expect(config).toContain(fx.bare);
    }, REAL_GIT_TIMEOUT_MS);
});

describe('replaceLocalChanges (Replace Changed Files, after the SC said yes)', () => {
    it("replaces the changed files with GitHub's version, then refreshes the copy", async () => {
        const to = commitOnGitHub({ 'head.html': '<meta github>\n' }, 'chore: add head.html');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');
        write(fx.local, 'head.html', '<meta local>\n');

        const outcome = await replaceLocalChanges(runInLocal, request(), ['blocks/header/header.js', 'head.html']);

        expect(outcome).toMatchObject({ kind: 'refreshed', to });
        expect(fs.readFileSync(path.join(fx.local, 'blocks/header/header.js'), 'utf8')).toBe('header 1\n');
        expect(fs.readFileSync(path.join(fx.local, 'head.html'), 'utf8')).toBe('<meta github>\n');
        expect(git(fx.local, 'status', '--porcelain')).toBe('');
    }, REAL_GIT_TIMEOUT_MS);

    it('touches no file the SC was not asked about', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');
        write(fx.local, 'config.json', '{"mine":true}\n');

        const outcome = await replaceLocalChanges(runInLocal, request(), ['blocks/header/header.js']);

        expect(outcome).toMatchObject({ kind: 'left', files: ['config.json'] });
        expect(fs.readFileSync(path.join(fx.local, 'config.json'), 'utf8')).toBe('{"mine":true}\n');
        expect(fs.readFileSync(path.join(fx.local, 'blocks/header/header.js'), 'utf8')).toBe('header 1\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('keeps a new file GitHub has no version of, even when named: there is nothing to replace it with', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        write(fx.local, 'blocks/mine/mine.js', 'only here\n');
        git(fx.local, 'add', 'blocks/mine/mine.js');

        const outcome = await replaceLocalChanges(runInLocal, request(), ['blocks/mine/mine.js']);

        expect(outcome).toMatchObject({ kind: 'left', files: ['blocks/mine/mine.js'] });
        expect(fs.readFileSync(path.join(fx.local, 'blocks/mine/mine.js'), 'utf8')).toBe('only here\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('refreshes a copy whose change is already gone, replacing nothing', async () => {
        const to = commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');

        await expect(replaceLocalChanges(runInLocal, request(), ['blocks/header/header.js'])).resolves.toMatchObject({
            kind: 'refreshed',
            to,
        });
    }, REAL_GIT_TIMEOUT_MS);
});

function storefrontProject(storefrontPath: string): Project {
    return createMockProject({
        name: 'demo',
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                status: 'ready',
                path: storefrontPath,
                metadata: { githubRepo: SC_REPO },
            },
        },
    });
}

function updateContext(): UpdateContext & { logger: ReturnType<typeof createMockLogger> } {
    return {
        secrets: createMockSecretStorage().secrets,
        extensionPath: '/ext',
        stateManager: createMockStateManager(),
        commandManager: realGitExecutor(fx.root, fx.home),
        logger: createMockLogger(),
    };
}

describe('refreshLocalStorefronts (after an update)', () => {
    it("refreshes a project's copy from its GitHub repository, once however often it is named", async () => {
        mockGetToken.mockResolvedValue({ token: 'gh-token' });
        const to = commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const project = storefrontProject(fx.local);
        const ctx = updateContext();

        await refreshLocalStorefronts([project, project], ctx);

        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(to);
        expect((ctx.commandManager.execute as jest.Mock).mock.calls.filter(([c]) => String(c).startsWith('git fetch'))).toHaveLength(1);
        // The token rides in the fetch URL, never in the copy's config.
        expect(fs.readFileSync(path.join(fx.local, '.git', 'config'), 'utf8')).not.toContain('gh-token');
    }, REAL_GIT_TIMEOUT_MS);

    it('tells the window it is updating the local copy, once per copy', async () => {
        mockGetToken.mockResolvedValue({ token: 'gh-token' });
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const project = storefrontProject(fx.local);
        const onProgress = jest.fn();

        const onCopy = jest.fn();

        await refreshLocalStorefronts([project, project], updateContext(), onProgress, onCopy);

        expect(onProgress.mock.calls).toEqual([['Updating your local copy', expect.any(String)]]);
        // And as a step of its own, which keeps its outcome (2026-10-21).
        expect(onCopy.mock.calls).toEqual([
            [project, { state: 'running' }],
            [project, { state: 'done' }],
        ]);
    }, REAL_GIT_TIMEOUT_MS);

    it('tells a copy left as it is as done, with a quiet note and the changed files (EDS-130)', async () => {
        mockGetToken.mockResolvedValue({ token: 'gh-token' });
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');
        const project = storefrontProject(fx.local);
        const onCopy = jest.fn();

        await refreshLocalStorefronts([project], updateContext(), undefined, onCopy);

        expect(onCopy).toHaveBeenLastCalledWith(project, {
            state: 'done',
            note:
                "The storefront's copy on this computer was not refreshed because a file there was changed. " +
                'The storefront itself is updated.',
            changedFiles: ['blocks/header/header.js'],
        });
    }, REAL_GIT_TIMEOUT_MS);

    it('runs nothing without a GitHub token', async () => {
        mockGetToken.mockResolvedValue(undefined);
        const ctx = updateContext();

        await refreshLocalStorefronts([storefrontProject(fx.local)], ctx);

        expect(ctx.commandManager.execute).not.toHaveBeenCalled();
    });

    it('skips a project with no local copy on disk', async () => {
        mockGetToken.mockResolvedValue({ token: 'gh-token' });
        const ctx = updateContext();

        await refreshLocalStorefronts([storefrontProject(path.join(fx.root, 'nowhere'))], ctx);

        expect(ctx.commandManager.execute).not.toHaveBeenCalled();
    });

    it('never fails the update when the copy cannot be refreshed', async () => {
        mockGetToken.mockResolvedValue({ token: 'gh-token' });
        const ctx = updateContext();
        (ctx.commandManager.execute as jest.Mock).mockRejectedValue(new Error('spawn failed'));

        const onCopy = jest.fn();

        await expect(refreshLocalStorefronts([storefrontProject(fx.local)], ctx, undefined, onCopy)).resolves.toBeUndefined();

        expect(ctx.logger.warn).toHaveBeenCalled();
        expect(onCopy).toHaveBeenLastCalledWith(expect.anything(), {
            state: 'done',
            note:
                "The storefront's copy on this computer was not refreshed. Demo Builder couldn't tell what went wrong. " +
                'The storefront itself is updated.',
        });
    });
});

// The one path the Updates window's button and the agent's replaceLocalChanges take (EDS-130).
describe('replaceProjectLocalChanges (after asking)', () => {
    beforeEach(() => mockGetToken.mockResolvedValue({ token: 'gh-token' }));

    it('asks with the changed files, and replaces only what the answer names', async () => {
        const to = commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');
        const ask = jest.fn(async () => ['blocks/header/header.js', 'not/asked/about.js']);

        const answer = await replaceProjectLocalChanges(storefrontProject(fx.local), updateContext(), ask);

        expect(ask).toHaveBeenCalledWith(['blocks/header/header.js']);
        expect(answer).toEqual({ kind: 'replaced', outcome: { state: 'done' } });
        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(to);
    }, REAL_GIT_TIMEOUT_MS);

    it('changes nothing on a no', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const head = git(fx.local, 'rev-parse', 'HEAD');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');

        const answer = await replaceProjectLocalChanges(storefrontProject(fx.local), updateContext(), async () => []);

        expect(answer).toEqual({ kind: 'declined', files: ['blocks/header/header.js'] });
        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(head);
        expect(fs.readFileSync(path.join(fx.local, 'blocks/header/header.js'), 'utf8')).toBe('an edit only here\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('asks nothing when no file is changed, and refreshes as the update would have', async () => {
        const to = commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const ask = jest.fn(async () => []);

        const answer = await replaceProjectLocalChanges(storefrontProject(fx.local), updateContext(), ask);

        expect(ask).not.toHaveBeenCalled();
        expect(answer).toEqual({ kind: 'nothingToReplace', outcome: { state: 'done' } });
        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(to);
    }, REAL_GIT_TIMEOUT_MS);

    it('checks without changing anything', async () => {
        commitOnGitHub({ 'scripts/scripts.js': 'vendored\n' }, 'chore: vendor a snippet');
        const head = git(fx.local, 'rev-parse', 'HEAD');
        write(fx.local, 'blocks/header/header.js', 'an edit only here\n');

        await expect(checkProjectLocalCopy(storefrontProject(fx.local), updateContext())).resolves.toMatchObject({
            state: 'done',
            changedFiles: ['blocks/header/header.js'],
        });
        expect(git(fx.local, 'rev-parse', 'HEAD')).toBe(head);
    }, REAL_GIT_TIMEOUT_MS);
});
