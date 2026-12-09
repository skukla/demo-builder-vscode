/**
 * The program the generated PostToolUse hook runs after an agent's Write or Edit in the
 * storefront (EDS-131). Run against REAL repositories: a bare `origin` and a clone of it.
 *
 * The hook used to run its own `git add -A && git commit && git push`. It now runs this,
 * which pushes through `syncStorefrontForAgent`, the same entry point `sync_storefront` uses.
 * What it says goes to the agent: on stdout as Claude Code's `additionalContext` when the push
 * went through, on stderr with exit 2 when it did not (a PostToolUse hook's stderr reaches the
 * agent only on exit 2).
 */

import * as childProcess from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { runGit } from '../../../../helpers/realGit';
import type { CodePatch } from '@/features/eds/services/patches/codePatchRegistry';
import { runStorefrontPushHook } from '@/features/eds/services/storefront/storefrontPushHook';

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

// SAFETY: the code under test runs git through execFile with no env of its own. Inside the
// pre-push hook the real environment carries GIT_DIR, so every call must get gitEnv.
let mockHome = '';
jest.mock('child_process', () =>
    jest.requireActual('../../../../helpers/realGit').childProcessWithGitEnv(() => mockHome)
);

let home: string;
let origin: string;
let copy: string;
let out: string[];
let err: string[];

const git = (cwd: string, ...args: string[]): string => runGit(home, cwd, ...args);
const write = (dir: string, file: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
};

const run = (args: string[] = [copy, 'AI: sync files']) =>
    runStorefrontPushHook(
        args,
        { out: (text) => out.push(text), err: (text) => err.push(text) },
        { readLivePatches: async () => ({ live: [PATCH], complete: true }) }
    );

beforeEach(() => {
    home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'push-hook-')));
    mockHome = home;
    out = [];
    err = [];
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

it('pushes the edit with the commit message it is handed, and says nothing when nothing needed saying', async () => {
    write(copy, 'blocks/hero/hero.js', 'hero edited\n');

    expect(await run()).toBe(0);

    expect(runGit(home, origin, 'log', '-1', '--format=%s', 'main')).toBe('AI: sync files');
    expect(out).toStrictEqual([]);
    expect(err).toStrictEqual([]);
});

it('puts back a Demo Builder fix an npm install undid, and tells the agent', async () => {
    write(copy, TARGET, ORIGINAL);
    write(copy, 'blocks/hero/hero.js', 'hero edited\n');

    expect(await run()).toBe(0);

    expect(runGit(home, origin, 'show', `main:${TARGET}`)).toBe(PATCHED.trim());
    const said = JSON.parse(out.join(''));
    expect(said.hookSpecificOutput.hookEventName).toBe('PostToolUse');
    expect(said.hookSpecificOutput.additionalContext).toContain(`put its fix back in ${TARGET}`);
});

it('stops and tells the agent, with exit 2, when GitHub changed the same file; the edit stays local', async () => {
    const other = path.join(home, 'other');
    git(home, 'clone', '-q', origin, other);
    write(other, 'blocks/hero/hero.js', 'hero from github\n');
    git(other, 'commit', '-q', '-am', 'github');
    git(other, 'push', '-q', 'origin', 'main');
    write(copy, 'blocks/hero/hero.js', 'hero edited locally\n');

    expect(await run()).toBe(2);

    const said = err.join('');
    expect(said).toMatch(/^Demo Builder did not push this edit to GitHub\./);
    expect(said).toContain('blocks/hero/hero.js');
    expect(said).toContain('The edit is saved in the local copy.');
    expect(fs.readFileSync(path.join(copy, 'blocks/hero/hero.js'), 'utf8')).toBe(
        'hero edited locally\n'
    );
});

it('stops with exit 2 when a fixed file lost its fix AND changed otherwise, touching nothing', async () => {
    const edited = ORIGINAL.replace('return sku;', 'return sku.trim();');
    write(copy, TARGET, edited);

    expect(await run()).toBe(2);

    const said = err.join('');
    expect(said).toContain(`${TARGET} in the local copy is missing a Demo Builder fix`);
    expect(said).toContain('The edit is saved in the local copy.');
    expect(fs.readFileSync(path.join(copy, TARGET), 'utf8')).toBe(edited);
    expect(runGit(home, origin, 'log', '-1', '--format=%s', 'main')).toBe('start');
});

it('CONTROL: the code under test runs its commands with the temp HOME and no GIT_DIR', async () => {
    const exec = promisify(childProcess.execFile);

    const { stdout } = await exec('sh', ['-c', 'echo "$HOME|${GIT_DIR:-none}"']);

    expect(stdout.trim()).toBe(`${home}|none`);
});

it('does nothing without a storefront path', async () => {
    expect(await run([])).toBe(0);

    expect(err.join('')).toContain('storefront');
});
