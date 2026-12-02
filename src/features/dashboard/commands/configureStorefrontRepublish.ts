/**
 * Configure's storefront Republish and the prompt that offers it (EDS-44).
 *
 * The prompt says when the store changed: the Republish it offers will then replace the
 * storefront's product and category pages with the new store's. The Republish reports
 * one stage per step — the config, then, only after a store change whose config the CDN
 * took, the store-change service's three (`storeScopePages.ts`) — and comes back with
 * that service's one sentence.
 *
 * It lives beside `configure.ts` rather than in it because that file is far past its
 * size limit. This file is the boundary: it fetches the session clients the
 * store-change service needs. `ConfigureProjectWebviewCommand` shows the outcome.
 *
 * The words still marked `notYetPlain` here (the republish's error, the CDN's, the store
 * pages' lines) are the storefront feature's strings; its step of PL-124 slice 5 types them
 * where they are written. The same holds for the block list refresh's answer in
 * `configureBlockLibraryExecutor.ts`.
 *
 * @module features/dashboard/commands/configureStorefrontRepublish
 */

import { runPendingBlockLibraryWork, type BlockLibraryWorkParts } from './configureBlockLibraryExecutor';
import { OPERATION_STAGES } from '@/core/utils/operationStages';
import { notYetPlain, plain, plainJoin, plainLine, type PlainText } from '@/core/utils/plainText';
import type { OperationOutcome, ReportStage } from '@/core/vscode/withOperationProgress';
import type { BlockLibraryWorkLine } from '@/features/dashboard/services/configureBlockLibraryWork';
import { ensureDaLiveAuth, getDaLiveAuthService, getGitHubServices } from '@/features/eds/handlers/edsHelpers';
import { createDaLiveServiceTokenProvider } from '@/features/eds/services/daLive/daLiveTokenProviders';
import {
    extractRepublishParams,
    republishStorefrontConfig,
    type RepublishResult,
} from '@/features/eds/services/storefront/storefrontRepublishService';
import { detectStorefrontChanges } from '@/features/eds/services/storefront/storefrontStalenessDetector';
import { hasCatalogPagesPending, isStoreScopeChange } from '@/features/eds/services/storefront/storeScopeChange';
import { replaceStoreScopePages } from '@/features/eds/services/storefront/storeScopePages';
import { createStoreScopePagesDeps } from '@/features/eds/services/storefront/storeScopePagesDeps';
import type { Project } from '@/types/base';

/** The same sentence on both prompts: what a store change does to the pages. */
const PAGES_REPLACED = plain("product and category pages are replaced with the new store's.");

/** Whether the saved settings name another store than the one the storefront last published. */
function storeChanged(project: Project): boolean {
    const { changedEnvVars } = detectStorefrontChanges(project, project.componentConfigs ?? {});
    return isStoreScopeChange(changedEnvVars ?? []);
}

/**
 * The words of the prompt that offers the storefront Republish after a save. The
 * buttons do not change; the pending block library work is added by the caller.
 *
 * @param project - the saved project
 * @param withMesh - the combined mesh and storefront prompt, rather than the storefront's own
 */
export function storefrontPrompt(project: Project, withMesh: boolean): PlainText {
    const changed = storeChanged(project);
    if (withMesh) {
        return changed
            ? plainLine`The store changed. Apply changes to mesh and storefront? The storefront's ${PAGES_REPLACED}`
            : plain('Configuration saved. Apply changes to mesh and storefront?');
    }
    return changed
        ? plainLine`The store changed. Republish the storefront? Its ${PAGES_REPLACED}`
        : plain('Configuration saved. Republish storefront to apply changes.');
}

/** What a Configure Republish did. */
export interface ConfigureRepublishOutcome extends OperationOutcome {
    published: RepublishResult;
    /** After a store change: the one sentence on the new store's pages. */
    storePages?: string;
    /** The same, one line each, which the success window lists (walk F212). */
    storePageLines?: string[];
    /** One line per block library added or removed, in the order they ran. */
    libraryLines: BlockLibraryWorkLine[];
}

