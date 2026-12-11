/**
 * finishSetupChecks — the read-only Checks of the project's Finish Setup steps (PL-101):
 * Republish the Code (its files and its settings part) and Repair the Site Configuration.
 *
 * Real: the config.json generator (pure, in memory) and the record rule. Handed in, as the
 * handler hands them: the repository reads, the live site's config.json, and the Configuration
 * Service read-back. Each read's ARGUMENTS are asserted: a fake answers the same whatever it is
 * handed, so only the arguments show the check asked about the right site.
 */

import {
    checkCodeStep,
    checkSiteConfigStep,
    type CodeStepReads,
    type SettingsReads,
    type SiteConfigReads,
} from '@/features/dashboard/services/finishSetupChecks';
import { generateProjectConfigJson } from '@/features/eds/services/configGenerator';
import type { FinishSetupRecord, Project } from '@/types/base';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject, edsStorefrontInstance } from '../../../helpers/projectFake';

const logger = createMockLogger();

function projectWith(finishSetup: Record<string, FinishSetupRecord>): Project {
    return createMockProject({
        selectedStack: 'eds-paas',
        componentInstances: {
            'eds-storefront': {
                ...edsStorefrontInstance(),
                metadata: { githubRepo: 'acme/demo-storefront', daLiveOrg: 'acme-org' },
            },
        },
        finishSetup,
    });
}

/** The repository at its head: every file reads `new`. */
function fileReads(): CodeStepReads {
    return {
        getLatestCommitSha: async () => 'head',
        getFileContent: async (_o: string, _r: string, file: string) => ({
            content: 'new',
            sha: 's',
            path: file,
            encoding: 'base64',
        }),
    };
}

/** The settings the project renders now, as config.json's `public.default`. */
function renderedDefaults(project: Project): Record<string, unknown> {
    const rendered = generateProjectConfigJson(project, logger);
    if (!rendered.success || !rendered.content) throw new Error('the test project must render');
    return (JSON.parse(rendered.content) as { public: { default: Record<string, unknown> } }).public
        .default;
}

function settingsReads(served: unknown): SettingsReads & { servedConfig: jest.Mock } {
    return { servedConfig: jest.fn().mockResolvedValue(served), logger };
}

const originalFetch = global.fetch;
afterEach(() => {
    global.fetch = originalFetch;
});

/** The live site serves every code file as the repository has it. */
function serveCode(): void {
    global.fetch = jest.fn(async () => ({
        ok: true,
        text: async () => 'new',
    })) as unknown as typeof fetch;
}

describe('checkCodeStep, the settings part', () => {
    const SETTINGS = { 'republish-code': { settings: true as const } };

    it('marks the step done when the live site serves the settings the project renders now', async () => {
        const project = projectWith(SETTINGS);
        // AEM may add fields of its own to a served config.json: an extra field is not a difference.
        const reads = settingsReads({
            public: { default: { ...renderedDefaults(project), 'served-by-aem': 'x' } },
        });

        const checked = await checkCodeStep(project, fileReads(), reads);

        expect(checked?.finishSetup?.['republish-code']).toMatchObject({
            settings: true,
            state: 'done',
            lastCheck: 'passed',
        });
        expect(reads.servedConfig).toHaveBeenCalledWith('acme', 'demo-storefront');
    });

    it('opens the step when a served setting differs, saying the site serves the previous settings', async () => {
        const project = projectWith({ 'republish-code': { settings: true, state: 'done' } });
        const served = { ...renderedDefaults(project), 'commerce-endpoint': 'https://old.example' };

        const checked = await checkCodeStep(
            project,
            fileReads(),
            settingsReads({ public: { default: served } })
        );

        const record = checked?.finishSetup?.['republish-code'];
        expect(record).not.toHaveProperty('state');
        expect(record).toMatchObject({ lastCheck: 'failed' });
        expect(record?.note).toContain('previous settings');
    });

    it('leaves the state as it was when the live config.json cannot be read', async () => {
        const project = projectWith({ 'republish-code': { settings: true, state: 'dismissed' } });

        const checked = await checkCodeStep(project, fileReads(), settingsReads(undefined));

        expect(checked?.finishSetup?.['republish-code']).toMatchObject({
            state: 'dismissed',
            lastCheck: 'unknown',
        });
    });

    it('cannot tell about the settings when no settings read is handed in', async () => {
        const project = projectWith(SETTINGS);

        const checked = await checkCodeStep(project, fileReads());

        expect(checked?.finishSetup?.['republish-code']).toMatchObject({ lastCheck: 'unknown' });
    });

    it('is done only when the files AND the settings pass', async () => {
        serveCode();
        const both = { 'republish-code': { files: ['scripts/a.js'], settings: true as const } };
        const project = projectWith(both);

        const failing = await checkCodeStep(
            project,
            fileReads(),
            settingsReads({ public: { default: { 'commerce-endpoint': 'https://old.example' } } })
        );
        const passing = await checkCodeStep(
            project,
            fileReads(),
            settingsReads({ public: { default: renderedDefaults(project) } })
        );

        expect(failing?.finishSetup?.['republish-code']).toMatchObject({ lastCheck: 'failed' });
        expect(passing?.finishSetup?.['republish-code']).toMatchObject({
            state: 'done',
            lastCheck: 'passed',
        });
    });

    it('CONTROL: a files-only step never reads the live config.json', async () => {
        serveCode();
        const reads = settingsReads(undefined);

        const checked = await checkCodeStep(
            projectWith({ 'republish-code': { files: ['scripts/a.js'] } }),
            fileReads(),
            reads
        );

        expect(checked?.finishSetup?.['republish-code']).toMatchObject({ lastCheck: 'passed' });
        expect(reads.servedConfig).not.toHaveBeenCalled();
    });
});

