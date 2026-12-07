/**
 * The Delete window and the API Mesh and integrations (AB-87, owner 2026-12-07): the prepare offers
 * "Remove the API Mesh and Integrations" ticked to start, or says another project keeps them; the
 * run hands the removal to the delete only for a ticked box, and says on the row what was kept or
 * could not be cleaned up. The single delete is faked; its own suite is `projectDeletionService-adobe`.
 */

// The shared wall first: it owns the subject import (webview-test-authoring §3).
import {
    contextWith,
    prepareDeleteBatch,
    runDeleteBatch,
    setting,
    type ProjectsBatchRowStatus,
} from './projectsBatch.testUtils';
import { createMockProject } from '../../../helpers/projectFake';
import { plain } from '@/core/utils/plainText';
import type { AdobeRemovalDoor } from '@/features/projects-dashboard/services/adobeDeploymentRemoval';
import { hasRemovableData } from '@/features/projects-dashboard/services/datapackDataRemoval';
import { runProjectDelete } from '@/features/projects-dashboard/services/projectDeletionService';
import { sharedOnlineOf } from '@/features/eds/services/storefront/sharedRepoProjects';
import type { Project } from '@/types/base';

const mockedDelete = runProjectDelete as jest.MockedFunction<typeof runProjectDelete>;

const deployed = (name: string, workspace = 'ws-1'): Project =>
    createMockProject({
        name,
        path: `/projects/${name}`,
        adobe: { workspace },
        appBuilderComponents: {
            'commerce-mesh': {
                kind: 'mesh',
                status: 'deployed',
                source: { owner: 'acme', repo: 'mesh' },
            },
            'erp-sync': {
                kind: 'integration',
                status: 'deployed',
                name: 'ERP Sync',
                source: { owner: 'acme', repo: 'erp-sync' },
            },
        },
    });

const DOOR: AdobeRemovalDoor = { isSignedIn: jest.fn(), guard: jest.fn(), remove: jest.fn() };

beforeEach(() => {
    jest.clearAllMocks();
    setting('ask');
    (sharedOnlineOf as jest.Mock).mockResolvedValue({ repo: [], site: [] });
    (hasRemovableData as jest.Mock).mockResolvedValue(false);
    mockedDelete.mockResolvedValue({});
});

describe('prepareDeleteBatch and the API Mesh and integrations', () => {
    it('offers them ticked, named, integrations first', async () => {
        const a = deployed('a');

        const rows = await prepareDeleteBatch(contextWith(a), [a.path]);

        expect(rows[0].adobe).toStrictEqual({ name: 'ERP Sync, API Mesh', ticked: true });
    });

    it('says another project keeps them when it uses the same workspace and is not being deleted', async () => {
        const a = deployed('a');
        const other = deployed('other');
        const elsewhere = deployed('elsewhere', 'ws-2');

        const alone = await prepareDeleteBatch(contextWith(a, other, elsewhere), [a.path]);
        const together = await prepareDeleteBatch(contextWith(a, other, elsewhere), [
            a.path,
            other.path,
        ]);

        expect(alone[0].adobe).toStrictEqual({
            name: 'ERP Sync, API Mesh',
            ticked: true,
            keptFor: ['other'],
        });
        expect(together[0].adobe).toStrictEqual({ name: 'ERP Sync, API Mesh', ticked: true });
    });

    it('offers the one in a workspace of its own when another project shares only the main one (AB-23)', async () => {
        const a = deployed('a');
        a.appBuilderComponents!['erp-sync'].workspace = { id: 'ws-erp', name: 'ERPSync' };
        const other = deployed('other');
        delete other.appBuilderComponents!['erp-sync'];

        const rows = await prepareDeleteBatch(contextWith(a, other), [a.path]);

        expect(rows[0].adobe).toStrictEqual({ name: 'ERP Sync', ticked: true });
    });

    it('offers nothing for a project with none, or under localOnly', async () => {
        const plainOne = createMockProject({ name: 'p', path: '/projects/p' });
        const a = deployed('a');

        const none = await prepareDeleteBatch(contextWith(plainOne), [plainOne.path]);
        setting('localOnly');
        const local = await prepareDeleteBatch(contextWith(a), [a.path]);

        expect(none[0]).not.toHaveProperty('adobe');
        expect(local[0]).not.toHaveProperty('adobe');
    });
});

describe('runDeleteBatch and the API Mesh and integrations', () => {
    const answer = (path: string, removeAdobe?: boolean) => ({
        path,
        deleteGitHubRepo: false,
        deleteDaLiveSite: false,
        removeDatapackData: false,
        ...(removeAdobe === undefined ? {} : { removeAdobe }),
    });

    it('hands the removal to the delete only for a ticked box', async () => {
        const a = deployed('a');
        const b = deployed('b');

        await runDeleteBatch(
            contextWith(a, b),
            [answer(a.path, true), answer(b.path)],
            jest.fn(),
            jest.fn(),
            DOOR
        );

        expect(mockedDelete.mock.calls[0][2]).toHaveProperty('adobe', DOOR);
        expect(mockedDelete.mock.calls[1][2]).not.toHaveProperty('adobe');
    });

    it('tells each delete which projects the batch deletes after it, so they do not keep its workspace', async () => {
        const a = deployed('a');
        const b = deployed('b');

        await runDeleteBatch(
            contextWith(a, b),
            [answer(a.path, true), answer(b.path, true)],
            jest.fn(),
            jest.fn(),
            DOOR
        );

        expect(mockedDelete.mock.calls[0][2]).toHaveProperty('goingAfter', [b.path]);
        expect(mockedDelete.mock.calls[1][2]).toHaveProperty('goingAfter', []);
    });

    it('says on the row why they were kept, and what a removal could not clean up', async () => {
        const a = deployed('a');
        const told: ProjectsBatchRowStatus[] = [];
        mockedDelete.mockResolvedValue({
            note: plain('Your changes were saved first.'),
            adobe: {
                removed: ['ERP Sync'],
                left: [],
                kept: plain(
                    'API Mesh and integrations kept: other also uses this Adobe workspace.'
                ),
                warnings: [plain('ERP Sync left one action running.')],
            },
        });

        await runDeleteBatch(
            contextWith(a),
            [answer(a.path, true)],
            (s) => told.push(s),
            jest.fn(),
            DOOR
        );

        expect(told.at(-1)).toStrictEqual({
            path: a.path,
            state: 'done',
            warnings: ['ERP Sync left one action running.'],
            message:
                'Your changes were saved first. API Mesh and integrations kept: other also uses this Adobe workspace.',
        });
    });

    it('fails the row with the stop, keeping the project', async () => {
        const a = deployed('a');
        const told: ProjectsBatchRowStatus[] = [];
        const stopped = plain(
            'Removing the API Mesh and integrations stopped, so the project was kept. Still in Adobe: API Mesh.'
        );
        mockedDelete.mockResolvedValue({
            stopped,
            adobe: { removed: ['ERP Sync'], left: ['API Mesh'], stopped },
        });

        const failed = await runDeleteBatch(
            contextWith(a),
            [answer(a.path, true)],
            (s) => told.push(s),
            jest.fn(),
            DOOR
        );

        expect(failed).toBe(1);
        expect(told.at(-1)).toStrictEqual({ path: a.path, state: 'failed', message: stopped });
    });
});
