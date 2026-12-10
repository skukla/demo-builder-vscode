/**
 * The AGENTS.md section builders in agentsMdSections.ts, driven directly.
 *
 * Each builder returns one Markdown section, or '' when the section does not
 * apply to the project. The composed file is tested through aiContextWriter;
 * this suite pins each section's own rule: what it says, and when it is left out.
 */

import {
    buildComponentRepositories,
    buildDocumentationRouting,
    buildEndpoints,
    buildHeader,
    buildHowToChangeThings,
    buildNotesForAgents,
    buildQueryingCommerce,
    buildReportingStyle,
    buildTryAsking,
} from '@/features/project-creation/services/aiBundle/agentsMdSections';
import type { CommerceConfig, ComponentInstance, Project } from '@/types/base';
import type { Stack } from '@/types/stacks';
import { createMockProject } from '../../../../helpers/projectFake';

/** The older project shape: a top-level commerce block rather than a backend selection. */
const COMMERCE: CommerceConfig = {
    type: 'platform-as-a-service',
    instance: {
        url: 'https://shop.example.com',
        environmentId: '',
        storeView: 'default',
        websiteCode: 'base',
        storeCode: 'main',
    },
};

function stack(id: string, name: string): Stack {
    return { id, name, description: '', frontend: 'f', backend: 'b', dependencies: [] };
}

function instance(overrides: Partial<ComponentInstance> = {}): ComponentInstance {
    return { id: 'x', name: 'X', status: 'ready', ...overrides };
}

/** An Edge Delivery project whose storefront instance carries the given metadata and path. */
function edsProject(metadata: Record<string, unknown> = {}, path?: string): Project {
    return createMockProject({
        selectedStack: 'eds-accs',
        componentInstances: {
            'eds-storefront': instance({ id: 'eds-storefront', metadata, path }),
        },
    });
}

describe('buildHeader', () => {
    it('names the project, its status and the date it was created', () => {
        const out = buildHeader(createMockProject({ name: 'acme' }), []);

        expect(out.split('\n')[0]).toBe('# Demo Builder Project: acme');
        expect(out).toContain('- **Status:** ready');
        expect(out).toContain('- **Created:** 2026-01-01');
    });

    it('says the session acts on this project', () => {
        expect(buildHeader(createMockProject(), [])).toContain(
            'Sessions started in this directory act on THIS project'
        );
    });

    it('names the stack by its catalog name, escaped for Markdown', () => {
        const project = createMockProject({ selectedStack: 'eds-accs' });

        expect(buildHeader(project, [stack('eds-accs', 'Edge Delivery + ACCS')])).toContain(
            '- **Stack:** Edge Delivery \\+ ACCS'
        );
    });

    it('falls back to the stack id when the catalog does not list it', () => {
        const project = createMockProject({ selectedStack: 'eds-accs' });

        expect(buildHeader(project, [stack('other', 'Other')])).toContain('- **Stack:** eds-accs');
    });

    it('says Unknown for a project with no stack and no package', () => {
        const out = buildHeader(createMockProject(), []);

        expect(out).toContain('- **Stack:** Unknown');
        expect(out).toContain('- **Package:** Unknown');
    });

    it('names a shipped package by its catalog name', () => {
        const project = createMockProject({ selectedPackage: 'citisignal' });

        expect(buildHeader(project, [])).toContain('- **Package:** CitiSignal');
    });

    it('names a project built on an added demo by that demo, with no shipped package', () => {
        const project = createMockProject({
            demo: {
                kind: 'demo',
                version: 1,
                name: 'Northwind Outdoor',
                source: { owner: 'acme', repo: 'northwind' },
                storefrontKind: 'eds',
            },
        });

        expect(buildHeader(project, [])).toContain('- **Package:** Northwind Outdoor');
    });

    it('falls back to the package id when the catalog has no such package', () => {
        const project = createMockProject({ selectedPackage: 'not-a-package' });

        expect(buildHeader(project, [])).toContain('- **Package:** not-a-package');
    });
});

describe('buildEndpoints', () => {
    it('is left out when the project has no endpoint at all', () => {
        expect(buildEndpoints(createMockProject())).toBe('');
    });

    it('lists the Commerce URL under Remote Endpoints', () => {
        const project = createMockProject({ commerce: COMMERCE });

        expect(buildEndpoints(project)).toBe(
            '## Remote Endpoints\n- **Commerce URL:** https://shop.example.com'
        );
    });

    it('lists the deployed mesh endpoint', () => {
        const project = createMockProject({
            appBuilderComponents: {
                mesh: {
                    kind: 'mesh',
                    status: 'deployed',
                    source: { owner: 'o', repo: 'r' },
                    endpoint: 'https://mesh.example.com/graphql',
                },
            },
        });

        expect(buildEndpoints(project)).toContain(
            '- **API Mesh:** https://mesh.example.com/graphql'
        );
    });

    it('lists the live, preview and DA.live addresses of an Edge Delivery storefront', () => {
        const out = buildEndpoints(
            edsProject({ githubRepo: 'acme/shop', authoringExperience: 'da-live-classic' })
        );

        expect(out).toContain('- **Live URL:** https://main--shop--acme.aem.live');
        expect(out).toContain('- **Preview URL:** https://main--shop--acme.aem.page');
        expect(out).toMatch(/^- \*\*DA\.live:\*\* https:\/\/da\.live\/.*acme\/shop$/m);
    });
});

