/**
 * What an agent's tool call ended as, read from the answer it RETURNED.
 *
 * The notifier used to judge by throw alone: a throw was a failure, anything
 * else was "done". But a tool that needs the user answers normally — a
 * `needsAuth` or `needsUser` hand-back (`handoff.ts`) — and a failed call answers
 * normally too, marked `isError` (`mcpToolResult.ts`). On 2026-09-19 a republish
 * that stopped for a GitHub sign-in flashed "— done" in the status bar and
 * changed nothing; only the agent was told why.
 *
 * vscode-free, so the reading is testable without the window.
 *
 * @module features/ai/server/agentOutcome
 */

import { saidBehind, type McpTextResult } from './mcpToolResult';
import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';

/** How the window reports a returned call. */
export type AgentOutcome =
    | { kind: 'done' }
    /** `text` is the step, in the user's words: "Sign in to GitHub". */
    | { kind: 'needsUser'; text: PlainText }
    /** Nothing happened: the agent was asked something, and answering is its job. */
    | { kind: 'askedAgent' }
    /** `text` is the agent's answer, for the log; `said` is the sentence for the SC, when the tool gave one. */
    | { kind: 'failed'; text: string; said?: PlainText };

/** `needsAuth` values, as a person writes the service. */
const SERVICE_NAMES: Record<string, PlainText> = {
    github: plain('GitHub'),
    adobe: plain('Adobe'),
    dalive: plain('DA.live'),
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

/** The call behind an answer, as far as its reading needs it. */
export interface AgentCall {
    /** The call carried `confirm: true`. */
    confirmed?: boolean;
    /** The tool does nothing until it does (`waitsForConfirm`). */
    waits?: boolean;
}

/** How a confirm-gated tool asks for the confirm. "Call again" is always about the tool itself. */
const CONFIRM_REFUSAL = /\brequires confirm:true\b/u;
const CALL_AGAIN = /\bcall again with confirm: ?true\b/iu;
/** A kept storefront update whose files the agent has not fixed yet (`finishStorefrontUpdateTool.ts`). */
export const NOT_FIXED_YET = 'NOT_FIXED_YET';
/** A Commerce change that would leave an installed datapack behind (`configureProjectTool.ts`). */
export const DATAPACK_NEEDS_ANSWER = 'DATAPACK_NEEDS_ANSWER';
/** Those two, and a removal waiting on what to do about the SC's changes (`removalChanges.ts`) or about what they added (`removalAdded.ts`). */
const ASKED_CODES: readonly unknown[] = ['CHANGES_NEED_ANSWER', 'ADDED_NEED_ANSWER', NOT_FIXED_YET, DATAPACK_NEEDS_ANSWER];

/** The envelope's text, parsed when it is JSON; the text itself when it is prose. */
function bodyOf(result: unknown): unknown {
    const content = isRecord(result) ? (result as Partial<McpTextResult>).content : undefined;
    const text = Array.isArray(content) ? content[0]?.text : undefined;
    if (typeof text !== 'string') {
        return undefined;
    }
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

/** The step a hand-back asks of the user, or undefined when it is not one. */
function handBackStep(body: Record<string, unknown>): PlainText | undefined {
    const handoff = body.needsUser;
    if (isRecord(handoff) && typeof handoff.what === 'string') {
        // Our own words: `NeedsUser.what` is typed where each tool writes it, and the JSON lost the type.
        return plainName(handoff.what);
    }
    if (typeof body.needsAuth === 'string') {
        return plainLine`Sign in to ${SERVICE_NAMES[body.needsAuth] ?? plainName(body.needsAuth)}`;
    }
    return undefined;
}

/**
 * Nothing was done yet, and the agent knows what to do next. A call not confirmed yet is one, whether
 * the tool refused, or answered what it would do. Confirmed, the same words are a refusal: the name
 * given with it was wrong.
 */
function asksTheAgent(body: unknown, failure: string | undefined, call: AgentCall): boolean {
    // `asks: true` is a handler's question, answered as data (`restore_datapack` without its `to`).
    if (isRecord(body) && (body.asks === true || ASKED_CODES.includes(body.code))) return true;
    if (failure !== undefined && CONFIRM_REFUSAL.test(failure)) return true;
    if (call.confirmed) return false;
    if (failure === undefined && call.waits) return true;
    return CALL_AGAIN.test(typeof body === 'string' ? body : (JSON.stringify(body) ?? ''));
}

function failureText(body: unknown): string {
    if (isRecord(body) && typeof body.error === 'string') {
        return body.error;
    }
    return typeof body === 'string' ? body : 'the tool reported a failure';
}

/**
 * Read a returned tool answer.
 *
 * @param result - what the tool handler returned (normally an MCP text envelope)
 * @param call - whether it was confirmed, and whether the tool waits for that
 * @returns done, waiting on the user, a question to the agent, or failed
 */
export function outcomeOf(result: unknown, call: AgentCall = {}): AgentOutcome {
    const body = bodyOf(result);
    const step = isRecord(body) ? handBackStep(body) : undefined;
    if (step) {
        return { kind: 'needsUser', text: step };
    }
    const failure = isRecord(result) && result.isError === true ? failureText(body) : undefined;
    if (asksTheAgent(body, failure, call)) {
        return { kind: 'askedAgent' };
    }
    if (failure === undefined) {
        return { kind: 'done' };
    }
    const said = saidBehind(result);
    return { kind: 'failed', text: failure, ...(said ? { said } : {}) };
}
