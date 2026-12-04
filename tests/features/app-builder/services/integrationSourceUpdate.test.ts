/**
 * integrationSourceUpdate — fast-forwarding an integration's clone, against
 * real git repositories in a temp directory: a bare "GitHub" origin, a clone of
 * it (the integration folder), and a second clone that pushes new commits.
 *
 * SAFETY. Every git process runs with every `GIT_*` variable removed (the
 * pre-push gate runs jest inside a git hook with `GIT_DIR` set; a suite that
 * inherited it committed a delete-everything tree into the real repository on
 * 2026-09-15) and with HOME inside the temp root, so the developer's global git
 * config cannot change what these commands do. The runner refuses anything that
 * is not a git command.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
    checkCloneForUpdate,
    updateClone,
    readCloneCommit,
} from '@/features/app-builder/services/integrationSourceUpdate';
import { gitEnv } from '../../../helpers/realGit';
import { realGitRunner } from './integrationSourceUpdate.testUtils';

const REAL_GIT_TIMEOUT_MS = 60_000;

interface Fixture {
    root: string;
    home: string;
    origin: string;
    clone: string;
    upstream: string;
}

function git(fx: Fixture, cwd: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd, env: gitEnv(fx.home), encoding: 'utf8' }).trim();
}

function write(dir: string, file: string, content: string): void {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
}

/** Origin with one commit, the integration's clone of it, and an upstream clone to push from. */
function buildFixture(): Fixture {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'integration-update-')));
    const home = path.join(root, 'home');
    fs.mkdirSync(home);
    const fx: Fixture = {
        root,
        home,
        origin: path.join(root, 'origin.git'),
        clone: path.join(root, 'components', 'erp-integration'),
        upstream: path.join(root, 'upstream'),
    };
    fs.mkdirSync(fx.origin);
    git(fx, fx.origin, 'init', '-q', '--bare', '-b', 'main');
    fs.mkdirSync(fx.upstream);
    git(fx, fx.upstream, 'init', '-q', '-b', 'main');
    write(fx.upstream, 'app.commerce.config.ts', 'version 0.1.0\n');
    write(fx.upstream, 'package-lock.json', '{"lock":1}\n');
    write(fx.upstream, 'src/commerce-extensibility-1/.generated/app.commerce.manifest.json', '{"v":"0.1.0"}\n');
    write(fx.upstream, 'src/commerce-extensibility-1/ext.config.yaml', 'hooks: {}\n');
    // A standalone app's root config; the deploy path rewrites it to isolate the
    // app's Runtime packages, so every deployed ERP clone carries a changed one.
    write(fx.upstream, 'app.config.yaml', 'application:\n  web: no-static-site\n');
    git(fx, fx.upstream, 'add', '-A');
    git(fx, fx.upstream, 'commit', '-q', '-m', 'first');
    git(fx, fx.upstream, 'remote', 'add', 'origin', fx.origin);
    git(fx, fx.upstream, 'push', '-q', 'origin', 'main');
    fs.mkdirSync(path.dirname(fx.clone), { recursive: true });
    execFileSync('git', ['clone', '-q', '-b', 'main', fx.origin, fx.clone], { env: gitEnv(home) });
    return fx;
}

/** A new commit on origin's main. */
function publish(fx: Fixture, content = 'version 0.2.0\n'): string {
    write(fx.upstream, 'app.commerce.config.ts', content);
    git(fx, fx.upstream, 'commit', '-q', '-am', 'next');
    git(fx, fx.upstream, 'push', '-q', 'origin', 'main');
    return git(fx, fx.upstream, 'rev-parse', 'HEAD');
}

const realGit = (fx: Fixture) => realGitRunner(fx.home);

