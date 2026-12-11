/**
 * The project's Finish Setup steps (PL-101): what a run left for the SC, as the setup guide
 * lists steps (`SetupChecklistItem`), so the guide, its Check and the dashboard need no second
 * implementation. Three kinds today:
 *
 * - **Repair the Site Configuration** — a creation or reset whose site-configuration write did
 *   not land, so product pages cannot load. The fix is the Repair Site Configuration command.
 * - **Republish the Code** — code files a creation or reset left that the live site did not
 *   serve yet, from the project's record (`Project.finishSetup`, `codeStepRecord.ts`). Titled
 *   Republish the Storefront when the settings (config.json) were not republished either.
 *   Demo Builder can do it (Republish), so it is applicable; its Check looks at those files.
 * - **Set the Root Category** — the one Admin step a datapack can leave, from the pack's install
 *   record (`recordedRootStep`), with any Skip or Mark as Done the SC gave it on the project.
 *
 * Pure: the caller reads the install record and hands its step in.
 *
 * @module features/dashboard/services/finishSetup
 */

import { isLeftToDo } from '@/core/ui/components/integrations/setupLeftToDo';
import { rootStepItem } from '@/features/data-installer/services/demoBuilderEngine/packRootCheck';
import { PACK_ROOT_STEP_ID, type PackRootStep } from '@/features/data-installer/services/demoBuilderEngine/packRootStep';
import {
    REPUBLISH_CODE_STEP,
    SITE_CONFIG_STEP,
} from '@/features/eds/services/storefront/finishSetupStepIds';
import type { SetupChecklistItem } from '@/types/appBuilderComponents';
import type { FinishSetupRecord, Project } from '@/types/base';
import type { FinishSetupStatus } from '@/types/webviewPayloads';

/** The repair command's name as the Command Palette shows it. */
const REPAIR_COMMAND = 'Demo Builder: Repair Site Configuration';

/** Why the settings part matters. */
const SETTINGS_WHY =
    "The live site still serves the storefront's previous settings (config.json), so it does not use the latest Commerce connection and options.";

/** Why the code step matters, naming the files in the SC's words. */
function codeWhy(files: readonly string[]): string {
    const which =
        files.length === 1 ? files[0] : `${files.length} code files (${files.join(', ')})`;
    const have = files.length === 1 ? 'has it' : 'has them';
    return `The live site does not serve ${which} as the storefront's repository ${have} yet, so the storefront still runs the old code.`;
}

/** Why the Republish step matters: the code sentence, the settings sentence, or both. */
function republishWhy(files: readonly string[], settings: boolean): string {
    const parts = [
        ...(files.length > 0 ? [codeWhy(files)] : []),
        ...(settings ? [SETTINGS_WHY] : []),
    ];
    return parts.join(' ');
}

/** The saved state and check outcome every Finish Setup step carries from its record. */
function recordState(record: FinishSetupRecord): Pick<
    SetupChecklistItem,
    'state' | 'note' | 'lastCheck' | 'checkState'
> {
    return {
        state: record.state ?? 'open',
        ...(record.note ? { note: record.note } : {}),
        ...(record.lastCheck ? { lastCheck: record.lastCheck } : {}),
        checkState: record.lastCheck ?? 'unchecked',
    };
}

/**
 * Republish the Code, from its record: titled Republish the Storefront when the settings are part
 * of it. Nothing when the record names no file and no settings to check.
 */
function codeStep(record: FinishSetupRecord | undefined): SetupChecklistItem | undefined {
    const files = record?.files ?? [];
    const settings = record?.settings === true;
    if (!record || (files.length === 0 && !settings)) return undefined;
    return {
        id: REPUBLISH_CODE_STEP,
        title: settings ? 'Republish the Storefront' : 'Republish the Code',
        why: republishWhy(files, settings),
        where: 'Project Dashboard > Republish',
        path: ['Project Dashboard', 'Republish'],
        then: 'Check this step once the publish finishes.',
        ...recordState(record),
        checkable: true,
        applicable: true,
    };
}

