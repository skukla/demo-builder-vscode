/**
 * Patch target policy
 *
 * Decides which files a code patch is permitted to modify.
 *
 * Code patches are fetched from a public repo (`skukla/eds-demo-patches`) and
 * their `replacement` content is written into the colleague's storefront repo,
 * where it runs in demo audiences' browsers. Until this check existed, nothing
 * constrained the `target` field — a ledger entry naming `package.json` or
 * `.github/workflows/*` would be written as readily as `blocks/header/header.js`.
 * Those two are the reason this matters: a dependency addition executes
 * arbitrary code at install time, and write access to a workflow is write
 * access to that repository's secrets.
 *
 * This lives in the extension on purpose. Branch protection and CI on the
 * patches repo fail at exactly the moment they are needed, because an account
 * compromise takes the workflow with it too. A check at the point of
 * consumption is the only one that holds.
 *
 * The allowlist matches actual usage rather than anticipated usage: JavaScript
 * under `blocks/` or `scripts/`, and a block's own stylesheet under `blocks/`.
 * The stylesheet was added deliberately (EDS-82, EDS-83: the demo team's tabs
 * and table use colours the B2B template never defines); a block's JavaScript
 * can already set any style, so it lets a patch do nothing it could not before.
 * A future patch outside that fails loudly through the patch report, and the
 * rule gets widened deliberately.
 *
 * NOTE: the same rule is enforced independently in the `eds-demo-patches` CI
 * validator. That duplication is intentional — CI protects the repo, this
 * protects the user, and they must not depend on each other.
 *
 * @module features/eds/services/patches/patchTargetPolicy
 */

import { plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';

/** Directory prefixes a patch may write into. Trailing slash is load-bearing:
 *  it stops `blocksy/…` from matching `blocks`. */
const ALLOWED_PREFIXES = ['blocks/', 'scripts/'] as const;

/** JavaScript, anywhere under the prefixes. */
const ALLOWED_EXTENSION = plain('.js');

/** A stylesheet, only under `blocks/` (where each block keeps its own). */
const STYLESHEET_EXTENSION = plain('.css');
const STYLESHEET_PREFIX = plain('blocks/');

export interface PatchTargetVerdict {
    allowed: boolean;
    /** Present on every refusal — surfaced through the patch report. */
    reason?: string;
}

const ALLOW: PatchTargetVerdict = { allowed: true };

function refuse(reason: PlainText): PatchTargetVerdict {
    return { allowed: false, reason };
}

/**
 * Check whether a patch may modify the given repo-relative path.
 *
 * @param target - Repo-relative path from a patch ledger entry
 * @returns Whether the write is permitted, and why not when it isn't
 */
export function checkPatchTarget(target: string): PatchTargetVerdict {
    if (!target || target.trim().length === 0) {
        return refuse(plain('Patch target is empty'));
    }

    // Checked before anything else: a leading slash or a traversal segment can
    // carry a path out of the repo entirely, so neither is worth normalizing.
    if (target.startsWith('/')) {
        return refuse(plainLine`Patch target '${plainName(target)}' is an absolute path`);
    }
    if (target.includes('..') || target.includes('\\')) {
        return refuse(plainLine`Patch target '${plainName(target)}' contains a path escape`);
    }

    if (!ALLOWED_PREFIXES.some((prefix) => target.startsWith(prefix))) {
        return refuse(
            plainLine`Patch target '${plainName(target)}' is outside the permitted directories (${plainList(ALLOWED_PREFIXES.map(plainName))})`,
        );
    }

    if (target.endsWith(STYLESHEET_EXTENSION)) {
        return target.startsWith(STYLESHEET_PREFIX)
            ? ALLOW
            : refuse(plainLine`Patch target '${plainName(target)}' is a stylesheet outside ${STYLESHEET_PREFIX}`);
    }

    if (!target.endsWith(ALLOWED_EXTENSION)) {
        return refuse(
            plainLine`Patch target '${plainName(target)}' is not a ${ALLOWED_EXTENSION} file (or a ${STYLESHEET_EXTENSION} file under ${STYLESHEET_PREFIX})`,
        );
    }

    return ALLOW;
}
