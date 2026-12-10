/**
 * create_project's front door: the argument guards that run before any package
 * is loaded, and the schema `tools/list` hands the agent.
 *
 * `create_project` clones repos, installs dependencies and — for EDS — creates a
 * real GitHub repo and DA.live content. Every refusal here is a cloud operation
 * that did NOT happen, so each one is asserted with the creation call proven
 * absent. Mocks are owned by `createProjectTool.testUtils.ts`.
 */

import { z } from 'zod';

import {
    EDS,
    HEADLESS,
    authManager,
    capturedWizardState,
    defaultStorefrontSetup,
    ctxFactory,
    executeProjectCreation,
    getAdobeTarget,
    getGitHubServices,
    getSelectablePackages,
    getStorefrontForStack,
    runProjectCreation,
    storefrontSetup,
    toolServer,
    type McpToolSchema,
} from './createProjectTool.testUtils';

/** Each field as the agent receives it: the JSON schema zod 4 produces for tools/list. */
function agentProperties(schema: z.ZodObject<z.ZodRawShape>): Record<string, { description?: string }> {
    return (z.toJSONSchema(schema).properties ?? {}) as Record<string, { description?: string }>;
}

/** The zod SHAPE the tool declares, as a parseable object schema. */
function schemaOf(def: McpToolSchema): z.ZodObject<z.ZodRawShape> {
    const input = def.inputSchema ?? {};
    return input instanceof z.ZodObject ? input : z.object(input as z.ZodRawShape);
}

