/**
 * askDuringOperation — a question goes where the SC is already looking.
 *
 * The bug it fixes was visible in one screenshot: republishing showed a progress
 * modal waiting on "Your DA.live sign-in" while a NOTIFICATION asked for that
 * sign-in. The pause-and-continue was right; the surface was wrong.
 *
 * So the assertions are about WHICH surface opened, and about the work carrying on
 * with the answer — not about the text, which `progress-wording` covers.
 */

import * as vscode from 'vscode';
import { withPhaseSinks } from '@/core/utils/agentPhaseChannel';
import { plain } from '@/core/utils/plainText';
import { closeBackgroundNotice, openBackgroundNotice } from '@/core/vscode/operationBackgroundNotice';
import { heldProgress, pushOperationProgress, startModalRun } from '@/core/vscode/operationProgress';
import {
    answerOperationPrompt,
    askDuringOperation,
    askForDetailsDuringOperation,
    handleAnswerOperationPrompt,
    isAwaitingAnswer,
    modalIsAsking,
    questionHasWindow,
    withModalAsking,
} from '@/core/vscode/operationPrompt';
import { runWithCallTag } from '@/core/logging/callTagContext';
import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';

const showWarning = vscode.window.showWarningMessage as jest.Mock;
const showInfo = vscode.window.showInformationMessage as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
});

/** Let the question reach the screen before answering it. */
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

// Every other question an agent puts to the SC is a modal (its consent dialogs);
// its sign-in request sat in a corner notification instead (2026-09-21).
describe('an agent asks, with no modal up', () => {
    // Owner, 2026-10-30: the title is the modal's heading and the sentence sits under it.
    it('asks in a VS Code modal, its title the heading, naming the agent, with one Cancel', async () => {
        showWarning.mockResolvedValue({ title: 'Sign In' });

        const answer = await runWithCallTag(7, () =>
            askDuringOperation({ title: plain('Sign in'), message: plain('Sign in to Adobe to continue.') }, 'Sign In', 'Cancel'),
        );

        expect(showWarning).toHaveBeenCalledWith(
            'Sign in',
            { modal: true, detail: "Sign in to Adobe to continue.\n\nDemo Builder's agent asked for this." },
            { title: 'Sign In' },
        );
        expect(answer).toBe('Sign In');
    });

    it('a routine step gets an information icon, and its dismiss answer is the close button, so no Cancel is added', async () => {
        showInfo.mockResolvedValue({ title: 'Skip for now', isCloseAffordance: true });

        const answer = await runWithCallTag(7, () =>
            askDuringOperation(
                { title: plain('One step in the Admin'), message: plain('Set it, then Save.'), tone: 'info', dismiss: 'Skip for now' },
                'Open the Admin',
                "I've Done It",
                'Skip for now',
            ),
        );

        expect(showWarning).not.toHaveBeenCalled();
        expect(showInfo).toHaveBeenCalledWith(
            'One step in the Admin',
            { modal: true, detail: "Set it, then Save.\n\nDemo Builder's agent asked for this." },
            { title: 'Open the Admin' },
            { title: "I've Done It" },
            { title: 'Skip for now', isCloseAffordance: true },
        );
        expect(answer).toBe('Skip for now');
    });

    it('answers undefined when the SC dismisses it', async () => {
        showWarning.mockResolvedValue(undefined);

        await expect(
            runWithCallTag(8, () => askDuringOperation({ title: plain('Sign in'), message: plain('Sign in to Adobe to continue.') }, 'Sign In', 'Cancel')),
        ).resolves.toBeUndefined();
    });
});

