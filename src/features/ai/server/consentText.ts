/**
 * The words a consent prompt says — shared by every surface that asks.
 *
 * Lifted out of `agentOperationNotifier.ts` when the chat became a second place
 * consent can appear. Two surfaces asking the same question in two different
 * ways is how they drift, and the one that drifts is whichever nobody is
 * watching — so the text is built ONCE here and rendered by each surface in its
 * own frame.
 *
 * This module is deliberately **vscode-free**: the chat path lives inside the
 * MCP server, which must stay importable without vscode.
 *
 * @module features/ai/server/consentText
 */

import { alertCopyFor } from './agentAlertCopy';
import { agentNotice } from './agentNotice';
import { plain, plainLine, plainLines, plainName, type PlainText } from '@/core/utils/plainText';

/** Longest arg value the consent dialog will print before eliding. */
const CONSENT_DETAIL_VALUE_MAX = 60;

/**
 * Friendlier labels for argument keys a producer would not recognise.
 *
 * `confirmName` used to be here. It is the surface's proof-of-intent echo — the
 * agent repeats the target's name to show it means this one — and it was
 * rendered because the dialog printed every scalar it was handed. Now that only
 * authored target keys are shown, and no tool names `confirmName` as its target
 * (the tools that require it already name the same thing properly, e.g.
 * `create_datapack` shows the pack rather than the echo), the entry was
 * unreachable and is gone rather than left as a stub.
 */
const CONSENT_KEY_LABELS: Record<string, string> = {
    projectName: 'Project',
    // uninstall_datapack: "keep" or "drop" alone would not say whose changes.
    changes: 'Your changes',
    // The same tools: what the user added that keeps part of the datapack in the store.
    added: 'What you added',
    // delete_project and reset_project: the button's box, Uninstall Datapack.
    removeData: 'Uninstall Datapack',
};

/** `blockId` / `block_id` → "Block id". A label, not an identifier. */
function humanizeKey(key: string): string {
    const labelled = CONSENT_KEY_LABELS[key];
    if (labelled) return labelled;
    const spaced = key
        .replace(/[_-]+/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .toLowerCase();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Arg keys whose VALUES must never reach a dialog (or anywhere else). */
const SECRET_KEY_RE = /token|secret|password|credential|apikey|api_key/i;

/** One list item as a person reads it: a scalar as itself, a flat object as its scalar values joined by "/". */
function itemText(item: unknown): string {
    if (item && typeof item === 'object') {
        return Object.values(item as Record<string, unknown>)
            .filter((v) => typeof v === 'string' || typeof v === 'number')
            .join('/');
    }
    return String(item);
}

/** A value as the dialog shows it: scalars as they are, a list of scalars or flat objects joined; anything else nothing. */
function consentValue(value: unknown): string | undefined {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    // A list names WHICH things: leaving it out would leave the line blank.
    if (Array.isArray(value)) return value.map(itemText).join(', ');
    return undefined;
}

/**
 * Render a call's args for the consent dialog — the informed half of
 * informed consent. Scalars and lists of them only (an object arg is structure,
 * not a decision input), the `confirm` marker itself skipped, secret-shaped keys
 * masked, long values elided. This deliberately DOES show values where the logging
 * wrapper shows only keys: "publish /products/x" is the substance the user
 * is consenting to.
 */
export function renderTargetForConsent(args: unknown, keys: string[]): PlainText {
    if (!args || typeof args !== 'object') return plain('');
    const record = args as Record<string, unknown>;
    const lines: PlainText[] = [];
    // AUTHORED order, not schema order. The previous version walked
    // Object.entries and printed everything, so deleting an Adobe project led
    // with a 19-digit id and buried the name.
    for (const key of keys) {
        const value = record[key];
        if (value === undefined || value === null) continue;
        if (SECRET_KEY_RE.test(key)) {
            // Belt and braces. A key should never be authored into `target` if
            // it holds a credential, but authoring is not a guarantee, and the
            // cost of being wrong here is a secret in a screenshot.
            lines.push(plainLine`${plainName(humanizeKey(key))}: ***`);
            continue;
        }
        const text = consentValue(value);
        if (text === undefined) continue;
        // What the agent named (a page, a project, a repository), shown as it named it.
        const shownValue = text.length > CONSENT_DETAIL_VALUE_MAX ? `${text.slice(0, CONSENT_DETAIL_VALUE_MAX)}… (${text.length} chars)` : text;
        lines.push(plainLine`${plainName(humanizeKey(key))}: ${plainName(shownValue)}`);
    }
    return plainLines(lines);
}

/**
 * The question, and the facts a person needs to answer it.
 *
 * Three parts and no more — what is about to happen, what it costs if wrong, and
 * WHICH one. A modal that is hard to read gets clicked through, which defeats
 * the gate entirely.
 *
 * @param toolName - the tool asking
 * @param args - the call's arguments; only authored target keys are read
 * @param fallbackTarget - names the open project, for tools that take no
 *   argument identifying what they act on (`republish`)
 * @returns the title and the detail beneath it, or undefined for a tool with no
 *   authored copy — which cannot happen, since copy membership IS the gate
 */
export function buildConsentPrompt(
    toolName: string,
    args: unknown,
    fallbackTarget?: PlainText,
): { title: PlainText; detail: PlainText } | undefined {
    const copy = alertCopyFor(toolName);
    if (!copy) return undefined;
    const target = copy.target.length
        ? renderTargetForConsent(args, copy.target)
        : fallbackTarget;
    // What the arguments cannot name (`clear_demo_data`'s websites, from its token), then the choices
    // the call made (`reset_project`'s Uninstall Datapack), under the target.
    const named = plainLines([target, copy.describe?.(args), renderTargetForConsent(args, copy.choices ?? [])]);
    return {
        title: plainLine`${agentNotice(copy.action)}?`,
        detail: plainLines([copy.consequence, named], '\n\n'),
    };
}
