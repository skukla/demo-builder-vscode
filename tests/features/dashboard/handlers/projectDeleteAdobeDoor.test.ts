/**
 * The Adobe door a project delete removes through (AB-87): every removal is the Integrations
 * screen's own Remove, told the project is going, and told whether the delete took the storefront
 * down, so a storefront that stays is republished as Remove does (owner, 2026-12-07).
 */

const mockRemoveWithCleanup = jest.fn();
jest.mock('@/features/dashboard/handlers/appBuilderComponentRemove', () => ({
    removeWithCleanup: (...a: unknown[]) => mockRemoveWithCleanup(...a),
}));
jest.mock('@/features/dashboard/handlers/appBuilderComponentGuards', () => ({
    runGuards: jest.fn(),
}));

import { projectDeleteAdobeDoor } from '@/features/dashboard/handlers/projectDeleteAdobeDoor';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';

const context = createMockHandlerContext();

beforeEach(() => {
    jest.clearAllMocks();
    mockRemoveWithCleanup.mockResolvedValue({ success: true });
});

describe('projectDeleteAdobeDoor', () => {
    it.each([true, false])('removes as Remove does, the project going, storefrontGoing %s', async (storefrontGoing) => {
        const project = createMockProject({ name: 'acme-demo' });
        const report = jest.fn();

        await projectDeleteAdobeDoor(context).remove(project, 'commerce-mesh', report, { storefrontGoing });

        expect(mockRemoveWithCleanup).toHaveBeenCalledWith(context, project, 'commerce-mesh', report, {
            projectGoing: true,
            storefrontGoing,
        });
    });
});
