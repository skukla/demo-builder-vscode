/**
 * StateManager Disposal Tests
 *
 * Verifies that StateManager.dispose() disposes the project-changed emitter,
 * and that calling it again is safe.
 *
 * The emitter is a fake defined below, so these tests say nothing about how
 * VS Code's EventEmitter treats listeners; they pin only StateManager's own
 * call. Tests that exercised only the fake's listener list were removed
 * (2026-12-10, PL-42).
 *
 * ALL TESTS ARE FULLY MOCKED - No real file system operations.
 */

import * as vscode from 'vscode';

// Track mock EventEmitter state
let mockEmitterDisposed = false;
let mockListeners: Array<(data: any) => void> = [];

// Create a mock EventEmitter factory
const createMockEventEmitter = () => {
    return {
        event: (listener: (data: any) => void): vscode.Disposable => {
            mockListeners.push(listener);
            return {
                dispose: () => {
                    const index = mockListeners.indexOf(listener);
                    if (index > -1) {
                        mockListeners.splice(index, 1);
                    }
                },
            };
        },
        fire: (data: any) => {
            // Copy array to avoid mutation during iteration
            [...mockListeners].forEach(l => l(data));
        },
        dispose: () => {
            mockEmitterDisposed = true;
            mockListeners = [];
        },
    };
};

// Mock vscode module
// Own vscode mock: EventEmitter must be a jest.fn the test can mockClear and re-implement; the
//   shared EventEmitter is a plain class.
jest.mock('vscode', () => ({
    EventEmitter: jest.fn().mockImplementation(() => createMockEventEmitter()),
    ExtensionContext: jest.fn(),
}));

// Mock fs/promises to avoid file system operations
jest.mock('fs/promises', () => ({
    mkdir: jest.fn().mockResolvedValue(undefined),
    readFile: jest.fn().mockRejectedValue(new Error('ENOENT')),
    writeFile: jest.fn().mockResolvedValue(undefined),
    readdir: jest.fn().mockResolvedValue([]),
    stat: jest.fn().mockResolvedValue({ isDirectory: () => true }),
    access: jest.fn().mockResolvedValue(undefined),
}));

// Mock os module
jest.mock('os', () => ({
    homedir: jest.fn().mockReturnValue('/mock/home'),
}));

// Mock type guards
jest.mock('@/types/typeGuards', () => ({
    parseJSON: jest.fn().mockReturnValue(null),
}));

// Mock logger - StateManager uses getLogger() internally

import { StateManager } from '@/core/state/stateManager';
import { createMockExtensionContext } from '../../helpers/extensionContextFake';

describe('StateManager - Disposal', () => {
    let mockContext: vscode.ExtensionContext;

    beforeEach(() => {
        // Reset mock state before each test
        mockEmitterDisposed = false;
        mockListeners = [];

        // Create mock context
        mockContext = createMockExtensionContext();

        // Reset vscode.EventEmitter mock
        (vscode.EventEmitter as jest.Mock).mockClear();
        (vscode.EventEmitter as jest.Mock).mockImplementation(() => createMockEventEmitter());
    });

    describe('Dispose cleans up the EventEmitter', () => {
        it('should dispose EventEmitter when stateManager disposed', () => {
            const stateManager = new StateManager(mockContext);

            // Verify EventEmitter was created
            expect(vscode.EventEmitter).toHaveBeenCalled();

            // Dispose
            stateManager.dispose();

            // Verify EventEmitter was disposed
            expect(mockEmitterDisposed).toBe(true);
        });
    });

    describe('Multiple dispose calls are safe', () => {
        it('should remain in disposed state after multiple calls', () => {
            const stateManager = new StateManager(mockContext);

            // Dispose multiple times
            stateManager.dispose();
            stateManager.dispose();

            expect(mockEmitterDisposed).toBe(true);
        });
    });
});