describe('buildQueryingCommerce', () => {
    it('is left out when the project has no Commerce backend', () => {
        expect(buildQueryingCommerce(createMockProject())).toBe('');
    });

    it('appears for a current project, which names its backend in the selections', () => {
        const project = createMockProject({
            componentSelections: { frontend: '', backend: 'adobe-commerce-accs', dependencies: [] },
        });

        const out = buildQueryingCommerce(project);
        expect(out.split('\n')[0]).toBe('## Querying Commerce');
        expect(out).toContain('`get_commerce_endpoints`');
    });

    it('appears for an older project, which carries a commerce block instead', () => {
        const project = createMockProject({ commerce: COMMERCE });

        expect(buildQueryingCommerce(project)).toContain('## Querying Commerce');
    });

    it('reads an older project file that has a commerce block and no selections at all', () => {
        const project = createMockProject({ commerce: COMMERCE, componentSelections: undefined });

        expect(buildQueryingCommerce(project)).toContain('## Querying Commerce');
    });

    it('warns that a wrong store scope returns an empty result, not an error', () => {
        const project = createMockProject({
            componentSelections: { frontend: '', backend: 'adobe-commerce-accs', dependencies: [] },
        });

        expect(buildQueryingCommerce(project)).toContain('returns an EMPTY result and no error');
    });
});

describe('buildComponentRepositories', () => {
    it('is left out when no component has a GitHub repository', () => {
        const project = createMockProject({ componentInstances: { a: instance() } });

        expect(buildComponentRepositories(project)).toBe('');
    });

    it('lists only the components that have a repository, with a GitHub link each', () => {
        const project = createMockProject({
            componentInstances: {
                'eds-storefront': instance({ metadata: { githubRepo: 'acme/shop' } }),
                'no-repo': instance(),
                'demo-erp': instance({ metadata: { githubRepo: 'acme/erp' } }),
            },
        });

        expect(buildComponentRepositories(project)).toBe(
            [
                '## Component Repositories',
                '- `eds-storefront`: https://github.com/acme/shop',
                '- `demo-erp`: https://github.com/acme/erp',
            ].join('\n')
        );
    });

    it('skips a repository value that cleans down to nothing', () => {
        const project = createMockProject({
            componentInstances: { a: instance({ metadata: { githubRepo: '!!! ???' } }) },
        });

        expect(buildComponentRepositories(project)).toBe('');
    });
});

describe('buildTryAsking', () => {
    it('suggests block and publishing work for an Edge Delivery project', () => {
        const out = buildTryAsking(edsProject());

        expect(out).toContain('Add a newsletter block to the homepage and publish it');
        expect(out).not.toContain('mesh endpoint');
    });

    it('suggests configuration and mesh questions for a headless project', () => {
        const out = buildTryAsking(createMockProject({ selectedStack: 'headless-accs' }));

        expect(out).toContain('Show me the current mesh endpoint');
        expect(out).not.toContain('newsletter block');
    });

    it('ends with the two questions every project gets', () => {
        const lines = buildTryAsking(createMockProject()).split('\n');

        expect(lines[0]).toBe('## Try asking');
        expect(lines.slice(-2)).toEqual([
            '- "What components is this project using and what are their config values?"',
            '- "Check if there are any pending updates for this project"',
        ]);
    });
});

describe('buildNotesForAgents', () => {
    it('tells an Edge Delivery project where its block files are', () => {
        const out = buildNotesForAgents(edsProject({}, '/projects/demo/storefront'));

        expect(out).toContain('edit block files in /projects/demo/storefront/blocks/');
    });

    it('leaves the block line out when the storefront has no local path', () => {
        expect(buildNotesForAgents(edsProject())).not.toContain('edit block files');
    });

    it('leaves the block line out of a headless project even with a storefront path', () => {
        const project = createMockProject({
            selectedStack: 'headless-accs',
            componentInstances: {
                'eds-storefront': instance({ path: '/projects/demo/storefront' }),
            },
        });

        expect(buildNotesForAgents(project)).not.toContain('edit block files');
    });

    it('reads a project file with no component instances at all', () => {
        const project = createMockProject({ selectedStack: 'eds-accs', componentInstances: undefined });

        expect(buildNotesForAgents(project)).not.toContain('edit block files');
    });

    it('names the sign-in check and the one reset tool', () => {
        const out = buildNotesForAgents(createMockProject());

        expect(out.split('\n')[0]).toBe('## Notes for AI Agents');
        expect(out).toContain('Run get_auth_status BEFORE any multi-step flow');
        expect(out).toContain('call reset_project');
    });
});

describe('the sections that do not depend on the project', () => {
    it('points at the diagnose-demo skill before anything is changed', () => {
        const out = buildHowToChangeThings();

        expect(out.split('\n')[0]).toBe('## How to Change Things');
        expect(out).toContain('read the `diagnose-demo`');
    });

    it('routes Adobe questions to the documentation guide pinned to a commit', () => {
        const out = buildDocumentationRouting();

        expect(out.split('\n')[0]).toBe('## Finding Adobe Documentation');
        expect(out).toMatch(/adobe-commerce\/wayfinder@[0-9a-f]{40}\/skills\/AGENTS\.md/);
        expect(out).not.toContain('@main');
    });

    it('asks for a short report that never pastes raw tool output', () => {
        const out = buildReportingStyle();

        expect(out.split('\n')[0]).toBe('## Reporting Back to the User');
        expect(out).toContain('Never paste raw tool-result JSON');
    });
});
