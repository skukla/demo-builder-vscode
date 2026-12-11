/**
 * The Finish Setup steps a creation or reset leaves on the project (PL-101): Republish the Code
 * (code files the live site did not serve yet, and settings it did not publish) and Repair the
 * Site Configuration (the site config was not written), saved on the project so the SC can find
 * them again after the end screen is gone, and each step's Check can look at the same things.
 *
 * A run that builds the storefront REPLACES the whole record (owner, 2026-11-17): a clean run
 * leaves no stale step, and a finished step is kept, shown done, only until the next run.
 *
 * @module features/eds/services/storefront/codeStepRecord
 */

import { TEMPLATE_PROBES } from './codeServed';
import { REPUBLISH_CODE_STEP, SITE_CONFIG_STEP } from './finishSetupStepIds';
import type { FinishSetupRecord, Project } from '@/types/base';
import type { SiteConfigNotWritten } from '@/types/webviewPayloads';

/** What a storefront-building run (creation or reset) left for the SC to finish. */
export interface RunLeftovers {
    /** The repository paths the live site did not serve as committed. */
    codeNotServed?: readonly string[];
    /** The run could not publish the code at all. */
    codeNotPublished?: boolean;
    /** The site configuration was not written; `refused` when the write got a 403. */
    siteConfigNotWritten?: SiteConfigNotWritten;
    /** The storefront's settings (config.json) were not published. */
    settingsNotPublished?: boolean;
}

/** Republish the Code's record from what the run left, or undefined when nothing is left. */
function republishRecord(left: RunLeftovers): FinishSetupRecord | undefined {
    const named = left.codeNotServed?.length ? left.codeNotServed : undefined;
    const files = named ?? (left.codeNotPublished ? TEMPLATE_PROBES : undefined);
    if (!files && !left.settingsNotPublished) return undefined;
    return {
        ...(files ? { files: [...files] } : {}),
        ...(left.settingsNotPublished ? { settings: true as const } : {}),
    };
}

/** Repair the Site Configuration's record from what the run left, or undefined when it wrote it. */
function siteConfigRecord(left: RunLeftovers): FinishSetupRecord | undefined {
    if (!left.siteConfigNotWritten) return undefined;
    return left.siteConfigNotWritten.refused ? { refused: true } : {};
}

/**
 * Replace the project's Finish Setup record with what this run left: Repair the Site
 * Configuration when the site config was not written, Republish the Code with the files the site
 * did not serve and whether the settings were not published, or no record at all when the run
 * left nothing. A run whose code could not be published at all, with no file named (the
 * served-code check could not run), still leaves the step, checking the template's own files that
 * every page loads.
 *
 * @param project - mutated; the caller saves it
 * @param left - what the run left
 */
export function replaceFinishSetup(project: Project, left: RunLeftovers): void {
    const republish = republishRecord(left);
    const siteConfig = siteConfigRecord(left);
    const records: Record<string, FinishSetupRecord> = {
        ...(siteConfig ? { [SITE_CONFIG_STEP]: siteConfig } : {}),
        ...(republish ? { [REPUBLISH_CODE_STEP]: republish } : {}),
    };
    setRecords(project, records);
}

/** Save `records` as the project's Finish Setup record, or remove it when there are none. */
function setRecords(project: Project, records: Record<string, FinishSetupRecord>): void {
    if (Object.keys(records).length > 0) {
        project.finishSetup = records;
    } else {
        delete project.finishSetup;
    }
}

/**
 * The settings (config.json) were not republished: Republish the Code gains its settings part,
 * open again, keeping any code files it names. Its old check result is dropped, since it spoke of
 * a step that did not include the settings.
 *
 * @param project - mutated; the caller saves it
 */
export function leaveSettingsStep(project: Project): void {
    const files = project.finishSetup?.[REPUBLISH_CODE_STEP]?.files;
    project.finishSetup = {
        ...project.finishSetup,
        [REPUBLISH_CODE_STEP]: { ...(files?.length ? { files } : {}), settings: true },
    };
}

/**
 * The settings were republished: Republish the Code loses its settings part. The code files stay
 * for the code check to settle; a step with nothing left is removed. The last check's note and
 * time go too: they may describe the settings, and the step is now a different one.
 *
 * @param project - mutated; the caller saves it
 */
export function clearSettingsStep(project: Project): void {
    const record = project.finishSetup?.[REPUBLISH_CODE_STEP];
    if (!record?.settings) return;
    const { settings: _published, note: _note, lastCheck: _lastCheck, ...kept } = record;
    const { [REPUBLISH_CODE_STEP]: _old, ...rest } = project.finishSetup ?? {};
    setRecords(project, kept.files?.length ? { ...rest, [REPUBLISH_CODE_STEP]: kept } : rest);
}
