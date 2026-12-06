/**
 * `get-datapack-import-target` and the project's own install of its pack: when Demo Builder's
 * engine installed it, whether an update left data types behind, and the name the SC knows it by
 * (the form's "Replaces …"). The install record is a real file in a temp project folder.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { importTargetHandlers } from '@/features/data-installer/handlers/importTargetHandlers';
import {
    nodeRecordFiles,
    writeInstallRecord,
    type InstallRecord,
} from '@/features/data-installer/services/demoBuilderEngine/installRecord';
import { PACK_NAMES_KEY } from '@/features/data-installer/services/packNames';
import type { Project } from '@/types/base';
import type { DatapackId } from '@/types/datapack';
import { makeTargetHarness } from './importTargetHandlers.testUtils';

const PACK: DatapackId = { name: 'luma', version: '1.0.0' };
const STARTED = '2026-11-17T15:00:00.000Z';

describe('get-datapack-import-target — the project\'s install of its pack', () => {
    let projectPath: string;

    beforeEach(() => {
        projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'db-import-target-'));
    });

    afterEach(() => {
        fs.rmSync(projectPath, { recursive: true, force: true });
    });

    async function recordInstall(extra: Partial<InstallRecord> = {}): Promise<void> {
        const record: InstallRecord = {
            format: 1,
            pack: PACK,
            engine: 'demo-builder',
            startedAt: STARTED,
            created: [],
            ...extra,
        };
        await writeInstallRecord(nodeRecordFiles, projectPath, record);
    }

    async function target(): Promise<Record<string, unknown>> {
        const project: Partial<Project> = { name: 'demo', path: projectPath, datapack: PACK };
        const context = makeTargetHarness(project);
        await context.context.globalState.update(PACK_NAMES_KEY, { luma: 'Luma Demo' });
        const result = await importTargetHandlers['get-datapack-import-target'](context);
        return result.data as Record<string, unknown>;
    }

    it('reports when the engine installed the pack, by the name the SC knows it', async () => {
        await recordInstall();

        const data = await target();

        expect(data.installedAt).toBe(STARTED);
        expect(data.heldName).toBe('Luma Demo');
        expect(data).not.toHaveProperty('updateBehind');
    });

    it('says an update left data types on the older version', async () => {
        await recordInstall({ behind: ['products'] });

        expect((await target()).updateBehind).toBe(true);
    });

    // Nothing is held until the engine installed it, so there is nothing for "Replaces …" to name.
    it('names no held pack when the engine never installed it', async () => {
        const data = await target();

        expect(data.datapack).toEqual(PACK);
        expect(data).not.toHaveProperty('installedAt');
        expect(data).not.toHaveProperty('heldName');
    });
});
