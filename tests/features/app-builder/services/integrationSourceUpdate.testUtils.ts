/** Shared by the integrationSourceUpdate suites, which all drive real git in a temp directory. */

import { spawnSync } from 'child_process';
import { gitEnv } from '../../../helpers/realGit';
import type { GitRunner } from '@/features/app-builder/services/integrationSourceUpdate';

/** The runner the code under test gets: real git with `home` as HOME, and nothing but git. */
export function realGitRunner(home: string): jest.MockedFunction<GitRunner> {
    return jest.fn(async (command: string, cwd: string) => {
        if (!command.startsWith('git ')) throw new Error(`not a git command: ${command}`);
        const run = spawnSync('/bin/bash', ['-c', command], { cwd, env: gitEnv(home), encoding: 'utf8' });
        return { code: run.status, stdout: run.stdout, stderr: run.stderr };
    });
}
