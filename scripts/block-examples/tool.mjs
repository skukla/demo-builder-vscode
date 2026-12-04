#!/usr/bin/env node
/**
 * The toolbox face of the block-example render check (reflect proposal R-272).
 *
 *   node scripts/block-examples/tool.mjs render [render-check args]
 *   node scripts/block-examples/tool.mjs cache
 *
 * `render` runs `render-check.mjs` with the arguments given, keeps its whole output in
 * `reports/block-examples/render.log` (git-ignored), and prints only what a person acts on:
 * the PASS / STRUCTURE ONLY / FAIL counts, every FAIL line, the closing summary and where the
 * log and contact sheet are. Its exit code is the render check's: 0 clean, 1 a failure, 2 could
 * not run.
 *
 * `cache` lists the GitHub files the render check has already read (`CACHE` in
 * `githubCode.mjs`), by repository and commit, so nobody has to look up `os.tmpdir()` by hand.
 *
 * Why it exists: render runs were typed out in full and their long output read back, and the
 * cache folder was found with `node -e` tmpdir lookups (2026-11-23 to 2026-11-24).
 */

import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { CACHE } from './githubCode.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LOG = join(ROOT, 'reports', 'block-examples', 'render.log');
const VERDICTS = ['PASS', 'STRUCTURE ONLY', 'FAIL'];
/** The closing lines render-check.mjs prints after the per-example rows. */
const SUMMARY = /^(Template:|Contact sheet:|Fixture written:|COULD NOT RUN:|No failures\.|\d+ failed\.)/;

function render(args) {
    const run = spawnSync(process.execPath, [join(HERE, 'render-check.mjs'), ...args], {
        cwd: ROOT,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    });
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
    mkdirSync(dirname(LOG), { recursive: true });
    writeFileSync(LOG, output);
    const lines = output.split('\n');
    const counts = VERDICTS.map((v) => `${lines.filter((l) => l.startsWith(`${v} `)).length} ${v}`);
    console.log(counts.join(', '));
    lines.filter((l) => l.startsWith('FAIL ')).forEach((l) => console.log(l));
    lines.filter((l) => SUMMARY.test(l)).forEach((l) => console.log(l));
    console.log(`Full output: ${LOG}`);
    return run.status ?? 2;
}

/** Every file under `dir`, with its size. */
function filesUnder(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...filesUnder(path));
        else out.push(statSync(path).size);
    }
    return out;
}

/** The commit folders under the cache: owner/repo/sha. */
function commitFolders() {
    const at = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory());
    return at(CACHE).flatMap((owner) =>
        at(join(CACHE, owner.name)).flatMap((repo) =>
            at(join(CACHE, owner.name, repo.name)).map((sha) => join(owner.name, repo.name, sha.name))));
}

function cache() {
    console.log(`Cache: ${CACHE}`);
    if (!existsSync(CACHE)) {
        console.log('Empty: the render check has not read anything from GitHub on this machine yet.');
        return 0;
    }
    let total = 0;
    for (const folder of commitFolders()) {
        const sizes = filesUnder(join(CACHE, folder));
        const bytes = sizes.reduce((a, b) => a + b, 0);
        total += bytes;
        const when = statSync(join(CACHE, folder)).mtime.toISOString().slice(0, 16).replace('T', ' ');
        console.log(`  ${folder}  ${sizes.length} file(s), ${Math.round(bytes / 1024)} KB, ${when}`);
    }
    console.log(`Total ${Math.round(total / 1024)} KB.`);
    return 0;
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'render') process.exitCode = render(rest);
else if (command === 'cache') process.exitCode = cache();
else {
    console.error('usage: node scripts/block-examples/tool.mjs render [render-check args] | cache');
    process.exitCode = 2;
}
