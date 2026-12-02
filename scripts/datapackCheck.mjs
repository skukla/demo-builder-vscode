#!/usr/bin/env node
/**
 * Run Demo Builder's own pack checks over datapack zip files, before anything installs them.
 *
 *   node scripts/datapackCheck.mjs pack.zip [more.zip ...] [--website base]
 *
 * For each zip: whether it reads as a datapack at all (`readDatapackZip`), the kinds this
 * engine does not install (`unsupportedKinds`), and the rows the install would refuse
 * (`packRowProblems`), checked for the website `--website` names (default `base`). These are
 * the install's and the dry run's own row checks, compiled from `src/`; nothing is
 * re-implemented. A settings layer inside the zip is checked too (`layerProblems`); one that
 * is only in the datapack library is not, because reading it needs the network. Reads only:
 * no Commerce, no network.
 *
 * Exit 0 when every pack is clean, 1 when any has a problem, 2 when it could not run.
 *
 * Why it exists: fixing the Bodea pack (2026-11-30) needed a hand-written scratch script that
 * imported these functions by absolute path from one worktree (reflect proposal R-274).
 */

import { existsSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { loadSourceModules } from './block-examples/sourceModules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ENTRY = `
export { readDatapackZip } from '@/features/data-installer/services/datapackZip';
export {
    packRowProblems,
    unsupportedKinds,
} from '@/features/data-installer/services/demoBuilderEngine/runPack';
export { layerProblems } from '@/features/data-installer/services/demoBuilderEngine/layerStep';
`;

/** The zip paths and the website the rows are checked for. */
function parseArgs(argv) {
    const files = [];
    let website = 'base';
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--website') website = argv[++i];
        else files.push(argv[i]);
    }
    return { files, website };
}

/** One pack's findings, as lines; empty when it is clean. */
function checkOne(modules, path, website) {
    let file;
    try {
        file = modules.readDatapackZip(readFileSync(path));
    } catch (error) {
        return { name: path, lines: [`does not read as a datapack: ${error.message}`] };
    }
    const items = Object.fromEntries(file.items.map((item) => [item.dataType, item.records]));
    const unsupported = modules.unsupportedKinds(items);
    const layer = file.settingsLayer ? { state: 'found', layer: file.settingsLayer } : { state: 'none' };
    const problems = [
        ...modules.packRowProblems(items, website),
        ...modules.layerProblems(layer, website).map((p) => `settings layer: ${p.raw}`),
    ];
    const lines = [
        ...(unsupported.length ? [`kinds Demo Builder does not install: ${unsupported.join(', ')}`] : []),
        ...problems.map((p) => `refused: ${p}`),
    ];
    return { name: `${file.id.name} ${file.id.version} (${path}, ${file.items.length} kinds)`, lines };
}

async function main() {
    const { files, website } = parseArgs(process.argv.slice(2));
    if (files.length === 0 || !website) {
        console.error('usage: node scripts/datapackCheck.mjs pack.zip [more.zip ...] [--website base]');
        process.exitCode = 2;
        return;
    }
    const missing = files.filter((path) => !existsSync(path));
    if (missing.length) {
        console.error(`COULD NOT RUN: no such file: ${missing.join(', ')}`);
        process.exitCode = 2;
        return;
    }
    const modules = await loadSourceModules(ROOT, ENTRY);
    let bad = 0;
    for (const path of files) {
        const { name, lines } = checkOne(modules, path, website);
        console.log(lines.length ? `FAIL  ${name}` : `PASS  ${name}`);
        lines.forEach((line) => console.log(`      ${line}`));
        if (lines.length) bad++;
    }
    console.log(bad ? `${bad} of ${files.length} pack(s) have problems.` : `All ${files.length} pack(s) clean.`);
    process.exitCode = bad ? 1 : 0;
}

main().catch((error) => {
    console.error(`COULD NOT RUN: ${error.message}`);
    process.exitCode = 2;
});
