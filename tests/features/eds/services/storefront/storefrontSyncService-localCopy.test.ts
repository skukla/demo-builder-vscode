/**
 * A push brings the local copy up to GitHub first, and never pushes a Demo Builder fix away
 * (EDS-131). Run against REAL repositories: a bare `origin` and a clone of it.
 *
 * Owner decision, 2026-12-09: before a commit and push, the copy is brought up to GitHub.
 * When the only difference in a file is that a Demo Builder code patch was undone (an
 * `npm install` copied Adobe's original over it), the patch is put back without asking. Any
 * other local change in the way: stop and ask, never discard.
 */

import * as childProcess from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { runGit } from '../../../../helpers/realGit';
import type { CodePatch } from '@/features/eds/services/patches/codePatchRegistry';
import {
    GitOperationError,
    PushRejectedError,
    syncAndPublish,
} from '@/features/eds/services/storefront/storefrontSyncService';
import { syncStorefrontForAgent } from '@/features/eds/services/storefront/agentStorefrontSync';

const TARGET = 'scripts/__dropins__/tools/lib/aem/assets.js';
const PATCH: CodePatch = {
    id: 'sku-sanitize',
    target: TARGET,
    description: 'test patch',
    precondition: 'const sku = raw;',
    replacement: 'const sku = sanitize(raw);',
};
const ORIGINAL = 'export function a(raw) {\n  const sku = raw;\n  return sku;\n}\n';
const PATCHED = ORIGINAL.replace(PATCH.precondition, PATCH.replacement);

// SAFETY: the service runs git through execFile with no env of its own. Inside the pre-push
// hook the real environment carries GIT_DIR, so every call must get gitEnv (realGit.ts).
let mockHome = '';
jest.mock('child_process', () =>
    jest.requireActual('../../../../helpers/realGit').childProcessWithGitEnv(() => mockHome)
);

let home: string;
let origin: string;
let copy: string;

const git = (cwd: string, ...args: string[]): string => runGit(home, cwd, ...args);
const write = (dir: string, file: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
};
const read = (dir: string, file: string): string => fs.readFileSync(path.join(dir, file), 'utf8');
const originCommits = (): number => Number(runGit(home, origin, 'rev-list', '--count', 'main'));
const originFile = (file: string): string => runGit(home, origin, 'show', `main:${file}`);

/** Another person's clone that commits straight to GitHub, as an update or the API does. */
function commitOnGitHub(file: string, text: string): void {
    const other = path.join(home, `other-${Date.now()}-${Math.random()}`);
    git(home, 'clone', '-q', origin, other);
    write(other, file, text);
    git(other, 'add', '-A');
    git(other, 'commit', '-q', '-m', `github: ${file}`);
    git(other, 'push', '-q', 'origin', 'main');
}

const sync = (extra: Partial<Parameters<typeof syncAndPublish>[0]> = {}) =>
    syncAndPublish({
        storefrontPath: copy,
        commitMessage: 'AI: sync files',
        readLivePatches: async () => ({ live: [PATCH], complete: true }),
        ...extra,
    });

beforeEach(() => {
    home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sync-local-copy-')));
    mockHome = home;
    origin = path.join(home, 'origin.git');
    copy = path.join(home, 'copy');
    git(home, 'init', '--bare', '-q', '-b', 'main', origin);
    git(home, 'clone', '-q', origin, copy);
    write(copy, TARGET, PATCHED);
    write(copy, 'blocks/hero/hero.js', 'hero\n');
    git(copy, 'add', '-A');
    git(copy, 'commit', '-q', '-m', 'start');
    git(copy, 'push', '-q', 'origin', 'main');
});

afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
});

it('CONTROL: the service runs its commands with the temp HOME and no GIT_DIR', async () => {
    const exec = promisify(childProcess.execFile);

    const { stdout } = await exec('sh', ['-c', 'echo "$HOME|${GIT_DIR:-none}"']);

    expect(stdout.trim()).toBe(`${home}|none`);
});