describe('checkSiteConfigStep', () => {
    const OVERLAY = 'https://overlay.example/render?org=acme-org&site=demo-storefront';

    /** @param byomOff - the storefront expects no overlay */
    function siteReads(
        readBack: { readable: boolean; overlayUrl?: string },
        byomOff = false
    ): SiteConfigReads & { readSiteOverlayUrl: jest.Mock; resolveOverlayUrl: jest.Mock } {
        const readSiteOverlayUrl = jest.fn().mockResolvedValue(readBack);
        return {
            configurationService: { readSiteOverlayUrl },
            readSiteOverlayUrl,
            resolveOverlayUrl: jest.fn().mockReturnValue(byomOff ? undefined : OVERLAY),
        };
    }

    it('answers nothing when the project has no site-config step', async () => {
        await expect(
            checkSiteConfigStep(projectWith({}), siteReads({ readable: true }))
        ).resolves.toBeUndefined();
    });

    it('marks the step done when the site config reads back with its overlay', async () => {
        const reads = siteReads({ readable: true, overlayUrl: OVERLAY });

        const checked = await checkSiteConfigStep(projectWith({ 'site-config': {} }), reads);

        expect(checked?.finishSetup?.['site-config']).toMatchObject({
            state: 'done',
            lastCheck: 'passed',
        });
        expect(reads.readSiteOverlayUrl).toHaveBeenCalledWith('acme', 'demo-storefront');
        expect(reads.resolveOverlayUrl).toHaveBeenCalledWith('acme-org', 'demo-storefront');
    });

    it('marks it done with no overlay when the storefront expects none (BYOM off)', async () => {
        const checked = await checkSiteConfigStep(
            projectWith({ 'site-config': {} }),
            siteReads({ readable: true }, true)
        );

        expect(checked?.finishSetup?.['site-config']).toMatchObject({ lastCheck: 'passed' });
    });

    it('keeps the step open when the config reads back without the overlay it needs', async () => {
        const checked = await checkSiteConfigStep(
            projectWith({ 'site-config': { refused: true, state: 'done' } }),
            siteReads({ readable: true })
        );

        const record = checked?.finishSetup?.['site-config'];
        expect(record).not.toHaveProperty('state');
        expect(record).toMatchObject({ refused: true, lastCheck: 'failed' });
        expect(record?.note).toContain('overlay');
    });

    it('leaves the state as it was when the site config cannot be read', async () => {
        const checked = await checkSiteConfigStep(
            projectWith({ 'site-config': { state: 'dismissed' } }),
            siteReads({ readable: false })
        );

        expect(checked?.finishSetup?.['site-config']).toMatchObject({
            state: 'dismissed',
            lastCheck: 'unknown',
        });
        // A refused read or a missing config reads the same; the note does not blame the sign-in.
        expect(checked?.finishSetup?.['site-config']?.note).not.toContain('sign-in');
    });

    it('says what is missing, not "no repository", when the project lacks its DA.live org', async () => {
        const project = projectWith({ 'site-config': {} });
        const eds = project.componentInstances?.['eds-storefront'];
        if (eds) eds.metadata = { githubRepo: 'acme/demo-storefront' };

        const checked = await checkSiteConfigStep(project, siteReads({ readable: true }));

        const note = checked?.finishSetup?.['site-config']?.note ?? '';
        expect(note).toContain('DA.live configuration missing');
        expect(note).not.toContain('no storefront repository');
    });
});
