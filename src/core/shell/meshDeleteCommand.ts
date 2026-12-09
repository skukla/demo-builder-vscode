/**
 * The mesh-delete primitive — ONE spelling for a destructive command, and ONE place it runs.
 *
 * Three different actions legitimately delete a mesh (the dashboard's
 * explicit delete, project-creation's cancel rollback, and component
 * removal's teardown), each with its own org targeting — that stays with the
 * callers. What must NOT vary is the command itself: before this constant
 * existed the three sites spelled it two ways (`api-mesh delete` /
 * `api-mesh:delete`) with independently chosen flags, which is exactly how a
 * destructive invocation drifts. Found by the 2026-08-22 spine sweep;
 * `tests/templates/spine-chokepoints.test.ts` pins the literal to this file.
 *
 * Nor may the folder it runs in vary. The org context (`orgContextEnv.ts`) names the
 * workspace, but the aio CLI can also read an `.aio` file in the folder it runs in, so a
 * delete run from whatever folder the extension happens to be in could act on another
 * project's workspace. Each caller runs it through {@link inMeshDeleteFolder}: the mesh's own
 * folder when it has one on disk, else a new empty one (AB-97).
 *
 * `--autoConfirmAction` is deliberate at every site: all three flows run
 * after their own confirmation (or as cleanup of something this session
 * created), so the CLI prompt would only hang a non-interactive execution.
 *
 * It also holds {@link saysNoMeshFound}, the one reading of the CLI's "no mesh here" answer,
 * which the deploy (`update`) and the status check (`get`) use as well as the delete.
 *
 * @module core/shell/meshDeleteCommand
 */

import { promises as fsPromises } from 'fs';
import * as os from 'os';
import * as path from 'path';

export const MESH_DELETE_COMMAND = 'aio api-mesh:delete --autoConfirmAction';

/**
 * Whether an `aio api-mesh` answer says the workspace holds no mesh. The CLI's words, read from
 * aio-cli-plugin-api-mesh 5.7.3: `delete` exits with "Unable to delete mesh. No mesh found for
 * Org(…)", `update` with "Unable to update. No mesh found for Org(…)", `get` with "No mesh found".
 *
 * @param output - the command's stdout and stderr, together
 * @returns true when the answer is "no mesh here"
 */
export function saysNoMeshFound(output: string): boolean {
    return /no mesh found/i.test(output);
}

/**
 * Run a mesh delete from a folder that can hold nothing but the mesh's own: the given
 * folder, or a new empty one that is removed afterwards.
 *
 * @param folder - the mesh's own folder, when it is on disk
 * @param run - the delete, given the folder to run in
 * @returns what the delete answered
 */
export async function inMeshDeleteFolder<T>(folder: string | undefined, run: (cwd: string) => Promise<T>): Promise<T> {
    if (folder) return run(folder);
    const empty = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'demo-builder-mesh-delete-'));
    try {
        return await run(empty);
    } finally {
        // An empty folder left in the temp directory is harmless; a delete reported as failed
        // because its tidy-up failed is not.
        await fsPromises.rm(empty, { recursive: true, force: true }).catch(() => undefined);
    }
}
