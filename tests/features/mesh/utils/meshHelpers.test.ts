/**
 * Mesh Helpers Tests
 *
 * Tests for utility functions that support mesh deployment operations.
 */

import {
    getMeshStatusCategory,
    extractAndParseJSON,
} from '@/features/mesh/utils/meshHelpers';

describe('meshHelpers', () => {
    describe('getMeshStatusCategory', () => {
        it('should return deployed for ACTIVE status', () => {
            const result = getMeshStatusCategory('ACTIVE');
            expect(result).toBe('deployed');
        });

        it('should return deployed for DEPLOYED status', () => {
            const result = getMeshStatusCategory('DEPLOYED');
            expect(result).toBe('deployed');
        });

        it('should return error for FAILED status', () => {
            const result = getMeshStatusCategory('FAILED');
            expect(result).toBe('error');
        });

        it('should return error for ERROR status', () => {
            const result = getMeshStatusCategory('ERROR');
            expect(result).toBe('error');
        });

        it('should return pending for DEPLOYING status', () => {
            const result = getMeshStatusCategory('DEPLOYING');
            expect(result).toBe('pending');
        });

        it('should return pending for UNKNOWN status', () => {
            const result = getMeshStatusCategory('UNKNOWN');
            expect(result).toBe('pending');
        });

        it('should return pending for empty string', () => {
            const result = getMeshStatusCategory('');
            expect(result).toBe('pending');
        });

        it('should handle case insensitivity', () => {
            expect(getMeshStatusCategory('active')).toBe('deployed');
            expect(getMeshStatusCategory('Active')).toBe('deployed');
            expect(getMeshStatusCategory('failed')).toBe('error');
            expect(getMeshStatusCategory('deploying')).toBe('pending');
        });
    });

    describe('extractAndParseJSON', () => {
        it('should extract and parse JSON object from stdout', () => {
            const stdout = 'Some prefix text\n{"meshId": "123", "status": "deployed"}\nSome suffix';
            const result = extractAndParseJSON<{ meshId: string; status: string }>(stdout);
            expect(result).toEqual({ meshId: '123', status: 'deployed' });
        });

        it('should extract and parse JSON array from stdout', () => {
            const stdout = 'Prefix [{"id": 1}, {"id": 2}] suffix';
            const result = extractAndParseJSON<Array<{ id: number }>>(stdout);
            expect(result).toEqual([{ id: 1 }, { id: 2 }]);
        });

        it('should return null when no JSON found', () => {
            const stdout = 'No JSON content here at all';
            const result = extractAndParseJSON(stdout);
            expect(result).toBeNull();
        });

        it('should return null for malformed JSON', () => {
            const stdout = '{"broken: json}';
            const result = extractAndParseJSON(stdout);
            expect(result).toBeNull();
        });

        it('should extract first JSON when multiple present', () => {
            const stdout = '{"first": true} {"second": true}';
            const result = extractAndParseJSON<{ first?: boolean; second?: boolean }>(stdout);
            expect(result).toEqual({ first: true });
        });

        it('should return null for empty string', () => {
            const result = extractAndParseJSON('');
            expect(result).toBeNull();
        });
    });
});
