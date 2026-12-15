/**
 * remove_custom_block_library (EDS-85) — an agent takes back a library added by URL.
 *
 * The recording (`applyBlockLibrarySelection`) and the finding of what is left in the storefront
 * are REAL. The run that writes to GitHub and DA.live is the fake, so what is asserted is what it
 * is handed: this library's blocks, and nobody else's.
 */

const mockRun = jest.fn();
const mockRequireGitHub = jest.fn();
const mockRequireDaLive = jest.fn();

jest.mock('@/features/dashboard/commands/configureBlockLibraryExecutor', () => ({
    runPendingBlockLibraryWork: (...args: unknown[]) => mockRun(...args),
}));
jest.mock('@/features/ai/server/edsToolGuards', () => ({
    ...jest.requireActual('@/features/ai/server/edsToolGuards'),
    requireGitHub: (...args: unknown[]) => mockRequireGitHub(...args),
    requireDaLive: (...args: unknown[]) => mockRequireDaLive(...args),
}));

import { plain } from '@/core/utils/plainText';
import { outcomeOf } from '@/features/ai/server/agentOutcome';
import { registerBlockLibraryTools } from '@/features/ai/server/blockLibraryTools';
import { callRequestsConsent } from '@/features/ai/server/inExtensionMcpServer';
import type { McpToolServer } from '@/features/ai/server/mcpToolServer';
import blockLibraries from '@/features/components/config/block-libraries.json';
import type { Project } from '@/types/base';
import type { CustomBlockLibrary, InstalledBlockLibrary } from '@/types/blockLibraries';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

const ACME: CustomBlockLibrary = {
    name: 'Acme Blocks',
    source: { owner: 'acme', repo: 'blocks', branch: 'main' },
};
const OTHER: CustomBlockLibrary = {
    name: 'Other Blocks',
    source: { owner: 'other', repo: 'kit', branch: 'main' },
};
const record = (lib: CustomBlockLibrary): InstalledBlockLibrary => ({
    ...lib,
    commitSha: 'c'.repeat(40),
    blockIds: ['hero'],
    installedAt: '2026-10-01T00:00:00.000Z',
});

function edsProject(overrides: Partial<Project> = {}): Project {
    return createMockProject({
        name: 'demo',
        selectedStack: 'eds-accs',
        selectedPackage: 'citisignal',
        customBlockLibraries: [ACME, OTHER],
        componentInstances: {
            'eds-storefront': {
                id: 'eds-storefront',
                name: 'EDS Storefront',
                status: 'ready',
                metadata: { githubRepo: 'me/demo' },
            },
        },
        ...overrides,
    });
}

const saveProject = jest.fn();

async function call(project: Project, args: Record<string, unknown>) {
    type Handler = (args: unknown) => Promise<{ content: Array<{ text: string }> }>;
    const handlers: Handler[] = [];
    const server = {
        registerTool: (_name: string, _def: unknown, handler: Handler) => handlers.push(handler),
    };
    const context = createMockHandlerContext({
        stateManager: createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(project),
            saveProject,
        }),
    });
    registerBlockLibraryTools(server as unknown as McpToolServer, () => context);
    const result = await handlers[0](args);
    const text = result.content[0].text;
    // A refusal answers prose; every other answer is JSON.
    return { text, answer: text.startsWith('{') ? JSON.parse(text) : undefined, outcome: outcomeOf(result) };
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRun.mockResolvedValue([]);
    mockRequireGitHub.mockResolvedValue(undefined);
    mockRequireDaLive.mockResolvedValue(undefined);
});

