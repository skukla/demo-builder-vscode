/**
 * GitHub access for a template sync, built from a fake secret store: the real token
 * service and file operations, so the shape is the one the service declares
 * (`GitHubAccess`) and nothing is cast. No network call is made until something is
 * read or written, and the suites that use this fake those calls where they happen.
 */

import type * as vscode from 'vscode';
import { GitHubFileOperations } from '@/features/eds/services/github/githubFileOperations';
import { GitHubTokenService } from '@/features/eds/services/github/githubTokenService';
import type { GitHubAccess } from '@/features/updates/services/templateSyncTypes';
import type { Logger } from '@/types/logger';

export function githubAccessFor(secrets: vscode.SecretStorage, logger: Logger): GitHubAccess {
    const tokenService = new GitHubTokenService(secrets, logger);
    return {
        tokenService,
        // The write check before a clone (EDS-129) answers yes here; a suite about a
        // refused sign-in steers it (templateSyncService-writeAccess.test.ts).
        repoOperations: { checkRepositoryAccess: async () => ({ hasAccess: true }) },
        fileOperations: new GitHubFileOperations(tokenService, logger),
    };
}

/**
 * The same access with a token held in memory rather than read from the store: the suites
 * that drive real git against a local remote. Nobody asks who is signed in, because the
 * write check above answers yes.
 */
export function withFixedToken(access: GitHubAccess): GitHubAccess {
    return {
        ...access,
        tokenService: {
            getToken: async () => ({ token: 'gh-token', tokenType: 'bearer', scopes: [] }),
            validateToken: async () => ({ valid: false }),
        },
    };
}
