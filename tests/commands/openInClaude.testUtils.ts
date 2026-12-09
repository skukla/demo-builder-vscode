/**
 * Shared test support for OpenInClaudeCommand suites.
 *
 * Extracted from the original openInClaude.test.ts so the split
 * `<module>.<aspect>.test.ts` files share mock factories and the
 * `setupVscodeMocks` helper.
 *
 * NOT a `.test.ts` file, so Jest does not run it as a suite.
 *
 * Coverage (across the consuming suites — terminal-only):
 *  - Terminal find-or-spawn behavior + cold-start vs warm-start launch
 *  - Bracketed-paste injection on reuse
 *  - Clipboard handoff for prompt + one-time fallback tip
 *  - Logging assertions per decision branch
 */

import * as vscode from 'vscode';

import { hasConversation as hasClaudeConversation } from '@/commands/claudeSessionStore';
import type { CommandProbe } from '@/features/ai/engine/agentCli';
import type { Project } from '@/types/base';
import { createMockExtensionContext } from '../helpers/extensionContextFake';
import { createMockProject as createMockProjectBase } from '../helpers/projectFake';

/** The Chat launch at the default level, Ask First (AI-77): Claude Code in its asking mode. */
export const CLAUDE_ASK = 'claude --permission-mode default';

/**
 * The command executor's answer for a machine WITH Claude Code installed — what
 * every suite but the missing-CLI one assumes. A fresh mock per call, so a suite
 * can assert what it was asked.
 */
export function claudePresent(): CommandProbe {
    return { commandExists: jest.fn().mockResolvedValue(true) };
}

// NOTE: each consuming test file MUST declare its own
//   `jest.mock('@/commands/claudeSessionStore', () => ({ hasConversation: jest.fn(() => false) }))`
// at the top. Jest only hoists `jest.mock` calls within a single file —
// placing the mock here would not apply to imports that already resolved
// when the testkit module loaded.

// ----------------------------------------------------------------------------
// Mock helpers
// ----------------------------------------------------------------------------

export interface MockLogger {
    trace: jest.Mock;
    info: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    debug: jest.Mock;
}

/** Canonical logger fake (ADR-016); local name kept so consumers are unchanged. */
export { createMockLogger as makeLogger } from '../helpers/loggerFake';

/** Canonical state-manager fake (ADR-016). */
export { makeStateManager } from '../helpers/stateManagerFake';

export interface MockGlobalState {
    get: jest.Mock;
    update: jest.Mock;
    _store: Record<string, unknown>;
}

export function makeGlobalState(initial: Record<string, unknown> = {}): MockGlobalState {
    const store: Record<string, unknown> = { ...initial };
    return {
        _store: store,
        get: jest.fn((key: string, defaultValue?: unknown) => {
            if (key in store) {
                return store[key];
            }
            return defaultValue;
        }),
        update: jest.fn(async (key: string, value: unknown) => {
            store[key] = value;
        }),
    };
}

/** Base from the canonical fake (ADR-016); the specifics below are this suite's. */
export function makeOpenInClaudeContext(globalState: MockGlobalState): vscode.ExtensionContext {
    return createMockExtensionContext({
        globalState,
    } as unknown as Partial<vscode.ExtensionContext>);
}

export function makeOpenInClaudeProject(overrides: Partial<Project> = {}): Partial<Project> {
    return createMockProjectBase({
        name: 'demo',
        path: '/projects/demo',
        ...overrides,
    })
}

// ----------------------------------------------------------------------------
// vscode mock state setup
// ----------------------------------------------------------------------------

/**
 * Sets up the vscode mock surface required for OpenInClaudeCommand. With the
 * extension surface retired, the command only opens a terminal — the helper
 * therefore only configures terminal-related mocks (creation, find-or-spawn,
 * clipboard, message toasts).
 */