describe('create_project — argument guards', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        defaultStorefrontSetup();
    });

    it('refuses a call with no arguments at all', async () => {
        const res = await toolServer().call(undefined);

        expect(res.error).toBe('Missing inputs: projectName, package (or link), stack.');
        expect(getSelectablePackages).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    // One test per field: a guard that only fires when ALL THREE are missing
    // passes a combined test and lets two of the three through in production.
    it.each([
        ['projectName', 'projectName'],
        ['package', 'package (or link)'],
        ['stack', 'stack'],
    ])(
        'refuses a call missing %s',
        async (field, named) => {
            const res = await toolServer().call({ ...HEADLESS, [field]: undefined });

            expect(res.missing).toEqual([named]);
            expect(executeProjectCreation).not.toHaveBeenCalled();
        },
    );

    // AI-97: an agent learned these one refusal at a time, four calls for four inputs.
    it('names every input an Edge Delivery + ACCS call leaves out, in one refusal', async () => {
        const res = await toolServer().call({ projectName: 'p', package: 'citisignal', stack: 'eds-accs', confirm: true });

        expect(res.missing).toEqual(['repoName', 'daLiveOrg', 'daLiveSite', 'accsEndpoint']);
        expect(res.error).toBe('Missing inputs: repoName, daLiveOrg, daLiveSite, accsEndpoint.');
        expect(getSelectablePackages).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it.each([
        ['an added demo', { package: 'added:o/r' }],
        ["a colleague's link", { package: undefined, link: 'https://github.com/o/r' }],
    ])('leaves the endpoint to %s, which may name its own', async (_what, source) => {
        const res = await toolServer().call({ ...EDS, ...source, stack: 'eds-accs', repoName: '' });

        expect(res.missing).toEqual(['repoName']);
    });

    it('names the Adobe organization an ACCS stack records, when the session has none', async () => {
        (getAdobeTarget as jest.Mock).mockReturnValueOnce(undefined);

        const res = await toolServer().call({ ...HEADLESS, stack: 'headless-accs', projectName: '' });

        expect(res.missing).toEqual(['projectName', 'Adobe organization (select_org)']);
    });

    it('leaves the organization out when signed out: the sign-in comes first', async () => {
        (getAdobeTarget as jest.Mock).mockReturnValueOnce(undefined);
        authManager.isAuthenticated.mockResolvedValueOnce(false);

        const res = await toolServer().call({ ...HEADLESS, stack: 'headless-accs', projectName: '' });

        expect(res.missing).toEqual(['projectName']);
    });

    it('leaves the organization to the creation for an added demo, which may deploy', async () => {
        const res = await toolServer().call({ ...HEADLESS, package: 'added:o/r', stack: 'headless-accs', projectName: '' });

        expect(res.missing).toEqual(['projectName']);
        expect(getAdobeTarget).not.toHaveBeenCalled();
    });

    // The creation's own refusal, for the doors that do not pass the tool's check.
    it('the creation still asks for an organization when the session has none', async () => {
        (getAdobeTarget as jest.Mock).mockReturnValueOnce(undefined);

        const { package: pkgId, stack: _stack, ...rest } = EDS;
        const result = await runProjectCreation(ctxFactory(), {
            ...rest,
            pkgId,
            stackId: 'eds-accs',
            accsEndpoint: 'https://accs.example/graphql',
        });

        expect(JSON.parse(result.content[0].text).error).toMatch(/An Adobe organization is required.*select_org/);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    // The same rule inside the shared creation path, for the doors that do not pass the tool's own
    // check (a project file), where the endpoint is already resolved.
    it.each([
        [{ ...EDS, repoName: undefined, stack: 'eds-paas' }, ['repoName']],
        [{ ...EDS, stack: 'eds-accs' }, ['accsEndpoint']],
    ])('refuses inside the shared creation path too: %j', async (call, missing) => {
        const { package: pkgId, stack: stackId, ...rest } = call;

        const result = await runProjectCreation(ctxFactory(), { ...rest, pkgId, stackId });

        expect(JSON.parse(result.content[0].text).missing).toEqual(missing);
        expect(storefrontSetup).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('asks a headless stack for none of the Edge Delivery inputs', async () => {
        const res = await toolServer().call({ ...HEADLESS, projectName: '' });

        expect(res.missing).toEqual(['projectName']);
    });

    it('treats a whitespace-only project name as missing', async () => {
        const res = await toolServer().call({ ...HEADLESS, projectName: '   ' });

        expect(res.missing).toEqual(['projectName']);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('trims a padded project name rather than creating a padded directory', async () => {
        const res = await toolServer().call({ ...HEADLESS, projectName: '  my-proj  ' });

        expect(res).toMatchObject({ created: true, name: 'my-proj' });
    });

    // AI-86: an agent was refused a name the wizard takes, and told the SC spaces aren't allowed.
    it.each([
        ['headless', HEADLESS],
        ['Edge Delivery', EDS],
    ])('takes a name with spaces for a %s project: a folder name and a title', async (_, call) => {
        const res = await toolServer().call({ ...call, projectName: 'Bodea B2B Demo' });

        expect(res).toMatchObject({ created: true, name: 'bodea-b2b-demo', title: 'Bodea B2B Demo' });
        expect(capturedWizardState()).toMatchObject({ projectName: 'bodea-b2b-demo', projectTitle: 'Bodea B2B Demo' });
    });

    it('says why a name with no letters is refused', async () => {
        expect(await toolServer().outcome({ ...HEADLESS, projectName: '!!!' })).toMatchObject({
            kind: 'failed',
            said: '"!!!" has no letters to build a folder name from',
        });
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    // AI-89: "Creating the project, done" used to show when nothing was created.
    it.each([
        ['a missing argument', { ...HEADLESS, stack: undefined }, "The agent's request needs a change first."],
        ['a missing storefront argument', { ...EDS, repoName: undefined }, "The agent's request needs a change first."],
        ['an unknown package', { ...HEADLESS, package: 'not-a-package' }, "Its demo package can't be used."],
    ])('a creation refused for %s reads as failed in the window', async (_why, args, said) => {
        expect(await toolServer().outcome(args)).toMatchObject({ kind: 'failed', said });
    });

    it('a creation that only asks for the confirmation does not', async () => {
        expect(await toolServer().outcome({ ...HEADLESS, confirm: false })).not.toMatchObject({ kind: 'failed' });
    });

    it('requires confirm:true', async () => {
        const res = await toolServer().call({ ...HEADLESS, confirm: false });

        expect(res.error).toMatch(/requires confirm:true/);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('requires confirm to be present at all', async () => {
        const res = await toolServer().call({ ...HEADLESS, confirm: undefined });

        expect(res.error).toMatch(/requires confirm:true/);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('rejects an unknown package and names the ones that exist', async () => {
        const res = await toolServer().call({ ...HEADLESS, package: 'not-a-package' });

        expect(res.error).toMatch(/Unknown package: not-a-package/);
        expect(res.validPackages).toEqual(['citisignal']);
        expect(getStorefrontForStack).not.toHaveBeenCalled();
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it('rejects an invalid (package, stack) pair with the valid stacks', async () => {
        (getStorefrontForStack as jest.Mock).mockResolvedValueOnce(undefined);

        const res = await toolServer().call({ ...HEADLESS, stack: 'headless-accs' });

        expect(res.error).toMatch(/no "headless-accs" storefront/);
        expect(res.validStacksForPackage).toEqual(['headless-paas', 'eds-paas']);
        expect(executeProjectCreation).not.toHaveBeenCalled();
    });

    it.each([['repoName'], ['daLiveOrg'], ['daLiveSite']])(
        'refuses an EDS creation missing %s',
        async (field) => {
            const res = await toolServer().call({ ...EDS, [field]: undefined });

            expect(res.missing).toEqual([field]);
            expect(storefrontSetup).not.toHaveBeenCalled();
            expect(executeProjectCreation).not.toHaveBeenCalled();
        },
    );
});

describe('create_project — registered schema', () => {
    beforeEach(() => jest.clearAllMocks());

    const def = () => toolServer().definitionOf();

    // EDS creation makes a real GitHub repo and real DA.live content, so both
    // sign-ins are prerequisites; dropping either is the sign-in an agent would
    // then fail to offer.
    it('declares GitHub and DA.live as its prerequisites', () => {
        expect(def().needsAuth).toEqual(['github', 'dalive']);
    });

    // readOnlyHint:false is what the dry run gates on — it is the difference
    // between "describe this call" and "make the repo".
    it('is annotated as a write, and not as destructive', () => {
        expect(def().annotations).toEqual({ readOnlyHint: false, destructiveHint: false });
    });

    it('carries a title and a description', () => {
        expect(def().title?.length ?? 0).toBeGreaterThan(0);
        expect(def().description.length).toBeGreaterThan(0);
    });

    it('accepts the ids (package or link), the four EDS options, storeScope and confirm', () => {
        const schema = schemaOf(def());

        expect(Object.keys(schema.shape).sort()).toEqual([
            'accsEndpoint',
            'adoptExisting',
            'confirm',
            'daLiveOrg',
            'daLiveSite',
            'datapack',
            'githubOwner',
            'link',
            'package',
            'projectName',
            'repoName',
            'resetExisting',
            'stack',
            'storeScope',
        ]);
        expect(schema.parse({ projectName: 'p', package: 'k', stack: 's' })).toEqual({
            projectName: 'p',
            package: 'k',
            stack: 's',
        });
        // The EDS fields are optional at the schema level and enforced by the
        // handler, which is the only place that knows the stack is an EDS one.
        expect(schema.safeParse({ projectName: 'p', package: 'k' }).success).toBe(false);
        // `package` is optional at the schema level because `link` can stand in;
        // the handler is what insists on one of the two.
        expect(schema.safeParse({ projectName: 'p', link: 'https://github.com/robin/demo', stack: 's' }).success).toBe(true);
        expect(schema.safeParse({ projectName: 1, package: 'k', stack: 's' }).success).toBe(false);
        expect(
            schema.safeParse({ projectName: 'p', package: 'k', stack: 's', confirm: 'yes' }).success,
        ).toBe(false);
    });

    it('describes every field it takes', () => {
        // Read the JSON schema the agent is sent, not the zod object: zod 4 keeps a
        // description on the inner schema when `.optional()` or `.default()` wraps it.
        for (const field of Object.values(agentProperties(schemaOf(def())))) {
            expect((field.description ?? '').length).toBeGreaterThan(0);
        }
    });
});

describe('create_project — the GitHub account the repository is created under', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        defaultStorefrontSetup();
    });

    it("names the signed-in account by default — without it storefront setup refuses, which every agent EDS creation did until 2026-09-12", async () => {
        await toolServer().call(EDS);

        expect(storefrontSetup.mock.calls[0][1]).toMatchObject({ edsConfig: { githubOwner: 'steve' } });
    });

    it('takes an organization when the caller names one', async () => {
        await toolServer().call({ ...EDS, githubOwner: 'acme-demos' });

        expect(storefrontSetup.mock.calls[0][1]).toMatchObject({ edsConfig: { githubOwner: 'acme-demos' } });
    });

    it('refuses, naming the argument, when GitHub names no account and none is given', async () => {
        (getGitHubServices as jest.Mock).mockReturnValueOnce({
            tokenService: { validateToken: jest.fn(async () => ({ valid: true })) },
        });

        const res = await toolServer().call(EDS);

        expect(res.error).toMatch(/pass githubOwner/);
        expect(storefrontSetup).not.toHaveBeenCalled();
    });
});
