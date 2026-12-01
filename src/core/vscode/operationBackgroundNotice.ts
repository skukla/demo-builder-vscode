/**
 * The notification an operation moves into when the SC chooses "Run in background"
 * in its progress modal (PL-59).
 *
 * The modal used to just close, and the SC lost track of what was happening (owner,
 * 2026-09-19). Now the same operation carries on narrating in a VS Code progress
 * notification: titled like the modal, starting at the stage it had reached, and
 * updated with every stage after. It ends in the result's own words, the window's own
 * titles (prototype-conventions rule 21; step-03 Q4): a clean success as a notification
 * that closes itself after a few seconds ("Bodea Installed", `showSelfClosingNotice`); a
 * warning as a warning notification that stays; a note as a plain one; a failure as a
 * warning with the reason and the Debug Logs. Reopening the modal takes it back and
 * closes the notification — one surface narrates at a time.
 *
 * @module features/dashboard/handlers/operationBackgroundNotice
 */

import * as vscode from 'vscode';
import { showSelfClosingNotice } from './selfClosingNotice';
import { notYetPlain, plainLine } from '@/core/utils/plainText';
import { stageLine } from '@/core/utils/stageLine';
import { showPlainWarning } from '@/core/vscode/plainNotice';
import type { OperationProgressPayload } from '@/types/webviewPayloads';
import type { BackgroundOperationRequest } from '@/types/webviewRequests';

/** The window's titles a notice ends in: its result's words. */
export type NoticeTitles = Pick<BackgroundOperationRequest, 'doneTitle' | 'failedTitle' | 'warnedTitle'>;

interface Notice {
    /** The notification's own title, which its line never repeats. */
    title: string;
    titles: NoticeTitles;
    report: (message: string) => void;
    end: () => void;
}

const notices = new Map<string, Notice>();

/**
 * The notification's line: the run's stage, or its step when the stage only says what the title
 * already does (owner walk, 2026-11-16: "Installing Frescopa: Installing Frescopa").
 */
function lineFor(payload: OperationProgressPayload, title: string): string | undefined {
    const stage = payload.stage && stageLine(payload.stage, payload.position);
    if (stage && stage !== title) return stage;
    return payload.step;
}

/**
 * Open the notification for a running operation.
 *
 * @param current - where the operation is now
 * @param stillRunning - read once the notification is up: an operation that ended in
 *   between must not leave a notification with nothing left to close it
 */
export function openBackgroundNotice(
    title: string,
    titles: NoticeTitles,
    current: OperationProgressPayload,
    stillRunning: () => boolean,
): void {
    if (notices.has(current.id)) return;
    void vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title, cancellable: false },
        (progress) =>
            new Promise<void>((resolve) => {
                if (!stillRunning()) {
                    resolve();
                    return;
                }
                notices.set(current.id, {
                    title,
                    titles,
                    report: (message) => progress.report({ message }),
                    end: resolve,
                });
                const line = lineFor(current, title);
                if (line) progress.report({ message: line });
            }),
    );
}

/**
 * Whether the operation runs in the background now: its window was closed and a notification
 * narrates it. A question it asks then has no window to show in (`askDuringOperation`).
 */
export function isInBackground(id: string): boolean {
    return notices.has(id);
}

/** Close the notification without a word: the modal has taken the operation back. */
export function closeBackgroundNotice(id: string): void {
    notices.get(id)?.end();
    notices.delete(id);
}

/** Tell the notification, if the operation has one, where the operation is now. */
export function forwardToBackgroundNotice(payload: OperationProgressPayload): void {
    const notice = notices.get(payload.id);
    if (!notice) return;
    if (payload.state === 'running') {
        const line = lineFor(payload, notice.title);
        if (line) notice.report(line);
        return;
    }
    closeBackgroundNotice(payload.id);
    endNotice(notice.titles, payload);
}

/**
 * Say how the operation ended, in its result's words: a success by the run's own title when it gave
 * one ("No Changes to Save"), else the window's.
 */
function endNotice(titles: NoticeTitles, payload: OperationProgressPayload): void {
    const done = payload.title ?? titles.doneTitle;
    if (payload.state === 'succeeded' && payload.warning) {
        // Something the SC must act on: a warning, which stays.
        void showPlainWarning(plainLine`${notYetPlain(titles.warnedTitle ?? done)}. ${payload.warning}`);
        return;
    }
    if (payload.state === 'succeeded' && payload.note) {
        // Something to know, nothing to do: plain, never a warning.
        void vscode.window.showInformationMessage(`${done}. ${payload.note}`);
        return;
    }
    if (payload.state === 'succeeded') {
        void showSelfClosingNotice(done);
        return;
    }
    const failedTitle = notYetPlain(titles.failedTitle);
    const failed = payload.error ? plainLine`${failedTitle}. ${payload.error}` : failedTitle;
    void showPlainWarning(failed, 'Open Debug Logs')
        .then((choice) => {
            if (choice) void vscode.commands.executeCommand('demoBuilder.showDebugLogs');
        });
}
