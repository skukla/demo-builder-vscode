/**
 * `remove_custom_block_library` — take a block library added by URL off a project (EDS-85).
 *
 * A custom library could be added from the wizard or Configure and, from chat, never taken back:
 * one whose repository is gone failed on every `apply_updates` and no tool could remove it.
 *
 * It is Configure's own removal, not a second one: the library leaves the project through
 * `applyBlockLibrarySelection` (what Save records), and the blocks it copied leave the storefront
 * through `runPendingBlockLibraryWork` (what the notification after Save runs), held to this one
 * library. A library that never reached the storefront leaves the project's list and nothing else.
 *
 * Listing them needs no tool: `get_project` has `customBlockLibraries`, and a call here that names
 * none of them answers with the list.
 *
 * @module features/ai/server/blockLibraryTools
 */

import { z } from 'zod';
import { requireDaLive, requireEdsProject, requireGitHub } from './edsToolGuards';
import { asRawText, asText } from './mcpToolResult';
import type { McpToolServer } from './mcpToolServer';
import { stepPhaseReporter } from '@/core/utils/agentPhaseChannel';
import { parseGitHubUrl } from '@/core/utils/githubUrlParser';
import { plain } from '@/core/utils/plainText';
import { isCatalogBlockLibrary } from '@/features/components/services/blockLibraryLoader';
import { runPendingBlockLibraryWork } from '@/features/dashboard/commands/configureBlockLibraryExecutor';
import { applyBlockLibrarySelection } from '@/features/dashboard/services/configureBlockLibraries';
import { findPendingBlockLibraryWork } from '@/features/dashboard/services/configureBlockLibraryWork';
import { sameRepo } from '@/features/updates/services/blockLibraryPlan';
import type { CustomBlockLibrary } from '@/types/blockLibraries';
import type { HandlerContext } from '@/types/handlers';

const repoOf = ({ source }: CustomBlockLibrary): string => `${source.owner}/${source.repo}`;

/**
 * The library an agent named: by its name, by owner/repo, by its GitHub link, or by the
 * repository part alone when only one library has it. `ambiguous` lists the owner/repo of each
 * library sharing a bare repository name, so the refusal can name them.
 */
function named(
    libraries: CustomBlockLibrary[],
    asked: string,
): { library?: CustomBlockLibrary; ambiguous?: string[] } {
    const link = parseGitHubUrl(asked);
    const wanted = (link ? `${link.owner}/${link.repo}` : asked).trim().toLowerCase();
    const exact =
        libraries.find((lib) => repoOf(lib).toLowerCase() === wanted) ??
        libraries.find((lib) => lib.name.toLowerCase() === wanted);
    if (exact) return { library: exact };
    const byRepo = libraries.filter((lib) => lib.source.repo.toLowerCase() === wanted);
    const repos = [...new Set(byRepo.map(repoOf))];
    if (repos.length > 1) return { ambiguous: repos };
    return { library: byRepo[0] };
}

/**
 * Register `remove_custom_block_library` on `server`.
 *
 * @param server - the tool server
 * @param ctxFactory - builds a headless handler context for each call
 */
export function registerBlockLibraryTools(
    server: McpToolServer,
    ctxFactory: () => HandlerContext,
): void {
    server.registerTool(
        'remove_custom_block_library',
        {
            needsAuth: ['github', 'dalive'],
            annotations: { readOnlyHint: false, destructiveHint: true },
            description:
                'Remove a custom block library (one added by its GitHub URL) from the current project, for ' +
                'example one whose repository is gone and fails apply_updates. Its blocks leave the ' +
                'storefront repository and DA.live too, except any the user changed or another library ' +
                'also has. When its repository is gone, blocks already in the storefront stay, since ' +
                "they can't be compared with it: the answer's storefront lines say so. get_project lists them as customBlockLibraries. Demo Builder's own libraries " +
                'are taken out of configure_project blockLibraries, then apply_updates removes their blocks.',
            inputSchema: z
                .object({
                    library: z
                        .string()
                        .describe('Its name, owner/repo, GitHub URL, or repository name when only one has it'),
                    confirm: z.boolean().optional().describe('Must be true to proceed'),
                })
                .strict(),
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async (args: any) => {
            const ctx = ctxFactory();
            const eds = await requireEdsProject(ctx, 'remove_custom_block_library');
            if (!eds.ok)
                return asText(
                    { success: false, ...eds.body },
                    plain('No project with an Edge Delivery storefront is open.'),
                );
            const { project } = eds;

            const libraries = project.customBlockLibraries ?? [];
            // And one already off the list whose blocks could not be taken out last time.
            const leftBehind = findPendingBlockLibraryWork(project).remove.filter(
                (lib) => !isCatalogBlockLibrary(lib.source),
            );
            const { library, ambiguous } = named(
                [...libraries, ...leftBehind],
                String(args?.library ?? ''),
            );
            if (!library) {
                const unknown = plain(
                    ambiguous
                        ? `More than one custom block library has that repository name: ${ambiguous.join(', ')}. Name one by owner/repo.`
                        : 'The project has no custom block library by that name.',
                );
                return asText(
                    {
                        success: false,
                        error: unknown,
                        customBlockLibraries: libraries.map((lib) => ({
                            name: lib.name,
                            repository: repoOf(lib),
                        })),
                    },
                    unknown,
                );
            }

            const record = project.installedBlockLibraries?.find((lib) =>
                sameRepo(lib.source, library.source),
            );
            if (args?.confirm !== true) {
                const blocks = record?.blockIds.join(', ') || 'none';
                return asRawText(
                    'remove_custom_block_library requires confirm:true to proceed. ' +
                        `It removes ${library.name} (${repoOf(library)}); its blocks in the storefront: ${blocks}.`,
                    { isError: true },
                );
            }

            // Asked before anything is recorded, and only when there are blocks to take out:
            // a library that never reached the storefront needs no sign-in.
            if (record) {
                const refused =
                    (await requireGitHub(ctx)) ??
                    (await requireDaLive(ctx, ' to update the block list'));
                if (refused) return asText(refused);
            }

            applyBlockLibrarySelection(project, {
                customBlockLibraries: libraries.filter((lib) => lib !== library),
            });
            await ctx.stateManager.saveProject(project);

            const { remove } = findPendingBlockLibraryWork(project);
            const lines = await runPendingBlockLibraryWork(
                project,
                { context: ctx.context, stateManager: ctx.stateManager, logger: ctx.logger },
                stepPhaseReporter(),
                {
                    install: [],
                    remove: remove.filter((lib) => sameRepo(lib.source, library.source)),
                },
            );
            const failed = lines.find((line) => line.level === 'error');
            return asText(
                {
                    success: !failed,
                    removed: { name: library.name, repository: repoOf(library) },
                    storefront: lines.map((line) => line.text),
                    // A warning line is something left behind, which a bare success would hide.
                    ...(lines.some((line) => line.level === 'warning')
                        ? { next: 'Tell the user what stayed: the storefront lines name it.' }
                        : {}),
                    toAddItBack:
                        `The user adds https://github.com/${repoOf(library)} to the custom block libraries in ` +
                        'Settings (demoBuilder.blockLibraries.custom) if it is not there, and ticks it in Configure.',
                },
                failed?.text,
            );
        },
    );
}
