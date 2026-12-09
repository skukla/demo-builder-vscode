/**
 * ProjectDeletionService
 *
 * The delete itself, once answered: the datapack's data in Commerce when the SC ticked
 * Uninstall Datapack (`datapackDataRemoval.ts`, walk F96), then what the SC chose online
 * (the GitHub repository, the DA.live site, the CDN unpublish, `edsExternalCleanup.ts`),
 * then the API Mesh and integrations in Adobe when the SC ticked them (`adobeDeploymentRemoval.ts`,
 * AB-87), then the local project with its retry (`projectFilesDeletion.ts`). The question is asked
 * by the batch window before anything runs (`projectsBatch.ts`). The agent's `delete_project`
 * runs the same delete with `cleanupOptions.nobodyToAsk`, so a sign-in it would ask for is
 * refused instead (PL-104 fix 6).
 */

import {
    adobeDeploymentsOf,
    adobeRefusalBeforeDelete,
    laterOnWorkspace,
    otherProjectsOnWorkspace,
    removeAdobeDeployments,
    type KeptForLater,
    type SharedDeployments,
    type AdobeRemoval,
    type AdobeRemovalDoor,
} from './adobeDeploymentRemoval';
import { type DataAnswers, removeDataBeforeDelete } from './datapackDataRemoval';
import {
    edsCleanupSteps,
    performEdsCleanup,
    type CleanupOptions,
    type DeletionServices,
    type EdsCleanupOutcome,
} from './edsExternalCleanup';
import { deleteProjectFiles } from './projectFilesDeletion';
import { numberedSteps } from '@/core/utils/numberedSteps';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import type { ReportStage } from '@/core/vscode/withOperationProgress';
import { extractEdsMetadata, type CleanupResultItem } from '@/features/eds/services/resourceCleanupHelpers';
import { adobeKeptSentence } from '@/features/projects-dashboard/deleteWords';
import type { Project } from '@/types/base';
import type { HandlerContext } from '@/types/handlers';

/**
 * What a delete runs with once it has been answered: how a pack with changes is answered when its data
 * goes (given up front by the batch's save question, `GivenSaveAs`), and what keeps part of it in the store.
 */
export interface AnsweredDelete extends DataAnswers {
    cleanupOptions: CleanupOptions;
    /** Where each cleanup step's result is added. */
    cleanupResults: CleanupResultItem[];
    services?: DeletionServices;
    /**
     * Remove the API Mesh and integrations from Adobe, through this (AB-87): given only when the SC
     * ticked "Remove the API Mesh and Integrations", or the agent asked. Absent, they stay.
     */
    adobe?: AdobeRemovalDoor;
    /**
     * The projects a batch deletes after this one. On the same workspace they do not keep it all, as
     * the window that offered the box did not count them: this delete removes what only it has, and
     * leaves what they record too for them to remove, so one that stops still records something real.
     */
    goingAfter?: readonly string[];
}

/**
 * What the delete did: why it stopped, the datapack removal's note, whether the datapack had nothing
 * installed to remove, the storefront teardown's and site code's results, and what it did in Adobe.
 */
export interface ProjectDeleteRun extends EdsCleanupOutcome {
    /** Where the changes went first, and what the uninstall took out of a shared catalog (DI-25). */
    note?: PlainText;
    /** Removing the datapack's data found nothing of it ever installed (`removeDataBeforeDelete`). */
    nothingInstalled?: true;
    /** With `stopped`: what an agent's user has to answer about first (DI-40). */
    added?: PlainText[];
    /** The API Mesh and integrations: removed, kept for another project, or what is left (AB-87). */
    adobe?: AdobeRemoval;
}

/** What the delete will do in Adobe: nothing, keep it for another project, or remove through the door. */
type AdobePlan = { kept?: AdobeRemoval; door?: AdobeRemovalDoor; keep?: KeptForLater };

/**
 * Both kinds of keep as one: what other local projects use, and what later rows record. When only
 * some of the project's deployments are kept, the sentence names those, since the rest go.
 */
function keptOf(
    deployments: readonly { id: string; name: string }[],
    ...shared: (SharedDeployments | undefined)[]
): KeptForLater | undefined {
    const found = shared.filter((s): s is SharedDeployments => s !== undefined);
    if (found.length === 0) return undefined;
    const names = [...new Set(found.flatMap((s) => s.names))];
    const ids = new Set(found.flatMap((s) => [...s.ids]));
    const kept = deployments.filter((d) => ids.has(d.id)).map((d) => d.name);
    if (kept.length === deployments.length) return { ids, kept: adobeKeptSentence(names) };
    // Some go: the window's sentence (`adobeKeptSentence`) would say all of them stayed.
    const verb = names.length === 1 ? plain('uses') : plain('use');
    const who = plainList(names.map(plainName));
    return { ids, kept: plainLine`${plainList(kept.map(plainName))} kept: ${who} also ${verb} its Adobe workspace.` };
}

/**
 * Whether this delete took the storefront down: its repository or its DA.live site actually deleted.
 * A storefront the SC kept, or whose deletion did not go through, stays, and a removal in Adobe then
 * republishes it as Remove does (AB-87, owner 2026-12-07).
 */
