/**
 * What the drift checks need and this machine already has: a VS Code setting, the GitHub
 * CLI's token, and a storefront Demo Builder published.
 *
 * Both checks asked for all of it as environment variables, typed in by hand each time, and
 * neither ran between October and December 2026 (PL-107). An environment variable still wins.
 * This file prints and writes nothing. Of these values only the storefront's name is ever shown,
 * by `edsDrift.js` in the terminal: leave it out of anything committed, the repository is public.
 *
 * Plain CommonJS like the checkers that call it.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ts = require('typescript');

/** VS Code's user folder on each system. */
function vscodeUserDir() {
    const home = os.homedir();
    if (process.platform === 'darwin') {
        return path.join(home, 'Library', 'Application Support', 'Code', 'User');
    }
    if (process.platform === 'win32') {
        return path.join(process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Code', 'User');
    }
    return path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, '.config'), 'Code', 'User');
}

/** The folders under `dir`, or none when it cannot be read. */
function foldersIn(dir) {
    try {
        return fs.readdirSync(dir).map((name) => path.join(dir, name));
    } catch {
        return [];
    }
}

/** A JSON file's content, comments allowed, or undefined when it cannot be read. */
function readJson(file) {
    try {
        return ts.parseConfigFileTextToJson(file, fs.readFileSync(file, 'utf8')).config;
    } catch {
        return undefined;
    }
}

/**
 * A VS Code user setting, from the default profile or else the first profile that sets it.
 *
 * @param {string} key the full setting key
 * @param {string} [userDir] for tests
 * @returns {string | undefined} undefined when no profile sets it to some text
 */
function vscodeSetting(key, userDir = vscodeUserDir()) {
    const dirs = [userDir, ...foldersIn(path.join(userDir, 'profiles'))];
    for (const dir of dirs) {
        const value = readJson(path.join(dir, 'settings.json'))?.[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return undefined;
}

/** The GitHub CLI's token, or undefined when it is missing or signed out. */
function githubCliToken() {
    try {
        const token = execFileSync('gh', ['auth', 'token'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        return token.trim() || undefined;
    } catch {
        return undefined;
    }
}

/**
 * The storefront Demo Builder published last, by the names its services know it by. The DA.live
 * site falls back to the repository's name, as `typeGuards.ts` does.
 *
 * @param {string} [projectsDir] for tests
 * @returns {{ owner: string, repo: string, daOrg: string, daSite: string } | undefined}
 */
function lastPublishedStorefront(projectsDir = path.join(os.homedir(), '.demo-builder', 'projects')) {
    const found = foldersIn(projectsDir).flatMap((dir) => {
        const project = readJson(path.join(dir, '.demo-builder.json'));
        const published = project?.edsStorefrontState?.lastPublished;
        const storefront = project?.componentInstances?.['eds-storefront']?.metadata;
        const [owner, repo] = (storefront?.githubRepo ?? '').split('/');
        if (!published || !owner || !repo || !storefront.daLiveOrg) return [];
        const daSite = storefront.daLiveSite ?? repo;
        return [{ published, site: { owner, repo, daOrg: storefront.daLiveOrg, daSite } }];
    });
    return found.sort((a, b) => b.published.localeCompare(a.published))[0]?.site;
}

module.exports = { vscodeSetting, githubCliToken, lastPublishedStorefront };
