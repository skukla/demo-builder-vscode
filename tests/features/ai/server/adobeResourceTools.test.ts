/**
 * Adobe Console create/delete tools.
 *
 * The assertions that matter are about TARGETING. These tools exist on top of a
 * fixed defect: the fetcher used to resolve org/project from the extension UI's
 * cache, while the agent's selection lives in `adobeTargetStore`, so a workspace
 * could be created in a project the agent never chose. Every creation path here
 * must pass its target explicitly and must refuse rather than guess.
 */

const mockGetAdobeTarget = jest.fn();
const mockSetAdobeTarget = jest.fn();
jest.mock('@/features/ai/server/adobeTargetStore', () => ({
    getAdobeTarget: () => mockGetAdobeTarget(),
    setAdobeTarget: (t: unknown) => mockSetAdobeTarget(t),
}));

const mockTeardown = jest.fn();
jest.mock('@/features/authentication/services/consoleProjectTeardown', () => ({
    ...jest.requireActual('@/features/authentication/services/consoleProjectTeardown'),
    teardownConsoleProject: (...a: unknown[]) => mockTeardown(...a),
}));
jest.mock('@/features/authentication/handlers/deleteAdobeProjectHandler', () => ({
    createTeardownDeps: jest.fn(() => ({})),
}));
const mockRenameHandler = jest.fn();
jest.mock('@/features/authentication/handlers/renameAdobeProjectHandler', () => ({
    handleRenameAdobeProject: (...a: unknown[]) => mockRenameHandler(...a),
}));
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: { getAuthenticationService: jest.fn(() => ({})) },
}));

import { z } from 'zod';
import { plain } from '@/core/utils/plainText';
import { outcomeOf } from '@/features/ai/server/agentOutcome';
import { registerAdobeResourceTools } from '@/features/ai/server/adobeResourceTools';
import { withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockAuthenticationService } from '../../../helpers/authenticationServiceFake';

const createProject = jest.fn();
const createWorkspace = jest.fn();
const deleteWorkspace = jest.fn();
const isAuthenticated = jest.fn();
/** Two orgs by default: with no selection, a tool must still ask which. */
const getOrganizations = jest.fn();
const ORG_ONE = { id: 'org-1', code: 'C1@AdobeOrg', name: 'Org One' };
const ORG_TWO = { id: 'org-2', code: 'C2@AdobeOrg', name: 'Org Two' };

function serve(opts: { authed?: boolean; noManager?: boolean } = {}) {
    const tools = new Map<string, (a: unknown) => Promise<{ content: Array<{ text: string }> }>>();
    isAuthenticated.mockResolvedValue(opts.authed ?? true);
    const ctxFactory = () =>
        createMockHandlerContext({
            authManager: opts.noManager
                ? undefined
                : createMockAuthenticationService(
                      { isAuthenticated, getOrganizations },
                      { entities: { projectOps: { createProject }, workspaceOps: { createWorkspace, deleteWorkspace } } },
                  ),
            logger: createMockLogger(),
        });

    registerAdobeResourceTools(
        { registerTool: (n: string, _d: unknown, h: never) => tools.set(n, h) },
        ctxFactory
    );
    const parsed = async (name: string, args: unknown) =>
        JSON.parse((await tools.get(name)!(args)).content[0].text);
    /** The same call, as the window reports it (`agentOutcome`). */
    const outcome = async (name: string, args: unknown) => outcomeOf(await tools.get(name)!(args));
    return Object.assign(parsed, { outcome });
}

/**
 * The descriptor the SDK is handed — dropped by the fake server above, and by
 * every fake like it. That is exactly how `get_component_requirements` shipped a
 * schema the SDK refuses (see realSdkRegistration.test.ts): the argument nothing
 * looked at. `needsAuth` gates the call, `annotations.destructiveHint` is what a
 * client gates a confirmation prompt on, and `inputSchema` is the contract.
 */
type ToolDescriptor = {
    needsAuth: string[];
    annotations: { readOnlyHint: boolean; destructiveHint: boolean };
    description: string;
    inputSchema: Record<string, z.ZodTypeAny>;
};