function storefrontWent(rows: readonly CleanupResultItem[]): boolean {
    return rows.some((row) => (row.type === 'github' || row.type === 'daLive') && row.success);
}

/**
 * Whether the delete removes anything in Adobe: only when asked, and when the project has a mesh or
 * an integration. One in a workspace another local project uses is kept, and said so; a later
 * project in the same batch that records the same one removes it instead.
 */
async function planAdobe(context: HandlerContext, project: Project, answered: AnsweredDelete): Promise<AdobePlan> {
    const door = answered.adobe;
    if (!door) return {};
    const deployments = adobeDeploymentsOf(project);
    if (deployments.length === 0) return {};
    const later = answered.goingAfter ?? [];
    const keep = keptOf(
        deployments,
        await otherProjectsOnWorkspace(context.stateManager, project, [project.path, ...later]),
        await laterOnWorkspace(context.stateManager, project, later),
    );
    if (!keep) return { door };
    if (deployments.every((d) => keep.ids.has(d.id))) {
        return { kept: { removed: [], left: deployments.map((d) => d.name), kept: keep.kept } };
    }
    return { door, keep };
}

/**
 * The delete itself, answered: the datapack's data first, when the SC ticked it, then the
 * storefront's online resources, then the API Mesh and integrations, then the files. Run by the
 * batch (`projectsBatch.ts`), a row at a time, reporting into its window, and by the agent's
 * `delete_project`.
 *
 * @returns why it stopped, when the data was not all removed, the storefront's pages are still
 *   live, or the Adobe side did not all come out, and the project was kept; else where the changes
 *   went first, when they were saved, and what the uninstall took out of a shared catalog, which
 *   stays in the store (DI-25)
 */
export async function runProjectDelete(
    context: HandlerContext,
    project: Project,
    answered: AnsweredDelete,
    report: ReportStage,
): Promise<ProjectDeleteRun> {
    const { cleanupOptions, askName, added, cleanupResults, services } = answered;
    const nobodyToAsk = cleanupOptions.nobodyToAsk === true;
    const adobe = await planAdobe(context, project, answered);
    // What can be checked without asking, before anything is deleted (AB-87 owner answer 2).
    const refused = adobe.door ? await adobeRefusalBeforeDelete(adobe.door, project, nobodyToAsk) : undefined;
    // Nothing ran: `adobe.stopped` stays unset, which says the stop came at the Adobe step itself.
    if (refused) return { stopped: refused, adobe: { removed: [], left: adobeDeploymentsOf(project).map((d) => d.name) } };
    let data: ProjectDeleteRun = {};
    // The data first: while the project is here a second try can find it, so a removal that
    // does not finish keeps the project (walk F96).
    if (cleanupOptions.removeDatapackData) {
        const removal = await removeDataBeforeDelete(context, project, report, { ...(askName ? { askName } : {}), ...(added ? { added } : {}) });
        if (removal.stopped) return { stopped: removal.stopped, ...(removal.added ? { added: removal.added } : {}) };
        data = {
            ...(removal.note ? { note: removal.note } : {}),
            ...(removal.nothingInstalled ? { nothingInstalled: true as const } : {}),
        };
    }
    const edsMetadata = extractEdsMetadata(project);
    const onlineSteps = edsMetadata ? edsCleanupSteps(edsMetadata, cleanupOptions) : [];
    const adobeSteps = adobe.door ? [OPERATION_STAGES.removingIntegrations.label] : [];
    // Numbered "(n of N)": the list is known once the SC has said what to remove
    // (progress vocabulary slice 2, owner 2026-10-16). A step that is skipped (a
    // sign-in declined) leaves its number unused and the count moves on.
    const step = numberedSteps([...onlineSteps, ...adobeSteps, OPERATION_STAGES.removingProjectFiles.label], report);

    // EDS cleanup: Perform external resource cleanup first
    let online: EdsCleanupOutcome = {};
    if (edsMetadata) {
        online = await performEdsCleanup(
            context,
            edsMetadata,
            { ...cleanupOptions, projectPath: project.path },
            cleanupResults,
            step,
            services,
        );
        // Pages still live: the project is how a second try finds them (EDS-65).
        if (online.stopped) return { ...data, ...online };
    }

    // After the storefront: a forced Adobe sign-in cancels the DA.live one it needs (AB-87).
    const inAdobe = adobe.door
        ? await removeAdobeDeployments(adobe.door, project, {
              nobodyToAsk,
              report: (detail) => step(OPERATION_STAGES.removingIntegrations.label, detail),
              ...(adobe.keep ? { keep: adobe.keep } : {}),
              // A headless frontend lives in the project's folder, which this delete removes.
              storefrontGoing: !edsMetadata || storefrontWent(cleanupResults),
          })
        : adobe.kept;
    const adobeOutcome = inAdobe ? { adobe: inAdobe } : {};
    // Still in Adobe: the project is the only record of what is deployed (owner answer 1).
    if (inAdobe?.stopped) return { ...data, ...online, ...adobeOutcome, stopped: inAdobe.stopped };

    step(OPERATION_STAGES.removingProjectFiles.label);

    // Local deletion (stop demo, remove files, drop from recent, clear current).
    await deleteProjectFiles(context, project);
    return { ...data, ...online, ...adobeOutcome };
}