export function setupVscodeMocks(opts: {
    /** Engine setting. Defaults to `'claude-code'`. */
    engine?: string;
    /**
     * Workspace folder path to expose via `vscode.workspace.workspaceFolders[0]`.
     * Defaults to `/projects/demo` so existing tests that assume workspace =
     * project keep their assertions intact.
     */
    workspaceFolderPath?: string | null;
    /**
     * Existing terminals to expose via `vscode.window.terminals`. Defaults to
     * `[]` (no existing terminals; spawn a fresh one).
     */
    existingTerminals?: Array<{ name: string; exitStatus?: { code: number } | undefined }>;
    /**
     * Whether a prior Claude conversation exists for the project's cwd.
     * Defaults to `false` (cold start — launch with `CLAUDE_ASK` alone).
     * Set to `true` to exercise the warm-start path (launch with
     * `${CLAUDE_ASK} --continue`).
     */
    hasClaudeConversation?: boolean;
} = {}): {
    getConfigMock: jest.Mock;
    configUpdateMock: jest.Mock;
    createTerminalMock: jest.Mock;
    terminalShowMock: jest.Mock;
    terminalSendTextMock: jest.Mock;
    showInformationMessageMock: jest.Mock;
    showErrorMessageMock: jest.Mock;
    showWarningMessageMock: jest.Mock;
    clipboardWriteMock: jest.Mock;
    existingTerminalShowMocks: jest.Mock[];
    /** `dispose` per existing terminal — the New Chat path retires the live one. */
    existingTerminalDisposeMocks: jest.Mock[];
    hasClaudeConversationMock: jest.Mock;
} {
    // Default workspace = project.path so existing tests still pass.
    const wsPath = opts.workspaceFolderPath === undefined ? '/projects/demo' : opts.workspaceFolderPath;
    (vscode.workspace as unknown as { workspaceFolders: { uri: { fsPath: string } }[] | undefined }).workspaceFolders =
        wsPath === null ? undefined : [{ uri: { fsPath: wsPath } }];

    // demoBuilder.ai configuration mock — only `engine` survives.
    const getConfigMock = jest.fn((key: string, defaultValue?: unknown) => {
        if (key === 'engine') return opts.engine ?? 'claude-code';
        return defaultValue;
    });
    const configUpdateMock = jest.fn().mockResolvedValue(undefined);

    (vscode.workspace.getConfiguration as jest.Mock).mockImplementation((section: string) => {
        if (section === 'demoBuilder.ai') {
            return { get: getConfigMock, update: configUpdateMock };
        }
        return { get: jest.fn() };
    });

    const terminalShowMock = jest.fn();
    const terminalSendTextMock = jest.fn();
    const terminal = {
        name: '',
        show: terminalShowMock,
        sendText: terminalSendTextMock,
        dispose: jest.fn(),
    };
    const createTerminalMock = vscode.window.createTerminal as jest.Mock;
    createTerminalMock.mockReset();
    createTerminalMock.mockReturnValue(terminal);

    // Mock existing terminals (for find-or-spawn behavior)
    const existingTerminalShowMocks: jest.Mock[] = [];
    const existingTerminalDisposeMocks: jest.Mock[] = [];
    const terminalsList = (opts.existingTerminals ?? []).map(t => {
        const showMock = jest.fn();
        const disposeMock = jest.fn();
        existingTerminalShowMocks.push(showMock);
        existingTerminalDisposeMocks.push(disposeMock);
        return {
            name: t.name,
            exitStatus: t.exitStatus,
            show: showMock,
            sendText: jest.fn(),
            dispose: disposeMock,
        };
    });
    (vscode.window as unknown as { terminals: unknown[] }).terminals = terminalsList;

    // Mock clipboard
    const clipboardWriteMock = jest.fn().mockResolvedValue(undefined);
    (vscode.env as unknown as { clipboard: { writeText: jest.Mock } }).clipboard = {
        writeText: clipboardWriteMock,
    };

    const showInformationMessageMock = vscode.window.showInformationMessage as jest.Mock;
    showInformationMessageMock.mockReset();
    showInformationMessageMock.mockResolvedValue(undefined);

    const showErrorMessageMock = vscode.window.showErrorMessage as jest.Mock;
    showErrorMessageMock.mockReset();
    showErrorMessageMock.mockResolvedValue(undefined);

    const showWarningMessageMock = vscode.window.showWarningMessage as jest.Mock;
    showWarningMessageMock.mockReset();
    showWarningMessageMock.mockResolvedValue(undefined);

    // Configure the Claude session-store probe for this run. Default is
    // `false` (cold start); tests opt into the warm path explicitly.
    const hasClaudeConversationMock = hasClaudeConversation as jest.Mock;
    hasClaudeConversationMock.mockReset();
    hasClaudeConversationMock.mockReturnValue(opts.hasClaudeConversation ?? false);

    return {
        getConfigMock,
        configUpdateMock,
        createTerminalMock,
        terminalShowMock,
        terminalSendTextMock,
        showInformationMessageMock,
        showErrorMessageMock,
        showWarningMessageMock,
        clipboardWriteMock,
        existingTerminalShowMocks,
        existingTerminalDisposeMocks,
        hasClaudeConversationMock,
    };
}
