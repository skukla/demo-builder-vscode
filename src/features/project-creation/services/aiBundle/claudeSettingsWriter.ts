/**
 * Claude Settings Writer
 *
 * Builds and merges `.claude/settings.json` content — the PostToolUse git-sync
 * hook for EDS projects (per-project and home variants) and the edit-preserving
 * merge that keeps a user's own hooks / permissions / env intact on regenerate.
 *
 * Extracted verbatim from `mcpConfigWriter.ts` (which kept the MCP config file
 * writing) to keep both modules under the line budget. `writeMcpConfigs` is
 * the production consumer of `generateClaudeSettings` + `mergeClaudeSettings` +
 * `readExistingSettings`; `homeAiContextWriter` consumes
 * `generateHomeClaudeSettings`.
 *
 * The PostToolUse hook reads the tool-call JSON on STDIN and takes
 * `tool_input.file_path`, matching every hook in this repo's own
 * `.claude/hooks/`. It previously read a `$CLAUDE_TOOL_INPUT` env var that
 * Claude Code never sets, so it silently did nothing; the extractor is now
 * pinned by tests that EXECUTE it rather than grep the command string.
 * The hook decides WHETHER to push; the push is `dist/storefront-push.js`, the
 * entry point `sync_storefront` uses (EDS-131; see `buildPushCall`).
 */

import * as path from 'path';
import { projectNeedsAppBuilderTooling } from './aiToolingGate';
import { COMPONENT_IDS } from '@/core/constants';
import { KEPT_CLASH_MARK } from '@/features/eds/services/storefront/keptClashMark';
import type { Project } from '@/types/base';

// ─── Claude Settings types ────────────────────────────────────────────────────

interface HookEntry {
    type: string;
    command: string;
}

interface HookMatcher {
    matcher: string;
    hooks: HookEntry[];
}

