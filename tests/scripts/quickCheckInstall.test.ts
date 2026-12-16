/**
 * What `quick_check` does when the checkout it works on has no packages (reflect proposal R-124):
 * `npm ci` there, once, with every safety rule held. The npm run is handed in, so nothing here
 * installs for real; each case runs in a throwaway folder.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { CouldNotRun, REPORTS } from '../../scripts/lib/quickCheck';
import {
    NPM_CI_TIMEOUT_MS,
    ensureInstalled,
    type NpmRun,
} from '../../scripts/lib/quickCheckInstall';

const JEST = path.join('node_modules', '.bin', 'jest');
const LOG = path.join(REPORTS, 'npm-ci.log');

let base: string;
let root: string;
let plugins: string;
const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
};

beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'quick-check-install-')));
    root = path.join(base, 'checkout');
    plugins = path.join(base, 'plugins');
    write(path.join(root, 'package.json'), '{}');
    write(path.join(root, 'package-lock.json'), '{}');
});

afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
});

/** An npm run that notes each call and, unless told otherwise, leaves jest installed. */
function npm(answer: { code?: number | null; timedOut?: boolean; installs?: boolean } = {}) {
    const calls: Array<Parameters<NpmRun>> = [];
    const run: NpmRun = async (...args) => {
        calls.push(args);
        if (answer.installs !== false) write(path.join(root, JEST), '');
        return { code: answer.code ?? 0, timedOut: answer.timedOut ?? false };
    };
    return { run, calls };
}

const install = (run: NpmRun, said: string[] = []) =>
    ensureInstalled(root, { pluginsDir: plugins, run, say: (s) => said.push(s) });

describe('ensureInstalled', () => {
    it('does nothing when jest is already there', async () => {
        write(path.join(root, JEST), '');
        const { run, calls } = npm();

        await install(run);

        expect(calls).toStrictEqual([]);
    });

    it('runs npm ci, scripts off, in the checkout only, with a time limit and a log, and names the log', async () => {
        const { run, calls } = npm();
        const said: string[] = [];

        await install(run, said);

        expect(calls).toStrictEqual([
            [
                'npm',
                ['ci', '--ignore-scripts', '--prefix', root],
                { cwd: root, log: LOG, timeoutMs: NPM_CI_TIMEOUT_MS },
            ],
        ]);
        expect(NPM_CI_TIMEOUT_MS).toBe(5 * 60 * 1000);
        expect(said.join('\n')).toContain(path.join(root, LOG));
    });

    it.each(['package-lock.json', 'package.json'])(
        'reports and stops when the checkout has no %s',
        async (file) => {
            fs.rmSync(path.join(root, file));
            const { run, calls } = npm();

            await expect(install(run)).rejects.toThrow(
                new RegExp(`no ${file.replace('.', '\\.')} in ${root}`)
            );
            expect(calls).toStrictEqual([]);
        }
    );

    it.each([
        [
            'a directory marketplace',
            () => ({ m: { source: { source: 'directory', path: root }, installLocation: root } }),
        ],
        ['the folder above it', () => ({ m: { source: { source: 'directory', path: base } } })],
    ])('refuses a checkout Claude Code loads a plugin from: %s', async (_, marketplaces) => {
        write(path.join(plugins, 'known_marketplaces.json'), JSON.stringify(marketplaces()));
        const { run, calls } = npm();

        await expect(install(run)).rejects.toThrow(/live checkout of a plugin/);
        expect(calls).toStrictEqual([]);
    });

    it('refuses an installed plugin folder too, and CONTROL: installs beside one', async () => {
        const installed = (at: string) =>
            write(
                path.join(plugins, 'installed_plugins.json'),
                JSON.stringify({ plugins: { 'p@m': [{ installPath: at }] } })
            );
        installed(root);
        await expect(install(npm().run)).rejects.toThrow(/live checkout of a plugin/);

        installed(path.join(base, 'checkout-other'));
        const { run, calls } = npm();
        await install(run);
        expect(calls).toHaveLength(1);
    });

    it('refuses when the plugin records cannot be read, rather than guess', async () => {
        write(path.join(plugins, 'known_marketplaces.json'), '{ not json');

        await expect(install(npm().run)).rejects.toThrow(
            /could not read .*known_marketplaces\.json/
        );
    });

    it.each([
        ['stopped at the time limit', { timedOut: true, code: null }, /did not finish in 5 min/],
        ['failed', { code: 1 }, /npm ci failed \(exit 1\)/],
        ['ended without jest', { installs: false }, /still no node_modules\/\.bin\/jest/],
    ])('stops, naming the log, when npm ci %s', async (_, answer, said) => {
        const { run, calls } = npm(answer);
        let error: unknown;

        await install(run).catch((e) => {
            error = e;
        });

        expect(error).toBeInstanceOf(CouldNotRun);
        expect((error as Error).message).toMatch(said);
        expect((error as Error).message).toContain(path.join(root, LOG));
        expect(calls).toHaveLength(1);
    });
});
