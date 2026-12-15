/**
 * Running REAL git in a test, safely: the environment every such suite needs, and an
 * executor that points the code's GitHub URLs at local bare repositories.
 *
 * SAFETY. Every git process runs with every `GIT_*` variable removed. The pre-push gate
 * runs jest inside a git hook with `GIT_DIR` set; a suite that inherited it committed a
 * delete-everything tree into the real repository on 2026-09-15. HOME points into the
 * temp root as well, so the developer's global git config (signing, hooks) cannot change
 * what these commands do.
 *
 * Four suites carried their own copy of the environment, word for word, until 2026-10-21.
 */

import { execFileSync, spawnSync } from 'child_process';
import * as path from 'path';
import { pathToFileURL } from 'url';
import type { ExecuteOptions } from '@/core/shell/types';
import { createMockCommandExecutor } from './commandExecutorFake';

/** This process's environment with every GIT_* variable removed, plus a fixed identity. */
export function gitEnv(home: string): NodeJS.ProcessEnv {
    const inherited = Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'));
    return {
        ...Object.fromEntries(inherited),
        HOME: home,
        XDG_CONFIG_HOME: home,
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
    };
}

/**
 * A `child_process` for `jest.mock`, whose `execFile` and `exec` always run with `gitEnv(home())`.
 *
 * For a suite that drives PRODUCTION code calling `execFile` or `exec` without an `env`. Replacing
 * `process.env` in the test does not reach it: jest hands the test a copy of `process`, and
 * the real `child_process` reads the real environment, so inside the pre-push hook git still
 * sees `GIT_DIR` and works on this repository instead of the temp copy (it did, 2026-12-09:
 * thirteen stray commits on a branch). Use it in a hoisted factory:
 *
 *     jest.mock('child_process', () =>
 *         jest.requireActual('../helpers/realGit').childProcessWithGitEnv(() => mockHome));
 *
 * @param home - the temp root for the current test, read at each call
 */
export function childProcessWithGitEnv(home: () => string): typeof import('child_process') {
    const actual = jest.requireActual<typeof import('child_process')>('child_process');
    type Callback = (error: Error | null, stdout: string, stderr: string) => void;
    /** The caller's options and callback, with its env stripped of any GIT_*; gitEnv wins on overlap. */
    function withGitEnv(rest: unknown[]): { options: object; done: Callback } {
        const callback = rest.find((arg): arg is Callback => typeof arg === 'function');
        const given = rest.find((arg) => typeof arg === 'object' && arg !== null) ?? {};
        const callerEnv = Object.entries((given as { env?: NodeJS.ProcessEnv }).env ?? {}).filter(
            ([key]) => !key.startsWith('GIT_'),
        );
        const env = { ...Object.fromEntries(callerEnv), ...gitEnv(home()) };
        const done: Callback = (error, stdout, stderr) => callback?.(error, String(stdout), String(stderr));
        return { options: { ...given, env, encoding: 'utf8' as const }, done };
    }
    function execFile(file: string, args: readonly string[], ...rest: unknown[]): unknown {
        const { options, done } = withGitEnv(rest);
        return actual.execFile(file, args, options, done);
    }
    // `exec` too: a shell GitStep (localCopyRefresh.ts) runs git through it.
    function exec(command: string, ...rest: unknown[]): unknown {
        const { options, done } = withGitEnv(rest);
        return actual.exec(command, options, done);
    }
    // `promisify(execFile)` answers `{ stdout, stderr }` and puts both on its error, as Node's does.
    // `util` is required here, not imported: this runs while this module is still loading
    // (its own `child_process` import is what calls the mock factory).
    const { promisify } = jest.requireActual<typeof import('util')>('util');
    Object.assign(execFile, {
        [promisify.custom]: (file: string, args: readonly string[], options?: object) =>
            new Promise((resolve, reject) => {
                execFile(file, args, options ?? {}, (error: Error | null, stdout: string, stderr: string) =>
                    error ? reject(Object.assign(error, { stdout, stderr })) : resolve({ stdout, stderr }),
                );
            }),
    });
    Object.assign(exec, {
        [promisify.custom]: (command: string, options?: object) =>
            new Promise((resolve, reject) => {
                exec(command, options ?? {}, (error: Error | null, stdout: string, stderr: string) =>
                    error ? reject(Object.assign(error, { stdout, stderr })) : resolve({ stdout, stderr }),
                );
            }),
    });
    return { ...actual, execFile, exec } as unknown as typeof import('child_process');
}

/** Run git in `cwd` and answer its trimmed stdout; git's own chatter on stderr is kept out of the run. */
export function runGit(home: string, cwd: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd, env: gitEnv(home), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** A GitHub https URL, with or without credentials in it, as the code under test builds it. */
const GITHUB_URL = /https:\/\/(?:[^@\s"]+@)?github\.com\/([^/\s"]+)\/([^/\s"]+?)\.git/g;

/**
 * A CommandExecutor that runs git for real, with every `https://github.com/<owner>/<repo>.git`
 * rewritten to `<root>/github/<owner>/<repo>.git`, a local bare repository. Refuses anything
 * that is not a git command (or, with `alsoNode`, Node's own syntax check). `execute` is a jest spy, so a suite can assert what ran.
 */
export function realGitExecutor(
    root: string,
    home: string,
    options: { alsoNode?: boolean } = {},
): ReturnType<typeof createMockCommandExecutor> {
    const execute = async (command: string, opts: ExecuteOptions = {}) => {
        const allowed = command.startsWith('git ') || (options.alsoNode === true && command.startsWith('node --check '));
        if (!allowed) throw new Error(`not a git command: ${command}`);
        const local = command.replace(GITHUB_URL, (_url, owner: string, repo: string) =>
            pathToFileURL(path.join(root, 'github', owner, `${repo}.git`)).href,
        );
        const run = spawnSync('/bin/bash', ['-c', local], { cwd: opts.cwd, env: gitEnv(home), encoding: 'utf8' });
        return { code: run.status, stdout: run.stdout, stderr: run.stderr, duration: 0 };
    };
    return createMockCommandExecutor({ execute: jest.fn(execute) });
}
