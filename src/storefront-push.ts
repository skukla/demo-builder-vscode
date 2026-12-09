/**
 * `dist/storefront-push.js`: the program the generated PostToolUse hook runs to push an
 * agent's storefront edit (EDS-131). `node storefront-push.js <storefront> <message>`.
 *
 * A script, so nothing in it is testable: the work is in `storefrontPushHook.ts`.
 *
 * IMPORTANT: this file MUST NOT import 'vscode': it runs as its own process.
 */

import { runStorefrontPushHook } from '@/features/eds/services/storefront/storefrontPushHook';

void runStorefrontPushHook(process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
}).then((code) => {
    process.exitCode = code;
});
