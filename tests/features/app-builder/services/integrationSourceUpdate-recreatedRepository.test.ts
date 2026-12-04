/**
 * A component's repository deleted on GitHub and made again with a rewritten history (AB-95):
 * every commit id changes and the release tags move, while the dates and the files stay. The
 * project's clone must keep getting updates, and the SC's own work must stay.
 *
 * Driven with REAL git through the same entry points the check and the update use. The clone's
 * remote is the real GitHub address; the temp HOME's git config answers it from a local
 * repository. `realGit.ts` says why no GIT_* variable may reach these commands.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { gitEnv, runGit } from '../../../helpers/realGit';
import { realGitRunner } from './integrationSourceUpdate.testUtils';
import type { ComponentRelease } from '@/core/releases/componentRelease';
import {
    checkComponentSource,
    updateComponentSource,
} from '@/features/app-builder/services/integrationReleaseSource';

jest.setTimeout(60_000);

const REPO_URL = 'https://github.com/skukla/demo-erp.git';
const release = (beta: number): ComponentRelease => ({
    tag: `v1.0.0-beta.${beta}`,
    version: `1.0.0-beta.${beta}`,
});

let root: string;
let home: string;
let github: string;
let clone: string;

const git = (cwd: string, ...args: string[]): string => runGit(home, cwd, ...args);
const head = (): string => git(clone, 'rev-parse', 'HEAD');
const read = (file: string): string => fs.readFileSync(path.join(clone, file), 'utf8');
const write = (file: string, content: string): void =>
    fs.writeFileSync(path.join(clone, file), content);

const check = (beta: number) =>
    checkComponentSource(clone, 'main', realGitRunner(home), async () => release(beta), REPO_URL);
const update = (beta: number) =>
    updateComponentSource(clone, 'main', realGitRunner(home), async () => release(beta), REPO_URL);

/**
 * "GitHub", made new with releases beta.1 to beta.`newest`: a commit before the first release,
 * then a commit and an annotated tag per release. The same author gives the same commit ids;
 * another gives other ids with the same files and dates, as a history rewrite does.
 */
function makeRepository(author: string, newest: number): void {
    fs.rmSync(github, { recursive: true, force: true });
    fs.mkdirSync(github);
    git(github, 'init', '-q', '-b', 'main');
    for (let beta = 0; beta <= newest; beta++) {
        const { tag, version } = release(beta);
        fs.writeFileSync(path.join(github, 'app.commerce.config.ts'), `version ${version}\n`);
        fs.writeFileSync(path.join(github, 'app.config.yaml'), '# a comment\napplication: {}\n');
        fs.writeFileSync(path.join(github, '.gitignore'), '.env\nnode_modules\n');
        const date = `2026-11-0${beta + 1}T12:00:00Z`;
        const env = {
            ...gitEnv(home),
            GIT_AUTHOR_EMAIL: author,
            GIT_AUTHOR_DATE: date,
            GIT_COMMITTER_DATE: date,
        };
        const steps = [['add', '-A'], ['commit', '-q', '-m', version], ['tag', '-a', tag, '-m', version]];
        for (const args of steps) execFileSync('git', args, { cwd: github, env });
    }
}
const publish = (newest: number): void => makeRepository('first@example.com', newest);
const recreate = (newest: number): void => makeRepository('cleaned@example.com', newest);

/** As `componentInstallation` clones a component that ships by release, then as a deploy leaves it. */
function installAt(beta: number, ...flags: string[]): void {
    git(root, 'clone', '-q', '--branch', release(beta).tag, ...flags, REPO_URL, clone);
    write('.env', 'KEPT=1\n');
    fs.mkdirSync(path.join(clone, 'node_modules'));
    write('node_modules/kept.js', 'kept\n');
    write('app.config.yaml', 'application: {}\n');
}

function commitInClone(): void {
    write('mine.js', 'mine\n');
    git(clone, 'add', 'mine.js');
    git(clone, 'commit', '-q', '-m', "the SC's own");
}

beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'recreated-repository-')));
    home = path.join(root, 'home');
    github = path.join(root, 'github');
    clone = path.join(root, 'components', 'demo-erp');
    fs.mkdirSync(home);
    fs.mkdirSync(path.dirname(clone));
    fs.writeFileSync(
        path.join(home, '.gitconfig'),
        `[advice]\n\tdetachedHead = false\n[url "${pathToFileURL(github).href}"]\n\tinsteadOf = ${REPO_URL}\n`
    );
    publish(1);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('a folder the SC changed nothing in', () => {
    it.each([
        ['cloned at the release', []],
        ['cloned at the release without its history', ['--depth=1']],
    ])('%s: is offered the new release and moves to it', async (_name, flags) => {
        installAt(1, ...flags);
        const before = head();
        recreate(2);

        // Twice: the background check runs again before the SC clicks.
        await check(2);
        const checked = await check(2);
        const updated = await update(2);

        expect(checked).toMatchObject({
            status: 'available',
            from: before,
            version: '1.0.0-beta.2',
        });
        expect(updated).toEqual({
            status: 'updated',
            detail: 'Updated to version 1.0.0-beta.2.',
            from: before,
            to: git(github, 'rev-parse', 'HEAD'),
            version: '1.0.0-beta.2',
        });
        expect(head()).toBe(updated.to);
        expect(read('app.commerce.config.ts')).toBe('version 1.0.0-beta.2\n');
        expect(read('.env')).toBe('KEPT=1\n');
        expect(read('node_modules/kept.js')).toBe('kept\n');
        expect(git(clone, 'status', '--porcelain')).toBe('');
        await expect(check(2)).resolves.toMatchObject({ status: 'current' });
    });

    it('moves after an ordinary update, and after a second recreation, and can go back', async () => {
        installAt(1);
        publish(2);
        await expect(update(2)).resolves.toMatchObject({ status: 'updated' });
        const before = head();

        recreate(3);
        await expect(update(3)).resolves.toMatchObject({ status: 'updated' });
        makeRepository('cleaned-again@example.com', 4);
        await expect(update(4)).resolves.toMatchObject({ status: 'updated' });
        expect(read('app.commerce.config.ts')).toBe('version 1.0.0-beta.4\n');

        git(clone, 'reset', '-q', '--keep', `refs/demo-builder/replaced/${before}`);
        expect(read('app.commerce.config.ts')).toBe('version 1.0.0-beta.2\n');
    });

    it.each([
        ['git pull', ['pull', '-q']],
        ['git pull --ff-only origin main', ['pull', '-q', '--ff-only', 'origin', 'main']],
        ['git merge --ff-only origin/main', ['merge', '-q', '--ff-only', 'origin/main']],
    ])('moves after %s brought it up to date by hand', async (_name, args) => {
        git(root, 'clone', '-q', '-b', 'main', REPO_URL, clone);
        publish(2);
        git(clone, 'fetch', '-q');
        git(clone, ...args);
        expect(read('app.commerce.config.ts')).toBe('version 1.0.0-beta.2\n');
        recreate(3);

        await expect(check(3)).resolves.toMatchObject({ status: 'available' });
        await expect(update(3)).resolves.toMatchObject({ status: 'updated' });
    });

    it('is not offered the release it already has, whose tag now names another commit', async () => {
        installAt(1);
        const before = head();
        recreate(1);

        await expect(check(1)).resolves.toMatchObject({ status: 'current', from: before });
        // `to` is the commit it stays on: the update compares it with the one that was deployed.
        await expect(update(1)).resolves.toMatchObject({
            status: 'current',
            from: before,
            to: before,
        });
        expect(head()).toBe(before);
    });

    it('is never moved back to a release older than its code', async () => {
        publish(2);
        installAt(2);
        recreate(1);

        await expect(check(1)).resolves.toMatchObject({ status: 'current' });
        await expect(update(1)).resolves.toMatchObject({ status: 'current' });
        expect(read('app.commerce.config.ts')).toBe('version 1.0.0-beta.2\n');
    });

    it("stops rather than write over a file of the SC's that git does not track", async () => {
        installAt(1);
        write('notes.md', "the SC's notes\n");
        const before = head();
        recreate(1);
        fs.writeFileSync(path.join(github, 'notes.md'), 'shipped\n');
        git(github, 'add', '-A');
        git(github, 'commit', '-q', '-m', 'a file of the same name');
        git(github, 'tag', release(2).tag);

        const updated = await update(2);

        expect(updated).toMatchObject({
            status: 'refused',
            detail: 'The new version brings files that are already in the folder (notes.md). Move or rename yours, then update again.',
        });
        // `componentUpdater` reads git's text for a lost connection; a file may be called network.js.
        expect(updated.agentDetail).toBeUndefined();
        expect(read('notes.md')).toBe("the SC's notes\n");
        expect(head()).toBe(before);
    });
});

describe('a folder the SC worked in', () => {
    it.each([
        ['the old history', publish],
        ['a rewritten history', recreate],
    ])('a commit of their own refuses the update, on %s', async (_name, releaseOnGitHub) => {
        installAt(1);
        commitInClone();
        const own = head();
        releaseOnGitHub(2);

        const updated = await update(2);

        expect(updated).toMatchObject({
            status: 'refused',
            detail: 'The folder has commits of its own, so it was not updated. Save a copy of your work, take those commits out of the folder, then update again.',
        });
        expect(head()).toBe(own);
        expect(read('mine.js')).toBe('mine\n');
    });

    it('updates again once those commits are taken out, as the refusal says', async () => {
        installAt(1);
        commitInClone();
        recreate(2);
        await expect(update(2)).resolves.toMatchObject({ status: 'refused' });

        git(clone, 'reset', '-q', '--hard', 'HEAD~1');

        await expect(check(2)).resolves.toMatchObject({ status: 'available' });
        await expect(update(2)).resolves.toMatchObject({ status: 'updated' });
    });

    it('an edit of their own refuses the update and is named', async () => {
        installAt(1);
        write('app.commerce.config.ts', 'the SC changed this\n');
        const before = head();
        recreate(2);

        const updated = await update(2);

        expect(updated).toMatchObject({
            status: 'refused',
            detail: 'The folder has changes of its own (app.commerce.config.ts). Save a copy of what you want to keep, undo the changes, then update again.',
        });
        expect(head()).toBe(before);
        expect(read('app.commerce.config.ts')).toBe('the SC changed this\n');
    });
});
