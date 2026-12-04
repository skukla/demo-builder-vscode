/**
 * AdobeConsoleWorkspaceOps.deleteWorkspace — an error is not proof the delete failed.
 *
 * On 2026-09-21 deleting a workspace answered `504 Gateway Timeout ("upstream
 * request timeout")` and the workspace was gone a minute later: Adobe finished the
 * delete after its gateway gave up. The agent was told it failed. So after an error
 * the project's workspace list is read, and a workspace no longer in it is reported
 * deleted — with a note saying Adobe answered with an error, because that is also
 * true. A workspace still listed, or a list that cannot be read, stays a failure.
 */

jest.mock('@/core/utils/sleep', () => ({ sleep: jest.fn().mockResolvedValue(undefined) }));

import { sleep } from '@/core/utils/sleep';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { DeletedWorkspaceNames } from '@/features/authentication/services/deletedWorkspaceNames';
import { TARGET, opsWith as buildOps, workspace } from './adobeConsoleWorkspaceOps.testUtils';
import { READ_ONLY_PROJECT_REFUSAL } from '../../../helpers/adobeConsoleRefusals';

const GATEWAY_TIMEOUT = new Error(
    '[CoreConsoleAPISDK:ERROR_DELETE_WORKSPACE] 504 - Gateway Timeout ("upstream request timeout")',
);

const opsWith = (deleteWorkspace: jest.Mock, listWorkspaces: jest.Mock) =>
    buildOps({ deleteWorkspace }, listWorkspaces);

describe('AdobeConsoleWorkspaceOps.deleteWorkspace', () => {
    // The node project does not clear mock calls between tests; the waits are counted.
    beforeEach(() => jest.mocked(sleep).mockClear());

    it('reports a plain success without looking anything up', async () => {
        const list = jest.fn();
        const ops = opsWith(jest.fn().mockResolvedValue({}), list);

        await expect(ops.deleteWorkspace('ws-1', TARGET)).resolves.toEqual({ deleted: true });
        expect(list).not.toHaveBeenCalled();
    });

    it('holds the deleted name back from new workspaces', async () => {
        const deletedNames = new DeletedWorkspaceNames();
        const ops = buildOps({ deleteWorkspace: jest.fn().mockResolvedValue({}) }, jest.fn(), deletedNames);

        await ops.deleteWorkspace('ws-1', { ...TARGET, workspaceName: 'TailspinERP' });

        expect(deletedNames.resting('proj-1')).toEqual(['TailspinERP']);
    });

    it('holds the name when the workspace is gone despite an error', async () => {
        const deletedNames = new DeletedWorkspaceNames();
        const ops = buildOps(
            { deleteWorkspace: jest.fn().mockRejectedValue(GATEWAY_TIMEOUT) },
            jest.fn().mockResolvedValue([]),
            deletedNames,
        );

        await ops.deleteWorkspace('ws-1', { ...TARGET, workspaceName: 'TailspinERP' });

        expect(deletedNames.resting('proj-1')).toEqual(['TailspinERP']);
    });

    it('holds nothing when the delete failed', async () => {
        const deletedNames = new DeletedWorkspaceNames();
        const ops = buildOps(
            { deleteWorkspace: jest.fn().mockRejectedValue(GATEWAY_TIMEOUT) },
            jest.fn().mockResolvedValue([workspace('ws-1')]),
            deletedNames,
        );

        await ops.deleteWorkspace('ws-1', { ...TARGET, workspaceName: 'TailspinERP' });

        expect(deletedNames.resting('proj-1')).toStrictEqual([]);
    });

    it('reports deleted, with a note, when the error came back but the workspace is gone', async () => {
        const list = jest.fn().mockResolvedValue([workspace('ws-stage')]);
        const ops = opsWith(jest.fn().mockRejectedValue(GATEWAY_TIMEOUT), list);

        await expect(ops.deleteWorkspace('ws-1', TARGET)).resolves.toEqual({
            deleted: true,
            note: 'Adobe answered with an error, but the workspace is no longer in the project.',
        });
        expect(list).toHaveBeenCalledWith('org-1', 'proj-1');
    });

    // The second 504 of the day: a look 7s after it still listed the workspace, and
    // it was gone soon after. So it looks again, a few times, before believing it.
    it('keeps looking, and reports deleted when a later look finds it gone', async () => {
        const list = jest
            .fn()
            .mockResolvedValueOnce([workspace('ws-stage'), workspace('ws-1')])
            .mockResolvedValueOnce([workspace('ws-stage'), workspace('ws-1')])
            .mockResolvedValue([workspace('ws-stage')]);
        const ops = opsWith(jest.fn().mockRejectedValue(GATEWAY_TIMEOUT), list);

        await expect(ops.deleteWorkspace('ws-1', TARGET)).resolves.toMatchObject({ deleted: true });
        expect(list).toHaveBeenCalledTimes(3);
        expect(jest.mocked(sleep).mock.calls).toStrictEqual([
            [TIMEOUTS.WORKSPACE_DELETE_RECHECK],
            [TIMEOUTS.WORKSPACE_DELETE_RECHECK],
        ]);
    });

    it('stays a failure when the workspace is still there at the last look', async () => {
        const list = jest.fn().mockResolvedValue([workspace('ws-stage'), workspace('ws-1')]);
        const ops = opsWith(jest.fn().mockRejectedValue(GATEWAY_TIMEOUT), list);

        await expect(ops.deleteWorkspace('ws-1', TARGET)).resolves.toEqual({
            error: GATEWAY_TIMEOUT.message,
        });
        expect(list).toHaveBeenCalledTimes(5);
        // A wait between looks, none after the last.
        expect(sleep).toHaveBeenCalledTimes(4);
    });

    it('stays a failure when the list cannot be read — unknown is not deleted', async () => {
        const list = jest.fn().mockRejectedValue(new Error('503'));
        const ops = opsWith(jest.fn().mockRejectedValue(GATEWAY_TIMEOUT), list);

        await expect(ops.deleteWorkspace('ws-1', TARGET)).resolves.toEqual({
            error: GATEWAY_TIMEOUT.message,
        });
        // One failed read ends the looking; it does not try again.
        expect(list).toHaveBeenCalledTimes(1);
    });

    // AB-18: every workspace delete goes through here — removing an integration, moving
    // one, and the delete_workspace tool — so this is where the refusal gets its words.
    it('says in plain words why Adobe refused a delete in a read-only project', async () => {
        const list = jest.fn().mockResolvedValue([workspace('ws-1')]);
        const ops = opsWith(jest.fn().mockRejectedValue(new Error(READ_ONLY_PROJECT_REFUSAL)), list);

        const result = await ops.deleteWorkspace('ws-1', TARGET);

        const said = expect.stringContaining('not a developer on every product profile');
        expect(result).toEqual({ error: said, said });
        expect(JSON.stringify(result)).toMatch(/read-only for you/);
    });
});