function descriptorFor(name: string): ToolDescriptor {
    const seen = new Map<string, ToolDescriptor>();
    registerAdobeResourceTools(
        { registerTool: (n: string, d: unknown) => seen.set(n, d as ToolDescriptor) },
        () => createMockHandlerContext({ logger: createMockLogger() })
    );
    return seen.get(name)!;
}

describe('tool descriptors', () => {
    it('gates create_adobe_project behind Adobe sign-in, non-destructively', () => {
        const d = descriptorFor('create_adobe_project');

        expect(d.needsAuth).toEqual(['adobe']);
        expect(d.annotations).toEqual({ readOnlyHint: false, destructiveHint: false });
    });

    it('requires a project name and leaves the description optional', () => {
        const schema = z.object(descriptorFor('create_adobe_project').inputSchema);

        expect(schema.safeParse({}).success).toBe(false);
        expect(schema.safeParse({ name: 'New Project' }).success).toBe(true);
    });

    it('gates create_adobe_workspace behind Adobe sign-in, non-destructively', () => {
        const d = descriptorFor('create_adobe_workspace');

        expect(d.needsAuth).toEqual(['adobe']);
        expect(d.annotations).toEqual({ readOnlyHint: false, destructiveHint: false });
    });

    it('requires a workspace name and leaves the description optional', () => {
        const schema = z.object(descriptorFor('create_adobe_workspace').inputSchema);

        expect(schema.safeParse({}).success).toBe(false);
        expect(schema.safeParse({ name: 'dev' }).success).toBe(true);
    });

    // The one annotation in this file that differs, and the one a client reads
    // before deciding whether to ask the user first.
    it('declares delete_adobe_project DESTRUCTIVE', () => {
        const d = descriptorFor('delete_adobe_project');

        expect(d.needsAuth).toEqual(['adobe']);
        expect(d.annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
    });

    it('takes the id and the name, with both confirmations optional in the schema', () => {
        const schema = z.object(descriptorFor('delete_adobe_project').inputSchema);

        // confirm/confirmName are optional HERE and enforced by the handler, so a
        // caller that omits them gets the refusal text rather than a schema error.
        expect(schema.safeParse({}).success).toBe(false);
        expect(schema.safeParse({ projectId: 'p', projectName: 'Doomed' }).success).toBe(true);
    });

    // A workspace carries its own credentials and Runtime namespace, so a client
    // must be told to ask before this one too.
    it('declares delete_adobe_workspace DESTRUCTIVE, behind Adobe sign-in', () => {
        const d = descriptorFor('delete_adobe_workspace');

        expect(d.needsAuth).toStrictEqual(['adobe']);
        expect(d.annotations).toStrictEqual({ readOnlyHint: false, destructiveHint: true });
    });

    it('takes the workspace id and name, with both confirmations optional in the schema', () => {
        const schema = z.object(descriptorFor('delete_adobe_workspace').inputSchema);

        expect(schema.safeParse({ workspaceId: 'w' }).success).toBe(false);
        expect(schema.safeParse({ workspaceName: 'Stage' }).success).toBe(false);
        expect(schema.safeParse({ workspaceId: 'w', workspaceName: 'Stage' }).success).toBe(true);
        expect(
            schema.safeParse({ workspaceId: 'w', workspaceName: 'Stage', confirm: 'yes' }).success
        ).toBe(false);
    });

    it('takes the id, the current title and the new title to rename a project', () => {
        const schema = z.object(descriptorFor('rename_adobe_project').inputSchema);
        const all = { projectId: 'p', projectName: 'Old', title: 'New' };

        expect(schema.safeParse(all).success).toBe(true);
        for (const missing of ['projectId', 'projectName', 'title'] as const) {
            expect(schema.safeParse({ ...all, [missing]: undefined }).success).toBe(false);
        }
    });
});

beforeEach(() => {
    jest.clearAllMocks();
    mockSetAdobeTarget.mockReset();
    mockGetAdobeTarget.mockReturnValue({ orgId: 'org-1', projectId: 'proj-1' });
    getOrganizations.mockResolvedValue([ORG_ONE, ORG_TWO]);
    createProject.mockResolvedValue({ id: 'p9', name: 'New Project' });
    createWorkspace.mockResolvedValue({ id: 'w9', name: 'dev' });
    deleteWorkspace.mockResolvedValue({ deleted: true });
    mockTeardown.mockResolvedValue({
        success: true,
        projectDeleted: true,
        items: [],
    });
});

describe('create_adobe_project', () => {
    // THE REGRESSION. Without the explicit target the fetcher falls back to the
    // UI's cached org, which select_org never writes.
    it('passes the AGENT-selected org explicitly', async () => {
        await serve()('create_adobe_project', { name: 'New Project' });
        expect(createProject).toHaveBeenCalledWith('New Project', '', { orgId: 'org-1' });
    });

    it('refuses instead of guessing when no org is selected', async () => {
        mockGetAdobeTarget.mockReturnValue(undefined);
        const out = await serve()('create_adobe_project', { name: 'x' });

        expect(out.error).toMatch(/select_org/);
        expect(createProject).not.toHaveBeenCalled();
    });

    it('hands off when not signed in, without calling Console', async () => {
        const out = await serve({ authed: false })('create_adobe_project', { name: 'x' });
        expect(out).toMatchObject({ needsAuth: 'adobe' });
        expect(createProject).not.toHaveBeenCalled();
    });

    it('hands off when there is no auth manager at all', async () => {
        expect(
            await serve({ noManager: true })('create_adobe_project', { name: 'x' })
        ).toMatchObject({ needsAuth: 'adobe' });
    });

    // The service collapses quota, naming and permission failures into
    // `undefined`, so the tool says what it cannot distinguish.
    it('surfaces the service failure REASON verbatim when Console rejects it', async () => {
        // The service carries the SDK's own message now (ConsoleOpFailure) —
        // the old guessing-list here named three causes and the measured live
        // failure (a 19-char name limit) was none of them.
        createProject.mockResolvedValue({
            error: '400 - Bad Request ("Project name length must be less than 20")',
        });
        const out = await serve()('create_adobe_project', { name: 'dupe' });

        expect(out.created).toBe(false);
        expect(out.error).toContain('less than 20');
    });

    it('returns the created project', async () => {
        expect(await serve()('create_adobe_project', { name: 'New Project' })).toEqual({
            created: true,
            project: { id: 'p9', name: 'New Project' },
        });
    });

    // The `args?.` guards are not decoration: the handler is called by the SDK
    // with whatever the agent sent, and a tool that throws on absent arguments
    // fails the whole call instead of answering.
    it('sends empty strings, not a crash, when called with no arguments at all', async () => {
        await serve()('create_adobe_project', undefined);
        expect(createProject).toHaveBeenCalledWith('', '', { orgId: 'org-1' });
    });
});

describe('create_adobe_workspace', () => {
    it('passes BOTH the agent-selected org and project explicitly', async () => {
        await serve()('create_adobe_workspace', { name: 'dev' });
        expect(createWorkspace).toHaveBeenCalledWith('dev', '', {
            orgId: 'org-1',
            projectId: 'proj-1',
        });
    });

    // An org alone is not enough, and falling back to a cached project is the
    // exact failure this tool was written to prevent.
    it('refuses when an org is selected but no project is', async () => {
        mockGetAdobeTarget.mockReturnValue({ orgId: 'org-1' });
        const out = await serve()('create_adobe_workspace', { name: 'dev' });

        expect(out.error).toMatch(/select_project/);
        expect(createWorkspace).not.toHaveBeenCalled();
    });

    it('echoes the project it created in, so the agent can verify', async () => {
        expect(await serve()('create_adobe_workspace', { name: 'dev' })).toEqual({
            created: true,
            workspace: { id: 'w9', name: 'dev' },
            projectId: 'proj-1',
        });
    });

    // Nothing selected at all — the org guard runs before the project one, and
    // must answer rather than read `projectId` off an absent target.
    it('refuses when no org is selected either', async () => {
        mockGetAdobeTarget.mockReturnValue(undefined);
        const out = await serve()('create_adobe_workspace', { name: 'dev' });

        expect(out.error).toMatch(/select_org/);
        expect(createWorkspace).not.toHaveBeenCalled();
    });

    // The one-org shortcut settles the ORG only. The store here remembers what it
    // is handed, as the real one does, so the project is still missing afterwards.
    it('still asks for a project when the only org was picked for the agent', async () => {
        mockGetAdobeTarget.mockReturnValue(undefined);
        mockSetAdobeTarget.mockImplementation((t) => mockGetAdobeTarget.mockReturnValue(t));
        getOrganizations.mockResolvedValue([ORG_ONE]);

        const out = await serve()('create_adobe_workspace', { name: 'dev' });

        expect(out).toStrictEqual({ error: expect.stringContaining('select_project') });
        expect(createWorkspace).not.toHaveBeenCalled();
    });

    it('hands off when not signed in, without calling Console', async () => {
        const out = await serve({ authed: false })('create_adobe_workspace', { name: 'dev' });

        expect(out).toMatchObject({ needsAuth: 'adobe' });
        expect(createWorkspace).not.toHaveBeenCalled();
    });

    it('surfaces the service failure REASON verbatim when Console rejects it', async () => {
        createWorkspace.mockResolvedValue({
            error: '400 - Bad Request ("Workspace name already in use")',
        });
        const out = await serve()('create_adobe_workspace', { name: 'dev' });

        expect(out.created).toBe(false);
        expect(out.error).toContain('already in use');
    });

    it('sends empty strings, not a crash, when called with no arguments at all', async () => {
        await serve()('create_adobe_workspace', undefined);
        expect(createWorkspace).toHaveBeenCalledWith('', '', {
            orgId: 'org-1',
            projectId: 'proj-1',
        });
    });
});

describe('delete_adobe_project', () => {
    const ARGS = { projectId: 'proj-1', projectName: 'Doomed' };

    it('refuses without confirm AND an exact name echo', async () => {
        const out = await serve()('delete_adobe_project', ARGS);
        expect(out.irreversible).toBe(true);
        expect(mockTeardown).not.toHaveBeenCalled();
    });

    it('refuses when confirmName does not match exactly', async () => {
        await serve()('delete_adobe_project', { ...ARGS, confirm: true, confirmName: 'doomed' });
        expect(mockTeardown).not.toHaveBeenCalled();
    });

    it('tears down with the agent-selected org when fully confirmed', async () => {
        const out = await serve()('delete_adobe_project', {
            ...ARGS,
            confirm: true,
            confirmName: 'Doomed',
        });

        // Third argument is the phase reporter: teardown runs long enough that a
        // silent wait reads as a hang, so its steps are narrated to the chat.
        expect(mockTeardown).toHaveBeenCalledWith(
            expect.anything(),
            { orgId: 'org-1', projectId: 'proj-1', projectTitle: 'Doomed' },
            expect.any(Function)
        );
        expect(out).toEqual({ deleted: true, project: 'Doomed' });
    });

    // 'skipped' is a normal outcome for a step with nothing to do; only 'failed'
    // is a problem, and the log rides along only when there is one.
    it('reports only the FAILED steps, and only on failure', async () => {
        mockTeardown.mockResolvedValue({
            success: false,
            projectDeleted: false,
            items: [
                { kind: 'workspace', id: 'w1', outcome: 'skipped' },
                { kind: 'workspace', id: 'w2', workspaceName: 'Stage', outcome: 'failed', error: 'no access' },
                { kind: 'project', id: 'p1', label: 'Doomed', outcome: 'failed', error: 'in use' },
            ],
        });
        const out = await serve()('delete_adobe_project', {
            ...ARGS,
            confirm: true,
            confirmName: 'Doomed',
        });

        expect(out.deleted).toBe(false);
        // Nothing here says the project is still there: a delete with no answer may finish (PL-128).
        expect(out.error).toBe('Could not delete the Adobe project.');
        expect(out.failedSteps).toEqual([
            { kind: 'workspace', label: 'Stage', error: 'no access' },
            { kind: 'project', label: 'Doomed', error: 'in use' },
        ]);
    });

    it('requires both identifiers', async () => {
        expect(await serve()('delete_adobe_project', { projectId: 'p' })).toMatchObject({
            error: expect.stringMatching(/projectId and projectName are required/),
        });
    });

    it('handles being called with no arguments at all', async () => {
        expect(await serve()('delete_adobe_project', undefined)).toMatchObject({
            error: expect.stringMatching(/projectId and projectName are required/),
        });
    });

    // Both identifiers are trimmed before the emptiness check, so a value that
    // is only whitespace is missing rather than present-and-blank.
    it('treats a whitespace-only projectId as missing', async () => {
        expect(
            await serve()('delete_adobe_project', { projectId: '   ', projectName: 'Doomed' })
        ).toMatchObject({ error: expect.stringMatching(/projectId and projectName are required/) });
    });

    it('treats a whitespace-only projectName as missing', async () => {
        expect(
            await serve()('delete_adobe_project', { projectId: 'proj-1', projectName: '  ' })
        ).toMatchObject({ error: expect.stringMatching(/projectId and projectName are required/) });
    });

    // The gate is confirm AND the echo — an exact echo on its own is not consent.
    it('still refuses when confirmName matches but confirm is absent', async () => {
        const out = await serve()('delete_adobe_project', { ...ARGS, confirmName: 'Doomed' });

        expect(out.irreversible).toBe(true);
        expect(mockTeardown).not.toHaveBeenCalled();
    });

    it('refuses a fully confirmed delete when no org is selected', async () => {
        mockGetAdobeTarget.mockReturnValue(undefined);
        const out = await serve()('delete_adobe_project', {
            ...ARGS,
            confirm: true,
            confirmName: 'Doomed',
        });

        expect(out.error).toMatch(/select_org/);
        expect(mockTeardown).not.toHaveBeenCalled();
    });

    // 2026-09-19: an agent whose sign-in reached ONE org was told to select it.
    it('deletes in the only org the sign-in reaches when none is selected', async () => {
        mockGetAdobeTarget.mockReturnValue(undefined);
        getOrganizations.mockResolvedValue([ORG_ONE]);

        const out = await serve()('delete_adobe_project', { ...ARGS, confirm: true, confirmName: 'Doomed' });

        expect(mockTeardown).toHaveBeenCalledWith(
            expect.anything(),
            { orgId: 'org-1', projectId: 'proj-1', projectTitle: 'Doomed' },
            expect.any(Function)
        );
        expect(mockSetAdobeTarget).toHaveBeenCalledWith({
            orgId: 'org-1',
            orgCode: 'C1@AdobeOrg',
            orgName: 'Org One',
        });
        expect(out).toEqual({ deleted: true, project: 'Doomed' });
    });

    it('hands off a fully confirmed delete when not signed in', async () => {
        const out = await serve({ authed: false })('delete_adobe_project', {
            ...ARGS,
            confirm: true,
            confirmName: 'Doomed',
        });

        expect(out).toMatchObject({ needsAuth: 'adobe' });
        expect(mockTeardown).not.toHaveBeenCalled();
    });

    // Teardown runs long enough that a silent wait reads as a hang, so the
    // reporter it is handed must actually reach the phase channel — and carry
    // the step count, which is how the agent knows it is progressing.
    it('narrates teardown progress onto the phase channel, step count included', async () => {
        mockTeardown.mockImplementation(async (...a: unknown[]) => {
            (a[2] as (p: { message: string; step: number; totalSteps: number }) => void)({
                message: 'Removing event providers',
                step: 2,
                totalSteps: 5,
            });
            return { success: true, projectDeleted: true, items: [] };
        });
        const seen: string[] = [];

        await withPhaseSinks([(m) => seen.push(m)], () =>
            serve()('delete_adobe_project', { ...ARGS, confirm: true, confirmName: 'Doomed' })
        );

        // The house count shape, the same one the buttons show (PL-59 slice 7).
        expect(seen).toEqual(['Removing event providers (2 of 5)']);
    });
});

describe('delete_adobe_workspace', () => {
    const ARGS = { workspaceId: ' ws-7 ', workspaceName: ' Stage ' };
    const CONFIRMED = { ...ARGS, confirm: true, confirmName: 'Stage' };
    const REQUIRED = { error: 'workspaceId and workspaceName are required' };

    it('deletes in the agent-selected org and project, by trimmed id and name', async () => {
        const out = await serve()('delete_adobe_workspace', CONFIRMED);

        expect(deleteWorkspace).toHaveBeenCalledWith('ws-7', {
            orgId: 'org-1',
            projectId: 'proj-1',
            workspaceName: 'Stage',
        });
        expect(out).toStrictEqual({ deleted: true, workspaceId: 'ws-7', projectId: 'proj-1' });
    });

    it("passes on the service's note when it has one", async () => {
        deleteWorkspace.mockResolvedValue({ deleted: true, note: 'Runtime namespace kept' });

        expect(await serve()('delete_adobe_workspace', CONFIRMED)).toStrictEqual({
            deleted: true,
            workspaceId: 'ws-7',
            projectId: 'proj-1',
            note: 'Runtime namespace kept',
        });
    });

    // AI-88: the window says it failed, in our words; Adobe's stay with the agent.
    it("a refused delete reads as failed in the window, without Adobe's words", async () => {
        deleteWorkspace.mockResolvedValue({ error: '403 - Forbidden' });
        expect(await serve().outcome('delete_adobe_workspace', CONFIRMED)).toEqual({ kind: 'failed', text: '403 - Forbidden' });

        const said = plain('You are not a developer in this organization.');
        deleteWorkspace.mockResolvedValue({ error: '403 - Forbidden', said });
        expect(await serve().outcome('delete_adobe_workspace', CONFIRMED)).toEqual({ kind: 'failed', text: '403 - Forbidden', said });
    });

    it("answers Adobe's refusal as the reason it is", async () => {
        deleteWorkspace.mockResolvedValue({ error: '403 - Forbidden' });

        expect(await serve()('delete_adobe_workspace', CONFIRMED)).toStrictEqual({
            deleted: false,
            error: '403 - Forbidden',
        });
    });

    it.each([
        ['no arguments at all', undefined],
        ['no workspace name', { workspaceId: 'ws-7' }],
        ['no workspace id', { workspaceName: 'Stage' }],
        ['a whitespace-only id', { workspaceId: '  ', workspaceName: 'Stage' }],
        ['a whitespace-only name', { workspaceId: 'ws-7', workspaceName: '  ' }],
    ])('requires both identifiers: %s', async (_case, args) => {
        expect(await serve()('delete_adobe_workspace', args)).toStrictEqual(REQUIRED);
        expect(deleteWorkspace).not.toHaveBeenCalled();
    });

    // The gate is confirm AND the exact echo; either alone is not consent.
    it.each([
        ['neither confirmation', ARGS],
        ['confirm without the echo', { ...ARGS, confirm: true }],
        ['the echo without confirm', { ...ARGS, confirmName: 'Stage' }],
        ['an echo that differs in case', { ...ARGS, confirm: true, confirmName: 'stage' }],
        ['a confirm that is not the boolean', { ...ARGS, confirm: 'true', confirmName: 'Stage' }],
    ])('refuses, naming what to send back: %s', async (_case, args) => {
        const out = await serve()('delete_adobe_workspace', args);

        expect(out).toStrictEqual({
            error:
                'delete_adobe_workspace permanently deletes "Stage" and its credentials. ' +
                'To proceed, call again with confirm:true and confirmName:"Stage".',
            irreversible: true,
        });
        expect(deleteWorkspace).not.toHaveBeenCalled();
    });

    it('hands off a confirmed delete when not signed in, without calling Console', async () => {
        const out = await serve({ authed: false })('delete_adobe_workspace', CONFIRMED);

        expect(out).toStrictEqual({ needsAuth: 'adobe', message: expect.stringContaining('sign_in') });
        expect(deleteWorkspace).not.toHaveBeenCalled();
    });

    // Falling back to a cached project is the failure these tools exist to prevent.
    it('refuses a confirmed delete when no project is selected', async () => {
        mockGetAdobeTarget.mockReturnValue({ orgId: 'org-1' });

        const out = await serve()('delete_adobe_workspace', CONFIRMED);

        expect(out).toStrictEqual({ error: expect.stringContaining('select_project') });
        expect(deleteWorkspace).not.toHaveBeenCalled();
    });
});

describe('a sign-in check that throws', () => {
    // The pre-flight never prompts and never fails the call: a broken check is a
    // hand-off, the same as signed out.
    it('hands off instead of failing the call', async () => {
        const call = serve();
        isAuthenticated.mockRejectedValue(new Error('token store unreadable'));

        expect(await call('create_adobe_project', { name: 'x' })).toMatchObject({ needsAuth: 'adobe' });
        expect(createProject).not.toHaveBeenCalled();
    });
});

describe('rename_adobe_project', () => {
    const ARGS = { projectId: 'proj-9', projectName: 'Acme Test', title: ' Acme Bodea ' };

    it('trims the project id it renames', async () => {
        mockRenameHandler.mockResolvedValue({ success: true });

        const out = await serve()('rename_adobe_project', { ...ARGS, projectId: ' proj-9 ' });

        expect(mockRenameHandler).toHaveBeenCalledWith(expect.anything(), {
            orgId: 'org-1',
            projectId: 'proj-9',
            title: 'Acme Bodea',
        });
        expect(out.projectId).toBe('proj-9');
    });

    it.each([
        ['no arguments at all', undefined],
        ['no title', { projectId: 'p' }],
        ['no project id', { title: 'New' }],
    ])('refuses, without renaming: %s', async (_case, args) => {
        expect(await serve()('rename_adobe_project', args)).toStrictEqual({
            error: 'projectId and title are required',
        });
        expect(mockRenameHandler).not.toHaveBeenCalled();
    });

    it('declares a non-destructive write behind Adobe sign-in', () => {
        const d = descriptorFor('rename_adobe_project');

        expect(d.needsAuth).toStrictEqual(['adobe']);
        expect(d.annotations).toStrictEqual({ readOnlyHint: false, destructiveHint: false });
    });

    it("renames through the picker's handler, in the selected org, with a trimmed title", async () => {
        mockRenameHandler.mockResolvedValue({ success: true });

        const out = await serve()('rename_adobe_project', ARGS);

        expect(mockRenameHandler).toHaveBeenCalledWith(expect.anything(), {
            orgId: 'org-1',
            projectId: 'proj-9',
            title: 'Acme Bodea',
        });
        expect(out).toStrictEqual({ renamed: true, projectId: 'proj-9', title: 'Acme Bodea' });
    });

    it("answers the handler's refusal, with Adobe's own words for the agent", async () => {
        mockRenameHandler.mockResolvedValue({ success: false, error: 'Adobe did not rename the project.', agentDetail: '403 raw' });

        const out = await serve()('rename_adobe_project', ARGS);

        expect(out).toStrictEqual({
            renamed: false,
            error: 'Adobe did not rename the project.',
            agentDetail: '403 raw',
        });
    });

    it('needs an org selected first', async () => {
        mockGetAdobeTarget.mockReturnValue(undefined);

        const out = await serve()('rename_adobe_project', ARGS);

        expect(out.error).toContain('select_org');
        expect(mockRenameHandler).not.toHaveBeenCalled();
    });

    it('asks for Adobe sign-in when signed out', async () => {
        const out = await serve({ authed: false })('rename_adobe_project', ARGS);

        expect(out.needsAuth).toBe('adobe');
        expect(mockRenameHandler).not.toHaveBeenCalled();
    });

    it('refuses a call missing the id or the title', async () => {
        expect(await serve()('rename_adobe_project', { projectId: 'p' })).toStrictEqual({
            error: 'projectId and title are required',
        });
    });
});