/** The config reached GitHub and the live storefront still serves the old one. */
export function cdnLagWarning(cdnError: string): PlainText {
    return plainLine`The storefront configuration reached GitHub, but the live storefront still serves the previous one: ${notYetPlain(cdnError)}`;
}

/**
 * The run's last word, as the progress modal says it: what went wrong but did not
 * stop the run as its warning, and what it did as its note — the libraries added or
 * removed, and after a store change the sentence on the new store's pages.
 */
function lastWord(
    published: RepublishResult,
    libraryLines: BlockLibraryWorkLine[],
    storePageLines: readonly string[],
): Pick<OperationOutcome, 'warning' | 'details'> {
    const problems = libraryLines
        .filter((line) => line.level !== 'info')
        .map((line) => line.text);
    if (published.success && published.cdnError) problems.push(cdnLagWarning(published.cdnError));
    // What it did, one line each: a list, not a paragraph (walk F212).
    const done = [
        ...libraryLines.filter((line) => line.level === 'info').map((line) => line.text),
        ...storePageLines.map(notYetPlain),
    ];
    return {
        ...(problems.length > 0 ? { warning: plainJoin(problems) } : {}),
        ...(done.length > 0 ? { details: done } : {}),
    };
}

/** After a store change whose config the CDN took: the old store's pages out, the new store's in. */
async function replacePagesAfterStoreChange(
    project: Project,
    parts: BlockLibraryWorkParts,
    published: RepublishResult,
    report: ReportStage,
): Promise<{ sentence: string; lines: string[] } | undefined> {
    if (!published.success || published.cdnError || !hasCatalogPagesPending(project)) return undefined;
    // The storefront the config was just published to, read the same way.
    const target = extractRepublishParams(project);
    if (!target.success) return undefined;
    const { context, stateManager, logger } = parts;
    const { tokenService, fileOperations } = getGitHubServices(context.secrets);
    const deps = createStoreScopePagesDeps({
        project,
        target: {
            repoOwner: target.repoOwner,
            repoName: target.repoName,
            daLiveOrg: target.daLiveOrg,
            daLiveSite: target.daLiveSite,
        },
        daLiveTokenProvider: createDaLiveServiceTokenProvider(getDaLiveAuthService(context)),
        githubTokenService: tokenService,
        githubFiles: fileOperations,
        stateManager,
        persist: (p) => stateManager.saveProject(p),
        logger,
    });
    const { sentence, lines } = await replaceStoreScopePages(project, deps, report);
    return { sentence, lines };
}

/**
 * Configure's Republish: the pending block library work (EDS-39), the config, and —
 * after a store change — the pages.
 *
 * @param project - the saved project
 * @param parts - what the command builds its collaborators from
 * @param report - where each stage is shown (`withOperationProgress`)
 */
export async function republishFromConfigure(
    project: Project,
    parts: BlockLibraryWorkParts,
    report: ReportStage,
): Promise<ConfigureRepublishOutcome> {
    const { context, stateManager, logger } = parts;
    // Block libraries first (EDS-39): remove what is not selected, add what is.
    const libraryLines = await runPendingBlockLibraryWork(project, parts, report);

    const stage = OPERATION_STAGES.publishingSettings.label;
    report(stage);
    const published = await republishStorefrontConfig({
        persist: (p) => stateManager.saveProject(p),
        project,
        secrets: context.secrets,
        logger,
        onProgress: (message) => report(stage, message),
        // The CDN publish needs the DA.live session (PL-76). Without it the push
        // reached GitHub and the CDN kept the old config.
        ensureDaLiveSession: () => ensureDaLiveAuth({ context, logger }, '[Configure]'),
    });

    const storePages = await replacePagesAfterStoreChange(project, parts, published, report);
    return {
        success: published.success,
        ...(published.error ? { error: notYetPlain(published.error) } : {}),
        published,
        ...(storePages ? { storePages: storePages.sentence, storePageLines: storePages.lines } : {}),
        libraryLines,
        ...lastWord(published, libraryLines, storePages?.lines ?? []),
    };
}
