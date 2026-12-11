/**
 * The Checks of the project's Finish Setup steps (PL-101). Reads only: a Check never publishes
 * and never writes.
 *
 * - **Republish the Code**: whether the live site serves the files the run left as the repository
 *   has them now (`codeServedNow`), and, when the settings are part of the step, whether it serves
 *   the settings (config.json) the project renders now. Shared by the Finish Setup guide's Check
 *   and by Republish, which checks the step once its publish finishes so the step turns done.
 * - **Repair the Site Configuration**: whether the site configuration reads back, with the overlay
 *   the storefront needs, by the same rule the repair's own read-back uses (`siteConfigReadsBack`).
 *
 * The record after the check follows the setup guide's rule (`setupStepRecords.ts`): a pass marks
 * the step done, a fail opens it, a check that could not tell leaves the state as it was.
 *
 * @module features/dashboard/services/finishSetupChecks
 */

import { isDeepStrictEqual } from 'util';
import { outcomeOf, stateAfterCheck } from './setupStepRecords';
import { generateProjectConfigJson } from '@/features/eds/services/configGenerator';
import type { ConfigurationService } from '@/features/eds/services/configService/configurationService';
import { siteConfigReadsBack } from '@/features/eds/services/configService/repairSiteConfigHeadless';
import { codeServedNow } from '@/features/eds/services/storefront/codeServed';
import {
    REPUBLISH_CODE_STEP,
    SITE_CONFIG_STEP,
} from '@/features/eds/services/storefront/finishSetupStepIds';
import { extractRepublishParams } from '@/features/eds/services/storefront/storefrontRepublishService';
import type { FinishSetupRecord, Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import { getEdsGithubRepo } from '@/types/typeGuards';

/** The repository reads the code check needs, handed in by the handler (ADR-015). */
export type CodeStepReads = Parameters<typeof codeServedNow>[0];

/** The reads the settings check needs, handed in by the caller (ADR-015). */
export interface SettingsReads {
    /** The live site's config.json, parsed; undefined when it cannot be read. */
    servedConfig: (owner: string, repo: string) => Promise<unknown>;
    /** For the generator's lines. */
    logger: Logger;
}

/** The reads the site-config check needs, handed in by the handler (ADR-015). */
export interface SiteConfigReads {
    configurationService: Pick<ConfigurationService, 'readSiteOverlayUrl'>;
    /** The overlay the storefront needs, by DA.live org and site; absent when BYOM is off. */
    resolveOverlayUrl: (daLiveOrg: string, daLiveSite: string) => string | undefined;
}

/** What a check found: done, not done, or it could not tell; and why, in the SC's words. */
interface StepCheck {
    done?: boolean;
    note: string;
}

const NO_REPOSITORY: StepCheck = { note: 'This project has no storefront repository to check.' };

/** The project's storefront repository, or undefined when it has none. */
function siteOf(project: Project): { owner: string; repo: string } | undefined {
    const [owner, repo] = (getEdsGithubRepo(project) ?? '').split('/');
    return owner && repo ? { owner, repo } : undefined;
}

/** Why a read failed, in the SC's words. */
function couldNotCheck(error: unknown): StepCheck {
    const why = error instanceof Error ? error.message : String(error);
    return { note: `Demo Builder could not check the live site: ${why}` };
}

/** The check against the live site, as a conclusion and a sentence. Never throws. */
async function checkFiles(
    project: Project,
    files: readonly string[],
    reads: CodeStepReads,
): Promise<StepCheck> {
    const site = siteOf(project);
    if (!site) return NO_REPOSITORY;
    try {
        const missing = await codeServedNow(reads, site, files);
        if (missing.length === 0)
            return { done: true, note: 'The live site serves the code as the repository has it.' };
        return {
            done: false,
            note: `The live site still does not serve ${missing.join(', ')} as the repository has it.`,
        };
    } catch (error) {
        return couldNotCheck(error);
    }
}

/** The `public.default` block of a config.json, or undefined when it has none. */
function defaultsOf(json: unknown): Record<string, unknown> | undefined {
    const defaults = (json as { public?: { default?: unknown } } | null)?.public?.default;
    return defaults && typeof defaults === 'object'
        ? (defaults as Record<string, unknown>)
        : undefined;
}

/**
 * Whether the served settings hold every setting the project renders now. A field the served
 * file has and the render does not is not a difference: whether AEM adds fields of its own to a
 * served config.json was never measured, and an addition cannot make the site use old settings.
 */
function servesRendered(rendered: Record<string, unknown>, served: Record<string, unknown>): boolean {
    return Object.entries(rendered).every(([key, value]) => isDeepStrictEqual(served[key], value));
}

/** The settings part: does the live site serve the config.json the project renders now? */
async function checkSettings(project: Project, reads: SettingsReads | undefined): Promise<StepCheck> {
    if (!reads) return { note: 'Demo Builder did not check the live settings this time.' };
    const site = siteOf(project);
    if (!site) return NO_REPOSITORY;
    const rendered = generateProjectConfigJson(project, reads.logger);
    if (!rendered.success || !rendered.content) {
        return { done: false, note: `The storefront's settings could not be built: ${rendered.error ?? 'no content'}` };
    }
    try {
        const served = await reads.servedConfig(site.owner, site.repo);
        if (served === undefined) return { note: "Demo Builder could not read the live site's config.json." };
        const wanted = defaultsOf(JSON.parse(rendered.content));
        const live = defaultsOf(served);
        if (wanted && live && servesRendered(wanted, live))
            return { done: true, note: 'The live site serves the latest settings.' };
        return { done: false, note: 'The live site still serves the previous settings (config.json).' };
    } catch (error) {
        return couldNotCheck(error);
    }
}

/** Both parts together: done only when every part that applies passed; open when one failed. */
function combined(parts: StepCheck[]): StepCheck {
    const note = parts.map((part) => part.note).join(' ');
    if (parts.some((part) => part.done === false)) return { done: false, note };
    if (parts.every((part) => part.done === true)) return { done: true, note };
    return { note };
}

/** The project with one step's record as the check leaves it. */
function withCheck(project: Project, stepId: string, record: FinishSetupRecord, found: StepCheck): Project {
    const { state: previous, ...kept } = record;
    const state = stateAfterCheck(previous, found.done);
    const checked: FinishSetupRecord = {
        ...kept,
        ...(state ? { state } : {}),
        note: found.note,
        lastCheck: outcomeOf(found.done),
        checkedAt: new Date().toISOString(),
    };
    return { ...project, finishSetup: { ...project.finishSetup, [stepId]: checked } };
}

/**
 * Check the project's Republish the Code step (its files, and its settings when the record names
 * them) and answer the project with the step's record as the check leaves it. The caller saves it.
 *
 * @param reads - the repository reads, for the files
 * @param settingsReads - the live config.json read, for the settings; absent: the settings part
 *   could not be told, so a settings step is left as it was
 * @returns the project with the checked record, or undefined when the project has no such step
 */
export async function checkCodeStep(
    project: Project,
    reads: CodeStepReads,
    settingsReads?: SettingsReads,
): Promise<Project | undefined> {
    const record = project.finishSetup?.[REPUBLISH_CODE_STEP];
    const files = record?.files ?? [];
    if (!record || (files.length === 0 && !record.settings)) return undefined;
    const parts = [
        ...(files.length > 0 ? [await checkFiles(project, files, reads)] : []),
        ...(record.settings ? [await checkSettings(project, settingsReads)] : []),
    ];
    return withCheck(project, REPUBLISH_CODE_STEP, record, combined(parts));
}

/** Does the site configuration read back with the overlay the storefront needs? Never throws. */
async function checkSiteConfig(project: Project, reads: SiteConfigReads): Promise<StepCheck> {
    // Not siteOf: this check also needs the DA.live org and site, which the overlay is built from.
    const site = extractRepublishParams(project);
    if (!site.success) return { note: `Demo Builder could not check the site configuration: ${site.error}` };
    const expected = reads.resolveOverlayUrl(site.daLiveOrg, site.daLiveSite);
    const readBack = await reads.configurationService.readSiteOverlayUrl(site.repoOwner, site.repoName);
    // Unreadable covers a missing DA.live sign-in, a refused read and a site with no configuration.
    if (!readBack.readable) return { note: 'Demo Builder could not read the site configuration.' };
    if (siteConfigReadsBack(readBack, expected))
        return { done: true, note: 'The site configuration is in place.' };
    return { done: false, note: 'The site configuration has no overlay, so product pages do not load.' };
}

/**
 * Check the project's Repair the Site Configuration step and answer the project with the step's
 * record as the check leaves it. The caller saves it.
 *
 * @returns the project with the checked record, or undefined when the project has no such step
 */
export async function checkSiteConfigStep(
    project: Project,
    reads: SiteConfigReads,
): Promise<Project | undefined> {
    const record = project.finishSetup?.[SITE_CONFIG_STEP];
    if (!record) return undefined;
    return withCheck(project, SITE_CONFIG_STEP, record, await checkSiteConfig(project, reads));
}

/**
 * The project's Repair the Site Configuration step after a repair wrote the site configuration
 * (PL-101): its read-back is the step's check, so a verified repair marks it done and one that
 * did not read back opens it. The caller saves it.
 *
 * @param verified - the repair's read-back (`siteConfigReadsBack`)
 * @returns the project with the settled record, or undefined when the project has no such step
 */
export function siteConfigStepAfterRepair(project: Project, verified: boolean): Project | undefined {
    const record = project.finishSetup?.[SITE_CONFIG_STEP];
    if (!record) return undefined;
    const found: StepCheck = verified
        ? { done: true, note: 'The repair wrote the site configuration, and it reads back.' }
        : {
              done: false,
              note: 'The repair wrote the site configuration, but it did not read back with its overlay.',
          };
    return withCheck(project, SITE_CONFIG_STEP, record, found);
}
