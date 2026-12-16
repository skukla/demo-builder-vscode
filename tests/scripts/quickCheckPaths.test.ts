/**
 * The test files nearest a path that is not there (reflect proposal R-125), which `quick_check test`
 * names beside each missing path instead of refusing the whole run. Each case runs in a throwaway
 * folder; the last runs the command on one.
 */

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { nearestTests } from '../../scripts/lib/quickCheckPaths';

const SCRIPT = path.join(__dirname, '../../scripts/quickCheck.mjs');

let root: string;
const touch = (...files: string[]) =>
    files.forEach((file) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), '');
    });

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-check-paths-'));
});

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

describe('nearestTests', () => {
    it('ranks the test files in the nearest folder that is there by how close their names are', () => {
        touch(
            'tests/scripts/quickCheck.test.ts',
            'tests/scripts/quickCheckWait.test.ts',
            'tests/scripts/ledger.test.ts',
            'tests/scripts/sub/quickCheckPaths.test.ts',
            'tests/scripts/helper.ts',
            'tests/other/quickChek.test.ts'
        );

        expect(nearestTests(root, 'tests/scripts/quickChek.test.ts')).toStrictEqual([
            'tests/scripts/quickCheck.test.ts',
            'tests/scripts/quickCheckWait.test.ts',
            'tests/scripts/sub/quickCheckPaths.test.ts',
        ]);
    });

    it('climbs past folders that are not there', () => {
        touch('tests/features/eds/blocks.test.ts');

        expect(nearestTests(root, 'tests/features/eds/nope/deeper/block.test.ts')).toStrictEqual([
            'tests/features/eds/blocks.test.ts',
        ]);
    });

    it('looks in tests/ when the nearest folder holds no test file, as for a source path', () => {
        touch('src/core/sum.ts', 'tests/core/sum.test.ts', 'tests/core/other.test.ts');

        expect(nearestTests(root, 'src/core/summ.ts')).toStrictEqual([
            'tests/core/sum.test.ts',
            'tests/core/other.test.ts',
        ]);
    });

    it('never reads node_modules or a hidden folder, and has nothing for a path outside the repo', () => {
        touch('tests/node_modules/x/a.test.ts', 'tests/.cache/a.test.ts', 'tests/b.test.ts');

        expect([
            nearestTests(root, 'tests/a.test.ts'),
            nearestTests(root, '../a.test.ts'),
        ]).toStrictEqual([['tests/b.test.ts'], []]);
    });
});

describe('quick_check test with a path that is not there', () => {
    it('runs the paths that are there and names the missing one with the nearest test files', () => {
        // A tiny repo of its own, using this repo's installed jest.
        fs.symlinkSync(path.join(__dirname, '../../node_modules'), path.join(root, 'node_modules'));
        fs.writeFileSync(
            path.join(root, 'jest.config.js'),
            "module.exports = { testEnvironment: 'node', transform: {} };\n"
        );
        touch('tests/sum.test.js');
        fs.writeFileSync(
            path.join(root, 'tests/sum.test.js'),
            "test('adds', () => expect(1 + 1).toBe(2));\n"
        );
        // No other jest run to wait for, whatever else this machine is running.
        fs.writeFileSync(path.join(root, 'ps.txt'), '1 /sbin/launchd\n');

        const got = spawnSync('node', [SCRIPT, 'test', 'tests/sum.test.js', 'tests/summ.test.js'], {
            encoding: 'utf8',
            env: {
                ...process.env,
                DBV_QUICK_CHECK_ROOT: root,
                DBV_JEST_PS: path.join(root, 'ps.txt'),
            },
        });

        const lines = got.stdout.trim().split('\n');
        expect([got.status, lines[0], lines.slice(1, 3), lines.at(-1)]).toStrictEqual([
            0,
            'NOT FOUND  tests/summ.test.js. Nearest test files: tests/sum.test.js',
            ['PASS', 'Suites: 1 passed, 0 failed. Tests: 1 passed, 0 failed.'],
            'Not run: 1 path(s) not found, named above.',
        ]);
    });
});
