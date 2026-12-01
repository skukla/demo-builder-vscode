/**
 * PL-124 slice 2e (part 2)'s proof for sign-in, components and the reset: the sentences of ours
 * these folders throw reach the person word for word through `plainFailure`, whatever raw text
 * sits behind them, and the raw text is kept as the error's message for the log.
 *
 * Driven here, each to its real throw with no I/O worth faking: the org-mismatch class, the Adobe
 * CLI fallback's failures (a failed exit, a failed exit with nothing parseable, output that is not a
 * list, a 403), the two Console selection refusals (and what those doors send the wizard), and a
 * stranded system's sentence. Two doors are driven too: get-projects (the generic sentence for a CLI
 * listing failure, never its raw message; an org mismatch in its own sentence) and the create doors
 * ("<stem>: <sentence>", raw words to the log). The CONTROL: the same raw text as a plain `Error`
 * is not kept. Driven where their mocks live: a failed git clone
 * (`components/services/componentInstallation.test.ts`) and the reset's mesh redeploy words
 * (`lifecycle/services/projectResetService-meshContext.test.ts`).
 *
 * Which sites are marked at all is guarded site by site elsewhere: a site that goes back to a
 * plain string adds an unmarked row that `tests/sop/own-sentences.test.ts` refuses.
 */

import {
    handleCreateAdobeProject,
    handleGetProjects,
    handleSelectProject,
} from '@/features/authentication/handlers/projectHandlers';
import { handleCreateAdobeWorkspace, handleSelectWorkspace } from '@/features/authentication/handlers/workspaceHandlers';
import { AdobeCliFallback } from '@/features/authentication/services/adobeCliFallback';
import { AdobeOrgMismatchError, DIFFERENT_ORG } from '@/features/authentication/services/authenticationErrors';
import { strandedSystemMessage } from '@/features/components/services/appBuilderComponentLinks';
import { createMockAuthenticationService, entityServicesOf } from '../../helpers/authenticationServiceFake';
import { createMockCommandExecutor } from '../../helpers/commandExecutorFake';
import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';
import { COULDNT_TELL, PlainError, plain, plainFailure, rawBehind } from '@/core/utils/plainText';

/** Raw text the screen must not carry: the Adobe CLI's own words. */
const RAW = 'Error: 403 - Forbidden › request-id 8f2c1d401aa';

function cliFallback(result: { code: number; stdout: string; stderr: string }): AdobeCliFallback {
    const executor = createMockCommandExecutor();
    executor.execute.mockResolvedValue({ ...result, duration: 1 });
    return new AdobeCliFallback(executor, { isTokenValid: async () => true });
}

async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
    try {
        await run();
    } catch (error) {
        return error;
    }
    throw new Error('expected a throw');
}

function logged(context: ReturnType<typeof createMockHandlerContext>): string[] {
    return (context.logger.error as jest.Mock).mock.calls.map((args: unknown[]) => args.map(String).join(' '));
}

describe('an org mismatch reads as our sentence (PL-124 2e)', () => {
    it('AdobeOrgMismatchError carries DIFFERENT_ORG, its own message kept for the log', () => {
        const error = new AdobeOrgMismatchError();

        expect(plainFailure(error)).toBe(DIFFERENT_ORG);
        expect(error.userMessage).toBe(DIFFERENT_ORG);
        expect(rawBehind(error)).toContain('targeting a different organization');
    });
});

describe('the Adobe CLI fallback: our sentence, the CLI words as the raw message', () => {
    it('a failed exit says it could not get the list, and keeps the CLI words', async () => {
        const thrown = await thrownBy(() =>
            cliFallback({ code: 1, stdout: '', stderr: RAW }).executeCLIFallback('aio console project list --json', (r) => r, 'projects', Date.now()),
        );

        expect(plainFailure(thrown)).toBe('Failed to get projects.');
        expect((thrown as Error).message).toContain(RAW);
    });

    it('a failed exit with nothing parseable says the same, and keeps the first CLI line', async () => {
        const thrown = await thrownBy(() =>
            cliFallback({ code: 2, stdout: '', stderr: 'Error: stale org id' }).executeCLIFallback('aio console workspace list --json', (r) => r, 'workspaces', Date.now()),
        );

        expect(plainFailure(thrown)).toBe('Failed to get workspaces.');
        expect((thrown as Error).message).toContain('stale org id');
    });

    it('output that is not a list says so in our words', async () => {
        const thrown = await thrownBy(() =>
            cliFallback({ code: 0, stdout: 'not json', stderr: '' }).executeCLIFallback('aio console org list --json', (r) => r, 'organizations', Date.now()),
        );

        expect(plainFailure(thrown)).toBe('Invalid organizations response format');
    });

    it('a 403 on stderr is the org mismatch, in our words', async () => {
        const thrown = await thrownBy(() =>
            cliFallback({ code: 2, stdout: '', stderr: RAW }).executeCLIFallback('aio console project list --json', (r) => r, 'projects', Date.now()),
        );

        expect(plainFailure(thrown)).toBe(DIFFERENT_ORG);
    });

    it('CONTROL: the same CLI words thrown as a plain Error are not kept', () => {
        expect(plainFailure(new Error(`Failed to get projects: ${RAW}`))).toBe(COULDNT_TELL);
    });
});