describe('remove_custom_block_library', () => {
    it.each([
        'Acme Blocks',
        'acme blocks',
        'ACME/blocks',
        'blocks',
        'BLOCKS',
        'https://github.com/acme/blocks',
        'https://github.com/acme/blocks.git',
    ])('finds the library by %s, and takes only that one off the project', async (library) => {
        const project = edsProject();

        const { answer, outcome } = await call(project, { library, confirm: true });

        expect(project.customBlockLibraries).toEqual([OTHER]);
        expect(saveProject).toHaveBeenCalledWith(project);
        expect(answer).toMatchObject({
            success: true,
            removed: { name: 'Acme Blocks', repository: 'acme/blocks' },
        });
        expect(outcome).toEqual({ kind: 'done' });
    });

    it('asks for no sign-in and touches no storefront for one that never reached it', async () => {
        mockRequireGitHub.mockResolvedValue({ needsAuth: 'github' });

        const { answer } = await call(edsProject(), { library: 'acme/blocks', confirm: true });

        expect(answer.success).toBe(true);
        expect(mockRequireGitHub).not.toHaveBeenCalled();
        expect(mockRun.mock.calls[0][3]).toEqual({ install: [], remove: [] });
    });

    it('takes out only its own blocks, with other work pending', async () => {
        // OTHER is off the list with its blocks still there: an SC who pressed Later in Configure.
        const project = edsProject({
            customBlockLibraries: [ACME],
            selectedBlockLibraries: ['demo-team-blocks'],
            installedBlockLibraries: [record(ACME), record(OTHER)],
        });
        mockRun.mockResolvedValue([{ level: 'info', text: 'Removed Acme Blocks (1 block).' }]);

        const { answer } = await call(project, { library: 'acme/blocks', confirm: true });

        expect(mockRun.mock.calls[0][3]).toEqual({ install: [], remove: [record(ACME)] });
        expect(answer.storefront).toEqual(['Removed Acme Blocks (1 block).']);
    });

    it('tries again for one already off the list whose blocks are still there', async () => {
        const project = edsProject({
            customBlockLibraries: [],
            installedBlockLibraries: [record(ACME)],
        });

        await call(project, { library: 'acme/blocks', confirm: true });

        expect(mockRun.mock.calls[0][3]).toEqual({ install: [], remove: [record(ACME)] });
    });

    it('says so when blocks stayed, as they do when the library is gone', async () => {
        mockRun.mockResolvedValue([
            { level: 'warning', text: 'Left 1 in place: hero (could not be compared with the library).' },
        ]);

        const { answer } = await call(edsProject({ installedBlockLibraries: [record(ACME)] }), {
            library: 'acme/blocks',
            confirm: true,
        });

        expect(answer.next).toContain('what stayed');
    });

    it('is not for one of the libraries Demo Builder ships', async () => {
        const [shipped] = blockLibraries.libraries.filter((lib) => lib.id === 'demo-team-blocks');
        const project = edsProject({ installedBlockLibraries: [record({ name: shipped.name, source: shipped.source })] });

        const { outcome } = await call(project, { library: shipped.name, confirm: true });

        expect(outcome.kind).toBe('failed');
        expect(mockRun).not.toHaveBeenCalled();
    });

    it('changes nothing until a sign-in it needs is there', async () => {
        const project = edsProject({ installedBlockLibraries: [record(ACME)] });
        mockRequireDaLive.mockResolvedValue({ needsAuth: 'dalive' });

        const { answer, outcome } = await call(project, { library: 'acme/blocks', confirm: true });

        expect(answer).toEqual({ needsAuth: 'dalive' });
        expect(outcome.kind).toBe('needsUser');
        expect(project.customBlockLibraries).toEqual([ACME, OTHER]);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('changes nothing without confirm, and names the blocks it would take out', async () => {
        const project = edsProject({ installedBlockLibraries: [record(ACME)] });

        const { text, outcome } = await call(project, { library: 'acme/blocks' });

        expect(text).toContain('its blocks in the storefront: hero.');
        expect(outcome).toEqual({ kind: 'askedAgent' });
        expect(saveProject).not.toHaveBeenCalled();
        expect(
            callRequestsConsent('remove_custom_block_library', {
                library: 'acme/blocks',
                confirm: true,
            })
        ).toBe(true);
    });

    it('lists the custom libraries when the one named is not there', async () => {
        const { answer, outcome } = await call(edsProject(), {
            library: 'nobody/nothing',
            confirm: true,
        });

        expect(answer.customBlockLibraries).toEqual([
            { name: 'Acme Blocks', repository: 'acme/blocks' },
            { name: 'Other Blocks', repository: 'other/kit' },
        ]);
        expect(outcome.kind).toBe('failed');
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('refuses a bare repository name two libraries share, and names both', async () => {
        const twin: CustomBlockLibrary = {
            name: 'Twin Blocks',
            source: { owner: 'twin', repo: 'blocks', branch: 'main' },
        };
        const project = edsProject({ customBlockLibraries: [ACME, OTHER, twin] });

        const { answer, outcome } = await call(project, { library: 'blocks', confirm: true });

        expect(answer.error).toContain('acme/blocks');
        expect(answer.error).toContain('twin/blocks');
        expect(answer.error).not.toContain('other/kit');
        expect(outcome.kind).toBe('failed');
        expect(project.customBlockLibraries).toEqual([ACME, OTHER, twin]);
        expect(saveProject).not.toHaveBeenCalled();
    });

    it('reads as failed when the blocks could not be taken out', async () => {
        const said = plain('Failed to remove Acme Blocks: No answer came in time.');
        mockRun.mockResolvedValue([{ level: 'error', text: said }]);

        const { answer, outcome } = await call(
            edsProject({ installedBlockLibraries: [record(ACME)] }),
            {
                library: 'acme/blocks',
                confirm: true,
            }
        );

        expect(answer).toMatchObject({ success: false, storefront: [said] });
        expect(outcome).toMatchObject({ kind: 'failed', said });
    });

    it('refuses a project with no storefront', async () => {
        const headless = createMockProject({ selectedStack: 'headless-accs' });

        const { outcome } = await call(headless, { library: 'acme/blocks', confirm: true });

        expect(outcome.kind).toBe('failed');
    });
});
