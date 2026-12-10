/**
 * StateManager Dirty Tracking Tests
 *
 * Tests for the dirty tracking system that allows background operations
 * to mark fields as changed without triggering immediate saves.
 */

import { setupMocks, createStateManagerProject, type TestMocks } from './stateManager.testUtils';
import * as fs from 'fs/promises';

describe('StateManager - Dirty Tracking', () => {
    let testMocks: TestMocks;

    beforeEach(() => {
        testMocks = setupMocks();
    });

    describe('markDirty', () => {
        it('should mark a field as dirty', () => {
            const { stateManager } = testMocks;

            stateManager.markDirty('appBuilderComponents');

            expect(stateManager.isDirty()).toBe(true);
            expect(stateManager.getDirtyFields().has('appBuilderComponents')).toBe(true);
        });

        it('should mark multiple fields as dirty', () => {
            const { stateManager } = testMocks;

            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('selectedPackage');
            stateManager.markDirty('selectedStack');

            expect(stateManager.isDirty()).toBe(true);
            expect(stateManager.getDirtyFields().size).toBe(3);
            expect(stateManager.getDirtyFields().has('appBuilderComponents')).toBe(true);
            expect(stateManager.getDirtyFields().has('selectedPackage')).toBe(true);
            expect(stateManager.getDirtyFields().has('selectedStack')).toBe(true);
        });

        it('should not duplicate dirty fields when marked multiple times', () => {
            const { stateManager } = testMocks;

            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('appBuilderComponents');

            expect(stateManager.getDirtyFields().size).toBe(1);
        });
    });

    describe('isDirty', () => {
        it('should return false when no fields are dirty', () => {
            const { stateManager } = testMocks;

            expect(stateManager.isDirty()).toBe(false);
        });
    });

    describe('getDirtyFields', () => {
        it('should return empty set when no fields are dirty', () => {
            const { stateManager } = testMocks;

            expect(stateManager.getDirtyFields().size).toBe(0);
        });
    });

    describe('clearDirty', () => {
        it('should clear all dirty fields', () => {
            const { stateManager } = testMocks;

            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('selectedPackage');
            expect(stateManager.isDirty()).toBe(true);

            stateManager.clearDirty();

            expect(stateManager.isDirty()).toBe(false);
            expect(stateManager.getDirtyFields().size).toBe(0);
        });

        it('should be safe to call when no fields are dirty', () => {
            const { stateManager } = testMocks;

            expect(() => stateManager.clearDirty()).not.toThrow();
            expect(stateManager.isDirty()).toBe(false);
        });
    });

    describe('saveProject clears dirty state', () => {
        it('should clear dirty fields after successful save', async () => {
            const { stateManager } = testMocks;
            const project = createStateManagerProject();

            // Setup mocks for save
            (fs.writeFile as jest.Mock).mockResolvedValue(undefined);
            (fs.access as jest.Mock).mockResolvedValue(undefined);

            // Mark fields dirty
            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('selectedPackage');
            expect(stateManager.isDirty()).toBe(true);

            // Save project
            await stateManager.saveProject(project);

            // Dirty state should be cleared
            expect(stateManager.isDirty()).toBe(false);
            expect(stateManager.getDirtyFields().size).toBe(0);
        });

        it('should not clear dirty fields if save fails', async () => {
            const { stateManager } = testMocks;
            const project = createStateManagerProject();

            // Setup mocks for failed save
            (fs.access as jest.Mock).mockResolvedValue(undefined);
            (fs.writeFile as jest.Mock).mockRejectedValue(new Error('Write failed'));

            // Mark fields dirty
            stateManager.markDirty('appBuilderComponents');
            expect(stateManager.isDirty()).toBe(true);

            // Attempt save (should fail)
            await expect(stateManager.saveProject(project)).rejects.toThrow('Write failed');

            // Dirty state should NOT be cleared on failure
            expect(stateManager.isDirty()).toBe(true);
            expect(stateManager.getDirtyFields().has('appBuilderComponents')).toBe(true);
        });
    });

    describe('typical usage pattern', () => {
        it('should support background operations marking dirty without save', () => {
            const { stateManager } = testMocks;

            // Simulate background mesh status update
            // (Background operations call markDirty instead of saveProject)
            stateManager.markDirty('appBuilderComponents');

            // Dirty state is tracked
            expect(stateManager.isDirty()).toBe(true);
            expect(stateManager.getDirtyFields().has('appBuilderComponents')).toBe(true);

            // No save was triggered (saveProject was not called)
            expect(fs.writeFile).not.toHaveBeenCalled();
        });
    });

    describe('clearProject clears dirty state', () => {
        it('should clear dirty fields when project is cleared', async () => {
            const { stateManager } = testMocks;

            // Setup mocks
            (fs.writeFile as jest.Mock).mockResolvedValue(undefined);

            // Mark fields dirty
            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('selectedPackage');
            expect(stateManager.isDirty()).toBe(true);

            // Clear project
            await stateManager.clearProject();

            // Dirty state should be cleared
            expect(stateManager.isDirty()).toBe(false);
            expect(stateManager.getDirtyFields().size).toBe(0);
        });
    });

    describe('clearAll clears dirty state', () => {
        it('should clear dirty fields when all state is cleared', async () => {
            const { stateManager } = testMocks;

            // Setup mocks
            (fs.unlink as jest.Mock).mockResolvedValue(undefined);

            // Mark fields dirty
            stateManager.markDirty('appBuilderComponents');
            stateManager.markDirty('selectedStack');
            expect(stateManager.isDirty()).toBe(true);

            // Clear all state
            await stateManager.clearAll();

            // Dirty state should be cleared
            expect(stateManager.isDirty()).toBe(false);
            expect(stateManager.getDirtyFields().size).toBe(0);
        });
    });
});