/** Where the SC repairs the site configuration: Site Access first when the write was refused. */
function siteConfigWhere(refused: boolean): Pick<SetupChecklistItem, 'why' | 'where' | 'path' | 'then'> {
    if (refused) {
        return {
            why: "The storefront's site configuration was refused: your Adobe account holds no admin role on this site's configuration. Get the role in Site Access first.",
            where: `Project Dashboard > Site Access, then Command Palette > ${REPAIR_COMMAND}`,
            path: ['Project Dashboard', 'Site Access'],
            then: `Once you hold the role, run ${REPAIR_COMMAND}, then check this step once the repair finishes.`,
        };
    }
    return {
        why: "The storefront's site configuration was not written, so product pages do not load and DA.live preview may not work.",
        where: `Command Palette > ${REPAIR_COMMAND}`,
        path: ['Command Palette', REPAIR_COMMAND],
        then: 'Check this step once the repair finishes.',
    };
}

/**
 * Repair the Site Configuration, from its record: the run did not write the site config. A
 * refused write is not applicable: Apply would run a repair that waits out the refusal and
 * fails, when what the SC needs first is the admin role (Site Access).
 */
function siteConfigStep(record: FinishSetupRecord | undefined): SetupChecklistItem | undefined {
    if (!record) return undefined;
    const refused = record.refused === true;
    return {
        id: SITE_CONFIG_STEP,
        title: 'Repair the Site Configuration',
        ...siteConfigWhere(refused),
        ...recordState(record),
        checkable: true,
        applicable: !refused,
    };
}

/** The datapack's root step, with the SC's Skip or Mark as Done from the project laid over it. */
function rootStep(step: PackRootStep, record: FinishSetupRecord | undefined): SetupChecklistItem {
    // The guide's rail names a step by its label: the pack's "Root category" read as a noun
    // among actions, so the rail falls back to the step's title here.
    const { label: _label, ...item } = rootStepItem(step);
    return record?.state ? { ...item, state: record.state } : item;
}

/**
 * The steps a run left, in the order the guide shows them: the site configuration first (product
 * pages need it), then the code, then the datapack's. A finished step is kept, shown done, until
 * the next creation or reset replaces the record.
 *
 * @param project - the project, whose `finishSetup` record holds the steps and the SC's states
 * @param packRoot - the step the project's datapack install record holds, if any
 */
export function finishSetupOf(
    project: Project,
    packRoot: PackRootStep | undefined,
): SetupChecklistItem[] {
    const records = project.finishSetup ?? {};
    const siteConfig = siteConfigStep(records[SITE_CONFIG_STEP]);
    const code = codeStep(records[REPUBLISH_CODE_STEP]);
    return [
        ...(siteConfig ? [siteConfig] : []),
        ...(code ? [code] : []),
        ...(packRoot ? [rootStep(packRoot, records[PACK_ROOT_STEP_ID])] : []),
    ];
}

/** Whether one of the steps, by id, is still to do. */
function due(items: SetupChecklistItem[], id: string): boolean {
    return items.some((item) => item.id === id && isLeftToDo(item));
}

/**
 * The steps as the dashboard shows them: the list, how many remain, and which tile's fix is due
 * (Republish for the code, Manage Commerce for the root category).
 *
 * @param items - the steps, from {@link finishSetupOf}
 * @returns undefined when no run left a step
 */
export function finishSetupStatus(items: SetupChecklistItem[]): FinishSetupStatus | undefined {
    if (items.length === 0) return undefined;
    return {
        items,
        remaining: items.filter(isLeftToDo).length,
        ...(due(items, REPUBLISH_CODE_STEP) ? { republishDue: true as const } : {}),
        ...(due(items, PACK_ROOT_STEP_ID) ? { adminDue: true as const } : {}),
    };
}
