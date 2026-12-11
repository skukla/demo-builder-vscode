/**
 * AI Context Writer Tests
 *
 * Tests for AGENTS.md generation from project data and the writer that lands
 * AGENTS.md plus CLAUDE.md pointer files in the project.
 *
 * Covers EDS projects, headless projects, block libraries, and conditional sections.
 */

import { fsPromises } from './aiBundleFsMock';
import { createHash } from 'crypto';
import * as path from 'path';
import { enoentError, makeTestWriter } from './generatedFileWriter.testUtils';
import {
    generateAgentsMd,
    writeAgentsMd,
} from '@/features/project-creation/services/aiBundle/aiContextWriter';

import {
    STACKS,
    makeEdsProject,
    makeEdsStorefrontInstance,
    makeHeadlessProject,
} from './aiBundleFixtures';

function sha256(content: string): string {
    return createHash('sha256').update(content, 'utf-8').digest('hex');
}

/** Prime the mocked fs: listed absolute paths exist; everything else ENOENTs. */
function primeDisk(files: Record<string, string>): void {
    (fsPromises.readFile as jest.Mock).mockImplementation(async (absPath: string) => {
        if (absPath in files) return files[absPath];
        throw enoentError();
    });
}

// ─── Helpers ────────────────────────────────────────────────────────────────

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('aiContextWriter', () => {
    describe('generateAgentsMd', () => {
        // v20: the traversability + consent guidance (backlog:
        // mcp-destructive-ops-native-consent). Sign-in is the one human step,
        // so agents surface it at flow START; and a consent-dialog decline is
        // an answer the agent must not retry past.
        describe('agent traversability + consent notes', () => {
            it('tells agents to front-load get_auth_status and poll after sign_in(dalive)', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toContain('get_auth_status BEFORE any multi-step flow');
                expect(result).toContain('poll get_auth_status until dalive.authenticated');
            });

            it('explains the native consent dialog and that a decline means the op did not run', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toContain('demoBuilder.ai.requireAgentConsent');
                expect(result).toContain('did NOT run');
            });
        });

        // v34: reset_project resets BOTH kinds of project (it was reset_eds_project
        // and refused a headless one), and nothing in the bundle named it — so an
        // agent inside a project was never told a reset tool existed.
        describe('reset note', () => {
            it.each([
                ['an Edge Delivery project', makeEdsProject()],
                ['a headless project', makeHeadlessProject()],
            ])('names reset_project and what it requires for %s', (_label, project) => {
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('reset_project');
                expect(result).toMatch(/Edge Delivery or headless/);
                expect(result).toContain('confirm:true');
                expect(result).toContain('stop_demo');
                expect(result).toMatch(/cannot be undone/);
            });

            it('never teaches the old tool name', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).not.toContain('reset_eds_project');
            });
        });

        // Every project this extension generates is an Adobe Commerce demo — EDS
        // delivery, storefront drop-ins, da.live authoring, App Builder. Wayfinder
        // is Adobe's own agent router across exactly those properties, so the
        // generated bundle points at it instead of us re-deriving that map per
        // project (or the agent guessing from training data).
        describe('documentation routing', () => {
            it('points agents at Wayfinder for Adobe documentation', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toContain('## Finding Adobe Documentation');
                expect(result).toContain('adobe-commerce/wayfinder');
            });

            // The line makes a REMOTE document part of the agent's instructions.
            // Pinned to a commit so upstream cannot change what a generated project
            // tells its agent without us re-pinning; @main would be an unreviewed
            // instruction channel into every user's repo.
            it('pins the router to a commit SHA, never @main', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toMatch(/wayfinder@[0-9a-f]{40}\//);
                expect(result).not.toContain('wayfinder@main');
            });

            it('is present for every project shape, not just EDS', () => {
                const bare = makeEdsProject({ componentInstances: {} });

                expect(generateAgentsMd(bare, STACKS)).toContain('## Finding Adobe Documentation');
            });
        });

        // The boilerplate ships a complete type scale (36 `--type-*` custom
        // properties in styles/styles.css) and no generated guidance mentioned
        // it, so an agent authoring a block picked font sizes by eye — measured
        // 2026-08-13 ("fonts are too small", unbounded visual iteration). The
        // Storefront section now names the scale as a standing rule. Phrased as
        // "read the properties" rather than a hardcoded token list: the scale
        // belongs to aem-boilerplate-commerce, and naming 36 tokens here would
        // rot when that template re-versions.
        describe('storefront type-scale guidance', () => {
            it('tells EDS agents to use the shipped --type-* scale, never invented sizes', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toContain('--type-');
                expect(result).toContain('styles/styles.css');
                expect(result).toMatch(/never (invent|hard-?code)/i);
            });

            it('omits the guidance for projects without an EDS storefront', () => {
                const result = generateAgentsMd(makeHeadlessProject(), STACKS);

                expect(result).not.toContain('--type-');
            });
        });

        describe('component repositories', () => {
            it('lists every component instance that has a githubRepo', () => {
                const project = makeEdsProject({
                    componentInstances: {
                        'eds-storefront': makeEdsStorefrontInstance(),
                        'commerce-mesh': {
                            id: 'commerce-mesh',
                            name: 'Commerce Mesh',
                            status: 'ready',
                            path: '/projects/test-project/components/commerce-mesh',
                            metadata: { githubRepo: 'owner/mesh-repo' },
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('## Component Repositories');
                expect(result).toContain('eds-storefront');
                expect(result).toContain('https://github.com/owner/my-repo');
                expect(result).toContain('commerce-mesh');
                expect(result).toContain('https://github.com/owner/mesh-repo');
            });

            it('skips components without a githubRepo (e.g., local-only deps)', () => {
                const project = makeEdsProject({
                    componentInstances: {
                        'eds-storefront': makeEdsStorefrontInstance(),
                        'local-tool': {
                            id: 'local-tool',
                            name: 'Local Tool',
                            status: 'ready',
                            path: '/projects/test-project/components/local-tool',
                            metadata: {},
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('## Component Repositories');
                // Component with no githubRepo should not appear in the listing
                expect(result).not.toMatch(/^- `local-tool`:/m);
            });

            it('omits the Component Repositories section when no component has a githubRepo', () => {
                const project = makeEdsProject({
                    componentInstances: {
                        'local-only': {
                            id: 'local-only',
                            name: 'Local Only',
                            status: 'ready',
                            path: '/projects/test-project/components/local-only',
                            metadata: {},
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('## Component Repositories');
            });

            it('sanitizes the githubRepo slug to prevent Markdown injection', () => {
                const project = makeEdsProject({
                    componentInstances: {
                        'eds-storefront': makeEdsStorefrontInstance({
                            githubRepo: 'evil\nhttps://attacker.example.com](evil owner/evil-repo',
                        }),
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('## attacker');
                expect(result).not.toContain('](evil');
            });
        });

        describe('sanitization', () => {
            it('strips newlines and # from project name to prevent heading injection', () => {
                const project = makeEdsProject({ name: 'my-project\n## Injected heading' });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('## Injected heading');
                expect(result).toContain('my-project');
            });

            it('strips newlines from Commerce URL to prevent Markdown heading injection', () => {
                const project = makeHeadlessProject({
                    commerce: {
                        type: 'platform-as-a-service',
                        instance: {
                            url: 'https://commerce.example.com\n## Injected Heading',
                            environmentId: 'env-123',
                            storeView: 'default',
                            websiteCode: 'base',
                            storeCode: 'main_website_store',
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                // Newline is removed, so ## cannot start a new Markdown heading line
                expect(result).not.toContain('\n## Injected Heading');
                expect(result).toContain('https://commerce.example.com');
            });

            it('replaces non-https Commerce URL with [invalid URL] placeholder', () => {
                const project = makeHeadlessProject({
                    commerce: {
                        type: 'platform-as-a-service',
                        instance: {
                            url: 'javascript:alert(1)',
                            environmentId: 'env-123',
                            storeView: 'default',
                            websiteCode: 'base',
                            storeCode: 'main_website_store',
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('javascript:');
                expect(result).toContain('- **Commerce URL:** [invalid URL]');
            });

            it('writes the DA.live URL with its # as is: an agent reads the raw text', () => {
                const project = makeEdsProject();
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('- **DA.live:** https://da.live/canvas#/my-org/my-site/index');
                expect(result).not.toContain('canvas\\#');
            });

            it('writes no backslash into an address with Markdown characters in it', () => {
                const project = makeHeadlessProject({
                    commerce: {
                        type: 'platform-as-a-service',
                        instance: {
                            url: 'https://my_store.example.com/admin*~+!',
                            environmentId: 'env-123',
                            storeView: 'default',
                            websiteCode: 'base',
                            storeCode: 'main_website_store',
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain(
                    '- **Commerce URL:** https://my_store.example.com/admin*~+!',
                );
            });

            it('strips # from adobe organization field to prevent heading injection', () => {
                const project = makeEdsProject({
                    adobe: {
                        projectId: 'p1',
                        projectName: 'proj',
                        workspace: 'Stage',
                        authenticated: true,
                        organization: 'My Org\n## Injected',
                        projectTitle: 'My Project',
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('## Injected');
                expect(result).toContain('My Org');
            });

            it('falls back to raw packageId when package not found and sanitizes it', () => {
                const project = makeEdsProject({ selectedPackage: 'unknown\n## pkg-inject' });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('## pkg-inject');
            });

            it('falls back to raw stackId when stack not found and sanitizes it', () => {
                const project = makeEdsProject({ selectedStack: 'unknown\n## stack-inject' });
                const result = generateAgentsMd(project, STACKS);

                expect(result).not.toContain('## stack-inject');
            });

            it('strips ]() from Commerce URL to prevent Markdown link injection via crafted https:// URLs', () => {
                const project = makeHeadlessProject({
                    commerce: {
                        type: 'platform-as-a-service',
                        instance: {
                            url: 'https://example.com](https://attacker.com',
                            environmentId: 'env-123',
                            storeView: 'default',
                            websiteCode: 'base',
                            storeCode: 'main_website_store',
                        },
                    },
                });
                const result = generateAgentsMd(project, STACKS);

                // sanitizeUrl strips `[`, `]`, `(`, `)` and keeps everything else, so
                // the two URLs concatenate into one inert string.
                expect(result).toContain(
                    '- **Commerce URL:** https://example.comhttps://attacker.com',
                );
            });

            it('strips Markdown link-breaking chars from GitHub owner/repo in block libraries', () => {
                const installedLibraries = [
                    {
                        name: 'My Library',
                        source: {
                            owner: 'org](https://evil.example.com',
                            repo: 'repo',
                            branch: 'main',
                        },
                        commitSha: 'abc123',
                        blockIds: ['hero'],
                        installedAt: '2026-01-01T00:00:00Z',
                    },
                ];
                const project = makeEdsProject({ installedBlockLibraries: installedLibraries });
                const result = generateAgentsMd(project, STACKS);

                // sanitizeTemplateValue strips `](`, then sanitizeGithubSlug strips the
                // `:` — the domain survives as inert path text, which is the exact output.
                expect(result).toContain(
                    '  - Source: https://github.com/orghttps//evil.example.com/repo',
                );
            });
        });

        describe('structure', () => {
            it('includes project name as heading', () => {
                const project = makeEdsProject({ name: 'my-demo' });
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('my-demo');
            });

            it('includes the stack name', () => {
                const project = makeEdsProject();
                const result = generateAgentsMd(project, STACKS);

                // + is escaped by escapeMarkdown at the output boundary
                expect(result).toContain('Edge Delivery \\+ PaaS');
            });

            it('includes the Try asking section for EDS projects', () => {
                const project = makeEdsProject();
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('## Try asking');
            });

            it('includes the Try asking section for headless projects', () => {
                const project = makeHeadlessProject();
                const result = generateAgentsMd(project, STACKS);

                expect(result).toContain('## Try asking');
            });

            /**
             * The bundle is read by whichever agent the SC uses — Claude Code, Copilot in
             * VS Code, Copilot CLI. Instructions that name one of them are either wrong
             * for the others or, worse, name a mechanism that does not exist there:
             * `ToolSearch` is Claude Code's, and `mcp__server__tool` is how Claude names
             * an MCP tool while Copilot writes `server-tool` (AI-12 step 02).
             */
            it('names no agent, and no agent-specific mechanism', () => {
                for (const project of [makeEdsProject(), makeHeadlessProject()]) {
                    const result = generateAgentsMd(project, STACKS);

                    expect(result).not.toMatch(/\bClaude\b/);
                    expect(result).not.toContain('ToolSearch');
                    expect(result).not.toContain('mcp__');
                }
            });

            it('includes the Adding Adobe API Access section for App Builder-adjacent projects', () => {
                // EDS storefront satisfies projectNeedsAppBuilderTooling.
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toContain('## Adding Adobe API Access');
                expect(result).toContain('list_console_apis');
                expect(result).toContain('add_console_apis');
                expect(result).toContain('extend-app-builder-app');
            });

            it('omits the Adding Adobe API Access section for bare projects', () => {
                // No storefront, mesh, or app-builder component.
                const result = generateAgentsMd(makeHeadlessProject(), STACKS);

                expect(result).not.toContain('## Adding Adobe API Access');
            });

            it('includes the App Builder Integrations section for App Builder-adjacent projects', () => {
                // Shell instancing: N AI-built integrations, each under
                // components/<id>/ with its own app.config.yaml + isolated
                // OpenWhisk package. AGENTS.md must teach per-integration
                // addressing (same gate as the Console-API section).
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toContain('## App Builder Integrations');
                expect(result).toMatch(/multiple AI-built/i);
                expect(result).toContain('components/<id>/');
                expect(result).toContain('app.config.yaml');
            });

            it('instructs the agent to confirm WHICH integration before editing, deploys per-integration', () => {
                const result = generateAgentsMd(makeEdsProject(), STACKS);

                expect(result).toMatch(/which integration/i);
                expect(result).toMatch(/per-integration/i);
            });

            it('omits the App Builder Integrations section for bare projects', () => {
                const result = generateAgentsMd(makeHeadlessProject(), STACKS);

                expect(result).not.toContain('## App Builder Integrations');
                expect(result).not.toContain('components/<id>/');
            });
        });
    });

    describe('writeAgentsMd', () => {
        const PROJECT_PATH = '/projects/test-project';

        beforeEach(() => {
            jest.clearAllMocks();
            primeDisk({});
        });

        function makeWriter(recorded: Record<string, string> = {}) {
            return makeTestWriter(PROJECT_PATH, recorded);
        }

        function captureWritten(filePath: string): string {
            const writeFileMock = fsPromises.writeFile as jest.Mock;
            const call = writeFileMock.mock.calls.find(([p]: [string]) => p === filePath);
            if (!call) {
                throw new Error(`No writeFile call found for path: ${filePath}`);
            }
            return call[1] as string;
        }

        it('writes AGENTS.md at the project root with the generated content', async () => {
            const project = makeEdsProject();
            await writeAgentsMd(PROJECT_PATH, project, STACKS, makeWriter());

            const content = captureWritten(path.join(PROJECT_PATH, 'AGENTS.md'));
            expect(content).toContain('Demo Builder Project: test-project');
            expect(content).toContain('Project Overview');
        });

        it('writes a CLAUDE.md pointer at the project root', async () => {
            const project = makeEdsProject();
            await writeAgentsMd(PROJECT_PATH, project, STACKS, makeWriter());

            const content = captureWritten(path.join(PROJECT_PATH, 'CLAUDE.md'));
            expect(content.trim()).toBe('see @AGENTS.md');
        });

        it('writes a .claude/CLAUDE.md pointer', async () => {
            const project = makeEdsProject();
            await writeAgentsMd(PROJECT_PATH, project, STACKS, makeWriter());

            const content = captureWritten(path.join(PROJECT_PATH, '.claude', 'CLAUDE.md'));
            expect(content.trim()).toBe('see @AGENTS.md');
        });

        it('creates the .claude directory before writing the pointer', async () => {
            const project = makeEdsProject();
            await writeAgentsMd(PROJECT_PATH, project, STACKS, makeWriter());

            const mkdirMock = fsPromises.mkdir as jest.Mock;
            const writeFileMock = fsPromises.writeFile as jest.Mock;
            const claudeDir = path.join(PROJECT_PATH, '.claude');
            const pointerPath = path.join(claudeDir, 'CLAUDE.md');

            const mkdirIndex = mkdirMock.mock.calls.findIndex(
                ([dir]: [string]) => dir === claudeDir,
            );
            const writeIndex = writeFileMock.mock.calls.findIndex(
                ([p]: [string]) => p === pointerPath,
            );

            expect(mkdirMock.mock.calls[mkdirIndex]).toEqual([claudeDir, { recursive: true }]);
            // BEFORE, which is what the name claims: compare the two mocks' global
            // invocation order, not their per-mock indexes.
            expect(mkdirMock.mock.invocationCallOrder[mkdirIndex]).toBeLessThan(
                writeFileMock.mock.invocationCallOrder[writeIndex],
            );
        });

        it('writes AGENTS.md content identical to generateAgentsMd output', async () => {
            const project = makeEdsProject();
            const generated = generateAgentsMd(project, STACKS);

            await writeAgentsMd(PROJECT_PATH, project, STACKS, makeWriter());

            const content = captureWritten(path.join(PROJECT_PATH, 'AGENTS.md'));
            expect(content).toBe(generated);
        });

        // ADR-013: every bundle file goes through the GeneratedFileWriter seam —
        // a write that bypasses it reverts that file to blind-overwrite behavior.
        describe('hash-and-skip routing (ADR-013)', () => {
            it('reports AGENTS.md and both pointers as written through the seam', async () => {
                const writer = makeWriter();

                await writeAgentsMd(PROJECT_PATH, makeEdsProject(), STACKS, writer);

                expect(writer.report().written).toEqual([
                    'AGENTS.md',
                    'CLAUDE.md',
                    '.claude/CLAUDE.md',
                ]);
            });

            it('records project-relative posix hash keys for all three files', async () => {
                const writer = makeWriter();

                await writeAgentsMd(PROJECT_PATH, makeEdsProject(), STACKS, writer);

                expect(Object.keys(writer.hashes()).sort()).toEqual([
                    '.claude/CLAUDE.md',
                    'AGENTS.md',
                    'CLAUDE.md',
                ]);
            });

            it('skips a user-edited AGENTS.md while the pointers still refresh', async () => {
                primeDisk({
                    [path.join(PROJECT_PATH, 'AGENTS.md')]: '# my own notes',
                });
                const writer = makeWriter({
                    'AGENTS.md': sha256('what we generated last time'),
                });

                await writeAgentsMd(PROJECT_PATH, makeEdsProject(), STACKS, writer);

                const writtenPaths = (fsPromises.writeFile as jest.Mock).mock.calls.map(
                    ([p]: [string]) => p
                );
                expect(writtenPaths).not.toContain(path.join(PROJECT_PATH, 'AGENTS.md'));
                expect(writtenPaths).toContain(path.join(PROJECT_PATH, 'CLAUDE.md'));
                expect(writtenPaths).toContain(path.join(PROJECT_PATH, '.claude', 'CLAUDE.md'));
                expect(writer.report().skipped).toEqual(['AGENTS.md']);
            });

            it('overwrites a pre-ADR AGENTS.md once when no hash is recorded', async () => {
                primeDisk({
                    [path.join(PROJECT_PATH, 'AGENTS.md')]: '# pre-ADR content, maybe edited',
                });
                const writer = makeWriter({});

                await writeAgentsMd(PROJECT_PATH, makeEdsProject(), STACKS, writer);

                expect(writer.report().written).toContain('AGENTS.md');
                expect(writer.report().skipped).toStrictEqual([]);
            });
        });
    });
    describe('How to Change Things — the skills pointer', () => {
        it('names diagnose-demo as the FIRST thing to read when something is wrong', () => {
            // The skills directory used to be described only as "step-by-step guides
            // for each operation", which frames every skill as how-to-DO. An agent
            // reading that had no reason to think a diagnosis guide existed — the
            // exact gap diagnose-demo was written to close.
            const content = generateAgentsMd(makeEdsProject(), STACKS);

            expect(content).toContain('## How to Change Things');
            expect(content).toContain('`diagnose-demo`');
            expect(content).toMatch(/do not yet know why/i);
        });

        it('points at the skills directory for every project shape', () => {
            // Diagnosis is not EDS-specific: any project can break.
            for (const project of [makeEdsProject(), makeHeadlessProject()]) {
                const content = generateAgentsMd(project, STACKS);
                expect(content).toContain('.claude/skills/');
                expect(content).toContain('`diagnose-demo`');
            }
        });
    });
});