describe('updateClone', () => {
    let fx: Fixture;

    beforeEach(() => {
        fx = buildFixture();
    });
    afterEach(() => {
        fs.rmSync(fx.root, { recursive: true, force: true });
    });

    it('moves a clone that is behind to the branch head and names both commits', async () => {
        const from = git(fx, fx.clone, 'rev-parse', 'HEAD');
        const to = publish(fx);

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result).toEqual({
            status: 'updated',
            detail: `Updated the integration from ${from.slice(0, 7)} to ${to.slice(0, 7)}.`,
            from,
            to,
        });
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(to);
        expect(fs.readFileSync(path.join(fx.clone, 'app.commerce.config.ts'), 'utf8')).toBe('version 0.2.0\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('says an up-to-date clone is current and changes nothing', async () => {
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');
        const run = realGit(fx);

        const result = await updateClone(fx.clone, 'main', run);

        expect(result).toEqual({
            status: 'current',
            detail: 'The integration is already up to date.',
            from: head,
            to: head,
        });
        expect(run.mock.calls.map(([command]) => command)).not.toContain('git merge --ff-only FETCH_HEAD');
    }, REAL_GIT_TIMEOUT_MS);

    it("refuses a clone holding the SC's own edits, names them, and leaves them alone", async () => {
        publish(fx);
        write(fx.clone, 'app.commerce.config.ts', 'the SC changed this\n');
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result).toEqual({
            status: 'refused',
            detail: 'The folder has changes of its own (app.commerce.config.ts). Save a copy of what you want to keep, undo the changes, then update again.',
        });
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(head);
        expect(fs.readFileSync(path.join(fx.clone, 'app.commerce.config.ts'), 'utf8')).toBe('the SC changed this\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('puts back the files the tooling rewrites, then updates', async () => {
        const to = publish(fx);
        write(fx.clone, 'package-lock.json', '{"lock":"npm rewrote this"}\n');
        write(fx.clone, 'src/commerce-extensibility-1/.generated/app.commerce.manifest.json', '{"v":"regenerated"}\n');
        write(fx.clone, 'src/commerce-extensibility-1/ext.config.yaml', 'hooks: {regenerated: true}\n');
        // What `appConfigPackages` leaves behind: the same YAML re-serialised,
        // comments gone. Found on a live update of the Bodea ERP (2026-09-17),
        // where it refused as "changes of its own" — our edit, blamed on the SC.
        write(fx.clone, 'app.config.yaml', 'application:\n  web: no-static-site\n  # comments dropped\n');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('updated');
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(to);
        expect(git(fx, fx.clone, 'status', '--porcelain', '--untracked-files=no')).toBe('');
    }, REAL_GIT_TIMEOUT_MS);

    it('names at most five edited files', async () => {
        for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
            write(fx.upstream, `${name}.js`, 'x\n');
        }
        git(fx, fx.upstream, 'add', '-A');
        git(fx, fx.upstream, 'commit', '-q', '-m', 'files');
        git(fx, fx.upstream, 'push', '-q', 'origin', 'main');
        git(fx, fx.clone, 'pull', '-q', 'origin', 'main');
        for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
            write(fx.clone, `${name}.js`, 'edited\n');
        }

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.detail).toBe(
            'The folder has changes of its own (a.js, b.js, c.js, d.js, e.js and 2 more). Save a copy of what you want to keep, undo the changes, then update again.',
        );
    }, REAL_GIT_TIMEOUT_MS);

    it('lets files git does not track stay where they are', async () => {
        const to = publish(fx);
        write(fx.clone, '.node-version', '24\n');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('updated');
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(to);
        expect(fs.existsSync(path.join(fx.clone, '.node-version'))).toBe(true);
    }, REAL_GIT_TIMEOUT_MS);

    it("fails with git's own words beside ours when another git command holds the folder", async () => {
        publish(fx);
        write(fx.clone, '.git/index.lock', '');
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result).toMatchObject({ status: 'failed', detail: 'Could not move the folder to the new version.' });
        expect(result.agentDetail).toContain('index.lock');
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(head);
    }, REAL_GIT_TIMEOUT_MS);

    it('refuses a clone with a commit of its own when the branch has nothing new', async () => {
        write(fx.clone, 'local.txt', 'mine\n');
        git(fx, fx.clone, 'add', '-A');
        git(fx, fx.clone, 'commit', '-q', '-m', 'local');
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('refused');
        expect(result.detail).toBe(
            'The folder has commits of its own, so it was not updated. Save a copy of your work, take those commits out of the folder, then update again.',
        );
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(head);
    }, REAL_GIT_TIMEOUT_MS);

    it('refuses a clone that has moved away from the branch', async () => {
        publish(fx);
        write(fx.clone, 'local.txt', 'mine\n');
        git(fx, fx.clone, 'add', '-A');
        git(fx, fx.clone, 'commit', '-q', '-m', 'local');
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('refused');
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(head);
    }, REAL_GIT_TIMEOUT_MS);

    it("fails in our words when the branch does not exist, git's reason beside them", async () => {
        const result = await updateClone(fx.clone, 'no-such-branch', realGit(fx));

        expect(result.status).toBe('failed');
        expect(result.detail).toBe('Could not fetch no-such-branch from GitHub.');
        expect(result.agentDetail).toContain('no-such-branch');
    }, REAL_GIT_TIMEOUT_MS);

    it.each(['-bad', 'main;rm -rf ~', 'a..b', 'x y', '$(id)'])(
        'refuses the branch name %j without running git',
        async (branch) => {
            const run = realGit(fx);

            const result = await updateClone(fx.clone, branch, run);

            expect(result).toEqual({
                status: 'failed',
                detail: `The branch name "${branch}" cannot be used.`,
            });
            expect(run).not.toHaveBeenCalled();
        },
    );

    it('fails when the folder is not a git clone', async () => {
        const plain = path.join(fx.root, 'plain');
        fs.mkdirSync(plain);

        const result = await updateClone(plain, 'main', realGit(fx));

        expect(result.status).toBe('failed');
        expect(result.detail).toBe('Could not read the integration folder.');
        expect(result.agentDetail).toContain('not a git repository');
    }, REAL_GIT_TIMEOUT_MS);
});

