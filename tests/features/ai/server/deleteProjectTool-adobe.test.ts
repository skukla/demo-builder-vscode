/**
 * delete_project's `removeAdobe` (AB-87): the agent's "Remove the API Mesh and Integrations". On
 * unless the call says false, as the button's box starts ticked; the removal is the button's door
 * (`projectDeleteAdobeDoor`), faked here and asserted by what it is handed. With nobody to ask, a
 * missing Adobe sign-in deletes nothing; a removal that stops keeps the project and says what is left.
 */

/** The door the tool hands the delete; each removal takes the record out, as the real one does. */
const mockIsSignedIn = jest.fn();
const mockGuard = jest.fn();
const mockRemove = jest.fn();
jest.mock('@/features/dashboard/handlers/projectDeleteAdobeDoor', () => ({
    projectDeleteAdobeDoor: () => ({
        isSignedIn: () => mockIsSignedIn(),
        guard: (...a: unknown[]) => mockGuard(...a),
        remove: (...a: unknown[]) => mockRemove(...a),
    }),
}));

// The shared wall first: it owns the subject import (webview-test-authoring §3).
import {
    cleanupBehavior,
    ctxFactory,
    fakeServer,
    getAllProjects,
    loadProjectFromPath,
    mockRunProjectDelete,
    registerDeleteProjectTool,
    useRealDelete,
} from './deleteProjectTool.testUtils';
import { plain } from '@/core/utils/plainText';
import { ADOBE_NOT_SIGNED_IN } from '@/features/projects-dashboard/services/deleteSignInRefusals';
import { deleteProjectFiles } from '@/features/projects-dashboard/services/projectFilesDeletion';
import type { Project } from '@/types/base';
import { createMockProject } from '../../../helpers/projectFake';

const mockedFiles = deleteProjectFiles as jest.MockedFunction<typeof deleteProjectFiles>;
const CONFIRMED = { name: 'acme-demo', confirm: true, confirmName: 'acme-demo' };

function deployed(): Project {
    return createMockProject({
        name: 'acme-demo',
        path: '/p/acme-demo',
        adobe: { workspace: 'ws-1' },
        appBuilderComponents: {
            'commerce-mesh': { kind: 'mesh', status: 'deployed', source: { owner: 'acme', repo: 'mesh' } },
        },
    });
}

function call(args: Record<string, unknown> = {}) {
    const server = fakeServer();
    registerDeleteProjectTool(server, ctxFactory);
    return server.call({ ...CONFIRMED, ...args });
}

beforeEach(() => {
    jest.clearAllMocks();
    cleanupBehavior('ask');
    getAllProjects.mockResolvedValue([{ name: 'acme-demo', path: '/p/acme-demo' }]);
    loadProjectFromPath.mockImplementation(async () => deployed());
    mockedFiles.mockResolvedValue(undefined);
    mockIsSignedIn.mockResolvedValue(true);
    mockGuard.mockResolvedValue(undefined);
    mockRemove.mockImplementation(async (project: Project, id: string) => {
        delete project.appBuilderComponents?.[id];
        return { success: true };
    });
    useRealDelete();
});

describe('delete_project and the API Mesh and integrations', () => {
    it('removes them on a plain call, and says what it removed', async () => {
        const res = await call();

        expect(mockRunProjectDelete.mock.calls[0][2]).toHaveProperty('adobe');
        expect(mockRemove).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'acme-demo' }),
            'commerce-mesh',
            expect.any(Function),
            // No Edge Delivery storefront: a frontend in the project's folder goes with the files.
            { storefrontGoing: true }
        );
        expect(res).toMatchObject({ deleted: true, adobe: { removed: ['API Mesh'], left: [] } });
    });

    it("hands the agent the removal's note that the storefront will not work without the mesh", async () => {
        const note = plain("This demo needs the API Mesh. Without it, the storefront won't work.");
        mockRemove.mockImplementation(async (project: Project, id: string) => {
            delete project.appBuilderComponents?.[id];
            return { success: true, warnings: [note] };
        });

        const res = await call();

        expect(res).toMatchObject({ deleted: true, adobe: { removed: ['API Mesh'], warnings: [note] } });
    });

    it('keeps them with removeAdobe:false, handing the delete no removal', async () => {
        const res = await call({ removeAdobe: false });

        expect(mockRunProjectDelete.mock.calls[0][2]).not.toHaveProperty('adobe');
        expect(mockRemove).not.toHaveBeenCalled();
        expect(res).toMatchObject({ deleted: true });
        expect(res).not.toHaveProperty('adobe');
    });

    it('deletes nothing when Adobe is not signed in, and says how to go on', async () => {
        mockIsSignedIn.mockResolvedValue(false);

        const res = await call();

        expect(mockedFiles).not.toHaveBeenCalled();
        expect(mockGuard).not.toHaveBeenCalled();
        expect(res).toMatchObject({
            deleted: false,
            error: ADOBE_NOT_SIGNED_IN,
            adobe: { removed: [], left: ['API Mesh'] },
        });
    });

    it('keeps the project and names what is left when a removal stops', async () => {
        mockRemove.mockResolvedValue({
            success: false,
            error: plain('The mesh could not be deleted.'),
        });

        const res = await call();

        expect(mockedFiles).not.toHaveBeenCalled();
        expect(res).toMatchObject({ deleted: false, adobe: { removed: [], left: ['API Mesh'] } });
        expect(res.error).toContain('Still in Adobe: API Mesh.');
    });
});
