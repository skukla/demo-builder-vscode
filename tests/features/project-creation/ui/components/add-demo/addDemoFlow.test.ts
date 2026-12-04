/**
 * The pure half of "Add a demo package": the found rows, the row the dialog commits,
 * and the footer label.
 */

import {
    buildAddedDemo,
    continueLabel,
    defaultDemoName,
    foundRows,
    INITIAL_DRAFT,
    isBuildable,
    kindMatches,
    updateDemoPackageLabel,
    wrongKindMessage,
} from '@/features/project-creation/ui/components/add-demo/addDemoFlow';
import type { SharedDemoRead } from '@/types/webviewRequests';
import { plain } from '@/core/utils/plainText';

const READ: SharedDemoRead = {
    outcome: 'read',
    fullName: 'robin/isle5-demo',
    defaultBranch: 'main',
    isTemplate: false,
    kind: 'eds',
    contentSource: { org: 'robin', site: 'isle5-demo', indexPath: '/full-index.json' },
    contentPublished: { indexFound: true, pageCount: 12 },
    storeCodes: { websiteCode: 'isle5', storeCode: 'isle5_store', storeViewCode: 'isle5_us' },
    b2b: 'on',
    b2bSource: 'config-json',
    overrides: [],
    warnings: [],
};

describe('defaultDemoName', () => {
    it("prefers the description file's name, else spells the repository for people", () => {
        expect(defaultDemoName(READ)).toBe('Isle5 Demo');
        expect(defaultDemoName({ ...READ, description: { kind: 'demo', version: 1, name: 'Isle5 by Robin' } })).toBe(
            'Isle5 by Robin',
        );
    });
});

describe('isBuildable', () => {
    it('is true for an EDS or headless read, false for everything else', () => {
        expect(isBuildable(READ)).toBe(true);
        expect(isBuildable({ ...READ, kind: 'headless' })).toBe(true);
        expect(isBuildable({ ...READ, kind: 'not-a-storefront' })).toBe(false);
        expect(isBuildable({ outcome: 'unreadable', reason: plain('x') })).toBe(false);
        expect(isBuildable({ outcome: 'shipped', shippedPackageId: 'starter', fullName: 'a/b' })).toBe(false);
        expect(isBuildable(undefined)).toBe(false);
    });
});

describe('foundRows', () => {
    it('names the kind, the pages, the codes and the B2B answer when known', () => {
        expect(foundRows(READ)).toEqual([
            { label: 'Code', value: 'github.com/robin/isle5-demo', done: true },
            { label: 'Type', value: 'Edge Delivery', done: true },
            { label: 'Pages', value: '12 published', done: true },
            { label: 'Website', value: 'isle5', done: true },
            { label: 'Store', value: 'isle5_store', done: true },
            { label: 'Store View', value: 'isle5_us', done: true },
            { label: 'Company (B2B) Features', value: 'On', done: true },
        ]);
    });

    it('leaves the B2B row out when nothing said, and marks missing pages and codes as not set', () => {
        const rows = foundRows({
            ...READ,
            b2b: 'unknown',
            b2bSource: undefined,
            storeCodes: undefined,
            contentPublished: { indexFound: false },
        });
        expect(rows.map((r) => r.label)).toEqual(['Code', 'Type', 'Pages', 'Website', 'Store', 'Store View']);
        expect(rows[2]).toEqual({ label: 'Pages', value: undefined, done: false });
        expect(rows[3]).toEqual({ label: 'Website', value: undefined, done: false });
    });

    it("adds ONE row naming what the storefront was built on, when it was read (EDS-13f)", () => {
        const rows = foundRows({ ...READ, boilerplate: { name: '@adobe/aem-boilerplate-commerce', version: '6.0.0' } });

        expect(rows[2]).toEqual({ label: 'Built On', value: "Adobe's Commerce boilerplate 6.0.0", done: true });
        expect(rows).toHaveLength(foundRows(READ).length + 1);
    });

    it('warns on the same row, never refuses, when the boilerplate is below the oldest tested one (step 05)', () => {
        const rows = foundRows({ ...READ, boilerplate: { name: '@adobe/aem-boilerplate-commerce', version: '4.0.1' } });

        expect(rows[2]).toEqual({
            label: 'Built On',
            value: "Adobe's Commerce boilerplate 4.0.1. Built on an older boilerplate (4.x) than Demo Builder tests on.",
            done: true,
        });
        expect(isBuildable({ ...READ, boilerplate: { name: '@adobe/aem-boilerplate-commerce', version: '4.0.1' } })).toBe(true);
    });

    it('does not ask a headless demo for pages', () => {
        expect(foundRows({ ...READ, kind: 'headless' })[2]).toEqual({
            label: 'Pages',
            value: 'Not needed for a headless demo',
            done: true,
        });
    });
});

