/**
 * What a clearing must look at again, since no read would find it. A catalog, group, set or attribute
 * is looked at because the customers or products going use it. Once those are gone, nothing ties it to
 * the websites:
 *
 * - a delete Commerce refused (owner, 2026-11-02: running again picks up what is left);
 * - the datapack a clearing uninstalls first, which takes its products and customers with it (DI-35).
 *   So the plan made after it looks at what the shown list meant to remove (`lookAgainAt`), and the
 *   note says so from before the uninstall begins, for a clearing that stops on the way.
 *
 * The note, beside the project, says which to look at again. It only widens what is LOOKED AT: each
 * still has to pass every rule (`wipeCatalogs.ts`, `wipeAttributes.ts`), and it counts only for the
 * same websites. A note that cannot be read is ignored, so what it named is reported nowhere: the
 * store itself is unchanged.
 *
 * @module features/data-installer/services/demoDataWipe/wipeUnfinished
 */

import * as path from 'path';
import { z } from 'zod';
import type { RecordFiles } from '../demoBuilderEngine/installRecord';
import type { WipePlan } from './wipePlan';
import { parseJSON } from '@/types/typeGuards';

const unfinishedSchema = z.object({
    scopeKey: z.string(),
    groups: z.array(z.number()),
    sets: z.array(z.number()),
    attributes: z.array(z.string()),
});

export type WipeUnfinished = z.infer<typeof unfinishedSchema>;

/** Every group, set and attribute the plan removes, with what an earlier note for the same websites named. */
export function lookAgainAt(plan: Pick<WipePlan, 'scopeKey' | 'groups' | 'attributeSets' | 'attributes'>, earlier?: WipeUnfinished): WipeUnfinished {
    const before = earlier?.scopeKey === plan.scopeKey ? earlier : undefined;
    return {
        scopeKey: plan.scopeKey,
        groups: [...new Set([...plan.groups.map((g) => g.groupId), ...(before?.groups ?? [])])],
        sets: [...new Set([...plan.attributeSets.map((s) => s.id), ...(before?.sets ?? [])])],
        attributes: [...new Set([...plan.attributes.map((a) => a.code), ...(before?.attributes ?? [])])],
    };
}

const notePath = (projectPath: string): string => path.join(projectPath, '.demo-builder', 'wipe-unfinished.json');

/** The note left by the last clearing, if it left one and it can be read. */
export async function readWipeUnfinished(files: RecordFiles, projectPath: string): Promise<WipeUnfinished | undefined> {
    const text = await files.read(notePath(projectPath));
    if (text === undefined) return undefined;
    const parsed = unfinishedSchema.safeParse(parseJSON(text));
    return parsed.success ? parsed.data : undefined;
}

/** Leave the note, or take it away when the clearing finished. */
export async function rememberWipeUnfinished(files: RecordFiles, projectPath: string, unfinished: WipeUnfinished | undefined): Promise<void> {
    if (unfinished) await files.write(notePath(projectPath), `${JSON.stringify(unfinished, null, 2)}\n`);
    else await files.remove(notePath(projectPath));
}