describe('no modal is hosting the operation', () => {
    it('asks in a notification, exactly as before', async () => {
        showWarning.mockResolvedValue('Sign In');

        const answer = await askDuringOperation({ title: plain('Sign in'), message: plain('Your DA.live session has expired.') }, 'Sign In');

        expect(showWarning).toHaveBeenCalledWith('Your DA.live session has expired.', 'Sign In');
        expect(answer).toBe('Sign In');
    });

    // An agent has no modal and no eyes on the notification. Without this its
    // narration simply stops, and the run reads as hung rather than waiting.
    // DI-40: a notification cannot list things, and these are deleted on the answer.
    it('asks about things by name in a dialog, never a notification', async () => {
        showWarning.mockResolvedValue({ title: 'Remove Everything' });
        const question = { title: plain('Remove Everything?'), message: plain('These keep part of it.'), items: [plain('Company: Acme'), plain('Product: Rack')] };

        expect(questionHasWindow()).toBe(false);
        await expect(askDuringOperation(question, 'Remove Everything', 'Keep These', 'Cancel')).resolves.toBe('Remove Everything');

        expect(showWarning).toHaveBeenCalledWith('Remove Everything?', { modal: true, detail: 'These keep part of it.\n\nCompany: Acme\nProduct: Rack' }, { title: 'Remove Everything' }, { title: 'Keep These' });
    });

    it('tells an agent what the run is waiting for', async () => {
        showWarning.mockResolvedValue(undefined);
        const said: string[] = [];

        await withPhaseSinks([(line) => said.push(line)], () =>
            askDuringOperation({ title: plain('Sign in'), message: plain('Your DA.live session has expired.') }, 'Sign In'),
        );

        expect(said).toEqual(['Your DA.live session has expired.']);
        expect(showWarning).toHaveBeenCalled();
    });
});

