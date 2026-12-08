/**
 * read_page, write_page and publish_page on a demo package's content source
 * (owner, 2026-12-08): `demoPackage` names the package, the tool acts on its
 * declared `contentSource` through the same calls and the same gates, and no
 * other site can be named.
 */

import { buildConsentPrompt } from '@/features/ai/server/consentText';
import { plain } from '@/core/utils/plainText';
import {
    DaLiveOpsDouble,
    HelixDouble,
    getCurrentProject,
    register,
    setupContentAuthoring,
} from './contentAuthoringTools.testUtils';

let daOps: DaLiveOpsDouble;
let helix: HelixDouble;

beforeEach(() => {
    jest.clearAllMocks();
    ({ daOps, helix } = setupContentAuthoring());
});

describe('read_page with demoPackage', () => {
    it("reads the package's source site, not the open project's, and names the site", async () => {
        const res = await register().call('read_page', { path: '/', demoPackage: 'bodea' });

        expect(daOps.readSource).toHaveBeenCalledWith('skukla', 'bodea-source', 'index.html');
        expect(res).toMatchObject({ site: 'skukla/bodea-source', path: '/' });
    });

    it('needs no open project', async () => {
        getCurrentProject.mockResolvedValue(undefined);

        const res = await register().call('read_page', { path: '/', demoPackage: 'bodea' });

        expect(res).toMatchObject({ site: 'skukla/bodea-source' });
    });

    it('leaves the answer unchanged without demoPackage', async () => {
        const res = await register().call('read_page', { path: '/' });

        expect(daOps.readSource).toHaveBeenCalledWith('skukla', 'bodea', 'index.html');
        expect(res).not.toHaveProperty('site');
    });
});

describe('write_page with demoPackage', () => {
    it('refuses without confirm:true, saying it is the source new projects copy from', async () => {
        const res = await register().call<Record<string, unknown>>('write_page', {
            path: '/',
            content: '<p>x</p>',
            demoPackage: 'bodea',
        });

        expect(res).toMatchObject({ site: 'skukla/bodea-source', path: '/', publish: false });
        expect(res.error).toMatch(
            /Bodea demo package's shared content source that new Bodea projects copy their pages from/
        );
        expect(res.error).toMatch(/confirm:true/);
        expect(daOps.createSource).not.toHaveBeenCalled();
    });

    it('writes and publishes to the source site once confirmed', async () => {
        const res = await register().call('write_page', {
            path: '/',
            content: '<p>x</p>',
            demoPackage: 'bodea',
            publish: true,
            confirm: true,
        });

        expect(daOps.createSource).toHaveBeenCalledWith(
            'skukla',
            'bodea-source',
            'index.html',
            '<p>x</p>',
            {
                overwrite: true,
            }
        );
        expect(helix.previewAndPublishPage).toHaveBeenCalledWith('skukla', 'bodea-source', '/');
        expect(res).toMatchObject({ written: true, published: true, site: 'skukla/bodea-source' });
    });
});

describe('publish_page with demoPackage', () => {
    it('refuses without confirm:true, naming the source site', async () => {
        const res = await register().call<Record<string, unknown>>('publish_page', {
            path: '/',
            demoPackage: 'bodea',
        });

        expect(res.site).toBe('skukla/bodea-source');
        expect(res.error).toMatch(/skukla\/bodea-source, the Bodea demo package's shared content source/);
        expect(helix.previewAndPublishPage).not.toHaveBeenCalled();
    });

    it('publishes the source site once confirmed', async () => {
        const res = await register().call('publish_page', {
            path: '/',
            demoPackage: 'bodea',
            confirm: true,
        });

        expect(helix.previewAndPublishPage).toHaveBeenCalledWith('skukla', 'bodea-source', '/');
        expect(res).toEqual({ published: true, site: 'skukla/bodea-source', path: '/' });
    });
});

describe('no site but a declared source', () => {
    it.each([
        ['read_page', {}],
        ['write_page', { content: '<p>x</p>', confirm: true }],
        ['publish_page', { confirm: true }],
    ])(
        '%s refuses a package id with no content source and touches nothing',
        async (tool, extra) => {
            const res = await register().call<Record<string, unknown>>(tool, {
                path: '/',
                demoPackage: 'skukla/victim-site',
                ...extra,
            });

            expect(res.error).toMatch(/No demo package has the id "skukla\/victim-site"/);
            expect(daOps.readSource).not.toHaveBeenCalled();
            expect(daOps.createSource).not.toHaveBeenCalled();
            expect(helix.previewAndPublishPage).not.toHaveBeenCalled();
        }
    );

    it('refuses a package that has no content source', async () => {
        const res = await register().call<Record<string, unknown>>('read_page', {
            path: '/',
            demoPackage: 'buildright',
        });

        expect(res.error).toMatch(/has no DA.live content source/);
    });
});

describe('the consent dialog names the source site', () => {
    const OPEN = plain('Project: acme');

    it.each(['write_page', 'publish_page'])(
        '%s says which site, and that projects copy from it',
        (tool) => {
            const prompt = buildConsentPrompt(
                tool,
                { path: '/', demoPackage: 'bodea', confirm: true },
                OPEN
            );

            expect(prompt?.detail).toContain(
                "Site: skukla/bodea-source, the Bodea demo package's shared content source that new Bodea projects copy their pages from."
            );
        }
    );

    it.each([
        ['skukla/victim-site', /^No demo package has the id "skukla\/victim-site"\./m],
        ['buildright', /^The BuildRight demo package has no DA.live content source\./m],
    ])(
        'for %s, says the refusal the call will answer with',
        (demoPackage, line) => {
            const prompt = buildConsentPrompt('write_page', { path: '/', demoPackage, confirm: true }, OPEN);

            expect(prompt?.detail).toMatch(line);
        }
    );

    it('adds no site line for a call on the open project', () => {
        const prompt = buildConsentPrompt('write_page', { path: '/', confirm: true }, OPEN);

        expect(prompt?.detail).not.toContain('Site:');
    });
});
