/**
 * The test files nearest a path that is not there (reflect proposal R-125). `quick_check test`
 * names them beside each missing path, and runs the paths that are there, where it once refused the
 * whole run over one typo.
 *
 * Plain CommonJS so a jest suite and a `.mjs` script can both load it. Declarations:
 * `quickCheckPaths.d.ts`.
 */

const fs = require('fs');
const path = require('path');

const SHOWN = 3;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;

/** Every test file under `folder`, from `root`; node_modules and hidden folders left out. */
function testFilesUnder(root, folder) {
    const found = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
            const at = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(at);
            else if (TEST_FILE.test(entry.name)) found.push(at);
        }
    };
    walk(folder);
    return found;
}

/** The folder nearest `file` that is there, from `root`: '' for the root itself. */
function nearestFolder(root, file) {
    let dir = path.dirname(file);
    while (dir !== '.' && !fs.existsSync(path.join(root, dir))) dir = path.dirname(dir);
    return dir === '.' ? '' : dir;
}

/** A name without its folder or any extension: `quickCheck` for `tests/quickCheck.test.ts`. */
const stem = (file) => path.basename(file).split('.')[0];

/** How many one-letter changes turn `a` into `b`. */
function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        row = next;
    }
    return row[b.length];
}

/**
 * Up to three test files nearest `missing`: those under the nearest folder that is there (or under
 * tests/ when that folder holds none), closest name first.
 *
 * @param missing a path from `root` that is not there
 * @returns paths from `root`; none for a path outside it
 */
function nearestTests(root, missing) {
    const file = path.relative(root, path.resolve(root, missing));
    if (file.startsWith('..') || path.isAbsolute(file)) return [];
    const folder = nearestFolder(root, file);
    let found = testFilesUnder(root, folder);
    if (found.length === 0 && folder !== 'tests' && fs.existsSync(path.join(root, 'tests'))) {
        found = testFilesUnder(root, 'tests');
    }
    const name = stem(file);
    return found
        .map((candidate) => ({ candidate, far: distance(name, stem(candidate)) }))
        .sort((a, b) => a.far - b.far || a.candidate.localeCompare(b.candidate))
        .slice(0, SHOWN)
        .map(({ candidate }) => candidate);
}

module.exports = { nearestTests };