describe('a modal is hosting the operation', () => {
    it('asks in the modal and opens no notification', async () => {
        const send = jest.fn();
        startModalRun('op-1', send);

        const asking = withModalAsking('op-1', () =>
            askDuringOperation({ title: plain('Sign in'), message: plain('Your DA.live session has expired.') }, 'Sign In'),
        );
        await settle();

        expect(showWarning).not.toHaveBeenCalled();
        expect(send).toHaveBeenCalledWith(
            'operationProgress',
            expect.objectContaining({
                id: 'op-1',
                prompt: { title: 'Sign in', message: 'Your DA.live session has expired.', actions: ['Sign In'] },
            }),
        );

        answerOperationPrompt('op-1', 'Sign In');
        await expect(asking).resolves.toBe('Sign In');
    });

    // Walk F162 (2026-11-16): the datapack job's status poller pushes its stage every few seconds on
    // the same id, and the first push after the question took it off the screen, so the install
    // waited on an answer nobody could give.
    it('keeps the question on screen through the stage pushes made while it waits, and drops it once answered', async () => {
        const send = jest.fn();
        startModalRun('op-poll', send);
        const prompt = { title: plain('One step'), message: plain('Set it, then Save.'), actions: ['Done'] };

        const asking = withModalAsking('op-poll', () => askDuringOperation({ title: prompt.title, message: prompt.message }, 'Done'));
        await settle();
        await pushOperationProgress({ id: 'op-poll', state: 'running', stage: 'Categories 10 of 10' });

        expect(send).toHaveBeenLastCalledWith(
            'operationProgress',
            expect.objectContaining({ stage: 'Categories 10 of 10', prompt }),
        );

        answerOperationPrompt('op-poll', 'Done');
        await expect(asking).resolves.toBe('Done');
        await pushOperationProgress({ id: 'op-poll', state: 'running', stage: 'Products 0 of 25' });

        expect(send.mock.calls.at(-1)?.[1]).not.toHaveProperty('prompt');
    });

    // Owner walk, 2026-11-16: the window drew Skip for Now beside Cancel and a warning by a routine step,
    // because the question's dismiss answer and tone never reached it.
    it('hands the window the question\'s dismiss answer and its tone', async () => {
        const send = jest.fn();
        startModalRun('op-dismiss', send);

        const asking = withModalAsking('op-dismiss', () =>
            askDuringOperation({ title: plain('One step'), message: plain('Set it.'), tone: 'info', dismiss: 'Skip for Now' }, 'Open Admin', 'Skip for Now'),
        );
        await settle();

        expect(send).toHaveBeenCalledWith(
            'operationProgress',
            expect.objectContaining({ prompt: expect.objectContaining({ tone: 'info', dismiss: 'Skip for Now' }) }),
        );
        answerOperationPrompt('op-dismiss', 'Skip for Now');
        await expect(asking).resolves.toBe('Skip for Now');
    });

    // Owner walk, 2026-12-05: "Replace the Blocks?" took a whole tall window for two lines and hid the
    // list. A question about the row being run goes to the window without its heading, so it is asked
    // under that row.
    it('hands the window a question about the row without its heading', async () => {
        const send = jest.fn();
        startModalRun('op-row', send);

        const asking = withModalAsking('op-row', () =>
            askDuringOperation({ title: plain('Replace the Blocks?'), message: plain('Replace them?'), underRow: true }, 'Replace', 'Keep'),
        );
        await settle();

        expect(send).toHaveBeenCalledWith(
            'operationProgress',
            expect.objectContaining({ prompt: { message: 'Replace them?', actions: ['Replace', 'Keep'] } }),
        );
        answerOperationPrompt('op-row', 'Keep');
        await expect(asking).resolves.toBe('Keep');
    });

    // DI-40: the things a question is about, each by name, with the red answer.
    it('hands the window the things it is about, and that its answer deletes them', async () => {
        const send = jest.fn();
        startModalRun('op-items', send);
        const question = { title: plain('Remove Everything?'), message: plain('These keep part of it.'), items: [plain('Company: Acme')], destructive: true as const };

        const asking = withModalAsking('op-items', async () => {
            expect(questionHasWindow()).toBe(true);
            return askDuringOperation(question, 'Remove Everything', 'Keep These');
        });
        await settle();

        expect(send).toHaveBeenCalledWith('operationProgress', expect.objectContaining({ prompt: expect.objectContaining({ items: ['Company: Acme'], destructive: true }) }));
        answerOperationPrompt('op-items', 'Keep These');
        await expect(asking).resolves.toBe('Keep These');
    });

    it('hands the answer back, so the work carries on with it', async () => {
        startModalRun('op-2', jest.fn());
        const steps: string[] = [];

        const run = withModalAsking('op-2', async () => {
            steps.push('checking');
            const chosen = await askDuringOperation({ title: plain('Sign in'), message: plain('Sign in to continue.') }, 'Sign In', 'Cancel');
            steps.push(`answered:${chosen}`);
            return chosen;
        });
        await settle();
        answerOperationPrompt('op-2', 'Cancel');

        await expect(run).resolves.toBe('Cancel');
        expect(steps).toEqual(['checking', 'answered:Cancel']);
    });

    // Resets run side by side in one window (owner, 2026-11-04): a second question waits its turn
    // rather than taking the first one's place, which left the first never answered.
    it('asks a second question once the first is answered, and each gets its own answer', async () => {
        const send = jest.fn();
        startModalRun('op-q', send);

        const first = withModalAsking('op-q', () => askDuringOperation({ title: plain('One'), message: plain('First?') }, 'Yes'));
        const second = withModalAsking('op-q', () => askDuringOperation({ title: plain('Two'), message: plain('Second?') }, 'Go'));
        await settle();
        const shown = () => send.mock.calls.map(([, payload]) => payload.prompt?.title).filter(Boolean);
        expect(shown()).toEqual(['One']);

        answerOperationPrompt('op-q', 'Yes');
        await expect(first).resolves.toBe('Yes');
        await settle();
        expect(shown()).toEqual(['One', 'Two']);

        answerOperationPrompt('op-q', 'Go');
        await expect(second).resolves.toBe('Go');
    });

    // Dismissing is an answer, not a silence: the guard reads undefined as cancelled.
    it('reads a dismissal as no answer', async () => {
        startModalRun('op-3', jest.fn());

        const asking = withModalAsking('op-3', () => askDuringOperation({ title: plain('Sign in'), message: plain('Sign in?') }, 'Sign In'));
        await settle();
        answerOperationPrompt('op-3', undefined);

        await expect(asking).resolves.toBeUndefined();
    });

    it('puts the stage back once the question is answered', async () => {
        startModalRun('op-4', jest.fn());
        await pushOperationProgress({
            id: 'op-4',
            state: 'running',
            stage: 'Checking requirements',
            step: 'Your DA.live sign-in',
        });

        const asking = withModalAsking('op-4', () => askDuringOperation({ title: plain('Sign in'), message: plain('Sign in?') }, 'Sign In'));
        await settle();
        expect(heldProgress('op-4')?.prompt).toBeDefined();

        answerOperationPrompt('op-4', 'Sign In');
        await asking;

        // The whole payload, not a subset: the question must be GONE from it, and a
        // subset assertion cannot tell an absent key from one it did not look at.
        expect(heldProgress('op-4')).toEqual({
            id: 'op-4',
            state: 'running',
            stage: 'Checking requirements',
            step: 'Your DA.live sign-in',
            startedAt: expect.any(Number),
        });
    });

    // The Adobe sign-in guard races its prompt against a timeout, so a run CAN end
    // with a resolver still waiting. Left behind, the next run of the same operation
    // would be answered by a click meant for the dead one.
    it('forgets a question the work outlived', async () => {
        startModalRun('op-5', jest.fn());

        await withModalAsking('op-5', async () => {
            void askDuringOperation({ title: plain('Sign in'), message: plain('Sign in?') }, 'Sign In');
            await settle();
            expect(isAwaitingAnswer('op-5')).toBe(true);
        });

        expect(isAwaitingAnswer('op-5')).toBe(false);
    });
});

