/**
 * What `scripts/quickCheck.mjs` does when the checkout it works on has no packages: `npm ci`
 * there, once, then carry on (reflect proposal R-124). A new worktree has none, and every jest or
 * eslint run in it ended in a missing-module stack until someone installed by hand.
 *
 * The rules, each one required:
 *   - `npm ci` only, never `npm install`: it installs exactly what package-lock.json names;
 *   - `--ignore-scripts` on the command line, so install scripts stay off even in a checkout
 *     whose `.npmrc` does not say so (this repo's does);
 *   - only where package.json and package-lock.json both are, and `--prefix` set to that folder,
 *     so npm never walks up and installs into a parent folder;
 *   - never in a folder Claude Code loads a plugin from (its live checkout);
 *   - one try per run (the caller calls this once), stopped at `NPM_CI_TIMEOUT_MS`;
 *   - the output goes to a log, and every message names it.
 *
 * Plain CommonJS so a jest suite and a `.mjs` script can both load it. Declarations:
 * `quickCheckInstall.d.ts`.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { CouldNotRun, REPORTS } = require('./quickCheck');

/** How long `npm ci` may take. A full install here took 8 s on 2026-12-16; this is room, not a guess. */
const NPM_CI_TIMEOUT_MS = 5 * 60 * 1000;
const LOG = path.join(REPORTS, 'npm-ci.log');
const JEST = path.join('node_modules', '.bin', 'jest');
const PLUGINS_DIR = path.join(os.homedir(), '.claude', 'plugins');

/** A JSON file's content, or undefined when it is not there. */
function readJson(file) {
    if (!fs.existsSync(file)) return undefined;
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        throw new CouldNotRun(
            `quick_check could not read ${file} (${error.message}), so it cannot tell whether this ` +
                'checkout is the live checkout of a plugin, and will not install.'
        );
    }
}

/** The folders Claude Code loads plugins from: directory marketplaces and installed plugins. */
function pluginFolders(pluginsDir) {
    const marketplaces = Object.values(readJson(path.join(pluginsDir, 'known_marketplaces.json')) ?? {});
    const installed = Object.values(readJson(path.join(pluginsDir, 'installed_plugins.json'))?.plugins ?? {});
    return [
        ...marketplaces.flatMap((m) => (m?.source?.source === 'directory' ? [m.source.path, m.installLocation] : [])),
        ...installed.flat().map((p) => p?.installPath),
    ].filter((folder) => typeof folder === 'string' && folder !== '');
}

const real = (folder) => (fs.existsSync(folder) ? fs.realpathSync(folder) : path.resolve(folder));

/** The plugin folder `root` is, or is inside; undefined when none. */
function pluginHolding(root, pluginsDir) {
    const at = real(root);
    return pluginFolders(pluginsDir).find((folder) => {
        const inside = path.relative(real(folder), at);
        return inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside));
    });
}

/** Refuse what the rules above forbid; say nothing when an install may go ahead. */
function refuseUnsafe(root, pluginsDir) {
    for (const file of ['package.json', 'package-lock.json']) {
        if (!fs.existsSync(path.join(root, file))) {
            throw new CouldNotRun(
                `${JEST} is missing, and there is no ${file} in ${root}, so quick_check will not ` +
                    'install. Install the packages there yourself.'
            );
        }
    }
    const plugin = pluginHolding(root, pluginsDir);
    if (plugin) {
        throw new CouldNotRun(
            `${JEST} is missing, and ${root} is the live checkout of a plugin (${plugin}), ` +
                'so quick_check will not install there. Work in a worktree of it.'
        );
    }
}

/**
 * Install the packages with `npm ci` when `node_modules/.bin/jest` is missing from `root`.
 *
 * @param options.run runs a command with its output in `log` (from `root`), stopping it at
 *   `timeoutMs`; answers its exit code and whether it was stopped
 * @param options.pluginsDir Claude Code's plugin records (default `~/.claude/plugins`)
 * @throws CouldNotRun when a rule forbids the install, or it fails, stops or installs no jest
 */
async function ensureInstalled(root, { run, say, pluginsDir = PLUGINS_DIR }) {
    if (fs.existsSync(path.join(root, JEST))) return;
    refuseUnsafe(root, pluginsDir);
    const log = path.join(root, LOG);
    const limit = `${NPM_CI_TIMEOUT_MS / 60000} min`;
    say(`${JEST} is missing, so running npm ci in ${root} (up to ${limit}). Log: ${log}`);
    // The real path: given through a link (macOS /var is one), npm ci reads the folder as a
    // dependency missing from the lock and refuses (npm 11.19.1, 2026-12-16).
    const at = fs.realpathSync(root);
    const args = ['ci', '--ignore-scripts', '--prefix', at];
    const { code, timedOut } = await run('npm', args, { cwd: at, log: LOG, timeoutMs: NPM_CI_TIMEOUT_MS });
    if (timedOut) throw new CouldNotRun(`npm ci did not finish in ${limit} and was stopped. Its log: ${log}`);
    if (code !== 0) throw new CouldNotRun(`npm ci failed (exit ${code}). Its log: ${log}`);
    if (!fs.existsSync(path.join(root, JEST))) {
        throw new CouldNotRun(`npm ci ended, but there is still no ${JEST}. Its log: ${log}`);
    }
    say(`npm ci done. Log: ${log}`);
}

module.exports = { NPM_CI_TIMEOUT_MS, ensureInstalled };