describe('a Demo Builder fix that an npm install undid', () => {
    it('is put back before the push, and the push carries the fix', async () => {
        write(copy, TARGET, ORIGINAL);
        write(copy, 'blocks/hero/hero.js', 'hero edited\n');

        const result = await sync();

        expect(result.pushed).toBe(true);
        expect(result.patchesPutBack).toEqual([{ path: TARGET, patchIds: ['sku-sanitize'] }]);
        expect(originFile(TARGET)).toBe(PATCHED.trim());
        expect(originFile('blocks/hero/hero.js')).toBe('hero edited');
        expect(read(copy, TARGET)).toBe(PATCHED);
    });

    it('stops and asks when the file has other changes too, and changes nothing', async () => {
        const edited = ORIGINAL.replace('return sku;', 'return sku.trim();');
        write(copy, TARGET, edited);

        const failure = await sync().catch((e: unknown) => e);

        expect(failure).toBeInstanceOf(GitOperationError);
        expect((failure as GitOperationError).operation).toBe('patch-lost');
        expect((failure as Error).message).toContain(TARGET);
        expect(read(copy, TARGET)).toBe(edited);
        expect(originCommits()).toBe(1);
        expect(git(copy, 'rev-list', '--count', 'HEAD')).toBe('1');
    });

    it('stops when the list of fixes cannot be read, rather than push a file it could not check', async () => {
        write(copy, TARGET, ORIGINAL);

        const failure = await sync({
            readLivePatches: async () => ({ live: [PATCH], complete: false }),
        }).catch((e: unknown) => e);

        expect(failure).toBeInstanceOf(GitOperationError);
        expect((failure as GitOperationError).operation).toBe('patch-check-failed');
        expect((failure as Error).message).toContain(TARGET);
        expect(read(copy, TARGET)).toBe(ORIGINAL);
        expect(originCommits()).toBe(1);
    });

    it('reads no list of fixes when no changed file is one a fix may target', async () => {
        write(copy, 'README.md', 'notes\n');
        const readLivePatches = jest.fn(async () => ({ live: [PATCH], complete: true }));

        const result = await sync({ readLivePatches });

        expect(readLivePatches).not.toHaveBeenCalled();
        expect(result.pushed).toBe(true);
    });

    it('is still reported after a push that lost a race with GitHub was rebased and retried', async () => {
        // A commit of the copy's own makes the histories diverge, so the fast-forward cannot
        // run and the push is refused; the rebase is clean, and the retry pushes.
        write(copy, 'README.md', 'notes\n');
        git(copy, 'add', '-A');
        git(copy, 'commit', '-q', '-m', 'local');
        commitOnGitHub('config.json', '{"a":1}\n');
        write(copy, TARGET, ORIGINAL);
        write(copy, 'blocks/hero/hero.js', 'hero edited\n');

        const result = await syncStorefrontForAgent({
            storefrontPath: copy,
            commitMessage: 'AI: sync files',
            readLivePatches: async () => ({ live: [PATCH], complete: true }),
        });

        expect(result.pushed).toBe(true);
        expect(result.patchesPutBack).toEqual([{ path: TARGET, patchIds: ['sku-sanitize'] }]);
        expect(originFile(TARGET)).toBe(PATCHED.trim());
    });

    it('reports nothing put back when no fix was lost', async () => {
        write(copy, 'blocks/hero/hero.js', 'hero edited\n');

        const result = await sync();

        expect(result.patchesPutBack).toStrictEqual([]);
        expect(originCommits()).toBe(2);
    });
});

describe('a local copy behind GitHub', () => {
    it('is brought up to GitHub first, so the push is not refused', async () => {
        commitOnGitHub('config.json', '{"a":1}\n');
        write(copy, 'blocks/hero/hero.js', 'hero edited\n');

        const result = await sync();

        expect(result.pushed).toBe(true);
        expect(originCommits()).toBe(3);
        expect(originFile('config.json')).toBe('{"a":1}');
    });

    it('stops and asks when GitHub changed a file that is also changed locally, discarding nothing', async () => {
        commitOnGitHub('blocks/hero/hero.js', 'hero from github\n');
        write(copy, 'blocks/hero/hero.js', 'hero edited locally\n');

        const failure = await sync().catch((e: unknown) => e);

        expect(failure).toBeInstanceOf(GitOperationError);
        expect((failure as GitOperationError).operation).toBe('refresh-conflict');
        expect((failure as Error).message).toContain('blocks/hero/hero.js');
        expect(read(copy, 'blocks/hero/hero.js')).toBe('hero edited locally\n');
        expect(originFile('blocks/hero/hero.js')).toBe('hero from github');
    });

    it('leaves the clash to the push when the caller resolves clashes itself (the dashboard merge editor)', async () => {
        commitOnGitHub('blocks/hero/hero.js', 'hero from github\n');
        write(copy, 'blocks/hero/hero.js', 'hero edited locally\n');

        const failure = await sync({ refreshClash: 'push-and-resolve' }).catch((e: unknown) => e);

        expect(failure).toBeInstanceOf(PushRejectedError);
        expect(read(copy, 'blocks/hero/hero.js')).toBe('hero edited locally\n');
    });
});