describe('buildAddedDemo', () => {
    it('writes the codes under both key families and the two B2B flags when B2B is on', () => {
        const row = buildAddedDemo(READ, INITIAL_DRAFT);
        expect(row).toEqual({
            kind: 'demo',
            version: 2,
            name: 'Isle5 Demo',
            configDefaults: {
                ADOBE_COMMERCE_WEBSITE_CODE: 'isle5',
                ACCS_WEBSITE_CODE: 'isle5',
                ADOBE_COMMERCE_STORE_CODE: 'isle5_store',
                ACCS_STORE_CODE: 'isle5_store',
                ADOBE_COMMERCE_STORE_VIEW_CODE: 'isle5_us',
                ACCS_STORE_VIEW_CODE: 'isle5_us',
            },
            configFlags: { 'commerce-b2b-enabled': true, 'commerce-companies-enabled': true },
            contentSource: { org: 'robin', site: 'isle5-demo', indexPath: '/full-index.json' },
            source: { owner: 'robin', repo: 'isle5-demo', branch: 'main' },
            storefrontKind: 'eds',
        });
    });

    it("takes the SC's switch when the probe could not tell, and the typed name", () => {
        const unknown: SharedDemoRead = { ...READ, b2b: 'unknown', b2bSource: undefined };
        expect(buildAddedDemo(unknown, INITIAL_DRAFT)).not.toHaveProperty('configFlags');
        const row = buildAddedDemo(unknown, { ...INITIAL_DRAFT, b2bOn: true, name: '  Isle5 by Robin  ' });
        expect(row.configFlags).toEqual({ 'commerce-b2b-enabled': true, 'commerce-companies-enabled': true });
        expect(row.name).toBe('Isle5 by Robin');
    });

    it('takes the typed description, trimmed, over the file; a blank one leaves the file\'s or none', () => {
        expect(buildAddedDemo(READ, { ...INITIAL_DRAFT, description: '  Luxury B2C on Edge Delivery  ' }).description).toBe(
            'Luxury B2C on Edge Delivery',
        );
        expect(buildAddedDemo(READ, { ...INITIAL_DRAFT, description: '   ' })).not.toHaveProperty('description');
        const withFile: SharedDemoRead = {
            ...READ,
            description: { kind: 'demo', version: 1, name: 'Isle5 by Robin', description: 'From the file' },
        };
        expect(buildAddedDemo(withFile, INITIAL_DRAFT).description).toBe('From the file');
        expect(buildAddedDemo(withFile, { ...INITIAL_DRAFT, description: 'Typed' }).description).toBe('Typed');
    });

    it("carries the description file's own statements and its defaults over the read codes", () => {
        const withFile: SharedDemoRead = {
            ...READ,
            description: {
                kind: 'demo',
                version: 1,
                name: 'Isle5 by Robin',
                description: 'B2B with custom blocks',
                configDefaults: { ACCS_WEBSITE_CODE: 'other' },
                requiresMesh: 'optional',
                datapack: { name: 'isle5' },
                integrations: { catalog: ['erp-sync'] },
                blockLibraries: ['demo-team-blocks'],
            },
        };
        const row = buildAddedDemo(withFile, INITIAL_DRAFT);
        expect(row).toEqual(
            expect.objectContaining({
                name: 'Isle5 by Robin',
                description: 'B2B with custom blocks',
                configDefaults: { ACCS_WEBSITE_CODE: 'other' },
                requiresMesh: 'optional',
                datapack: { name: 'isle5' },
                integrations: { catalog: ['erp-sync'] },
                blockLibraries: ['demo-team-blocks'],
            }),
        );
    });

    it('carries what the storefront was built on and where it came from (EDS-13f)', () => {
        const boilerplate = { name: '@adobe/aem-boilerplate-commerce', version: '4.0.1' };
        const lineage = { templateRepository: { owner: 'adobe-commerce', repo: 'boilerplate-b2b-template' } };

        const row = buildAddedDemo({ ...READ, boilerplate, lineage }, INITIAL_DRAFT);

        expect(row.boilerplate).toEqual(boilerplate);
        expect(row.lineage).toEqual(lineage);
        expect(buildAddedDemo(READ, INITIAL_DRAFT)).not.toHaveProperty('lineage');
    });

    it("carries a saved package's builtWith record, so the project knows it is a Demo Builder storefront (EDS-13f)", () => {
        const builtWith = {
            template: { owner: 'adobe-commerce', repo: 'boilerplate-b2b-template' },
            codePatchSource: { owner: 'skukla', repo: 'eds-demo-patches', path: 'b2b' },
            codePatches: ['pdp-empty-data-redirect'],
            extension: '1.0.0-beta.150',
        };
        const withFile: SharedDemoRead = {
            ...READ,
            description: { kind: 'demo', version: 2, name: 'Bodea by Steve', builtWith },
        };

        expect(buildAddedDemo(withFile, INITIAL_DRAFT).builtWith).toEqual(builtWith);
        expect(buildAddedDemo(READ, INITIAL_DRAFT)).not.toHaveProperty('builtWith');
    });

    it('records a Next.js repository as headless', () => {
        expect(buildAddedDemo({ ...READ, kind: 'headless' }, INITIAL_DRAFT).storefrontKind).toBe('headless');
    });
});