export interface ClaudeSettings {
    hooks?: {
        PreToolUse?: HookMatcher[];
        PostToolUse?: HookMatcher[];
    };
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Stable signature of the Demo-Builder aio-global-selection guard — a fixed
 * phrase in its refusal message. Same role as GIT_SYNC_SIGNATURE: find and
 * refresh our own PreToolUse entry among a user's hooks without a marker field.
 */
const AIO_GUARD_SIGNATURE = 'Demo Builder targets Adobe orgs per-operation';

/**
 * Matcher for the commerce-extensibility MCP tools that read/write the
 * aio CLI's process-global org selection. The extension deliberately stopped
 * using that global state (per-operation targeting via withOrgContext); these
 * tools re-introduce it, and a single unwrapped write once deployed a mesh
 * into a DELETED project for two days (ai-surface phase 6, measured incident).
 * Anchored full-match so aio-app-deploy and friends never collide.
 */
const AIO_GUARD_MATCHER =
    '^mcp__commerce-extensibility__(aio-configure-global|aio-app-use|aio-where)$';

/**
 * The guarded tool, as either agent names it, matched against the payload's tool
 * NAME field only.
 *
 * Claude Code names an MCP tool `mcp__<server>__<tool>`; Copilot names the same
 * tool `<server>-<tool>`. The field is `tool_name` in Claude's payload and may be
 * `toolName` in Copilot's (its exact keys are unverified, so both spellings are
 * accepted). Anchoring on the FIELD rather than anywhere in the payload is what
 * keeps an edit that merely writes about these tools from being refused.
 */
const AIO_GUARD_PAYLOAD_RE =
    '"tool_?[nN]ame"[[:space:]]*:[[:space:]]*"(mcp__commerce-extensibility__|commerce-extensibility-)' +
    '(aio-configure-global|aio-app-use|aio-where)"';

/**
 * The PreToolUse guard entry: exit 2 blocks the call, and stderr tells the agent
 * which Demo Builder tools do the job without touching the CLI's global selection.
 *
 * The command READS THE PAYLOAD AND DECIDES FOR ITSELF, and its default answer is
 * "not mine" (exit 0). It used to be a bare `echo; exit 2` that trusted its
 * matcher, which is safe only where matchers are honoured:
 *   - VS Code's Local agent reads Claude-format hooks and ignores matchers, so the
 *     bare form denied EVERY tool call in the project;
 *   - Copilot CLI honours neither the matcher nor `mcp__server__tool`, so the guard
 *     never fired at all and the incident it exists to prevent came back.
 * It still interpolates no path and needs no Node, so there is nothing
 * project-specific to get wrong, and an empty or unparseable payload passes.
 */
function buildAioGlobalGuardHook(): HookMatcher {
    const message =
        `${AIO_GUARD_SIGNATURE} (withOrgContext); the aio global selection this ` +
        'tool touches is not used by Demo Builder and desyncs its deploys. Use the ' +
        'demo-builder MCP tools instead: get_project_status for org/project context, ' +
        'deploy_mesh / deploy_integration for deploys.';
    const command =
        `IN=$(cat); printf '%s' "$IN" | grep -Eq '${AIO_GUARD_PAYLOAD_RE}' || exit 0; ` +
        `echo "${message}" >&2; exit 2`;
    return {
        matcher: AIO_GUARD_MATCHER,
        hooks: [{ type: 'command', command }],
    };
}

/** True when a PreToolUse entry is the Demo-Builder aio-global guard. */
function isAioGuardHook(entry: HookMatcher | undefined): boolean {
    const hooks = Array.isArray(entry?.hooks) ? entry.hooks : [];
    return hooks.some(
        (h) => typeof h?.command === 'string' && h.command.includes(AIO_GUARD_SIGNATURE),
    );
}

/**
 * Generate .claude/settings.json with PostToolUse git sync hook.
 * Hook is only added when the project has an EDS storefront with a local path
 * and that path (and `nodePath`, interpolated into the hook) contains no shell
 * metacharacters.
 *
 * `nodePath` is the already-resolved Node binary (see `resolveNodePath` in
 * `mcpConfigWriter`) used by the hook's `node -e` tool-input extractor and to
 * run the push program in `distPath` (the extension's `dist`, as `.mcp.json`'s
 * proxy entry uses; the activation sweep rewrites both when it moves).
 */
export function generateClaudeSettings(project: Project, nodePath: string, distPath: string): ClaudeSettings {
    const hooks: NonNullable<ClaudeSettings['hooks']> = {};

    const storefrontPath = resolveStorefrontPath(project);
    if (storefrontPath) {
        const command = buildGitSyncCommand(storefrontPath, nodePath, distPath);
        if (command) {
            hooks.PostToolUse = [
                {
                    matcher: 'Write|Edit',
                    hooks: [{ type: 'command', command }],
                },
            ];
        }
        // else: path contained shell metacharacters — skip git-sync for safety
    }

    // The aio-global guard rides the same predicate as the ai-defaults entries
    // that install the commerce-extensibility MCP — the tools it guards exist
    // exactly when that tooling does. Independent of the storefront path: a
    // mesh-only project has no storefront but does have the guarded tools.
    if (projectNeedsAppBuilderTooling(project)) {
        hooks.PreToolUse = [buildAioGlobalGuardHook()];
    }

    return Object.keys(hooks).length > 0 ? { hooks } : {};
}

/**
 * Stable signature of the Demo-Builder git-sync PostToolUse hook — the commit
 * message it always emits. Used to find (and refresh, not duplicate) our own
 * entry among a user's `.claude/settings.json` PostToolUse hooks without a
 * separate marker field (the Claude Code hook schema has none).
 */
const GIT_SYNC_SIGNATURE = 'AI: sync files';

/** True when a PostToolUse entry is the Demo-Builder git-sync hook. */
function isGitSyncHook(entry: HookMatcher | undefined): boolean {
    // Guard the shape — this parses a user-authored file; a malformed entry must
    // not throw and abort the whole regenerate.
    const hooks = Array.isArray(entry?.hooks) ? entry.hooks : [];
    return hooks.some(
        (h) => typeof h?.command === 'string' && h.command.includes(GIT_SYNC_SIGNATURE),
    );
}

/**
 * Merge the Demo-Builder git-sync hook into an existing settings.json,
 * preserving everything the user owns (permissions, env, other hook types, and
 * their own PostToolUse hooks). Our git-sync entry is dropped-then-re-added so a
 * changed storefront path refreshes it rather than duplicating; when `desired`
 * carries no git-sync hook (non-EDS / unsafe path) ours is simply removed and the
 * rest of the user's settings survive (vs the old wholesale overwrite with `{}`).
 */
export function mergeClaudeSettings(
    existing: Record<string, unknown>,
    desired: ClaudeSettings,
): Record<string, unknown> {
    const merged: Record<string, unknown> = { ...existing };

    const existingHooks = { ...((existing.hooks as Record<string, unknown>) ?? {}) };

    // One rule per managed list: keep the user's own entries, drop any prior
    // Demo-Builder entry (found by its signature), append the desired one — so
    // ours refreshes rather than duplicates and the user's survive verbatim.
    mergeHookList(existingHooks, 'PostToolUse', desired.hooks?.PostToolUse, isGitSyncHook);
    mergeHookList(existingHooks, 'PreToolUse', desired.hooks?.PreToolUse, isAioGuardHook);

    if (Object.keys(existingHooks).length > 0) {
        merged.hooks = existingHooks;
    } else {
        delete merged.hooks;
    }
    return merged;
}

/**
 * Merge one hook list in place on `existingHooks`: user entries (per `isOurs`
 * = false) survive, our prior entry is dropped, the desired our-entries are
 * appended, and an empty result deletes the key.
 */
function mergeHookList(
    existingHooks: Record<string, unknown>,
    key: 'PreToolUse' | 'PostToolUse',
    desiredList: HookMatcher[] | undefined,
    isOurs: (entry: HookMatcher | undefined) => boolean,
): void {
    const existingList = Array.isArray(existingHooks[key])
        ? (existingHooks[key] as HookMatcher[])
        : [];
    const userEntries = existingList.filter((entry) => !isOurs(entry));
    const ourDesired = (desiredList ?? []).filter(isOurs);
    const next = [...userEntries, ...ourDesired];
    if (next.length > 0) {
        existingHooks[key] = next;
    } else {
        delete existingHooks[key];
    }
}

/**
 * Generate .claude/settings.json for the SINGLE home Chat (rooted at the Demo
 * Builder projects root). Installs a project-aware PostToolUse git-sync hook
 * that auto-commits/pushes storefront edits made anywhere under the projects
 * root — the home analogue of the per-project hook.
 *
 * Returns `{}` (no hook) when `projectsRoot` (or `nodePath`, interpolated into
 * the hook) contains shell metacharacters — an attacker-controlled value must
 * not become part of an executed shell command.
 *
 * `nodePath` is the already-resolved Node binary (see `resolveNodePath` in
 * `mcpConfigWriter`) used by the hook's `node -e` tool-input extractor, and
 * `distPath` holds the push program (see {@link generateClaudeSettings}).
 */
export function generateHomeClaudeSettings(projectsRoot: string, nodePath: string, distPath: string): ClaudeSettings {
    const hooks: NonNullable<ClaudeSettings['hooks']> = {
        // The home Chat can address ANY project by name, including ones with
        // App Builder tooling, so the aio-global guard ships unconditionally
        // (static command — no path interpolation, nothing to guard).
        PreToolUse: [buildAioGlobalGuardHook()],
    };

    const command = buildHomeGitSyncCommand(projectsRoot, nodePath, distPath);
    if (command) {
        hooks.PostToolUse = [
            {
                matcher: 'Write|Edit',
                hooks: [{ type: 'command', command }],
            },
        ];
    }
    // else: root contained shell metacharacters — skip git-sync for safety

    return { hooks };
}

/**
 * Read + parse an existing `.claude/settings.json` content string. Returns `{}`
 * when the content is absent or unparseable — a broken file can't be merged
 * into, and Claude Code couldn't read it either, so a fresh write is the safe
 * recovery.
 */
export function parseExistingSettings(content: string | undefined): Record<string, unknown> {
    if (content === undefined) return {};
    try {
        const parsed = JSON.parse(content);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

// ─── Private helpers ──────────────────────────────────────────────────────────

function resolveStorefrontPath(project: Project): string | undefined {
    return project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.path;
}

/**
 * Shell metacharacters that could enable injection in the hook command.
 * Includes: quotes/backtick (`"'\`), variable expansion ($), command separators (;|&),
 * redirects (<>), escapes (\\), globs (*?[]), process substitution ((){}), and newlines.
 *
 * Whitespace is allowed — macOS users often have paths containing spaces
 * (e.g., `/Users/Some User/...`), and the command quotes the path properly.
 */
const SHELL_METACHAR_RE = /["`$;|&<>\n\r\\'*?[\](){}]/;

/**
 * Build the shell snippet that extracts the edited file path from the
 * PostToolUse payload into `$TOOL_FILE`.
 *
 * Reads the tool-call JSON from STDIN, which is how Claude Code delivers it.
 * This previously read `process.env.CLAUDE_TOOL_INPUT` — an env var Claude Code
 * does not set — so `TOOL_FILE` was always empty, the path guard never matched,
 * and the hook silently did nothing on every EDS project ever generated. The
 * original author flagged the assumption as unverified; it was wrong.
 *
 * Ground truth is this repo's own `.claude/hooks/`: all nine read stdin and take
 * `tool_input.file_path`, and `format-on-edit.sh` is the same
 * PostToolUse/`Edit|Write` pair as this hook.
 *
 * Parsed with a single `node -e` invocation using the already-resolved Node
 * binary (the same one the MCP proxy depends on) — no `jq`/`python3`/`grep`+`sed`
 * cascade. The Node one-liner:
 *   - reads fd 0 to end (defaulting to `"{}"` when empty),
 *   - `JSON.parse`s it inside try/catch (parse failure ⇒ prints nothing),
 *   - recursively finds the FIRST string-valued `file_path` (or `filePath`) at any
 *     nesting depth (parity with the old `.. | .file_path` recursion; Claude passes
 *     it at `tool_input.file_path`, and Copilot's own key spelling is unverified, so
 *     the camelCase spelling is accepted too),
 *   - writes that path (or empty string) to stdout with NO trailing newline.
 *
 * The JS contains NO single-quote characters, so the whole `-e '…'` is wrapped
 * in single quotes with no escaping. `nodePath` is interpolated double-quoted.
 * Shared by the per-project and the home git-sync hooks. Callers guard
 * `nodePath` with `SHELL_METACHAR_RE` before interpolating it here.
 */
function buildToolFileExtraction(nodePath: string): string {
    // No single quotes anywhere in this script — it is wrapped in single quotes
    // for the shell. Double quotes only. Reads the payload from stdin, recurses
    // for the first string file_path, and writes it with no trailing newline.
    const script =
        `try{` +
        `var o=JSON.parse(require("fs").readFileSync(0,"utf8")||"{}");` +
        `var f=function(v){` +
        `if(v&&typeof v==="object"){` +
        `if(typeof v.file_path==="string")return v.file_path;` +
        `if(typeof v.filePath==="string")return v.filePath;` +
        `for(var k in v){var r=f(v[k]);if(typeof r==="string")return r}` +
        `}` +
        `return null` +
        `};` +
        `var p=f(o);` +
        `if(typeof p==="string")process.stdout.write(p)` +
        `}catch(e){}`;

    return `TOOL_FILE=$("${nodePath}" -e '${script}'); `;
}

/**
 * The push, as the hook runs it: Demo Builder's push program on the (already quoted) storefront
 * with the fixed message {@link isGitSyncHook} finds. It used to be a bare `git add -A && git
 * commit && git push`, which skipped bringing the copy up to GitHub and pushed whatever an
 * `npm install` put back over a Demo Builder fix (EDS-131). Callers guard every path first.
 */
function buildPushCall(nodePath: string, distPath: string, quotedTarget: string): string {
    const program = path.join(distPath, 'storefront-push.js');
    return `"${nodePath}" "${program}" ${quotedTarget} "${GIT_SYNC_SIGNATURE}"`;
}

/** True when any value interpolated into a hook command could break out of its quotes. */
function anyUnsafe(...values: string[]): boolean {
    return values.some((value) => SHELL_METACHAR_RE.test(value));
}

/**
 * Build the PostToolUse git sync shell command for the storefront path.
 *
 * Returns an empty string (no hook installed) if `storefrontPath` contains
 * shell metacharacters — an attacker-controlled path must not become part of
 * an executed shell command.
 *
 * Extracts the edited file into `$TOOL_FILE` (see `buildToolFileExtraction`),
 * then commits + pushes only when that file is under the storefront path.
 *
 * Plain POSIX sh: `case` for the prefix test, not bash's `[[ … == …* ]]`. The hook runs under
 * `/bin/sh`, which is dash on Linux, where `[[` does not exist; the test failed there and
 * nothing was ever pushed (CI on Linux, every run since 2026-10-29). macOS's sh is bash, which
 * is why it worked locally.
 *
 * `nodePath` is interpolated into the extractor command, so it is subject to
 * the same `SHELL_METACHAR_RE` guard as `storefrontPath`.
 */
function buildGitSyncCommand(storefrontPath: string, nodePath: string, distPath: string): string {
    if (anyUnsafe(storefrontPath, nodePath, distPath)) {
        // Unsafe path — skip hook rather than risk shell injection
        return '';
    }

    // SHELL_METACHAR_RE already rejects any quote characters, so no further
    // escaping of storefrontPath is needed before interpolating into double-quoted
    // shell arguments. The double quotes preserve any spaces.
    const quoted = `"${storefrontPath}"`;

    return (
        buildToolFileExtraction(nodePath) +
        // Not while a storefront update's clash is kept in the copy for fixing: the copy
        // holds the half-applied update, and the first edit pushed all of it (2026-10-21).
        `case "$TOOL_FILE" in ${quoted}*) ` +
        `if [ ! -e ${quoted}/.git/${KEPT_CLASH_MARK} ]; then ` +
        `${buildPushCall(nodePath, distPath, quoted)}; fi ;; esac`
    );
}

/**
 * The home hook's own-storefront guard (step 6 of {@link buildHomeGitSyncCommand}).
 *
 * `PROJ` is the first directory under the root on the way to `$TOP`: the project.
 * The Node one-liner reads that project's `.demo-builder.json` and prints the
 * resolved path of its Edge Delivery storefront, or nothing. Like the extractor,
 * the script holds no single quotes, so it sits in one single-quoted `-e`
 * argument; the manifest path arrives as `process.argv[1]`.
 */
function buildOwnStorefrontGuard(quotedRoot: string, nodePath: string): string {
    const script =
        `try{` +
        `var fs=require("fs");` +
        `var m=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));` +
        `var i=m&&m.componentInstances&&m.componentInstances["${COMPONENT_IDS.EDS_STOREFRONT}"];` +
        `if(i&&typeof i.path==="string")process.stdout.write(fs.realpathSync(i.path))` +
        `}catch(e){}`;
    return (
        `PROJ="\${TOP#${quotedRoot}/}"; PROJ=${quotedRoot}/"\${PROJ%%/*}"; ` +
        `SF=$("${nodePath}" -e '${script}' "$PROJ/.demo-builder.json"); ` +
        `[ -n "$SF" ] && [ "$SF" = "$TOP" ] || exit 0; `
    );
}

/**
 * Build the project-aware PostToolUse git-sync command for the SINGLE home Chat
 * (rooted at the Demo Builder projects root). Auto-commits/pushes a storefront
 * edit made anywhere under `<root>/<project>/...` — the home analogue of the
 * per-project `buildGitSyncCommand`.
 *
 * Unlike the per-project hook (which targets one fixed storefront path), the
 * home Chat can edit ANY project under the root, so this command resolves the
 * enclosing git repo at runtime and applies layered safety guards:
 *
 *   1. Returns `''` (no hook) if `projectsRoot` (or `nodePath`, interpolated into
 *      the extractor) contains shell metacharacters — an attacker-controlled
 *      value must never become part of a shell command. Same guard as
 *      `buildGitSyncCommand`.
 *   2. Extracts the edited file into `$TOOL_FILE`; `[ -z … ] && exit 0` bails
 *      when nothing was edited or the payload couldn't be parsed.
 *   3. Resolves the enclosing repo via `git rev-parse --show-toplevel` from the
 *      edited file's directory; `|| exit 0` bails when the file isn't in a repo.
 *   4. ROOT-SCOPE guard: `case "$TOP" in "<root>"/*) … *) exit 0` — only proceed
 *      when the repo top is strictly UNDER the projects root. `"<root>"/*`
 *      requires a subpath, so the root itself (and files written directly under
 *      it, e.g. `.claude/`) never trigger a commit.
 *   5. REMOTE guard: `git remote get-url origin || exit 0` — only repos that
 *      have an `origin` remote. Never commit+push a random non-remote repo a user
 *      happens to have under root.
 *   6. OWN-STOREFRONT guard: the repo top must be the path the enclosing
 *      project's manifest records for its Edge Delivery storefront, read with
 *      the same Node binary and compared after resolving symlinks (git answers
 *      `--show-toplevel` resolved). An origin alone proves nothing: a headless
 *      storefront, a mesh or an App Builder app is a clone whose origin is its
 *      SOURCE, a shared repository, and without this guard an agent's edit there
 *      was committed and pushed to that source with no confirmation (found
 *      2026-09-15). No manifest, or no storefront in it, means no push.
 *   7. KEPT-CLASH guard: no commit while the copy holds a storefront update's clash kept
 *      for fixing (`keptClashMark`). The copy then holds the whole half-applied update,
 *      and an agent's first edit to the clashed file committed and pushed all of it,
 *      past `finish_storefront_update`'s check (2026-10-21, Tailspin).
 *   8. Push the resolved repo top through Demo Builder's push program (EDS-131).
 *      The guards above decide WHETHER; the program brings the copy up to GitHub,
 *      puts back a fix an `npm install` undid, and commits and pushes.
 *
 * The root is double-quoted everywhere it is interpolated. The metachar guard
 * already rejects quotes, so quoting is purely to preserve spaces in the path.
 */
export function buildHomeGitSyncCommand(projectsRoot: string, nodePath: string, distPath: string): string {
    if (anyUnsafe(projectsRoot, nodePath, distPath)) {
        // Unsafe root — skip hook rather than risk shell injection
        return '';
    }

    // SHELL_METACHAR_RE already rejects any quote characters, so no further
    // escaping is needed before interpolating into double-quoted shell
    // arguments. The double quotes preserve any spaces in the root path.
    const quotedRoot = `"${projectsRoot}"`;

    return (
        buildToolFileExtraction(nodePath) +
        `[ -z "$TOOL_FILE" ] && exit 0; ` +
        `TOP=$(git -C "$(dirname "$TOOL_FILE")" rev-parse --show-toplevel 2>/dev/null) || exit 0; ` +
        `case "$TOP" in ${quotedRoot}/*) ;; *) exit 0 ;; esac; ` +
        `git -C "$TOP" remote get-url origin >/dev/null 2>&1 || exit 0; ` +
        buildOwnStorefrontGuard(quotedRoot, nodePath) +
        // 7. KEPT-CLASH guard: see buildGitSyncCommand.
        `[ -e "$TOP/.git/${KEPT_CLASH_MARK}" ] && exit 0; ` +
        buildPushCall(nodePath, distPath, '"$TOP"')
    );
}
