/**
 * The Share dialog's link form — the dashboard's three messages (Pattern B:
 * answers are RETURNED): `getDemoPackagePreview` (a read: the draft, the
 * checks, the link, whether the card is already on the SC's list),
 * `saveDemoPackage` (writes the description file into the project's own
 * storefront repository through the ownership rule, puts the card on the SC's
 * own Welcome step or, with `addToWelcome: false`, keeps it off, records what
 * it did on the project) and `removeDemoPackage` (removes only what we wrote
 * and takes the card off the list).
 *
 * Edge Delivery projects only (decided 2026-09-11): a headless project is a
 * local clone with no repository of the SC's own; the how-to says how to hand
 * one over by hand. Headless-safe: no panel, no modal, so the agent's tools sit
 * on the same handlers.
 *
 * @module features/dashboard/handlers/demoPackageHandlers
 */

import { plain } from '@/core/utils/plainText';
import { packReadsFor } from '@/features/data-installer/handlers/recordedPackHandlers';
import { availabilityOf } from '@/features/data-installer/services/recordedPack';
import { getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import {
    customIntegrationChecks,
    datapackChecks,
    describeProject,
    ownStorefrontOf,
    packageChecks,
    packageDraftFor,
    resolveOwnContentSource,
    type OwnStorefront,
    type PackageCheckDeps,
} from '@/features/eds/services/demoPackage/demoPackageService';
import { removeSharedDemoFile, writeSharedDemoFile } from '@/features/eds/services/demoPackage/sharedDemoFile';
import type { GitHubFileOperations } from '@/features/eds/services/github/githubFileOperations';
import type { GitHubRepoOperations } from '@/features/eds/services/github/githubRepoOperations';
import {
    addedDemoKey,
    forgetAddedDemo,
    readAddedDemos,
    rememberAddedDemo,
} from '@/features/project-creation/services/addedDemoSettings';
import type { Project } from '@/types/base';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerContext, HandlerResponse, MessageHandler } from '@/types/handlers';
import { SHARED_DEMO_FILE_NAME, type AddedDemo, type SharedDemoDescription } from '@/types/projectFile';
import type {
    DemoPackagePreview,
    RemoveDemoPackageResult,
    SaveDemoPackageRequest,
    SaveDemoPackageResult,
    ShareDatapackChecks,
} from '@/types/webviewRequests';

export const EDS_ONLY = plain(
    'Only an Edge Delivery project can become a demo package from here. A headless demo is handed over by pushing your clone to a repository and sending the link.',
);

function linkFor(storefront: OwnStorefront): string {
    return `https://github.com/${storefront.owner}/${storefront.repo}`;
}

/**
 * The draft the dialog opens on. When the description file in the repository is
 * the one we wrote, its own name and description: the brand's would bring back
 * a name the SC already changed. Anything unreadable falls back to the brand.
 */
async function draftOf(
    project: Project,
    storefront: OwnStorefront,
    fileOperations: Pick<GitHubFileOperations, 'getFileContent'>,
): Promise<{ name: string; description: string }> {
    const prefilled = packageDraftFor(project);
    const recorded = project.demoPackage?.fileSha;
    if (!recorded) return prefilled;
    const current = await fileOperations
        .getFileContent(storefront.owner, storefront.repo, SHARED_DEMO_FILE_NAME)
        .catch(() => null);
    if (!current || current.sha !== recorded) return prefilled;
    const written = parsedDraft(current.content);
    return written ?? prefilled;
}

function parsedDraft(text: string): { name: string; description: string } | undefined {
    try {
        const parsed = JSON.parse(text) as { name?: unknown; description?: unknown };
        if (typeof parsed.name !== 'string' || parsed.name.trim() === '') return undefined;
        return {
            name: parsed.name,
            description: typeof parsed.description === 'string' ? parsed.description : '',
        };
    } catch {
        return undefined;
    }
}

function isOnList(storefront: OwnStorefront): boolean {
    const key = addedDemoKey({ source: storefront });
    return readAddedDemos().some((row) => addedDemoKey(row) === key);
}

/** The project and its storefront, or the refusal. */
async function candidate(
    context: HandlerContext,
): Promise<{ project: Project; storefront: OwnStorefront } | { response: HandlerResponse }> {
    const project = await context.stateManager.getCurrentProject();
    if (!project) {
        return { response: { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND } };
    }
    const storefront = ownStorefrontOf(project);
    if (!storefront) {
        return { response: { success: false, error: EDS_ONLY, code: ErrorCode.INVALID_OPERATION } };
    }
    return { project, storefront };
}

/**
 * Where would a colleague find the project's datapack? Asked of both stores by name AND
 * version (`availabilityOf`): by name alone, a saved library version of a Data Installer
 * pack read as "colleagues can install it" when they could not. Never a prompt from a
 * preview: the context is handed over without its panel, which is the headless branch.
 * `undefined` means "could not ask", and the check says nothing.
 */
function datapackLookup(context: HandlerContext): PackageCheckDeps['datapackAvailability'] {
    return async (pack) => {
        const where = await availabilityOf(packReadsFor({ ...context, panel: undefined }), pack);
        if (where === undefined) context.logger.debug(`[Demo package] datapack lookup could not ask a store for ${pack.name}@${pack.version}`);
        return where;
    };
}

function checkDeps(context: HandlerContext): PackageCheckDeps {
    return {
        repoOps: getGitHubServices(context.context.secrets).repoOperations,
        datapackAvailability: datapackLookup(context),
        logger: context.logger,
    };
}

/**
 * Share Demo's file step on a project with no storefront to preview (walk F230): the datapack
 * check alone, by the preview's rule and lookup, so the file step's notice says what the link
 * step's does. Any project, Edge Delivery or not. A read: no panel, no prompt.
 */