describe('continueLabel', () => {
    it('is Continue on the link stage, Use <name> for a shipped template, Add demo otherwise', () => {
        expect(continueLabel('link', undefined, undefined)).toBe('Continue');
        expect(continueLabel('link', undefined, undefined, 'add', 'zip')).toBe('Choose a Zip File');
        expect(
            continueLabel('found', { outcome: 'shipped', shippedPackageId: 'starter', fullName: 'a/b' }, 'Starter (B2B + B2C)'),
        ).toBe('Use Starter (B2B + B2C)');
        expect(continueLabel('found', READ, undefined)).toBe('Add Demo Package');
    });
});

describe('change mode', () => {
    it('labels the commit Change Source whatever the probe said', () => {
        expect(continueLabel('found', READ, undefined, 'change')).toBe('Change Source');
        expect(continueLabel('found', { outcome: 'shipped', shippedPackageId: 'starter', fullName: 'a/b' }, 'Starter', 'change')).toBe('Change Source');
        expect(continueLabel('link', undefined, undefined, 'change')).toBe('Continue');
    });

    it('matches kinds, and says what the project is built on when they differ', () => {
        expect(kindMatches(READ, 'eds')).toBe(true);
        expect(kindMatches(READ, 'headless')).toBe(false);
        expect(kindMatches({ ...READ, kind: 'headless' }, 'headless')).toBe(true);
        expect(kindMatches(READ, undefined)).toBe(true);
        expect(wrongKindMessage('eds')).toBe('This project uses an Edge Delivery demo. Select a demo of the same type.');
        expect(wrongKindMessage('headless')).toBe('This project uses a headless demo. Select a demo of the same type.');
    });

    it('starts with the update-demo-package box off', () => {
        expect(INITIAL_DRAFT.updateDemoPackage).toBe(false);
    });

    it('names the demo package the box updates, by its name (owner, 2026-09-15)', () => {
        expect(updateDemoPackageLabel('Bodea')).toBe('Also Update the Bodea Demo Package');
    });
});
