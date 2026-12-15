/**
 * levelLocalCopy — after the extension writes to the storefront repository through GitHub's API
 * (config sync, a reset), the project's local copy is brought level with GitHub when that is
 * safe, so its next push is not refused as behind (EDS-133). Run against real git.
 *
 * WHY REAL GIT. The bug is what git refuses: a push from a copy that is behind, a fast-forward
 * over an untracked file. A scripted git answers whatever it is told. "GitHub" is a local bare
 * repository; the copy is a clone of it.
 *
 * SAFETY. Every git process runs with every `GIT_*` variable removed and HOME in the temp root
 * (`tests/helpers/realGit.ts`), including the `execFile` calls `syncAndPublish` makes.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { syncAndPublish } from '@/features/eds/services/storefront/storefrontSyncService';
import { levelLocalCopy } from '@/features/updates/services/localCopyLevel';
import type { GitStep } from '@/features/updates/services/templateMergeBase';
import { createMockLogger } from '../../../helpers/loggerFake';
import { realGitExecutor, runGit } from '../../../helpers/realGit';

let mockHome = '';
jest.mock('child_process', () =>
    jest.requireActual('../../../helpers/realGit').childProcessWithGitEnv(() => mockHome)
);

const REAL_GIT_TIMEOUT_MS = 60_000;
const SC_REPO = 'example-owner/demo-storefront';
const NO_PATCHES = async () => ({ live: [], complete: true });
/** The token service's shape, answering one token (or none). */
const tokensOf = (token?: string) => ({ getToken: async () => (token ? { token } : undefined) });

let root: string;
let upstream: string;
let local: string;
let localGit: GitStep;

function git(cwd: string, ...args: string[]): string {
    return runGit(mockHome, cwd, ...args);
}

function write(dir: string, file: string, content: string): void {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
}

/** A commit made on "GitHub" the way the extension's API writes are: never in the local copy. */
function commitOnGitHub(files: Record<string, string>, message: string): string {
    for (const [file, content] of Object.entries(files)) write(upstream, file, content);
    git(upstream, 'add', '-A');
    git(upstream, 'commit', '-q', '-m', message);
    git(upstream, 'push', '-q', 'origin', 'main');
    return git(upstream, 'rev-parse', 'HEAD');
}

beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'local-level-')));
    mockHome = path.join(root, 'home');
    fs.mkdirSync(mockHome);
    const bare = path.join(root, 'github', `${SC_REPO}.git`);
    fs.mkdirSync(bare, { recursive: true });
    git(bare, 'init', '-q', '--bare', '-b', 'main');
    git(root, 'clone', '-q', bare, 'upstream');
    upstream = path.join(root, 'upstream');
    commitOnGitHub({ 'blocks/header/header.js': 'header 1\n' }, 'Initial commit');
    git(root, 'clone', '-q', bare, 'local');
    local = path.join(root, 'local');
    // The production GitHub URL, pointed at the bare repository above.
    const executor = realGitExecutor(root, mockHome);
    localGit = (command, timeout) => executor.execute(command, { cwd: local, timeout });
});

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