// Walk F150 (2026-11-16): a run whose window was closed is narrated by a notification, which shows
// no question. Asked there through the closed window, it would wait on nobody.
describe('a hosted operation sent to the background', () => {
    it('asks in a notification, since no window is left to ask in', async () => {
        const send = jest.fn();
        startModalRun('op-bg', send);
        openBackgroundNotice('Installing Frescopa', { doneTitle: plain('Frescopa Installed'), failedTitle: plain("Couldn't Install Frescopa") }, { id: 'op-bg', state: 'running' }, () => true);
        await settle();
        showInfo.mockResolvedValueOnce('Skip for Now');

        const answer = await withModalAsking('op-bg', () =>
            askDuringOperation({ title: plain('One Step in the Admin'), message: plain('Set the root.'), tone: 'info' }, 'Open Admin', 'Skip for Now'),
        );

        expect(answer).toBe('Skip for Now');
        expect(showInfo).toHaveBeenCalledWith('Set the root.', 'Open Admin', 'Skip for Now');
        expect(send).not.toHaveBeenCalledWith('operationProgress', expect.objectContaining({ prompt: expect.anything() }));
        closeBackgroundNotice('op-bg');
    });
});

describe('the handler behind the modal button', () => {
    it('answers the operation it names', async () => {
        startModalRun('op-6', jest.fn());
        const asking = withModalAsking('op-6', () => askDuringOperation({ title: plain('Sign in'), message: plain('Sign in?') }, 'Sign In'));
        await settle();

        const result = await handleAnswerOperationPrompt(createMockHandlerContext(), {
            id: 'op-6',
            answer: 'Sign In',
        });

        expect(result).toEqual({ success: true });
        await expect(asking).resolves.toBe('Sign In');
    });

    it('refuses a request naming no operation', async () => {
        const result = await handleAnswerOperationPrompt(createMockHandlerContext(), {});

        expect(result).toEqual({ success: false, error: 'No operation id' });
    });
});

describe('a question that needs something typed', () => {
    it('sends the fields to the modal and returns what was typed', async () => {
        const send = jest.fn();
        startModalRun('op-7', send);

        const asking = withModalAsking('op-7', () =>
            askForDetailsDuringOperation({
                message: 'Sign in to DA.live.',
                fields: [
                    { id: 'orgName', label: 'DA.live namespace' },
                    { id: 'token', label: 'Token', secret: true },
                ],
                actions: ['Sign In', 'Open DA.live'],
            }),
        );
        await settle();

        expect(send).toHaveBeenCalledWith(
            'operationProgress',
            expect.objectContaining({
                prompt: {
                    message: 'Sign in to DA.live.',
                    fields: [
                        { id: 'orgName', label: 'DA.live namespace' },
                        { id: 'token', label: 'Token', secret: true },
                    ],
                    actions: ['Sign In', 'Open DA.live'],
                },
            }),
        );

        answerOperationPrompt('op-7', 'Sign In', { orgName: 'acme', token: 'eyJabc' });

        await expect(asking).resolves.toEqual({
            action: 'Sign In',
            values: { orgName: 'acme', token: 'eyJabc' },
        });
    });

    // A form has no notification equivalent, so the caller keeps its input-box flow
    // for that case and asks first.
    it('says whether a modal is there to ask it', async () => {
        expect(modalIsAsking()).toBe(false);

        await withModalAsking('op-8', async () => {
            expect(modalIsAsking()).toBe(true);
        });
    });

    it('answers nothing when no modal is hosting the work', async () => {
        const answer = await askForDetailsDuringOperation({
            message: 'Sign in to DA.live.',
            fields: [{ id: 'token', label: 'Token' }],
            actions: ['Sign In'],
        });

        expect(answer).toEqual({ action: undefined, values: {} });
        expect(showWarning).not.toHaveBeenCalled();
    });
});
