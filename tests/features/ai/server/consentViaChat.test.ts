/**
 * Consent asked in the CHAT, with the VS Code modal as the floor.
 *
 * WHY THIS EXISTS. The modal opens in the VS Code window; the producer is
 * watching the terminal Claude session. A blocking prompt nobody is looking at
 * is worse than no prompt.
 *
 * THE RULE, and it is deliberately blunt: **anything that is not an explicit
 * `accept` is a refusal.** A server cannot tell "nobody was there" from "the
 * user said no" — both arrive as `cancel` (measured 2026-08-25: headless returns
 * cancel in ~5ms with no prompt shown). The spec defines three actions but only
 * cancel has ever been observed, so branching on the difference would be a guess.
 *
 * THE EXCEPTION that keeps the gate working: a client that cannot be ASKED is
 * `unavailable`, not a no. That falls back to the modal. A consent gate that
 * silently stops working is the worst available outcome.
 *
 * THE SECOND EXCEPTION: a non-accept answer faster than a person could read the
 * prompt is a client that declined without asking (measured 2026-12-10: 1 ms
 * and 8 ms from a T3 Code session, the owner saw nothing). That is
 * `unavailable` too. So these tests move a fake clock by the time the answer
 * took: a person's few seconds by default, zero for an automatic decline.
 *
 * Driven over a real socket, because the elicitation has to actually cross the
 * wire — the stub server most suites use cannot send a request to its client.
 */

import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';
import { z } from 'zod';
import { ElicitResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { InExtensionMcpServer } from '@/features/ai/server/inExtensionMcpServer';
import {
    askChatForConsent,
    CHAT_CONSENT_TIMEOUT_MS,
    type ElicitCapableExtra,
} from '@/features/ai/server/consentViaChat';
import { buildConsentPrompt } from '@/features/ai/server/consentText';
import { SocketRpc, makeLogger } from './inExtensionMcpServer.testUtils';

/** How long a person takes to read the prompt and answer, for the fake clock. */
const PERSON_ANSWERS_AFTER_MS = 4_000;

/** Added to the real clock, so a test can say how long an answer took. */
let clockOffsetMs = 0;
const realNow = Date.now.bind(Date);

// jest.config sets restoreMocks, so the spy is undone after every test.
beforeEach(() => {
    clockOffsetMs = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffsetMs);
});

/** Answers the server's elicitation with `action`, or ignores it entirely. */
async function callWithChatAnswering(
    socketPath: string,
    toolName: string,
    args: unknown,
    action: string | 'never-answer',
    declareElicitation = true,
    answerAfterMs = PERSON_ANSWERS_AFTER_MS,
): Promise<{ text: string; asked: boolean }> {
    const socket = net.connect(socketPath);
    await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('error', reject);
    });
    const rpc = new SocketRpc(socket);
    await rpc.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        // The capability under test — a client that does not declare it must
        // never be asked.
        capabilities: declareElicitation ? { elicitation: { form: {} } } : {},
        clientInfo: { name: 'test', version: '0.0.0' },
    });
    rpc.notify('notifications/initialized');

    let asked = false;
    // The server's elicitation arrives as a REQUEST from server to client, so it
    // is answered on the same socket rather than returned from ours.
    socket.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split('\n')) {
            if (!line.trim()) continue;
            let msg: { id?: unknown; method?: string };
            try {
                msg = JSON.parse(line);
            } catch {
                continue;
            }
            if (msg.method !== 'elicitation/create' || msg.id === undefined) continue;
            asked = true;
            if (action === 'never-answer') continue;
            clockOffsetMs += answerAfterMs;
            socket.write(
                JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { action } }) + '\n',
            );
        }
    });

    const res = await rpc.request(2, 'tools/call', { name: toolName, arguments: args });
    socket.end();
    return { text: res.result?.content?.[0]?.text ?? '', asked };
}

const modalGate = jest.fn();

