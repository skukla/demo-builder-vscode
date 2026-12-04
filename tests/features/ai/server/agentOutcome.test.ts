/**
 * What the window says when an agent's tool call RETURNS. A tool that needs the
 * user answers normally — it does not throw — so before this every hand-back read
 * as success: on 2026-09-19 a republish that stopped for a GitHub sign-in flashed
 * "Republishing the storefront configuration — done" and changed nothing.
 */

import { outcomeOf } from '@/features/ai/server/agentOutcome';
import { asRawText, asText } from '@/features/ai/server/mcpToolResult';
import { needsUser } from '@/features/ai/server/handoff';
import { plain } from '@/core/utils/plainText';

describe('outcomeOf', () => {
    it('reads a sign-in hand-back as waiting on the user, naming the service', () => {
        const result = asText({ needsAuth: 'github', message: 'GitHub sign-in required to push config.json.' });

        expect(outcomeOf(result)).toEqual({ kind: 'needsUser', text: 'Sign in to GitHub' });
    });

    it('names DA.live and Adobe the way a person writes them', () => {
        expect(outcomeOf(asText({ needsAuth: 'dalive' }))).toEqual({ kind: 'needsUser', text: 'Sign in to DA.live' });
        expect(outcomeOf(asText({ needsAuth: 'adobe' }))).toEqual({ kind: 'needsUser', text: 'Sign in to Adobe' });
    });

    it('reads a structured hand-back by what the user must do', () => {
        const result = asText(
            needsUser({
                reason: 'approval',
                what: plain('Install the AEM Code Sync app'),
                where: { command: 'demoBuilder.showDashboard' },
                tellUser: 'Install the app, then tell me.',
                resumeWith: 'check_github_app',
            }),
        );

        expect(outcomeOf(result)).toEqual({ kind: 'needsUser', text: 'Install the AEM Code Sync app' });
    });

    // Live 2026-11-02: both reached the SC as "Resetting … failed", the second with the sentence
    // meant for the agent in it. Nothing had happened: the agent was being asked something.
    it('reads a request for confirmation as a question to the agent, not a failure', () => {
        const prose = asRawText('uninstall_datapack requires confirm:true to proceed.', { isError: true });
        const json = asText({ success: false, error: 'create_project requires confirm:true — it installs dependencies.' });

        expect(outcomeOf({ ...prose, isError: true })).toEqual({ kind: 'askedAgent' });
        expect(outcomeOf({ ...json, isError: true })).toEqual({ kind: 'askedAgent' });
    });

    // AI-91: only "requires confirm:true" was read, and some tools word it another way.
    describe('a call that is not confirmed yet', () => {
        const REFUSAL = asText({ error: 'delete_project deletes "a". To proceed, call again with confirm:true and confirmName:"a".' });

        it('is a question to the agent, however the tool words it', () => {
            expect(outcomeOf(REFUSAL, { confirmed: false, waits: true })).toEqual({ kind: 'askedAgent' });
        });

        it('is one too when the tool answers what it would do', () => {
            const preview = asText({ available: 2, message: '2 update(s) available.' });

            expect(outcomeOf(preview, { confirmed: false, waits: true })).toEqual({ kind: 'askedAgent' });
            expect(outcomeOf(preview, { confirmed: true, waits: true })).toEqual({ kind: 'done' });
        });

        it('is done for a tool that acts without it, unless it asks to be called again', () => {
            expect(outcomeOf(asText({ success: true, id: 'demo' }), { waits: false })).toEqual({ kind: 'done' });
            const asks = asText({ success: true, data: { next: 'Show the user, then call again with confirm: true.' } });
            expect(outcomeOf(asks, { waits: false })).toEqual({ kind: 'askedAgent' });
        });

        it('CONTROL: a real failure is still one, and so is a confirm under the wrong name', () => {
            expect(outcomeOf(asText({ error: 'No project is open' }), { confirmed: false, waits: true }).kind).toBe('failed');
            expect(outcomeOf(REFUSAL, { confirmed: true, waits: true }).kind).toBe('failed');
        });
    });

    it('reads a removal waiting on what to do about changes as a question to the agent', () => {
        const result = asText({ error: 'You changed 1 thing. Nothing was removed.', code: 'CHANGES_NEED_ANSWER' });

        expect(outcomeOf({ ...result, isError: true })).toEqual({ kind: 'askedAgent' });
    });

    // Confirmed, it starts nothing without `to` and asks which point (restoreDatapack.ts).
    it('reads a question a handler answered as data as a question to the agent', () => {
        const result = asRawText(JSON.stringify({ asks: true, displayName: 'Bodea' }));

        expect(outcomeOf(result, { confirmed: true, waits: true })).toEqual({ kind: 'askedAgent' });
    });

    it('CONTROL: a failure that merely mentions confirming is still a failure', () => {
        const result = asText({ error: 'Commerce refused the order confirmation' });

        expect(outcomeOf({ ...result, isError: true })).toEqual({ kind: 'failed', text: 'Commerce refused the order confirmation' });
    });

    it('reads a failed answer as a failure, with its own reason', () => {
        const result = asText({ success: false, error: 'Mesh ID mismatch' });

        expect(outcomeOf(result)).toEqual({ kind: 'failed', text: 'Mesh ID mismatch' });
    });

    // PL-124 slice 3: `agentDetail` holds raw text and words meant only for the agent; the
    // person's warning says the plain `error` and never reads it.
    it("names a failure by its error, never by its agentDetail", () => {
        const result = asText({
            success: false,
            error: "Couldn't check what changed. Nothing was uninstalled.",
            agentDetail: 'ENOENT: no such file /tmp/x. Call again with changes:"drop".',
        });

        expect(outcomeOf({ ...result, isError: true })).toEqual({
            kind: 'failed',
            text: "Couldn't check what changed. Nothing was uninstalled.",
        });
    });

    it('carries the sentence the tool gave for the SC, beside the answer the agent reads', () => {
        const said = plain('The app could not be deployed.');

        expect(outcomeOf(asText({ success: false, error: 'aio exited 1' }, said))).toEqual({ kind: 'failed', text: 'aio exited 1', said });
        expect(outcomeOf(asRawText('{"error":"aio exited 1"}', { isError: true, said }))).toEqual({ kind: 'failed', text: 'aio exited 1', said });
    });

    it('CONTROL: an answer that did not fail carries no sentence', () => {
        expect(outcomeOf(asText({ success: true }, plain('Never shown.')))).toEqual({ kind: 'done' });
    });

    it('reads a failed prose answer by its text', () => {
        expect(outcomeOf(asRawText('The deploy was refused.', { isError: true }))).toEqual({
            kind: 'failed',
            text: 'The deploy was refused.',
        });
    });

    it('reads everything else as done', () => {
        expect(outcomeOf(asText({ success: true, meshId: 'm' }))).toEqual({ kind: 'done' });
        expect(outcomeOf(asRawText('Published.'))).toEqual({ kind: 'done' });
        expect(outcomeOf(undefined)).toEqual({ kind: 'done' });
        expect(outcomeOf({ ok: true })).toEqual({ kind: 'done' });
    });
});
