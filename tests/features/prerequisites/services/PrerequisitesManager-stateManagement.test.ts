/**
 * Tests for PrerequisitesManager - State Management
 * Tests configuration loading (prerequisite lookup: PrerequisitesManager-decisions-config.test.ts)
 */

import {
    setupMocks,
    setupConfigLoader,
    mockConfig,
    type TestMocks,
} from './PrerequisitesManager.testUtils';
import { PrerequisitesManager } from '@/features/prerequisites/services/PrerequisitesManager';
import { PrerequisitesCacheManager } from '@/features/prerequisites/services/prerequisitesCacheManager';

describe('PrerequisitesManager - State Management', () => {
    let manager: PrerequisitesManager;
    let mocks: TestMocks;

    beforeEach(() => {
        mocks = setupMocks();
        setupConfigLoader();
        manager = new PrerequisitesManager('/mock/extension/path', mocks.logger, mocks.executor, new PrerequisitesCacheManager());
    });

    describe('loadConfig', () => {
        it('should load prerequisites configuration', async () => {
            const config = await manager.loadConfig();

            expect(config).toEqual(mockConfig);
            expect(config.prerequisites).toHaveLength(3);
        });

        it('should handle configuration load errors', async () => {
            const { ConfigurationLoader } = require('@/core/config/ConfigurationLoader');
            ConfigurationLoader.mockImplementation(() => ({
                load: jest.fn().mockRejectedValue(new Error('Config not found')),
            }));

            manager = new PrerequisitesManager('/mock/extension/path', mocks.logger, mocks.executor, new PrerequisitesCacheManager());

            await expect(manager.loadConfig()).rejects.toThrow('Config not found');
        });
    });
});