describe('a mesh on the branch, as projects on disk hold it', () => {
    let fx: Fixture;

    beforeEach(() => {
        fx = buildFixture();
        write(fx.upstream, 'mesh.json', '{"built":1}\n');
        git(fx, fx.upstream, 'add', '-A');
        git(fx, fx.upstream, 'commit', '-q', '-m', 'mesh');
        git(fx, fx.upstream, 'tag', 'stable');
        git(fx, fx.upstream, 'push', '-q', 'origin', 'main', 'stable');
        publish(fx);
        // What an install from the floating tag left: one commit, detached at the tag.
        fs.rmSync(fx.clone, { recursive: true, force: true });
        execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', 'stable', `file://${fx.origin}`, fx.clone], {
            env: gitEnv(fx.home),
        });
    });
    afterEach(() => {
        fs.rmSync(fx.root, { recursive: true, force: true });
    });

    it('sees that a shallow clone at the tag is behind the branch', async () => {
        const result = await checkCloneForUpdate(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('available');
    });

    it('moves that clone to the branch head', async () => {
        const to = git(fx, fx.upstream, 'rev-parse', 'HEAD');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('updated');
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(to);
    });

    it('does not take a rebuilt mesh.json for the SC\'s own edit', async () => {
        write(fx.clone, 'mesh.json', '{"built":2}\n');

        const result = await updateClone(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('updated');
    });
});

describe('checkCloneForUpdate', () => {
    let fx: Fixture;

    beforeEach(() => {
        fx = buildFixture();
    });
    afterEach(() => {
        fs.rmSync(fx.root, { recursive: true, force: true });
    });

    it('says an update is available when the branch has moved, and moves nothing', async () => {
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');
        const to = publish(fx);

        const result = await checkCloneForUpdate(fx.clone, 'main', realGit(fx));

        expect(result).toEqual({ status: 'available', from: head, to });
        expect(git(fx, fx.clone, 'rev-parse', 'HEAD')).toBe(head);
        expect(fs.readFileSync(path.join(fx.clone, 'app.commerce.config.ts'), 'utf8')).toBe('version 0.1.0\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('says current when the clone is at the branch head', async () => {
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');

        await expect(checkCloneForUpdate(fx.clone, 'main', realGit(fx))).resolves.toEqual({
            status: 'current',
            from: head,
            to: head,
        });
    }, REAL_GIT_TIMEOUT_MS);

    it('says current for a clone with commits of its own, which an update would refuse', async () => {
        write(fx.clone, 'local.txt', 'mine\n');
        git(fx, fx.clone, 'add', '-A');
        git(fx, fx.clone, 'commit', '-q', '-m', 'local');

        const local = git(fx, fx.clone, 'rev-parse', 'HEAD');

        const result = await checkCloneForUpdate(fx.clone, 'main', realGit(fx));

        // `from` is the clone's own commit: what a deploy from this folder ships.
        expect(result).toMatchObject({ status: 'current', from: local });
    }, REAL_GIT_TIMEOUT_MS);

    it('ignores edits in the folder: they do not decide whether the branch moved', async () => {
        publish(fx);
        write(fx.clone, 'app.commerce.config.ts', 'the SC changed this\n');

        const result = await checkCloneForUpdate(fx.clone, 'main', realGit(fx));

        expect(result.status).toBe('available');
        expect(fs.readFileSync(path.join(fx.clone, 'app.commerce.config.ts'), 'utf8')).toBe('the SC changed this\n');
    }, REAL_GIT_TIMEOUT_MS);

    it('answers unknown, in our words, when the branch cannot be fetched', async () => {
        const result = await checkCloneForUpdate(fx.clone, 'no-such-branch', realGit(fx));

        expect(result.status).toBe('unknown');
        expect(result.detail).toBe('Could not fetch no-such-branch from GitHub.');
    }, REAL_GIT_TIMEOUT_MS);

    it('refuses an unsafe branch name without running git', async () => {
        const run = realGit(fx);

        await expect(checkCloneForUpdate(fx.clone, '-bad', run)).resolves.toEqual({
            status: 'unknown',
            detail: 'The branch name "-bad" cannot be used.',
        });
        expect(run).not.toHaveBeenCalled();
    });
});

describe('readCloneCommit', () => {
    let fx: Fixture;

    beforeEach(() => {
        fx = buildFixture();
    });
    afterEach(() => {
        fs.rmSync(fx.root, { recursive: true, force: true });
    });

    it("reads the clone's commit, the one a deploy from it ships", async () => {
        const head = git(fx, fx.clone, 'rev-parse', 'HEAD');

        await expect(readCloneCommit(fx.clone, realGit(fx))).resolves.toBe(head);
    }, REAL_GIT_TIMEOUT_MS);

    it('answers undefined for a folder that is not a git clone', async () => {
        const plain = path.join(fx.root, 'plain');
        fs.mkdirSync(plain);

        await expect(readCloneCommit(plain, realGit(fx))).resolves.toBeUndefined();
    }, REAL_GIT_TIMEOUT_MS);
});
