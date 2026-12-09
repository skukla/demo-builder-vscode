/**
 * Where a mesh delete runs (AB-97): its own folder, or a new empty one removed afterwards.
 * Never a folder the caller did not choose, which could hold another project's `.aio` file.
 */

import * as fs from 'fs';
import * as os from 'os';
import { inMeshDeleteFolder } from '@/core/shell/meshDeleteCommand';

describe('inMeshDeleteFolder', () => {
    it('runs in the mesh folder it is given', async () => {
        const cwd = await inMeshDeleteFolder('/proj/components/mesh', async (dir) => dir);

        expect(cwd).toBe('/proj/components/mesh');
    });

    it('with no folder, runs in a new empty one and removes it afterwards', async () => {
        let held: string[] = ['<not run>'];

        const cwd = await inMeshDeleteFolder(undefined, async (dir) => {
            held = fs.readdirSync(dir);
            return dir;
        });

        expect(cwd.startsWith(os.tmpdir())).toBe(true);
        expect(held).toStrictEqual([]);
        expect(fs.existsSync(cwd)).toBe(false);
    });

    it('removes the empty folder when the delete throws', async () => {
        let used = '';

        await expect(
            inMeshDeleteFolder(undefined, async (dir) => {
                used = dir;
                throw new Error('refused');
            }),
        ).rejects.toThrow('refused');

        expect(used).not.toBe('');
        expect(fs.existsSync(used)).toBe(false);
    });
});