describe('levelLocalCopy', () => {
    it(
        'brings the copy level after a config sync, so the next local push is not refused',
        async () => {
            // What config sync leaves: config.json written locally (untracked) and committed on GitHub.
            const config =
                '{"public":{"default":{"commerce-endpoint":"https://example.com/graphql"}}}\n';
            write(local, 'config.json', config);
            const to = commitOnGitHub(
                { 'config.json': config },
                'chore: sync config.json with mesh endpoint'
            );
            const logger = createMockLogger();
            // Control: the copy starts where the bug left it, one commit behind GitHub.
            git(local, 'fetch', '-q', 'origin');
            expect(git(local, 'rev-list', '--count', 'HEAD..origin/main')).toBe('1');

            const outcome = await levelLocalCopy({
                storefrontPath: local,
                repo: SC_REPO,
                tokens: tokensOf('gh-token'),
                logger,
                logPrefix: '[ConfigSync]',
                git: localGit,
            });

            expect(outcome).toMatchObject({ kind: 'refreshed', to });
            expect(git(local, 'rev-parse', 'HEAD')).toBe(to);
            expect(fs.readFileSync(path.join(local, 'config.json'), 'utf8')).toBe(config);

            // The push that was refused live (EDS-133, then EDS-134) now goes through.
            write(local, 'blocks/hero/hero.js', 'hero\n');
            const pushed = await syncAndPublish({
                storefrontPath: local,
                commitMessage: 'AI: add hero',
                readLivePatches: NO_PATCHES,
            });
            expect(pushed.pushed).toBe(true);
            git(upstream, 'fetch', '-q', 'origin');
            expect(git(upstream, 'rev-parse', 'origin/main')).toBe(git(local, 'rev-parse', 'HEAD'));
        },
        REAL_GIT_TIMEOUT_MS
    );

    it(
        'leaves the copy as it is, and logs why, when it holds a change GitHub does not have',
        async () => {
            commitOnGitHub({ 'config.json': '{"v":2}\n' }, 'chore: sync config.json');
            const head = git(local, 'rev-parse', 'HEAD');
            write(local, 'blocks/header/header.js', 'the SC edited this\n');
            const logger = createMockLogger();

            const outcome = await levelLocalCopy({
                storefrontPath: local,
                repo: SC_REPO,
                tokens: tokensOf('gh-token'),
                logger,
                logPrefix: '[EdsReset]',
                git: localGit,
            });

            expect(outcome).toMatchObject({ kind: 'left', files: ['blocks/header/header.js'] });
            expect(git(local, 'rev-parse', 'HEAD')).toBe(head);
            expect(fs.readFileSync(path.join(local, 'blocks/header/header.js'), 'utf8')).toBe(
                'the SC edited this\n'
            );
            // The reason that goes to the log is the outcome's own; the log line's wording is not pinned.
            expect((outcome as { reason: string }).reason).toContain('blocks/header/header.js');
            expect(logger.info).toHaveBeenCalledTimes(1);
        },
        REAL_GIT_TIMEOUT_MS
    );

    it('does nothing without a GitHub token', async () => {
        const gitStep = jest.fn();
        const outcome = await levelLocalCopy({
            storefrontPath: local,
            repo: SC_REPO,
            tokens: tokensOf(undefined),
            logger: createMockLogger(),
            logPrefix: '[X]',
            git: gitStep,
        });
        expect(outcome).toBeUndefined();
        expect(gitStep).not.toHaveBeenCalled();
    });

    it('does nothing when the token cannot be read', async () => {
        const gitStep = jest.fn();
        const outcome = await levelLocalCopy({
            storefrontPath: local,
            repo: SC_REPO,
            tokens: { getToken: () => Promise.reject(new Error('keychain locked')) },
            logger: createMockLogger(),
            logPrefix: '[X]',
            git: gitStep,
        });
        expect(outcome).toBeUndefined();
        expect(gitStep).not.toHaveBeenCalled();
    });

    it('does nothing when the folder is not a git repository', async () => {
        const gitStep = jest.fn();
        const outcome = await levelLocalCopy({
            storefrontPath: path.join(root, 'nowhere'),
            repo: SC_REPO,
            tokens: tokensOf('t'),
            logger: createMockLogger(),
            logPrefix: '[X]',
            git: gitStep,
        });
        expect(outcome).toBeUndefined();
        expect(gitStep).not.toHaveBeenCalled();
    });

    it('never throws: a git failure is logged as a warning', async () => {
        const logger = createMockLogger();
        const outcome = await levelLocalCopy({
            storefrontPath: local,
            repo: SC_REPO,
            tokens: tokensOf('t'),
            logger,
            logPrefix: '[X]',
            git: jest.fn().mockRejectedValue(new Error('spawn failed')),
        });
        expect(outcome).toBeUndefined();
        expect(logger.warn).toHaveBeenCalledTimes(1);
    });
});
