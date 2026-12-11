/**
 * The dashboard's repairSiteConfiguration (PL-101 slice 7): Apply on Repair the Site Configuration
 * runs the one repair command, through the Site Access handler that already does it, then pushes
 * the dashboard's status so the line and the guide show what the repair settled.
 */

const mockRequestStatus = jest.fn();
jest.mock('@/features/dashboard/handlers/statusHandlers', () => ({
    handleRequestStatus: (...a: unknown[]) => mockRequestStatus(...a),
}));

import * as vscode from 'vscode';
import { setupHandlerMap } from '@/features/dashboard/handlers/setupHandlerMap';
import { siteAccessHandlers } from '@/features/eds/handlers/siteAccessHandlers';
import { createMockHandlerContext } from '../../../helpers/handlerContextTestHelpers';
import { createMockProject } from '../../../helpers/projectFake';

beforeEach(() => {
    jest.clearAllMocks();
    mockRequestStatus.mockResolvedValue({ success: true });
});

it('runs the repair command for the open project, then pushes the status', async () => {
    const context = createMockHandlerContext();
    (context.stateManager.getCurrentProject as jest.Mock).mockResolvedValue(
        createMockProject({ path: '/projects/demo' })
    );
    const order: string[] = [];
    (vscode.commands.executeCommand as jest.Mock).mockImplementation(async () =>
        order.push('repair')
    );
    mockRequestStatus.mockImplementation(async () => order.push('status'));

    const answer = await setupHandlerMap.repairSiteConfiguration(context);

    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
        'demoBuilder.repairSiteConfiguration',
        '/projects/demo'
    );
    expect(mockRequestStatus).toHaveBeenCalledWith(context);
    expect(order).toEqual(['repair', 'status']);
    expect(answer).toEqual({ success: true });
});

it("reuses the Site Access handler's repair rather than a copy of it", async () => {
    const reused = jest.spyOn(siteAccessHandlers, 'repairSiteConfiguration');
    const context = createMockHandlerContext();

    await setupHandlerMap.repairSiteConfiguration(context);

    expect(reused).toHaveBeenCalledWith(context);
});
