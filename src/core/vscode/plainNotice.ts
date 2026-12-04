/**
 * The one door for VS Code's error and warning pop-ups: plain words only (PL-124 slice 4). A pop-up
 * is a screen the SC reads, so its message and its `detail` line are {@link PlainText}, the same as
 * every other field a failure is drawn from. The buttons pass through as they are: they are labels
 * the caller writes, not failure text.
 *
 * `tests/sop/plain-notices.test.ts` fails on a direct `showErrorMessage` or `showWarningMessage`
 * call anywhere else in `src/`.
 *
 * @module core/vscode/plainNotice
 */

import * as vscode from 'vscode';
import type { PlainText } from '@/core/utils/plainText';

/** VS Code's message options, with the detail line in plain words. */
export interface PlainMessageOptions {
    /** A modal dialog instead of a corner notification: for a question the work waits on. */
    modal?: boolean;
    /** The second line a modal dialog shows under its message. */
    detail?: PlainText;
}

type Show = typeof vscode.window.showErrorMessage;

function isOptions(value: unknown): value is PlainMessageOptions {
    return typeof value === 'object' && value !== null;
}

/** Hand `message`, the options when given, and the buttons to one of VS Code's pop-ups. */
function show<T extends string>(
    pop: Show,
    message: PlainText,
    rest: ReadonlyArray<T | PlainMessageOptions>,
): Thenable<T | undefined> {
    const options = rest.find(isOptions);
    const items = rest.filter((item): item is T => typeof item === 'string');
    return options ? pop(message, options, ...items) : pop(message, ...items);
}

/**
 * An error pop-up in plain words.
 *
 * @param message - what went wrong
 * @param options - modal, and the detail line under the message; when given, it comes before the buttons
 * @param items - the buttons
 * @returns the button the SC pressed, or undefined when they closed it
 */
export function showPlainError<T extends string>(message: PlainText, ...items: T[]): Thenable<T | undefined>;
export function showPlainError<T extends string>(
    message: PlainText,
    options: PlainMessageOptions,
    ...items: T[]
): Thenable<T | undefined>;
export function showPlainError<T extends string>(
    message: PlainText,
    ...rest: Array<T | PlainMessageOptions>
): Thenable<T | undefined> {
    return show(vscode.window.showErrorMessage, message, rest);
}

/**
 * A modal warning question whose buttons are VS Code message items, so one of them can be the
 * close button (`isCloseAffordance`: Escape answers it), in plain words.
 *
 * @param message - the question
 * @param options - modal, with the detail line under the question
 * @param items - the buttons
 * @returns the item the SC pressed, or undefined when they closed it
 */
export function showPlainQuestion<T extends vscode.MessageItem>(
    message: PlainText,
    options: PlainMessageOptions,
    ...items: T[]
): Thenable<T | undefined> {
    return vscode.window.showWarningMessage(message, options, ...items);
}

/**
 * A warning pop-up in plain words.
 *
 * @param message - what the SC should know, or the question the work waits on
 * @param options - modal, and the detail line under the message; when given, it comes before the buttons
 * @param items - the buttons
 * @returns the button the SC pressed, or undefined when they closed it
 */
export function showPlainWarning<T extends string>(message: PlainText, ...items: T[]): Thenable<T | undefined>;
export function showPlainWarning<T extends string>(
    message: PlainText,
    options: PlainMessageOptions,
    ...items: T[]
): Thenable<T | undefined>;
export function showPlainWarning<T extends string>(
    message: PlainText,
    ...rest: Array<T | PlainMessageOptions>
): Thenable<T | undefined> {
    return show(vscode.window.showWarningMessage, message, rest);
}