export const handleGetShareDatapackCheck: MessageHandler = async (context) => {
    const project = await context.stateManager.getCurrentProject();
    if (!project) return { success: false, error: plain('No project found'), code: ErrorCode.PROJECT_NOT_FOUND };
    // With each custom integration's: a file names its repository, not its code (walk F240).
    const deps = checkDeps(context);
    const checks = [...(await datapackChecks(project, deps.datapackAvailability)), ...(await customIntegrationChecks(project, deps))];
    const answer: ShareDatapackChecks = { checks };
    return { success: true, data: answer };
};

export const handleGetDemoPackagePreview: MessageHandler = async (context) => {
    const ready = await candidate(context);
    if ('response' in ready) return ready.response;
    const { project, storefront } = ready;
    const own = await resolveOwnContentSource(storefront, { logger: context.logger });
    const checks = await packageChecks(project, storefront, own, checkDeps(context));
    const { fileOperations } = getGitHubServices(context.context.secrets);
    const preview: DemoPackagePreview = {
        draft: await draftOf(project, storefront, fileOperations),
        checks,
        link: linkFor(storefront),
        saved: Boolean(project.demoPackage?.fileSha),
        onList: isOnList(storefront),
    };
    return { success: true, data: preview };
};

/** The card for the SC's own list: the description plus where it lives and what kind it is. */
function cardFor(
    description: SharedDemoDescription,
    storefront: OwnStorefront,
    defaultBranch: string | undefined,
): AddedDemo {
    return {
        ...description,
        source: { owner: storefront.owner, repo: storefront.repo, ...(defaultBranch ? { branch: defaultBranch } : {}) },
        storefrontKind: 'eds',
    };
}

/**
 * Put the card on the SC's list (true), take it off (false), or leave the list exactly as it is
 * (undefined: Share Demo's Send a Link, which has no say over the Welcome step since EDS-72).
 * Answers whether the card is on.
 */
async function placeCard(
    wanted: boolean | undefined,
    description: SharedDemoDescription,
    storefront: OwnStorefront,
    repoOperations: Pick<GitHubRepoOperations, 'getRepository'>,
): Promise<boolean> {
    if (wanted === undefined) return isOnList(storefront);
    if (!wanted) {
        if (isOnList(storefront)) await forgetAddedDemo(storefront);
        return false;
    }
    const repository = await repoOperations.getRepository(storefront.owner, storefront.repo).catch(() => undefined);
    await rememberAddedDemo(cardFor(description, storefront, repository?.defaultBranch));
    return true;
}

export const handleSaveDemoPackage: MessageHandler<SaveDemoPackageRequest> = async (context, data) => {
    const ready = await candidate(context);
    if ('response' in ready) return ready.response;
    const { project, storefront } = ready;
    const draft = { name: data?.name ?? '', description: data?.description ?? '' };

    const own = await resolveOwnContentSource(storefront, { logger: context.logger });
    // The version that wrote it travels in `builtWith` (EDS-13f), so a receiver can say how old the record is.
    const description = describeProject(project, draft, own.contentSource, {
        extension: context.context.extension?.packageJSON?.version,
    });
    const { fileOperations, repoOperations } = getGitHubServices(context.context.secrets);
    const written = await writeSharedDemoFile(
        fileOperations,
        storefront,
        `${JSON.stringify(description, null, 2)}\n`,
        project.demoPackage?.fileSha || undefined,
    );
    if (written.outcome === 'skipped') {
        context.logger.warn(`[Demo package] ${storefront.owner}/${storefront.repo}: ${written.reason}`);
    }

    // The card on the SC's own Welcome step: the same row a colleague's add builds,
    // from the description just written (or meant to be), never re-read. Save as Package
    // asks for it; false takes it off; Send a Link says nothing and the list stays as it is.
    const onList = await placeCard(data?.addToWelcome, description, storefront, repoOperations);

    // Record what is ours to undo: the file's sha when we wrote it (empty when the
    // file was not ours to write).
    const fileSha = written.outcome === 'skipped' ? (project.demoPackage?.fileSha ?? '') : written.sha;
    project.demoPackage = { fileSha, savedAt: new Date().toISOString() };
    await context.stateManager.saveProject(project);
    context.logger.info(
        `[Demo package] ${project.name}: description file ${written.outcome} in ${storefront.owner}/${storefront.repo}, card ${onList ? 'on' : 'off'} your Welcome step`,
    );

    const checks = await packageChecks(project, storefront, own, checkDeps(context));
    const result: SaveDemoPackageResult = {
        link: linkFor(storefront),
        file: written.outcome,
        ...(written.outcome === 'skipped' ? { fileReason: written.reason } : {}),
        onList,
        checks,
    };
    return { success: true, data: result };
};

export const handleRemoveDemoPackage: MessageHandler = async (context) => {
    const ready = await candidate(context);
    if ('response' in ready) return ready.response;
    const { project, storefront } = ready;
    const { fileOperations } = getGitHubServices(context.context.secrets);
    const file = await removeSharedDemoFile(fileOperations, storefront, project.demoPackage?.fileSha || undefined);
    const removedFromList = isOnList(storefront);
    if (removedFromList) await forgetAddedDemo(storefront);
    if (file === 'skipped') {
        context.logger.warn(
            `[Demo package] ${storefront.owner}/${storefront.repo}: the description file is not the one Demo Builder wrote; it was left as it is.`,
        );
    }
    delete project.demoPackage;
    await context.stateManager.saveProject(project);
    context.logger.info(
        `[Demo package] ${project.name}: removed (file ${file}${removedFromList ? ', card off the list' : ''})`,
    );
    const result: RemoveDemoPackageResult = { file, removedFromList };
    return { success: true, data: result };
};
