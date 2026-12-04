/**
 * The `datapack_check` tool as a COMMAND (reflect proposal R-274): a clean pack passes, and a
 * pack the extension refuses to load fails. Its settings layer counts: the tool once read only
 * the pack's own rows and called a pack with a forbidden layer setting clean (2026-12-01).
 */

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { settingsLayerName } from '@/features/data-installer/services/datapackCatalog';
import { buildDatapackZip } from '@/features/data-installer/services/datapackZip';

const SCRIPT = path.join(__dirname, '../../scripts/datapackCheck.mjs');

let dir: string;

beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'datapack-check-'));
});

afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

/** A pack whose settings layer sets one path, checked by the script. */
function checkLayerSetting(settingPath: string) {
    const file = path.join(dir, 'pack.zip');
    const zip = buildDatapackZip({
        id: { name: 'layertest', version: 'main' },
        displayName: 'Layer test',
        items: [],
        settingsLayer: {
            id: { name: settingsLayerName('layertest'), version: 'main' },
            displayName: 'Layer',
            records: [{ path: settingPath, value: 'x', scope: 'default' }],
        },
    });
    fs.writeFileSync(file, zip);
    return spawnSync('node', [SCRIPT, file], { encoding: 'utf8' });
}

it('PLANTED: a settings layer with a forbidden setting fails, and names it', () => {
    const run = checkLayerSetting('web/secure/base_url');
    expect([run.status, run.stdout]).toStrictEqual([
        1,
        expect.stringMatching(/^FAIL[^]*settings layer: [^]*web\/secure\/base_url/),
    ]);
});

it('CONTROL: a settings layer with an allowed setting passes', () => {
    const run = checkLayerSetting('catalog/frontend/list_mode');
    expect([run.status, run.stdout]).toStrictEqual([0, expect.stringMatching(/^PASS/)]);
});

it('--website with no value is a usage error, not a bad pack', () => {
    const run = spawnSync('node', [SCRIPT, 'pack.zip', '--website'], { encoding: 'utf8' });
    expect([run.status, run.stderr]).toStrictEqual([2, expect.stringContaining('usage:')]);
});

it('a file that is not there is "could not run", not a bad pack', () => {
    const run = spawnSync('node', [SCRIPT, path.join(dir, 'missing.zip')], { encoding: 'utf8' });
    expect([run.status, run.stderr]).toStrictEqual([2, expect.stringContaining('no such file')]);
});