function registerProbe(srv: {
    registerTool: (n: string, s: unknown, h: (a: unknown) => Promise<unknown>) => void;
}): void {
    // `republish` is real, is in AGENT_ALERT_COPY, and needs no arguments —
    // so it exercises the "names the open project" branch too.
    srv.registerTool(
        'republish',
        {
            description: 'probe',
            inputSchema: { confirm: z.boolean().optional() },
            annotations: { readOnlyHint: false, destructiveHint: true },
        },
        async () => ({ content: [{ type: 'text' as const, text: 'republished' }] }),
    );
}

describe('consent in the chat', () => {
    let dir: string;
    let socketPath: string;
    let server: InExtensionMcpServer | undefined;

    beforeEach(async () => {
        jest.clearAllMocks();
        modalGate.mockReset();
        modalGate.mockResolvedValue({ allowed: true });
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-chat-consent-'));
        socketPath = path.join(dir, 'srv.sock');
        server = new InExtensionMcpServer(socketPath, '/projects', makeLogger(), {
            registerExtraTools: registerProbe,
            consentGate: modalGate,
        });
        await server.start();
    });

    afterEach(() => {
        server?.dispose();
        server = undefined;
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('asks the CHAT, and runs the tool when the answer is accept', async () => {
        const { text, asked } = await callWithChatAnswering(
            socketPath,
            'republish',
            { confirm: true },
            'accept',
        );

        expect(asked).toBe(true);
        expect(text).toBe('republished');
        // The chat answered, so the window is never disturbed.
        expect(modalGate).not.toHaveBeenCalled();
    });

    it('treats DECLINE as a refusal, without falling through to the modal', async () => {
        const { text } = await callWithChatAnswering(
            socketPath,
            'republish',
            { confirm: true },
            'decline',
        );

        expect(text).toMatch(/not approved/i);
        expect(text).toMatch(/nothing was changed/i);
        // The whole point of not asking twice: a person who said no in the chat
        // must not then meet a dialog.
        expect(modalGate).not.toHaveBeenCalled();
    });

    it('treats CANCEL as a refusal too — the two cannot be told apart', async () => {
        // A server cannot distinguish "dismissed" from "nobody was there".
        // Anything that is not accept is a refusal, so both land here.
        const { text } = await callWithChatAnswering(
            socketPath,
            'republish',
            { confirm: true },
            'cancel',
        );

        expect(text).toMatch(/not approved/i);
        expect(modalGate).not.toHaveBeenCalled();
    });

    it('falls back to the MODAL when the client cannot be asked', async () => {
        // Not a refusal. A client with no elicitation capability is the case the
        // modal exists for, and a gate that silently stopped working would be
        // the worst outcome available.
        const { text, asked } = await callWithChatAnswering(
            socketPath,
            'republish',
            { confirm: true },
            'accept',
            false,
        );

        expect(asked).toBe(false);
        expect(modalGate).toHaveBeenCalledTimes(1);
        expect(text).toBe('republished');
    });

    it('falls back to the MODAL when the chat declines faster than a person could', async () => {
        // The client declared elicitation and declined without showing anything.
        // Treating that as the user's no blocked every write (AI-99).
        const { text, asked } = await callWithChatAnswering(
            socketPath,
            'republish',
            { confirm: true },
            'cancel',
            true,
            0,
        );

        expect(asked).toBe(true);
        expect(modalGate).toHaveBeenCalledTimes(1);
        expect(text).toBe('republished');
    });

    it('the modal can still refuse after a fallback', async () => {
        modalGate.mockResolvedValue({
            allowed: false,
            refusal: { content: [{ type: 'text', text: 'declined in the window' }] },
        });

        const { text } = await callWithChatAnswering(
            socketPath,
            'republish',
            { confirm: true },
            'accept',
            false,
        );

        expect(text).toBe('declined in the window');
    });

    it('never asks at all when the call carries no confirm', async () => {
        // The gate fires on the destructive marker, not on every call.
        const { asked } = await callWithChatAnswering(socketPath, 'republish', {}, 'accept');

        expect(asked).toBe(false);
        expect(modalGate).not.toHaveBeenCalled();
    });
});

/**
 * The elicitation REQUEST itself — what `askChatForConsent` hands the SDK.
 *
 * The socket tests above prove the round trip and say nothing about the shape of
 * the ask: a client handed an empty schema, or no timeout, still answers. Those
 * are arguments a collaborator receives, so they are asserted against the SDK
 * handle directly — which also reaches the two routes a socket cannot, no
 * per-call handle at all and an ask that fails outright.
 *
 * The two-minute timeout is asserted as a NUMBER rather than through the
 * exported constant, which would agree with itself whatever it held.
 */

/** A tool with authored consent copy that names its target from the args. */
const TOOL = 'install_datapack';
const ARGS = { datapackName: 'citisignal', version: '1.2.0' };

/** The per-call handle, with `sendRequest` answering `action` after `afterMs` on the fake clock. */
function extraAnswering(
    action: string,
    afterMs = PERSON_ANSWERS_AFTER_MS,
): {
    extra: ElicitCapableExtra;
    sendRequest: jest.Mock;
} {
    const sendRequest = jest.fn().mockImplementation(async () => {
        clockOffsetMs += afterMs;
        return { action };
    });
    return { extra: { sendRequest }, sendRequest };
}

describe('askChatForConsent', () => {
    it('asks with the authored prompt, the allow schema and a two-minute timeout', async () => {
        const { extra, sendRequest } = extraAnswering('accept');
        const prompt = buildConsentPrompt(TOOL, ARGS);

        const verdict = await askChatForConsent(TOOL, ARGS, extra, true);

        expect(verdict).toBe('accept');
        expect(sendRequest).toHaveBeenCalledWith(
            {
                method: 'elicitation/create',
                params: {
                    message: `${prompt?.title}\n\n${prompt?.detail}`,
                    requestedSchema: {
                        type: 'object',
                        properties: {
                            allow: {
                                type: 'boolean',
                                description: 'Allow this operation?',
                            },
                        },
                        required: ['allow'],
                    },
                },
            },
            ElicitResultSchema,
            { timeout: 120_000 }
        );
    });

    it('exports that timeout as two minutes', () => {
        expect(CHAT_CONSENT_TIMEOUT_MS).toBe(120_000);
    });

    it.each(['decline', 'cancel', 'something-else'])('treats %s as a refusal', async (action) => {
        const { extra } = extraAnswering(action);

        await expect(askChatForConsent(TOOL, ARGS, extra, true)).resolves.toBe('refuse');
    });

    it.each(['decline', 'cancel'])(
        'is declined-unasked when %s arrives faster than a person could answer',
        async (action) => {
            const { extra } = extraAnswering(action, 5);

            await expect(askChatForConsent(TOOL, ARGS, extra, true)).resolves.toBe(
                'declined-unasked',
            );
        },
    );

    it('keeps a decline as a refusal at one second, the fastest a person answers', async () => {
        const { extra } = extraAnswering('decline', 1_000);

        await expect(askChatForConsent(TOOL, ARGS, extra, true)).resolves.toBe('refuse');
    });

    it('is declined-unasked for a decline under one second', async () => {
        // 900, not 999: the real clock keeps running under the fake offset, so a
        // margin keeps this from flipping on a slow machine.
        const { extra } = extraAnswering('decline', 900);

        await expect(askChatForConsent(TOOL, ARGS, extra, true)).resolves.toBe('declined-unasked');
    });

    it('never downgrades a fast accept', async () => {
        const { extra } = extraAnswering('accept', 0);

        await expect(askChatForConsent(TOOL, ARGS, extra, true)).resolves.toBe('accept');
    });

    it('is unavailable when the client declared no elicitation capability', async () => {
        const { extra, sendRequest } = extraAnswering('accept');

        await expect(askChatForConsent(TOOL, ARGS, extra, false)).resolves.toBe('unavailable');
        expect(sendRequest).not.toHaveBeenCalled();
    });

    it('is unavailable when the call carries no SDK handle at all', async () => {
        // Not a refusal, and not a throw either: the modal is the floor, and a
        // gate that crashed here would take the tool call down with it.
        await expect(askChatForConsent(TOOL, ARGS, undefined, true)).resolves.toBe('unavailable');
    });

    it('is unavailable when the ask itself fails', async () => {
        const sendRequest = jest.fn().mockRejectedValue(new Error('transport closed'));

        await expect(askChatForConsent(TOOL, ARGS, { sendRequest }, true)).resolves.toBe(
            'unavailable'
        );
    });
});
