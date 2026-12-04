/**
 * The file-based project tools take a project by its folder name or its title (AI-86): an SC says
 * the title, and an agent that passed it was told there was no such project.
 *
 * Real files, and the tools as they are registered: the lookup sits in the registration, in front
 * of the handlers.
 */

import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { registerProjectTools } from '@/mcp-server';

type Handler = (args: Record<string, unknown>) => Promise<{ content: Array<{ text: string }> }>;

describe('the project tools, by name or title', () => {
    let root: string;
    const tools = new Map<string, Handler>();

    async function project(folder: string, manifest: Record<string, unknown>): Promise<void> {
        await fs.mkdir(path.join(root, folder));
        await fs.writeFile(
            path.join(root, folder, '.demo-builder.json'),
            JSON.stringify({ name: folder, ...manifest })
        );
    }

    const call = async (tool: string, args: Record<string, unknown>): Promise<string> =>
        (await tools.get(tool)!(args)).content[0].text;

    beforeEach(async () => {
        root = await fs.mkdtemp(path.join(os.tmpdir(), 'project-folder-'));
        tools.clear();
        registerProjectTools(
            {
                registerTool: (name: string, _def: unknown, handler: never) =>
                    void tools.set(name, handler),
            },
            root
        );
        await project('bodea-b2b-demo', { title: 'Bodea B2B Demo', selectedStack: 'eds-accs' });
        await project('old-demo', {});
    });

    afterEach(() => fs.rm(root, { recursive: true, force: true }));

    it.each(['bodea-b2b-demo', 'Bodea B2B Demo', 'bodea b2b demo'])(
        'get_project reads %s',
        async (projectName) => {
            expect(JSON.parse(await call('get_project', { projectName }))).toMatchObject({
                selectedStack: 'eds-accs',
            });
        }
    );

    it('a write goes to the same project', async () => {
        const content = JSON.stringify({
            name: 'bodea-b2b-demo',
            title: 'Bodea B2B Demo',
            selectedStack: 'eds-paas',
        });

        await call('update_project_config', {
            projectName: 'Bodea B2B Demo',
            configRelPath: '.demo-builder.json',
            content,
        });

        const raw = await fs.readFile(
            path.join(root, 'bodea-b2b-demo', '.demo-builder.json'),
            'utf8'
        );
        expect(JSON.parse(raw).selectedStack).toBe('eds-paas');
    });

    it('refuses a title two projects have, and a name nothing has', async () => {
        await project('bodea-2', { title: 'Bodea B2B Demo' });

        await expect(call('get_project', { projectName: 'Bodea B2B Demo' })).rejects.toThrow(
            /bodea-2, bodea-b2b-demo/
        );
        await expect(call('get_project', { projectName: '../old-demo' })).rejects.toThrow(
            /no project named/
        );
    });

    it('list_projects names both, where there are both', async () => {
        const listed = JSON.parse(await call('list_projects', {}));

        expect(listed).toEqual([
            {
                name: 'bodea-b2b-demo',
                title: 'Bodea B2B Demo',
                path: path.join(root, 'bodea-b2b-demo'),
            },
            { name: 'old-demo', path: path.join(root, 'old-demo') },
        ]);
    });
});