/** What the select doors send the wizard: the `error` push's details (the dispatcher forwards the same message). */
function pushedDetails(context: ReturnType<typeof createMockHandlerContext>): unknown[] {
    return (context.sendMessage as jest.Mock).mock.calls
        .filter(([type]: unknown[]) => type === 'error')
        .map(([, data]: unknown[]) => (data as { details?: unknown }).details);
}

describe('the Console selection refusals reach the wizard word for word', () => {
    it('select-workspace with no project selected', async () => {
        const said = 'No project selected - cannot select workspace without project context';
        const context = createMockHandlerContext({ sendMessage: jest.fn().mockResolvedValue(undefined) });

        const thrown = await thrownBy(() => handleSelectWorkspace(context, { workspaceId: '4566206088344794932' }));

        expect(plainFailure(thrown)).toBe(said);
        expect((thrown as Error).message).toBe(said);
        expect(pushedDetails(context)).toStrictEqual([said]);
    });

    it('select-project with no organization selected', async () => {
        const said = 'No organization selected - cannot select project without org context';
        const authManager = createMockAuthenticationService();
        entityServicesOf(authManager).resolver.getCurrentOrganization.mockResolvedValue(undefined);
        const context = createMockHandlerContext({ authManager, sendMessage: jest.fn().mockResolvedValue(undefined) });

        const thrown = await thrownBy(() => handleSelectProject(context, { projectId: '4566206088344794932' }));

        expect(plainFailure(thrown)).toBe(said);
        expect((thrown as Error).message).toBe(said);
        expect(pushedDetails(context)).toStrictEqual([said]);
    });
});

describe('get-projects: the generic sentence for a CLI listing failure, the org mismatch in its own words', () => {
    it('a CLI listing that failed: the generic sentence on screen, the CLI words in the log', async () => {
        const raw = 'Failed to get organizations: Error: 502 Bad Gateway';
        const authManager = createMockAuthenticationService({
            getProjects: jest.fn().mockRejectedValue(new PlainError(plain('Failed to get organizations.'), raw)),
        });
        const context = createMockHandlerContext({ authManager, sendMessage: jest.fn().mockResolvedValue(undefined) });

        const answer = await handleGetProjects(context);

        // Before, the raw message was shown: it holds "organization", which the door passed on.
        expect(answer).toEqual(
            expect.objectContaining({ success: false, error: 'Failed to load projects. Please try again.' }),
        );
        // The picker reads the push, not the answer.
        expect(context.sendMessage).toHaveBeenCalledWith(
            'get-projects',
            expect.objectContaining({ error: 'Failed to load projects. Please try again.' }),
        );
        expect(logged(context).some((line) => line.includes(raw))).toBe(true);
    });

    it('an org mismatch: its own sentence (DIFFERENT_ORG), not the class message about the CLI', async () => {
        const authManager = createMockAuthenticationService({
            getProjects: jest.fn().mockRejectedValue(new AdobeOrgMismatchError()),
        });
        const context = createMockHandlerContext({ authManager, sendMessage: jest.fn().mockResolvedValue(undefined) });

        const answer = await handleGetProjects(context);

        expect(answer).toEqual(expect.objectContaining({ success: false, error: DIFFERENT_ORG }));
        expect(context.sendMessage).toHaveBeenCalledWith(
            'get-projects',
            expect.objectContaining({ error: DIFFERENT_ORG }),
        );
    });
});

describe('the create doors: our stem, a sentence of ours after it, raw words to the log', () => {
    function contextThatThrows(error: Error) {
        const authManager = createMockAuthenticationService({
            testDeveloperPermissions: jest.fn().mockRejectedValue(error),
        });
        return createMockHandlerContext({ authManager });
    }

    it('create project, raw words: the stem as a sentence, the raw words logged', async () => {
        const context = contextThatThrows(new Error(RAW));

        const answer = await handleCreateAdobeProject(context, { name: 'Acme' });

        expect(answer).toEqual({ success: false, error: 'Failed to create project.' });
        expect(logged(context).some((line) => line.includes(RAW))).toBe(true);
    });

    it('create project, a PlainError: its sentence after the stem', async () => {
        const context = contextThatThrows(new PlainError(plain('Adobe sign-in required.'), RAW));

        const answer = await handleCreateAdobeProject(context, { name: 'Acme' });

        expect(answer).toEqual({ success: false, error: 'Failed to create project: Adobe sign-in required.' });
    });

    it('create workspace, raw words: the stem as a sentence, the raw words logged', async () => {
        const context = contextThatThrows(new Error(RAW));

        const answer = await handleCreateAdobeWorkspace(context, { name: 'Stage' });

        expect(answer).toEqual({ success: false, error: 'Failed to create workspace.' });
        expect(logged(context).some((line) => line.includes(RAW))).toBe(true);
    });
});

describe('a component the SC sees, named in our sentence', () => {
    it('a stranded system names the system and its integration', () => {
        expect(strandedSystemMessage('Mock ERP', 'Order Sync', true)).toBe(
            'Mock ERP came with Order Sync, which is not in this project. Add Order Sync to finish — it reuses Mock ERP.',
        );
        expect(strandedSystemMessage('Mock ERP', 'Order Sync', false)).toBe(
            'Mock ERP came with Order Sync, which is not in this project, so it cannot run on its own. Remove it.',
        );
    });
});
