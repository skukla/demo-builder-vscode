/**
 * `scripts/lib/localSettings.js`: what the drift checks find on this machine instead of asking
 * for it (PL-107). The project files below have the shape of a real `.demo-builder.json`.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { lastPublishedStorefront, vscodeSetting } from '../../scripts/lib/localSettings';

let dir: string;

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-settings-'));
});

afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
});

function write(file: string, text: string): void {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
}

describe('vscodeSetting', () => {
    const KEY = 'demoBuilder.dataInstaller.apiBaseUrl';

    it('reads a settings file with comments, and no value that is commented out', () => {
        write(
            'settings.json',
            `{\n  // "${KEY}": "https://old.test",\n  "${KEY}": "https://new.test",\n}`
        );

        expect(vscodeSetting(KEY, dir)).toBe('https://new.test');
    });

    it('looks in the profiles when the default profile leaves it empty', () => {
        write('settings.json', `{ "${KEY}": "" }`);
        write('profiles/a1/settings.json', `{ "${KEY}": "https://profile.test" }`);

        expect(vscodeSetting(KEY, dir)).toBe('https://profile.test');
    });

    it('finds nothing when there are no settings at all', () => {
        expect(vscodeSetting(KEY, path.join(dir, 'missing'))).toBeUndefined();
    });
});

describe('lastPublishedStorefront', () => {
    function project(name: string, lastPublished?: string, metadata: object = {}): void {
        write(
            `${name}/.demo-builder.json`,
            JSON.stringify({
                edsStorefrontState: { lastPublished },
                componentInstances: {
                    'eds-storefront': {
                        metadata: {
                            githubRepo: `acme/${name}`,
                            daLiveOrg: 'acme-org',
                            ...metadata,
                        },
                    },
                },
            })
        );
    }

    it('answers the one published last', () => {
        project('newer', '2026-12-04T12:00:00.000Z');
        project('older', '2026-11-04T12:00:00.000Z');
        project('never');

        expect(lastPublishedStorefront(dir)).toEqual({
            owner: 'acme',
            repo: 'newer',
            daOrg: 'acme-org',
            daSite: 'newer',
        });
    });

    it('uses the DA.live site an older project names', () => {
        project('shop', '2026-12-04T12:00:00.000Z', { daLiveSite: 'shop-content' });

        expect(lastPublishedStorefront(dir)?.daSite).toBe('shop-content');
    });

    it('finds nothing when no project has a published storefront', () => {
        write('headless/.demo-builder.json', '{}');
        write('broken/.demo-builder.json', 'not json');

        expect(lastPublishedStorefront(dir)).toBeUndefined();
    });
});
